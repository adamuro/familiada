import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatBank, parseBank } from './bankFile.ts';
import { nextStep } from './nextStep.ts';
import { DEFAULT_SETTINGS, finalSum, multiplierFor, newGame, reduce, roundPot } from './rules.ts';
import type { Action, Question, State } from './types.ts';

const question = (id: string, ...points: number[]): Question => ({
  id,
  text: `Pytanie ${id}`,
  answers: points.map((p, i) => ({ text: `Odp ${i + 1}`, points: p })),
});

const start = (): State => ({
  game: newGame(),
  settings: DEFAULT_SETTINGS,
  bank: {
    rounds: ['a', 'b', 'c', 'd', 'e'].map((id) => question(id, 40, 30, 20)),
    final: ['1', '2', '3', '4', '5'].map((id) => question(`f${id}`, 50, 10)),
  },
});

const play = (state: State, ...actions: Action[]) => actions.reduce((s, a) => reduce(s, a, 0).state, state);

const opened = (state = start(), questionId = 'a') =>
  play(state, { type: 'round/start', questionId }, { type: 'round/open' });

const strike: Action = { type: 'round/strike' };
const reveal = (index: number): Action => ({ type: 'round/reveal', index });

test('komplet odpowiedzi daje całą pulę grającej drużynie', () => {
  const s = play(opened(), reveal(0), { type: 'round/control', team: 'red' }, reveal(1), reveal(2));
  const step = nextStep(s);
  assert.deepEqual(step.action, { type: 'round/award', team: 'red' });
  assert.equal(play(s, step.action!).game.teams.red.score, 90);
});

test('udane przejęcie zabiera pulę razem z punktami za przejmującą odpowiedź', () => {
  const s = play(opened(), reveal(0), { type: 'round/control', team: 'red' }, strike, strike, strike);
  assert.equal(s.game.round!.phase, 'steal');
  const stolen = play(s, reveal(2));
  assert.deepEqual(nextStep(stolen).action, { type: 'round/award', team: 'blue' });
  assert.equal(play(stolen, nextStep(stolen).action!).game.teams.blue.score, 60);
});

test('nieudane przejęcie zostawia pulę drużynie, która grała', () => {
  const s = play(opened(), reveal(0), { type: 'round/control', team: 'red' }, strike, strike, strike, strike);
  assert.equal(s.game.round!.steal, 'miss');
  assert.equal(play(s, nextStep(s).action!).game.teams.red.score, 40);
});

test('po rozstrzygnięciu odkrywane odpowiedzi nie zmieniają puli', () => {
  const s = play(opened(), reveal(0), { type: 'round/control', team: 'red' }, strike, strike, strike, strike, reveal(1));
  assert.equal(roundPot(s.game.round!), 40);
  const done = play(s, { type: 'round/award', team: 'red' }, reveal(2));
  assert.equal(done.game.teams.red.score, 40);
});

test('pudło w pojedynku buczy, ale nie zabiera szansy', () => {
  const s = opened();
  const result = reduce(s, { type: 'round/strike', team: 'blue' }, 0);
  assert.equal(result.state, s);
  assert.deepEqual(result.cue, { name: 'wrong', team: 'blue' });
});

test('mnożniki: trzy rundy normalnie, czwarta x2, dalej x3', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6].map(multiplierFor), [1, 1, 1, 2, 3, 3]);
  let s = start();
  for (const id of ['a', 'b', 'c']) s = play(opened(s, id), reveal(0), { type: 'round/award', team: 'red' });
  s = play(opened(s, 'd'), reveal(0), { type: 'round/award', team: 'blue' });
  assert.deepEqual([s.game.teams.red.score, s.game.teams.blue.score], [120, 80]);
});

test('na tablicę wchodzi siedem najwyżej punktowanych odpowiedzi, od największej', () => {
  const s = start();
  s.bank.rounds.push(question('długie', 1, 2, 3, 4, 5, 6, 7, 8, 9));
  const { round } = opened(s, 'długie').game;
  assert.deepEqual(round!.question.answers.map((a) => a.points), [9, 8, 7, 6, 5, 4, 3]);
  assert.equal(round!.answers.length, 7);
});

test('zmiana pytania w trakcie rundy nie przesuwa numeru rundy', () => {
  const s = play(opened(), { type: 'round/start', questionId: 'b' });
  assert.equal(s.game.round!.number, 1);
  assert.deepEqual(s.game.used, ['a', 'b']);
});

test('nie da się przyznać puli dwa razy', () => {
  const s = play(opened(), reveal(0), { type: 'round/award', team: 'red' }, { type: 'round/award', team: 'red' });
  assert.equal(s.game.teams.red.score, 40);
});

test('po przekroczeniu progu gra prowadzi do zwycięzców i finału', () => {
  let s = play(start(), { type: 'team/score', team: 'blue', score: 290 });
  s = play(opened(s), reveal(0), { type: 'round/award', team: 'blue' }, reveal(1), reveal(2));
  assert.deepEqual(nextStep(s).action, { type: 'winner' });
  s = play(s, { type: 'winner' });
  assert.deepEqual(nextStep(s).action, { type: 'final/start', team: 'blue' });
});

const fill = (player: 0 | 1, points: number): Action[] =>
  [0, 1, 2, 3, 4].map((index) => ({ type: 'final/entry', player, index, entry: { text: 'x', points } }));
const next: Action = { type: 'final/next' };
const times = (n: number) => Array<Action>(n).fill(next);

test('finał: dwie osoby, suma rośnie dopiero przy odkrywaniu punktów', () => {
  let s = play(start(), { type: 'final/start', team: 'red' }, ...fill(0, 20));
  assert.equal(finalSum(s.game.final!), 0);
  s = play(s, ...times(2));
  assert.equal(finalSum(s.game.final!), 0, 'sama odpowiedź bez punktów');
  s = play(s, ...times(9));
  assert.equal(finalSum(s.game.final!), 100);
  s = play(s, next, ...fill(1, 20));
  assert.equal(s.game.final!.player, 1);
  assert.equal(s.game.final!.timer.left, 20_000);
  s = play(s, ...times(10));
  const last = reduce(s, next, 0);
  assert.equal(finalSum(last.state.game.final!), 200);
  assert.deepEqual(last.cue, { name: 'win', team: 'red' });
  assert.equal(play(last.state, next).game.screen, 'end');
});

test('finał: 200 punktów pierwszej osoby kończy grę bez drugiej', () => {
  const s = play(start(), { type: 'final/start', team: 'red' }, ...fill(0, 40), ...times(12));
  assert.equal(s.game.screen, 'end');
});

test('zegar finału zatrzymuje się i rusza z tego samego miejsca', () => {
  const run = (s: State, on: boolean, at: number) => reduce(s, { type: 'final/timer', run: on }, at).state;
  let s = play(start(), { type: 'final/start', team: 'red' });
  s = run(run(s, true, 1000), false, 5000);
  assert.deepEqual(s.game.final!.timer, { left: 11_000, endsAt: null });
  s = run(s, true, 9000);
  assert.equal(s.game.final!.timer.endsAt, 20_000);
});

test('poprawka literówki wchodzi na tablicę, zmiana punktów w trakcie rundy nie', () => {
  const s = play(opened(), reveal(0));
  const edited = question('a', 40, 30, 20);
  edited.answers[0]!.text = 'Poprawione';
  const typo = play(s, { type: 'question/save', list: 'rounds', question: edited });
  assert.equal(typo.game.round!.question.answers[0]!.text, 'Poprawione');
  const points = play(s, { type: 'question/save', list: 'rounds', question: question('a', 10, 30, 20) });
  assert.equal(points.game.round!.question.answers[0]!.points, 40);
});

test('plik z pytaniami przeżywa zapis i odczyt, a błędy opisuje po ludzku', () => {
  const { bank } = start();
  assert.deepEqual(parseBank(formatBank(bank)), bank);
  assert.throws(() => parseBank('{"rounds":[{"text":"x","answers":[{"text":"y"}]}]}'), /rounds\[1\].*odpowiedź 1/);
});
