import { existsSync, mkdirSync, readFileSync, renameSync, watch, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import type { Plugin } from 'vite';
import { formatBank, parseBank } from '../src/game/bankFile.ts';
import { DEFAULT_SETTINGS, newGame, reduce } from '../src/game/rules.ts';
import type { Action, Cue, Game, Snapshot, State } from '../src/game/types.ts';

/**
 * Serwer gry wpięty w `npm run dev`. Trzyma jedyną prawdziwą wersję stanu:
 * panel wysyła akcje (POST /api/action), a wszystkie okna dostają nowy stan
 * przez Server-Sent Events (GET /api/events). Stan ląduje na dysku, więc
 * odświeżenie okna ani restart serwera nie kasują punktów.
 */
export function gameServer(): Plugin {
  return {
    name: 'familiada-game-server',
    configureServer(server) {
      const game = createGame(join(server.config.root, 'data'), (message) => server.config.logger.error(message));
      server.middlewares.use('/api', game.handle);
      server.httpServer?.once('close', game.dispose);

      const printUrls = server.printUrls;
      server.printUrls = () => {
        printUrls();
        const base = server.resolvedUrls?.local[0] ?? '';
        server.config.logger.info(`\n  Panel prowadzącego:  ${base}panel\n  Tablica (na TV):     ${base}tablica\n`);
      };
    },
  };
}

const HISTORY_LIMIT = 200;
const GAME_FILE_VERSION = 1;

function createGame(dir: string, logError: (message: string) => void) {
  mkdirSync(dir, { recursive: true });
  const questionsFile = join(dir, 'questions.json');
  const gameFile = join(dir, 'game.json');

  const save = (file: string, content: string) => {
    writeFileSync(`${file}.tmp`, content);
    renameSync(`${file}.tmp`, file);
  };

  let questionsJson = '';
  const loadBank = () => {
    const json = readFileSync(questionsFile, 'utf8');
    const bank = parseBank(json);
    questionsJson = json;
    return bank;
  };

  const loadState = (): State => {
    const state: State = { game: newGame(), settings: DEFAULT_SETTINGS, bank: { rounds: [], final: [] } };
    try {
      if (existsSync(questionsFile)) state.bank = loadBank();
    } catch (error) {
      logError(`Nie udało się wczytać data/questions.json: ${(error as Error).message}`);
    }
    try {
      if (existsSync(gameFile)) {
        const saved = JSON.parse(readFileSync(gameFile, 'utf8'));
        if (saved.version === GAME_FILE_VERSION) {
          state.game = saved.game;
          state.settings = { ...DEFAULT_SETTINGS, ...saved.settings };
        }
      }
    } catch (error) {
      logError(`Nie udało się wczytać data/game.json, zaczynam nową grę: ${(error as Error).message}`);
    }
    return state;
  };

  let state = loadState();
  const history: Game[] = [];
  const clients = new Map<string, { res: ServerResponse; role: string; audio: boolean }>();

  const snapshot = (): Snapshot => {
    const boards = [...clients.values()].filter((c) => c.role === 'tablica');
    return {
      ...state,
      canUndo: history.length > 0,
      boards: { connected: boards.length, audio: boards.filter((b) => b.audio).length },
      now: Date.now(),
    };
  };

  const broadcast = (cue?: Cue) => {
    const message = `data: ${JSON.stringify({ snapshot: snapshot(), cue })}\n\n`;
    for (const { res } of clients.values()) res.write(message);
  };

  const commit = (next: State) => {
    const previous = state;
    state = next;
    if (next.game !== previous.game || next.settings !== previous.settings) {
      const { game, settings } = next;
      save(gameFile, JSON.stringify({ version: GAME_FILE_VERSION, game, settings }, null, 2));
    }
    if (next.bank !== previous.bank) {
      questionsJson = formatBank(next.bank);
      save(questionsFile, questionsJson);
    }
  };

  const apply = (action: Action) => {
    const { state: next, cue } = reduce(state, action, Date.now());
    if (next === state && !cue) return;
    // „Cofnij” dotyczy przebiegu gry, nie edycji pytań.
    if (next.game !== state.game && action.type !== 'question/save') {
      history.push(state.game);
      if (history.length > HISTORY_LIMIT) history.shift();
    }
    commit(next);
    broadcast(cue);
  };

  const undo = () => {
    const previous = history.pop();
    if (!previous) return;
    commit({ ...state, game: previous });
    broadcast();
  };

  // Plik z pytaniami można też edytować ręcznie, zmiany wchodzą od razu.
  let reload: NodeJS.Timeout | undefined;
  const watcher = watch(dir, (_event, file) => {
    if (file !== 'questions.json') return;
    clearTimeout(reload);
    reload = setTimeout(() => {
      try {
        if (!existsSync(questionsFile) || readFileSync(questionsFile, 'utf8') === questionsJson) return;
        state = { ...state, bank: loadBank() };
        broadcast();
      } catch (error) {
        logError(`Błąd w data/questions.json, zostają poprzednie pytania: ${(error as Error).message}`);
      }
    }, 100);
  });

  const handle = async (req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const id = url.searchParams.get('id') ?? '';

    if (req.method === 'GET' && url.pathname === '/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      clients.set(id, { res, role: url.searchParams.get('role') ?? '', audio: false });
      res.on('close', () => {
        if (clients.get(id)?.res !== res) return;
        clients.delete(id);
        broadcast();
      });
      broadcast();
      return;
    }

    // Wymóg JSON-a sprawia, że obca strona w przeglądarce nie wyśle tu nic bez zgody CORS.
    if (req.method !== 'POST' || !req.headers['content-type']?.startsWith('application/json')) {
      res.writeHead(404).end();
      return;
    }
    try {
      let body = '';
      for await (const chunk of req) body += chunk;
      const data = JSON.parse(body || '{}');
      if (url.pathname === '/action') apply(data);
      else if (url.pathname === '/undo') undo();
      else if (url.pathname === '/audio') {
        const client = clients.get(id);
        if (client) client.audio = Boolean(data.on);
        broadcast();
      }
      res.writeHead(204).end();
    } catch (error) {
      logError(`Błąd obsługi ${url.pathname}: ${(error as Error).stack}`);
      res.writeHead(400).end();
    }
  };

  const dispose = () => {
    watcher.close();
    clearTimeout(reload);
    for (const { res } of clients.values()) res.end();
    clients.clear();
  };

  return { handle, dispose };
}
