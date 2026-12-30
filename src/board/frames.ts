import { finalSum, leader, otherTeam, roundSum } from '../game/rules.ts';
import type { Final, FinalEntry, Game, Round, Settings, TeamId } from '../game/types.ts';
import { Dots } from './Dots.ts';
import { textWidth } from './font.ts';

export const COLS = 196;
export const ROWS = 80;

// Kolumny ekranu rundy; po bokach zostaje miejsce na krzyżyki.
const LEFT = 27;
const TEXT = LEFT + 12;
const RIGHT = 168;
const SUM_Y = 70;

const TURNIP = [
  '....##....###....##....',
  '...####..#####..####...',
  '...#####.#####.#####...',
  '....####.#####.####....',
  '.....####.###.####.....',
  '......###.###.###......',
  '.......##.###.##.......',
  '........#..#..#........',
  '.......#########.......',
  '.....#############.....',
  '...#################...',
  '..###################..',
  '.#####################.',
  '.####..###############.',
  '.###..################.',
  '.###.#################.',
  '.#####################.',
  '..###################..',
  '...#################...',
  '.....#############.....',
  '.......#########.......',
  '.........#####.........',
  '..........###..........',
  '...........#...........',
  '...........#...........',
  '............##.........',
];

export function titleFrame(settings: Settings, frame: Dots): Dots {
  const bottom = frame.headline(settings.title || 'Familiada', 17, 30);
  if (settings.subtitle) frame.textCenter(settings.subtitle, bottom + 9);
  return frame;
}

export function winnerFrame(game: Game, frame: Dots): Dots {
  const first = leader(game);
  if (!first) {
    frame.headline('Remis', 25, 28);
    return frame;
  }
  frame.textCenter('Wygrywa', 11);
  const bottom = frame.headline(game.teams[first].name, 25, 26);
  frame.textCenter(`${game.teams[first].score} pkt`, bottom + 9);
  return frame;
}

function introFrame(round: Round, frame: Dots): Dots {
  // Jak w telewizji: liczba rzepek to mnożnik punktów.
  const width = TURNIP[0]!.length;
  const gap = 11;
  const total = round.multiplier * (width + gap) - gap;
  const x = Math.round((COLS - total) / 2);
  const bottom = frame.headline(`Runda ${round.number}`, round.multiplier > 1 ? 6 : 12, 22);
  for (let i = 0; i < round.multiplier; i++) frame.bitmap(TURNIP, x + i * (width + gap), bottom + 6);
  if (round.multiplier === 2) frame.textCenter('Punkty podwójne', SUM_Y - 1);
  if (round.multiplier === 3) frame.textCenter('Punkty potrójne', SUM_Y - 1);
  return frame;
}

/** `miss` to drużyna, której pudło w pojedynku właśnie pokazujemy. */
export function roundFrame(round: Round, miss: TeamId | null): Dots {
  const frame = new Dots(COLS, ROWS);
  if (round.phase === 'intro') return introFrame(round, frame);

  const { answers } = round.question;
  // Im mniej odpowiedzi, tym luźniej; nad pierwszą muszą się zmieścić kreski liter.
  const pitch = [0, 0, 22, 18, 15, 13, 11][answers.length] ?? 9.6;
  const top = Math.max(2, Math.round((66 - (pitch * (answers.length - 1) + 7)) / 2));
  answers.forEach((answer, i) => {
    const y = Math.round(top + i * pitch);
    frame.text(String(i + 1), LEFT, y);
    if (round.answers[i] === 'hidden') {
      frame.leader(TEXT, 19, y);
      frame.textRight('--', RIGHT, y);
    } else {
      frame.text([...answer.text].slice(0, 19).join(''), TEXT, y);
      frame.textRight(String(answer.points), RIGHT, y);
    }
  });

  frame.textRight('Suma', RIGHT - 27, SUM_Y);
  frame.textRight(String(roundSum(round)), RIGHT, SUM_Y);
  if (round.multiplier > 1) frame.text(`×${round.multiplier}`, TEXT, SUM_Y);

  const side = (team: TeamId, width: number) => (team === 'red' ? 3 : COLS - 3 - width);
  if (round.control) {
    for (let i = 0; i < round.strikes; i++) frame.cross(side(round.control, 17), 6 + i * 21, 17, 17, 4);
    if (round.steal === 'miss') frame.cross(side(otherTeam(round.control), 21), 14, 21, 43, 5);
  }
  if (miss) frame.cross(side(miss, 21), 14, 21, 43, 5);
  return frame;
}

export function finalFrame(final: Final): Dots {
  const frame = new Dots(COLS, ROWS);
  const chars = 13;
  // Druga osoba nie może widzieć odpowiedzi pierwszej, dopóki sama nie skończy.
  const covered = final.player === 1 && final.phase === 'answers';

  final.questions.forEach((_, i) => {
    const y = 5 + i * 12;
    const side = (entry: FinalEntry, steps: number, textX: number, pointsRight: number) => {
      if (steps > i * 2) frame.text([...(entry.text || '---')].slice(0, chars).join(''), textX, y);
      else frame.leader(textX, chars, y);
      frame.textRight(steps > i * 2 + 1 ? String(entry.points) : '--', pointsRight, y);
    };
    side(final.entries[0][i]!, covered ? 0 : final.revealed[0], 3, 94);
    side(final.entries[1][i]!, final.revealed[1], 116, 111);
  });

  const sum = String(finalSum(final));
  const width = textWidth('Suma') + 7 + textWidth(sum);
  const x = Math.round((COLS - width) / 2);
  frame.text('Suma', x, SUM_Y);
  frame.text(sum, x + textWidth('Suma') + 7, SUM_Y);
  return frame;
}

export function endFrame(final: Final, settings: Settings, frame: Dots): Dots {
  const sum = finalSum(final);
  const won = sum >= settings.finalTarget;
  frame.textCenter(won ? 'Mamy to!' : 'Zabrakło', 11);
  const bottom = frame.headline(won ? 'Wygrana' : `${settings.finalTarget - sum} pkt`, 25, 26);
  frame.textCenter(`Suma ${sum}`, bottom + 9);
  return frame;
}

/** Mały wyświetlacz na trzy lub cztery cyfry. */
export function numberFrame(value: number, cols: number, rows: number): Dots {
  const frame = new Dots(cols, rows);
  frame.textCenter(String(value), Math.round((rows - 7) / 2));
  return frame;
}
