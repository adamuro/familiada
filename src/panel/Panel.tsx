import { useEffect, useState } from 'react';
import { Stage } from '../board/Stage.tsx';
import { send, undo, useGame } from '../client/useGame.ts';
import { nextStep, type NextStep } from '../game/nextStep.ts';
import type { Snapshot } from '../game/types.ts';
import { FinalView } from './FinalView.tsx';
import { QuestionsView } from './QuestionsView.tsx';
import { RoundView } from './RoundView.tsx';
import { SettingsView } from './SettingsView.tsx';
import './panel.css';

const TABS = { game: 'Gra', questions: 'Pytania', settings: 'Ustawienia' } as const;
type Tab = keyof typeof TABS;

export function Panel() {
  const { snapshot, cue, online, clockOffset } = useGame('panel');
  const [tab, setTab] = useState<Tab>('game');
  const step = snapshot && nextStep(snapshot);
  useShortcuts(snapshot, step, tab === 'game');

  if (!snapshot || !step) return <p className="loading">Łączę się z serwerem gry…</p>;

  const isFinal = snapshot.game.screen === 'final' || snapshot.game.screen === 'end';
  const preview = <Stage snapshot={snapshot} cue={cue} clockOffset={clockOffset} />;

  return (
    <div className="panel" onClickCapture={releaseFocus}>
      <header className="bar">
        <nav className="tabs">
          {(Object.keys(TABS) as Tab[]).map((id) => (
            <button key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}>
              {TABS[id]}
            </button>
          ))}
        </nav>
        <BoardStatus snapshot={snapshot} online={online} />
      </header>

      <main>
        {tab === 'questions' && <QuestionsView snapshot={snapshot} />}
        {tab === 'settings' && <SettingsView snapshot={snapshot} />}
        {tab === 'game' &&
          (isFinal ? (
            <FinalView snapshot={snapshot} clockOffset={clockOffset} preview={preview} />
          ) : (
            <RoundView snapshot={snapshot} preview={preview} />
          ))}
      </main>

      {tab === 'game' && (
        <footer className="bar next">
          <button className="ghost" disabled={!snapshot.canUndo} onClick={undo}>
            Cofnij <kbd>Ctrl Z</kbd>
          </button>
          <p>{step.hint}</p>
          {step.action && (
            <button className="primary" onClick={() => send(step.action!)}>
              {step.label} <kbd>Enter</kbd>
            </button>
          )}
        </footer>
      )}
    </div>
  );
}

function BoardStatus({ snapshot, online }: { snapshot: Snapshot; online: boolean }) {
  const { connected, audio } = snapshot.boards;
  const [level, text] = !online
    ? ['bad', 'Brak połączenia z serwerem']
    : !connected
      ? ['bad', 'Tablica nie jest otwarta']
      : !audio
        ? ['warn', 'Kliknij w tablicę, żeby włączyć dźwięk']
        : ['ok', 'Tablica działa'];
  return (
    <div className="status">
      <span data-level={level}>{text}</span>
      {/* Ponowne otwarcie przeładowałoby okno na telewizorze i wyłączyło w nim dźwięk. */}
      {!connected && (
        <button
          className="primary"
          onClick={() => window.open('/tablica', 'tablica', 'popup,width=1280,height=720')}
        >
          Otwórz tablicę
        </button>
      )}
    </div>
  );
}

/** Po kliknięciu myszą przycisk oddaje fokus, żeby Enter znaczył „Dalej”, a nie „kliknij to jeszcze raz”. */
function releaseFocus(event: React.MouseEvent) {
  if (event.detail > 0 && document.activeElement instanceof HTMLButtonElement) document.activeElement.blur();
}

function useShortcuts(snapshot: Snapshot | null, step: NextStep | null, active: boolean) {
  useEffect(() => {
    if (!snapshot || !step || !active) return;
    const { round, final, screen } = snapshot.game;

    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (event.repeat || event.altKey || target.closest('input, textarea, select')) return;
      const key = event.key.toLowerCase();
      const run = (action: () => void) => {
        event.preventDefault();
        action();
      };
      if (event.ctrlKey || event.metaKey) {
        if (key === 'z') run(undo);
        return;
      }
      const onButton = target.closest('button');
      if (key === 'enter' && step.action && !onButton) return run(() => send(step.action!));

      if (screen === 'round' && round) {
        if (/^[1-9]$/.test(key)) return run(() => send({ type: 'round/reveal', index: Number(key) - 1 }));
        if (key === 'x') return run(() => send({ type: 'round/strike' }));
        if (round.phase === 'faceoff') {
          if (key === 'arrowleft') return run(() => send({ type: 'round/control', team: 'red' }));
          if (key === 'arrowright') return run(() => send({ type: 'round/control', team: 'blue' }));
        }
      }
      if (screen === 'final' && final?.phase === 'answers' && key === ' ' && !onButton) {
        return run(() => send({ type: 'final/timer', run: final.timer.endsAt === null }));
      }
    };

    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [snapshot, step, active]);
}
