export type TeamId = 'red' | 'blue';

export interface Answer {
  text: string;
  points: number;
}

export interface Question {
  id: string;
  text: string;
  answers: Answer[];
}

export type BankList = 'rounds' | 'final';
export type QuestionBank = Record<BankList, Question[]>;

export interface Settings {
  title: string;
  subtitle: string;
  /** Tyle punktów daje awans do finału. */
  target: number;
  /** Tyle punktów wygrywa finał. */
  finalTarget: number;
  /** Czas pierwszego i drugiego finalisty. */
  finalSeconds: [number, number];
  /** Pasek z treścią pytania pod tablicą. */
  showQuestion: boolean;
  /** 0–1 */
  volume: number;
}

/** `scored` wlicza się do puli, `shown` to odpowiedź odkryta już po rozstrzygnięciu. */
export type AnswerState = 'hidden' | 'scored' | 'shown';

export interface Round {
  number: number;
  multiplier: number;
  question: Question;
  phase: 'intro' | 'faceoff' | 'play' | 'steal' | 'done';
  answers: AnswerState[];
  /** Drużyna, która gra przy tablicy. */
  control: TeamId | null;
  strikes: number;
  /** Wynik próby przejęcia przez drugą drużynę. */
  steal: 'hit' | 'miss' | null;
  awardedTo: TeamId | null;
}

export interface FinalEntry {
  text: string;
  points: number;
}

export interface Timer {
  /** Ile zostało, gdy zegar stoi (ms). */
  left: number;
  /** Kiedy się skończy, gdy zegar chodzi (czas serwera). */
  endsAt: number | null;
}

export interface Final {
  team: TeamId;
  questions: Question[];
  player: 0 | 1;
  phase: 'answers' | 'reveal';
  entries: [FinalEntry[], FinalEntry[]];
  /** Ile kroków odkryto u każdego gracza: na pytanie są dwa, odpowiedź i punkty. */
  revealed: [number, number];
  timer: Timer;
}

export interface Team {
  name: string;
  score: number;
}

export interface Game {
  screen: 'title' | 'round' | 'winner' | 'final' | 'end';
  teams: Record<TeamId, Team>;
  round: Round | null;
  roundsPlayed: number;
  final: Final | null;
  /** Id pytań, które już padły. */
  used: string[];
}

export interface State {
  game: Game;
  bank: QuestionBank;
  settings: Settings;
}

export type CueName =
  | 'intro'
  | 'round'
  | 'correct'
  | 'reveal'
  | 'wrong'
  | 'award'
  | 'duplicate'
  | 'win'
  | 'lose'
  | 'applause';

/** Jednorazowy sygnał dla tablicy: dźwięk i błysk. */
export interface Cue {
  name: CueName;
  team?: TeamId;
}

export type Action =
  | { type: 'title' }
  | { type: 'newGame' }
  | { type: 'cue'; name: CueName }
  | { type: 'team/name'; team: TeamId; name: string }
  | { type: 'team/score'; team: TeamId; score: number }
  | { type: 'round/start'; questionId: string }
  | { type: 'round/open' }
  | { type: 'round/multiplier'; value: number }
  | { type: 'round/control'; team: TeamId }
  | { type: 'round/reveal'; index: number }
  | { type: 'round/strike'; team?: TeamId }
  | { type: 'round/award'; team: TeamId }
  | { type: 'winner' }
  | { type: 'final/start'; team: TeamId }
  | { type: 'final/entry'; player: 0 | 1; index: number; entry: FinalEntry }
  | { type: 'final/timer'; run: boolean }
  | { type: 'final/timerReset' }
  | { type: 'final/next' }
  | { type: 'settings'; patch: Partial<Settings> }
  | { type: 'question/save'; list: BankList; question: Question }
  | { type: 'question/delete'; list: BankList; id: string }
  | { type: 'question/move'; list: BankList; id: string; by: -1 | 1 }
  | { type: 'question/resetUsed' };

export interface Snapshot extends State {
  canUndo: boolean;
  boards: { connected: number; audio: number };
  /** Zegar serwera; w WSL potrafi się rozjechać z zegarem Windowsa. */
  now: number;
}

export const MAX_ANSWERS = 7;
export const MAX_ANSWER_LENGTH: Record<BankList, number> = { rounds: 19, final: 13 };
export const MAX_TEAM_NAME = 16;
export const FINAL_QUESTIONS = 5;
