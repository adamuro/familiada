import type { Question, QuestionBank } from './types.ts';

/** Czyta `data/questions.json`. Rzuca czytelny błąd, bo plik można edytować ręcznie. */
export function parseBank(json: string): QuestionBank {
  const raw = JSON.parse(json) as Record<string, unknown>;
  const seen = new Set<string>();

  const readList = (key: 'rounds' | 'final'): Question[] => {
    const list = raw[key] ?? [];
    if (!Array.isArray(list)) throw new Error(`"${key}" powinno być listą pytań`);
    return list.map((q, i) => {
      const where = `${key}[${i + 1}]`;
      if (typeof q?.text !== 'string') throw new Error(`${where}: brakuje treści pytania ("text")`);
      if (!Array.isArray(q.answers)) throw new Error(`${where}: brakuje listy odpowiedzi ("answers")`);
      const answers = q.answers.map((a: { text?: unknown; points?: unknown }, j: number) => {
        if (typeof a?.text !== 'string' || typeof a.points !== 'number') {
          throw new Error(`${where}: odpowiedź ${j + 1} musi mieć "text" i liczbowe "points"`);
        }
        return { text: a.text, points: a.points };
      });
      // Ręcznie dopisane pytanie nie musi mieć id, wystarczy treść.
      let id: string = typeof q.id === 'string' && q.id ? q.id : `${key}:${q.text}`;
      while (seen.has(id)) id += '*';
      seen.add(id);
      return { id, text: q.text, answers };
    });
  };

  return { rounds: readList('rounds'), final: readList('final') };
}

/** JSON z jedną odpowiedzią w wierszu, żeby dało się go wygodnie czytać i poprawiać. */
export function formatBank(bank: QuestionBank): string {
  const s = JSON.stringify;
  const question = (q: Question) => {
    const answers = q.answers.map((a) => `        { "text": ${s(a.text)}, "points": ${a.points} }`).join(',\n');
    return `    {\n      "id": ${s(q.id)},\n      "text": ${s(q.text)},\n      "answers": [${answers ? `\n${answers}\n      ` : ''}]\n    }`;
  };
  const list = (questions: Question[]) => (questions.length ? `[\n${questions.map(question).join(',\n')}\n  ]` : '[]');
  return `{\n  "rounds": ${list(bank.rounds)},\n  "final": ${list(bank.final)}\n}\n`;
}
