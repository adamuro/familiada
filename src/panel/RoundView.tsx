import { useState } from 'react';
import { send } from '../client/useGame.ts';
import { isPlayable, nextQuestion, otherTeam, roundPot } from '../game/rules.ts';
import { MAX_TEAM_NAME, type CueName, type Question, type Round, type Snapshot, type TeamId } from '../game/types.ts';
import { Field } from './Field.tsx';

export function RoundView({ snapshot, preview }: { snapshot: Snapshot; preview: React.ReactNode }) {
  const { game } = snapshot;
  const round = game.screen === 'round' ? game.round : null;
  const next = nextQuestion(snapshot);

  return (
    <div className="round-view">
      <aside>
        <TeamCard id="red" snapshot={snapshot} />
        <div className="preview">{preview}</div>
      </aside>

      <section className="board-control">
        {round ? (
          <RoundControl round={round} />
        ) : (
          <>
            <div className="question-head">
              <span>Następne pytanie</span>
              <h1>{next?.text ?? 'Brak nieużytych pytań'}</h1>
            </div>
            {next && (
              <ol className="answers">
                {[...next.answers]
                  .sort((a, b) => b.points - a.points)
                  .map((answer, i) => (
                    <li key={i} className="answer upcoming">
                      <b>{i + 1}</b>
                      <span>{answer.text}</span>
                      <i>{answer.points}</i>
                    </li>
                  ))}
              </ol>
            )}
          </>
        )}
      </section>

      <aside>
        <TeamCard id="blue" snapshot={snapshot} />
        <QuestionPicker snapshot={snapshot} running={!!round && round.phase !== 'done'} />
        <SoundPad />
      </aside>
    </div>
  );
}

function RoundControl({ round }: { round: Round }) {
  const locked = round.phase === 'intro';
  return (
    <>
      <div className="question-head">
        <span>Runda {round.number}</span>
        <div className="segmented" role="group" aria-label="Mnożnik punktów">
          {[1, 2, 3].map((value) => (
            <button
              key={value}
              aria-pressed={round.multiplier === value}
              disabled={round.phase === 'done'}
              onClick={() => send({ type: 'round/multiplier', value })}
            >
              ×{value}
            </button>
          ))}
        </div>
        <output>
          Pula <b>{roundPot(round)}</b>
        </output>
        <h1>{round.question.text}</h1>
      </div>
      <ol className="answers">
        {round.question.answers.map((answer, i) => (
          <li key={i}>
            <button
              className="answer"
              data-state={round.answers[i]}
              disabled={locked || round.answers[i] !== 'hidden'}
              onClick={() => send({ type: 'round/reveal', index: i })}
            >
              <b>{i + 1}</b>
              <span>{answer.text}</span>
              <i>{answer.points}</i>
            </button>
          </li>
        ))}
      </ol>
    </>
  );
}

function TeamCard({ id, snapshot }: { id: TeamId; snapshot: Snapshot }) {
  const { game } = snapshot;
  const team = game.teams[id];
  const round = game.screen === 'round' ? game.round : null;
  const phase = round?.phase;
  const inControl = round?.control === id;
  const stealing = phase === 'steal' && round?.control === otherTeam(id);
  const arrow = id === 'red' ? '←' : '→';

  const role =
    phase === 'faceoff'
      ? 'Pojedynek'
      : phase === 'play' && inControl
        ? 'Odpowiada'
        : stealing && !round?.steal
          ? 'Przejmuje'
          : phase === 'done' && round?.awardedTo === id
            ? 'Wygrywa rundę'
            : '';

  return (
    <section className={`team team-${id}`} data-active={Boolean(role)}>
      <Field
        className="team-name"
        aria-label="Nazwa drużyny"
        value={team.name}
        maxLength={MAX_TEAM_NAME}
        onCommit={(name) => name.trim() && send({ type: 'team/name', team: id, name: name.trim() })}
      />
      <Field
        className="team-score"
        aria-label="Punkty drużyny"
        inputMode="numeric"
        value={team.score}
        onCommit={(score) => /^\d+$/.test(score.trim()) && send({ type: 'team/score', team: id, score: Number(score) })}
      />
      <p className="team-role">
        {role}
        {inControl && round && round.strikes > 0 && <b aria-label={`Błędy: ${round.strikes}`}>{'✕'.repeat(round.strikes)}</b>}
        {stealing && round?.steal === 'miss' && <b>✕</b>}
      </p>

      <div className="team-actions">
        {phase === 'faceoff' && (
          <>
            <button className="team-button" onClick={() => send({ type: 'round/control', team: id })}>
              Ta drużyna gra <kbd>{arrow}</kbd>
            </button>
            <button className="ghost" onClick={() => send({ type: 'round/strike', team: id })}>
              Pudło w pojedynku
            </button>
          </>
        )}
        {((phase === 'play' && inControl) || (stealing && !round?.steal)) && (
          <button className="strike" onClick={() => send({ type: 'round/strike' })}>
            ✕ Błąd <kbd>X</kbd>
          </button>
        )}
        {phase === 'play' && !inControl && (
          <button className="ghost" onClick={() => send({ type: 'round/control', team: id })}>
            Oddaj grę tej drużynie
          </button>
        )}
        {round && (phase === 'play' || phase === 'steal') && (
          <button className="ghost" onClick={() => send({ type: 'round/award', team: id })}>
            Przyznaj pulę ({roundPot(round)})
          </button>
        )}
      </div>
    </section>
  );
}

function QuestionPicker({ snapshot, running }: { snapshot: Snapshot; running: boolean }) {
  const { bank, game } = snapshot;
  const [picked, setPicked] = useState('');
  const playable = bank.rounds.filter(isPlayable);
  const isUsed = (q: Question) => game.used.includes(q.id);
  const option = (q: Question) => (
    <option key={q.id} value={q.id}>
      {q.text}
    </option>
  );

  return (
    <section className="card">
      <label>
        {running ? 'Zmień pytanie w tej rundzie' : 'Wybierz inne pytanie'}
        <select value={picked} onChange={(e) => setPicked(e.target.value)}>
          <option value="">Wybierz z listy…</option>
          <optgroup label="Nieużyte">{playable.filter((q) => !isUsed(q)).map(option)}</optgroup>
          <optgroup label="Już były">{playable.filter(isUsed).map(option)}</optgroup>
        </select>
      </label>
      <button
        className="ghost"
        disabled={!playable.some((q) => q.id === picked)}
        onClick={() => {
          send({ type: 'round/start', questionId: picked });
          setPicked('');
        }}
      >
        {running ? 'Podmień pytanie' : 'Zagraj tym pytaniem'}
      </button>
    </section>
  );
}

const PAD: [CueName, string][] = [
  ['intro', 'Dżingiel'],
  ['applause', 'Brawa'],
  ['wrong', 'Bzyczek'],
];

export function SoundPad() {
  return (
    <section className="card sound-pad" aria-label="Dźwięki">
      {PAD.map(([name, label]) => (
        <button key={name} className="ghost" onClick={() => send({ type: 'cue', name })}>
          {label}
        </button>
      ))}
    </section>
  );
}
