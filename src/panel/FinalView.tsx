import { useEffect, useRef, useState } from 'react';
import { send, useSecondsLeft } from '../client/useGame.ts';
import { finalSum } from '../game/rules.ts';
import { MAX_ANSWER_LENGTH, type Answer, type Final, type FinalEntry, type Question, type Snapshot } from '../game/types.ts';
import { Field } from './Field.tsx';
import { SoundPad } from './RoundView.tsx';

interface Props {
  snapshot: Snapshot;
  clockOffset: number;
  preview: React.ReactNode;
}

const PLAYERS = ['Pierwsza osoba', 'Druga osoba'];

export function FinalView({ snapshot, clockOffset, preview }: Props) {
  const { game, settings } = snapshot;
  const final = game.final!;
  const seconds = useSecondsLeft(final.timer, clockOffset);
  const running = final.timer.endsAt !== null && seconds > 0;
  const answering = game.screen === 'final' && final.phase === 'answers';
  const table = useRef<HTMLDivElement>(null);

  const focusEmpty = (after = -1) => {
    const inputs = [...table.current!.querySelectorAll<HTMLInputElement>('[data-current] .entry-text')];
    const order = [...inputs.slice(after + 1), ...inputs.slice(0, after + 1)];
    const target = order.find((input) => !input.value.trim());
    if (target) target.focus();
    else (document.activeElement as HTMLElement | null)?.blur();
  };

  // Zegar ruszył, więc kursor czeka już w pierwszej odpowiedzi.
  useEffect(() => {
    if (running) focusEmpty();
  }, [running]);

  return (
    <div className="final-view">
      <section>
        <div className="final-head">
          <h1>Finał: {game.teams[final.team].name}</h1>
          <div className="clock" data-running={running} data-over={final.timer.endsAt !== null && seconds === 0}>
            <output>{seconds}</output>
            <button
              className={answering && !running ? 'team-button' : 'ghost'}
              disabled={!answering || seconds === 0}
              onClick={() => send({ type: 'final/timer', run: !running })}
            >
              {running ? 'Stop' : 'Start'} <kbd>Spacja</kbd>
            </button>
            <button className="ghost" disabled={!answering} onClick={() => send({ type: 'final/timerReset' })}>
              Od nowa
            </button>
            <button className="ghost" disabled={!answering} onClick={() => send({ type: 'cue', name: 'duplicate' })}>
              Sygnał powtórki
            </button>
          </div>
        </div>

        <div className="final-table" ref={table}>
          <div className="final-row final-labels">
            <span>Pytanie i odpowiedzi z ankiety</span>
            {PLAYERS.map((label, player) => (
              <span key={label} data-on={final.player === player}>
                {label}
              </span>
            ))}
          </div>
          {final.questions.map((question, index) => (
            <FinalRow
              key={question.id}
              question={question}
              index={index}
              final={final}
              onNext={() => focusEmpty(index)}
            />
          ))}
        </div>
      </section>

      <aside>
        <div className="preview">{preview}</div>
        <section className="card final-sum">
          <span>Suma na tablicy</span>
          <b>{finalSum(final)}</b>
          <span>z {settings.finalTarget}</span>
        </section>
        <SoundPad />
      </aside>
    </div>
  );
}

interface RowProps {
  question: Question;
  index: number;
  final: Final;
  onNext: () => void;
}

function FinalRow({ question, index, final, onNext }: RowProps) {
  const { player } = final;
  const [repeated, setRepeated] = useState(false);
  const first = final.entries[0][index]!;

  /** Zwraca false, gdy druga osoba powtórzyła odpowiedź pierwszej. */
  const save = (who: 0 | 1, entry: FinalEntry): boolean => {
    const duplicate = who === 1 && entry.text.trim() !== '' && plain(entry.text) === plain(first.text);
    setRepeated(duplicate);
    if (duplicate) send({ type: 'cue', name: 'duplicate' });
    else send({ type: 'final/entry', player: who, index, entry });
    return !duplicate;
  };

  return (
    <div className="final-row">
      <div className="final-question">
        <strong>
          {index + 1}. {question.text}
        </strong>
        <div className="chips">
          {question.answers.map((answer) => {
            const taken = player === 1 && plain(answer.text) === plain(first.text);
            const chosen = plain(final.entries[player][index]!.text) === plain(answer.text);
            return (
              <button key={answer.text} data-taken={taken} aria-pressed={chosen} onClick={() => save(player, answer)}>
                {answer.text} <i>{answer.points}</i>
              </button>
            );
          })}
        </div>
        {repeated && <p className="repeat">Ta odpowiedź już padła, niech poda inną.</p>}
      </div>
      {([0, 1] as const).map((who) => (
        <Entry
          key={who}
          entry={final.entries[who][index]!}
          current={who === player}
          disabled={who > player}
          revealed={final.revealed[who] - index * 2}
          answers={question.answers}
          onSave={(entry) => save(who, entry)}
          onNext={onNext}
        />
      ))}
    </div>
  );
}

interface EntryProps {
  entry: FinalEntry;
  current: boolean;
  disabled: boolean;
  /** 1 = na tablicy jest odpowiedź, 2 = także punkty */
  revealed: number;
  answers: Answer[];
  onSave: (entry: FinalEntry) => boolean;
  onNext: () => void;
}

function Entry({ entry, current, disabled, revealed, answers, onSave, onNext }: EntryProps) {
  const [draft, setDraft] = useState<string | null>(null);

  const commit = () => {
    const text = draft?.trim();
    setDraft(null);
    if (text === undefined || text === entry.text) return true;
    return onSave(match(text, answers) ?? { text, points: 0 });
  };

  return (
    <div className="entry" data-current={current || undefined} data-revealed={Math.max(0, Math.min(2, revealed))}>
      <input
        className="entry-text"
        aria-label="Odpowiedź"
        placeholder={disabled ? '' : 'odpowiedź'}
        disabled={disabled}
        maxLength={MAX_ANSWER_LENGTH.final}
        value={draft ?? entry.text}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setDraft(null);
          if (e.key === 'Enter' && commit()) setTimeout(onNext);
        }}
      />
      <Field
        className="entry-points"
        aria-label="Punkty"
        inputMode="numeric"
        disabled={disabled}
        value={entry.points}
        onCommit={(points) => /^\d+$/.test(points.trim()) && onSave({ text: entry.text, points: Number(points) })}
      />
    </div>
  );
}

/** Porównuje bez wielkości liter i polskich znaków, bo w 15 sekund nikt nie pisze ładnie. */
const plain = (text: string) =>
  text.trim().toLowerCase().replaceAll('ł', 'l').normalize('NFD').replace(/\p{M}/gu, '');

/** Wystarczy początek słowa: „sza” → „Szampan” razem z punktami. */
function match(text: string, answers: Answer[]): Answer | undefined {
  const typed = plain(text);
  const exact = answers.find((a) => plain(a.text) === typed);
  const starting = typed.length >= 3 ? answers.filter((a) => plain(a.text).startsWith(typed)) : [];
  return exact ?? (starting.length === 1 ? starting[0] : undefined);
}
