import { useEffect, useRef, useState } from 'react';
import { send } from '../client/useGame.ts';
import { isPlayable } from '../game/rules.ts';
import { MAX_ANSWER_LENGTH, MAX_ANSWERS, type Answer, type BankList, type Question, type Snapshot } from '../game/types.ts';

const LISTS: Record<BankList, string> = { rounds: 'Rundy', final: 'Finał' };

export function QuestionsView({ snapshot }: { snapshot: Snapshot }) {
  const { bank, game } = snapshot;
  const [list, setList] = useState<BankList>('rounds');
  const [selected, setSelected] = useState<string | null>(null);
  const questions = bank[list];
  const current = questions.find((q) => q.id === selected) ?? questions[0];

  const items = useRef<HTMLOListElement>(null);
  useEffect(() => {
    items.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [current?.id]);

  const add = () => {
    const id = Date.now().toString(36);
    send({ type: 'question/save', list, question: { id, text: '', answers: [] } });
    setSelected(id);
  };

  return (
    <div className="questions-view">
      <section className="question-list">
        <div className="question-list-head">
          <div className="segmented" role="group" aria-label="Zestaw pytań">
            {(Object.keys(LISTS) as BankList[]).map((id) => (
              <button key={id} aria-pressed={list === id} onClick={() => setList(id)}>
                {LISTS[id]} ({bank[id].length})
              </button>
            ))}
          </div>
          <button className="primary" onClick={add}>
            Dodaj pytanie
          </button>
        </div>
        <ol ref={items}>
          {questions.map((q) => (
            <li key={q.id}>
              <button aria-current={q.id === current?.id} onClick={() => setSelected(q.id)}>
                <span>{q.text || 'Nowe pytanie'}</span>
                <small>
                  {!isPlayable(q) ? 'bez odpowiedzi, pomijane' : game.used.includes(q.id) ? 'już było' : ''}
                </small>
              </button>
            </li>
          ))}
        </ol>
        {game.used.length > 0 && (
          <button className="ghost" onClick={() => send({ type: 'question/resetUsed' })}>
            Oznacz wszystkie jako nieużyte
          </button>
        )}
      </section>
      {current ? (
        <Editor key={`${list}:${current.id}`} list={list} question={current} />
      ) : (
        <p className="empty">Nie ma tu jeszcze żadnych pytań. Dodaj pierwsze.</p>
      )}
    </div>
  );
}

function Editor({ list, question }: { list: BankList; question: Question }) {
  const [draft, setDraft] = useState<Question | null>(null);
  const [confirming, setConfirming] = useState(false);
  const pending = useRef<Question | null>(null);
  const shown = draft ?? question;
  const limit = MAX_ANSWER_LENGTH[list];
  const sum = shown.answers.reduce((s, a) => s + a.points, 0);

  const flush = () => {
    if (pending.current) send({ type: 'question/save', list, question: pending.current });
    pending.current = null;
  };

  // Zapis chwilę po ostatniej zmianie i przy wyjściu z pytania.
  useEffect(() => {
    if (!draft) return;
    const timeout = setTimeout(flush, 400);
    return () => clearTimeout(timeout);
  });
  useEffect(() => () => flush(), []);

  // Serwer potwierdził naszą wersję, więc wracamy do pokazywania jego danych.
  useEffect(() => {
    if (draft && !pending.current && JSON.stringify(draft) === JSON.stringify(question)) setDraft(null);
  }, [draft, question]);

  const change = (patch: Partial<Question>) => {
    const next = { ...shown, ...patch };
    pending.current = next;
    setDraft(next);
  };
  const changeAnswer = (index: number, patch: Partial<Answer>) => {
    const answers = [...shown.answers];
    answers[index] = { ...(answers[index] ?? { text: '', points: 0 }), ...patch };
    change({ answers });
  };

  // Ostatni, pusty wiersz służy do dopisywania.
  const rows: (Answer | null)[] = [...shown.answers, ...(shown.answers.length < MAX_ANSWERS ? [null] : [])];

  return (
    <section className="editor">
      <label>
        Pytanie
        <textarea
          rows={2}
          autoFocus={!question.text}
          value={shown.text}
          placeholder="Podaj coś, co…"
          onChange={(e) => change({ text: e.target.value.replace(/\n/g, ' ') })}
        />
      </label>

      <div className="editor-answers">
        <span>Odpowiedź (do {limit} znaków)</span>
        <span>Punkty</span>
        <span />
        {rows.map((answer, i) => (
          <div className="editor-answer" key={i}>
            <div>
              <input
                aria-label={`Odpowiedź ${i + 1}`}
                value={answer?.text ?? ''}
                maxLength={Math.max(limit, answer?.text.length ?? 0)}
                placeholder={answer ? '' : 'Dopisz odpowiedź'}
                onChange={(e) => changeAnswer(i, { text: e.target.value })}
              />
              {answer && answer.text.length > limit && <small>Za długie, tablica utnie po {limit} znakach.</small>}
            </div>
            <input
              aria-label={`Punkty za odpowiedź ${i + 1}`}
              inputMode="numeric"
              value={answer?.points || ''}
              placeholder="0"
              onFocus={(e) => e.target.select()}
              onChange={(e) => changeAnswer(i, { points: Math.min(100, Number(e.target.value.replace(/\D/g, ''))) })}
            />
            {answer ? (
              <button
                className="ghost"
                aria-label={`Usuń odpowiedź ${i + 1}`}
                onClick={() => change({ answers: shown.answers.filter((_, j) => j !== i) })}
              >
                ✕
              </button>
            ) : (
              <span />
            )}
          </div>
        ))}
      </div>

      <p className="editor-sum" data-over={sum > 100}>
        Suma punktów: {sum}
        {sum > 100 && ', a ankietowanych jest stu'}. Na tablicy odpowiedzi ustawią się od najwyżej punktowanej.
      </p>

      <div className="editor-actions">
        <button className="ghost" onClick={() => send({ type: 'question/move', list, id: question.id, by: -1 })}>
          Wcześniej
        </button>
        <button className="ghost" onClick={() => send({ type: 'question/move', list, id: question.id, by: 1 })}>
          Później
        </button>
        {confirming ? (
          <button
            className="strike"
            onClick={() => {
              pending.current = null;
              send({ type: 'question/delete', list, id: question.id });
            }}
          >
            Na pewno usuń
          </button>
        ) : (
          <button className="ghost" onClick={() => setConfirming(true)}>
            Usuń pytanie
          </button>
        )}
      </div>
    </section>
  );
}
