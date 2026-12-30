import {
  FINAL_QUESTIONS,
  MAX_ANSWERS,
  MAX_TEAM_NAME,
  type Action,
  type AnswerState,
  type Cue,
  type Final,
  type Game,
  type Question,
  type Round,
  type Settings,
  type State,
  type TeamId,
} from './types.ts';

export const DEFAULT_SETTINGS: Settings = {
  title: 'Familiada',
  subtitle: 'Sylwester 2026',
  target: 300,
  finalTarget: 200,
  finalSeconds: [15, 20],
  showQuestion: true,
  volume: 0.8,
};

export function newGame(previous?: Game): Game {
  return {
    screen: 'title',
    teams: {
      red: { name: previous?.teams.red.name ?? 'Czerwoni', score: 0 },
      blue: { name: previous?.teams.blue.name ?? 'Niebiescy', score: 0 },
    },
    round: null,
    roundsPlayed: 0,
    final: null,
    used: previous?.used ?? [],
  };
}

export const otherTeam = (team: TeamId): TeamId => (team === 'red' ? 'blue' : 'red');

/** Rundy 1–3 za pojedyncze punkty, czwarta podwójnie, od piątej potrójnie. */
export const multiplierFor = (round: number) => (round <= 3 ? 1 : round === 4 ? 2 : 3);

/** Suma odkrytych odpowiedzi, bez mnożnika. */
export const roundSum = (round: Round) =>
  round.question.answers.reduce((sum, a, i) => sum + (round.answers[i] === 'scored' ? a.points : 0), 0);

export const roundPot = (round: Round) => roundSum(round) * round.multiplier;

const allRevealed = (round: Round) => round.answers.every((a) => a !== 'hidden');

/** Czy kolejne odkryte odpowiedzi jeszcze dokładają się do puli. */
const potIsOpen = (round: Round) =>
  round.phase === 'faceoff' || round.phase === 'play' || (round.phase === 'steal' && round.steal === null);

/** Kto według zasad wygrał rundę; null, dopóki się nie rozstrzygnęła. */
export function roundWinner(round: Round): TeamId | null {
  if (!round.control) return null;
  if (round.phase === 'play' && allRevealed(round)) return round.control;
  if (round.phase === 'steal' && round.steal === 'hit') return otherTeam(round.control);
  if (round.phase === 'steal' && round.steal === 'miss') return round.control;
  return null;
}

export function leader(game: Game): TeamId | null {
  const { red, blue } = game.teams;
  return red.score === blue.score ? null : red.score > blue.score ? 'red' : 'blue';
}

/** Suma punktów widocznych już na tablicy w finale. */
export function finalSum(final: Final): number {
  return final.entries.reduce(
    (sum, entries, player) =>
      sum + entries.reduce((s, e, i) => s + (final.revealed[player]! >= i * 2 + 2 ? e.points : 0), 0),
    0,
  );
}

const byPoints = (question: Question): Question => ({
  ...question,
  answers: question.answers
    .filter((a) => a.text.trim())
    .toSorted((a, b) => b.points - a.points)
    .slice(0, MAX_ANSWERS),
});

export const isPlayable = (question: Question) => question.answers.some((a) => a.text.trim());

export const nextQuestion = (state: State) =>
  state.bank.rounds.find((q) => isPlayable(q) && !state.game.used.includes(q.id));

const clampPoints = (value: number) => Math.max(0, Math.min(9999, Math.round(value) || 0));

export interface Result {
  state: State;
  cue?: Cue;
}

/** Cała logika gry. Zwraca ten sam obiekt stanu, jeśli akcja nic nie zmieniła. */
export function reduce(state: State, action: Action, now: number): Result {
  const { game, settings, bank } = state;
  const { round, final } = game;
  const withGame = (patch: Partial<Game>, cue?: Cue): Result => ({
    state: { ...state, game: { ...game, ...patch } },
    cue,
  });
  const withRound = (patch: Partial<Round>, cue?: Cue) => withGame({ round: { ...round!, ...patch } }, cue);
  const withFinal = (patch: Partial<Final>, cue?: Cue) => withGame({ final: { ...final!, ...patch } }, cue);
  const nothing: Result = { state };

  switch (action.type) {
    case 'title':
      return withGame({ screen: 'title' }, { name: 'intro' });

    case 'newGame':
      return { state: { ...state, game: newGame(game) } };

    case 'cue':
      return { state, cue: { name: action.name } };

    case 'team/name':
    case 'team/score': {
      const team = game.teams[action.team];
      const next =
        action.type === 'team/name'
          ? { ...team, name: action.name.slice(0, MAX_TEAM_NAME) }
          : { ...team, score: clampPoints(action.score) };
      return withGame({ teams: { ...game.teams, [action.team]: next } });
    }

    case 'round/start': {
      const found = bank.rounds.find((q) => q.id === action.questionId);
      if (!found || !isPlayable(found)) return nothing;
      // Zmiana pytania w trakcie rundy nie przesuwa jej numeru.
      const number = game.roundsPlayed + 1;
      const question = byPoints(found);
      return withGame(
        {
          screen: 'round',
          used: [...new Set([...game.used, question.id])],
          round: {
            number,
            multiplier: multiplierFor(number),
            question,
            phase: 'intro',
            answers: question.answers.map((): AnswerState => 'hidden'),
            control: null,
            strikes: 0,
            steal: null,
            awardedTo: null,
          },
        },
        { name: 'round' },
      );
    }

    case 'round/open':
      return round?.phase === 'intro' ? withRound({ phase: 'faceoff' }) : nothing;

    case 'round/multiplier':
      return round && round.phase !== 'done' ? withRound({ multiplier: action.value }) : nothing;

    case 'round/control':
      return round?.phase === 'faceoff' || round?.phase === 'play'
        ? withRound({ phase: 'play', control: action.team })
        : nothing;

    case 'round/reveal': {
      if (!round || round.phase === 'intro' || round.answers[action.index] !== 'hidden') return nothing;
      const counts = potIsOpen(round);
      return withRound(
        {
          answers: round.answers.with(action.index, counts ? 'scored' : 'shown'),
          steal: round.phase === 'steal' && counts ? 'hit' : round.steal,
        },
        { name: counts ? 'correct' : 'reveal' },
      );
    }

    case 'round/strike': {
      if (!round) return nothing;
      // Pudło w pojedynku to tylko sygnał, nie zabiera szansy.
      if (round.phase === 'faceoff') return action.team ? { state, cue: { name: 'wrong', team: action.team } } : nothing;
      if (round.phase === 'play' && !allRevealed(round)) {
        const strikes = round.strikes + 1;
        return withRound({ strikes, phase: strikes >= 3 ? 'steal' : 'play' }, { name: 'wrong', team: round.control! });
      }
      if (round.phase === 'steal' && round.steal === null) {
        return withRound({ steal: 'miss' }, { name: 'wrong', team: otherTeam(round.control!) });
      }
      return nothing;
    }

    case 'round/award': {
      if (!round || round.phase === 'intro' || round.phase === 'done') return nothing;
      const team = game.teams[action.team];
      return withGame(
        {
          teams: { ...game.teams, [action.team]: { ...team, score: team.score + roundPot(round) } },
          roundsPlayed: round.number,
          round: { ...round, phase: 'done', awardedTo: action.team },
        },
        { name: 'award', team: action.team },
      );
    }

    case 'winner':
      return withGame({ screen: 'winner' }, { name: 'win', team: leader(game) ?? undefined });

    case 'final/start': {
      const playable = bank.final.filter(isPlayable);
      const fresh = playable.filter((q) => !game.used.includes(q.id));
      const questions = (fresh.length >= FINAL_QUESTIONS ? fresh : playable).slice(0, FINAL_QUESTIONS).map(byPoints);
      if (questions.length === 0) return nothing;
      const blank = () => questions.map(() => ({ text: '', points: 0 }));
      return withGame(
        {
          screen: 'final',
          used: [...new Set([...game.used, ...questions.map((q) => q.id)])],
          final: {
            team: action.team,
            questions,
            player: 0,
            phase: 'answers',
            entries: [blank(), blank()],
            revealed: [0, 0],
            timer: { left: settings.finalSeconds[0] * 1000, endsAt: null },
          },
        },
        { name: 'round' },
      );
    }

    case 'final/entry': {
      if (!final) return nothing;
      const entry = { text: action.entry.text.trim(), points: clampPoints(action.entry.points) };
      const entries: Final['entries'] = [...final.entries];
      entries[action.player] = entries[action.player].with(action.index, entry);
      return withFinal({ entries });
    }

    case 'final/timer': {
      if (!final || final.phase !== 'answers') return nothing;
      const { left, endsAt } = final.timer;
      if (action.run) return endsAt === null && left > 0 ? withFinal({ timer: { left, endsAt: now + left } }) : nothing;
      return endsAt === null ? nothing : withFinal({ timer: { left: Math.max(0, endsAt - now), endsAt: null } });
    }

    case 'final/timerReset':
      return final
        ? withFinal({ timer: { left: settings.finalSeconds[final.player] * 1000, endsAt: null } })
        : nothing;

    case 'final/next': {
      if (!final || game.screen !== 'final') return nothing;
      const { player, revealed, entries, timer } = final;
      if (final.phase === 'answers') {
        const left = timer.endsAt === null ? timer.left : Math.max(0, timer.endsAt - now);
        return withFinal({ phase: 'reveal', timer: { left, endsAt: null } });
      }
      const step = revealed[player];
      if (step < final.questions.length * 2) {
        const next: Final = { ...final, revealed: player === 0 ? [step + 1, 0] : [revealed[0], step + 1] };
        if (step % 2 === 0) return withFinal(next, { name: 'reveal' });
        const crossed = finalSum(final) < settings.finalTarget && finalSum(next) >= settings.finalTarget;
        const points = entries[player][(step - 1) / 2]!.points;
        return withFinal(next, crossed ? { name: 'win', team: final.team } : { name: points > 0 ? 'correct' : 'wrong' });
      }
      const won = finalSum(final) >= settings.finalTarget;
      if (player === 0 && !won) {
        return withFinal({
          player: 1,
          phase: 'answers',
          timer: { left: settings.finalSeconds[1] * 1000, endsAt: null },
        });
      }
      return withGame({ screen: 'end' }, { name: won ? 'applause' : 'lose', team: final.team });
    }

    case 'settings':
      return { state: { ...state, settings: { ...settings, ...action.patch } } };

    case 'question/save': {
      const list = bank[action.list];
      const exists = list.some((q) => q.id === action.question.id);
      const next = exists
        ? list.map((q) => (q.id === action.question.id ? action.question : q))
        : [...list, action.question];
      return {
        state: { ...state, bank: { ...bank, [action.list]: next }, game: fixTypos(game, action.question) },
      };
    }

    case 'question/delete':
      return {
        state: { ...state, bank: { ...bank, [action.list]: bank[action.list].filter((q) => q.id !== action.id) } },
      };

    case 'question/move': {
      const list = [...bank[action.list]];
      const from = list.findIndex((q) => q.id === action.id);
      const to = from + action.by;
      if (from < 0 || to < 0 || to >= list.length) return nothing;
      [list[from], list[to]] = [list[to]!, list[from]!];
      return { state: { ...state, bank: { ...bank, [action.list]: list } } };
    }

    case 'question/resetUsed':
      return withGame({ used: [] });
  }
}

/** Poprawka literówki w pytaniu, które właśnie wisi na tablicy, ma być widoczna od razu. */
function fixTypos(game: Game, edited: Question): Game {
  const current = game.round?.question;
  if (!game.round || current?.id !== edited.id) return game;
  const next = byPoints(edited);
  const samePoints =
    next.answers.length === current.answers.length &&
    next.answers.every((a, i) => a.points === current.answers[i]!.points);
  return samePoints ? { ...game, round: { ...game.round, question: next } } : game;
}
