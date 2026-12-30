import { useEffect, useMemo, useRef, useState } from 'react';
import { useCountUp, useSecondsLeft, type LiveCue } from '../client/useGame.ts';
import { finalSum, leader, otherTeam, roundPot } from '../game/rules.ts';
import type { Snapshot, Team, TeamId } from '../game/types.ts';
import { DotMatrix } from './DotMatrix.tsx';
import { Dots } from './Dots.ts';
import { Fireworks } from './fireworks.ts';
import { COLS, endFrame, finalFrame, numberFrame, roundFrame, ROWS, titleFrame, winnerFrame } from './frames.ts';
import './stage.css';

interface Props {
  snapshot: Snapshot;
  cue: LiveCue | null;
  clockOffset: number;
  onFlip?: (count: number, duration: number) => void;
}

/** Cała scena tablicy. Skaluje się do kontenera, więc służy też za podgląd w panelu. */
export function Stage({ snapshot, cue, clockOffset, onFlip }: Props) {
  const { game, settings } = snapshot;
  const { round, final, screen } = game;
  const miss = useFaceoffMiss(cue, round?.phase === 'faceoff');
  const { frame, festive } = useScene(snapshot, miss);
  const seconds = useSecondsLeft(final?.timer, clockOffset);

  const inFinal = screen === 'final' && final;
  const pot = screen === 'round' && round && round.phase !== 'intro' && round.phase !== 'done' ? roundPot(round) : 0;
  const won = screen === 'end' && final && finalSum(final) >= settings.finalTarget;
  const caption = settings.showQuestion ? currentQuestion(snapshot) : null;

  return (
    <div className="stage" data-lead={spotlight(snapshot) ?? 'none'}>
      <div className="studio" />
      {cue && <div key={cue.id} className={`pulse pulse-${cue.name}`} />}

      <header className="topbar">
        <TeamPlate id="red" team={game.teams.red} />
        <div className="pot" data-urgent={Boolean(inFinal && final.timer.endsAt && seconds <= 5)}>
          <Digits value={inFinal ? seconds : screen === 'round' ? pot : null} duration={inFinal ? 0 : 900} />
          <span>{inFinal ? 'Czas' : 'Pula'}</span>
        </div>
        <TeamPlate id="blue" team={game.teams.blue} />
      </header>

      <div className="screen">
        <DotMatrix frame={frame} sweep={festive ? 0 : 4} flip={festive ? 90 : 170} onFlip={festive ? undefined : onFlip} />
      </div>

      <footer className="caption" data-on={Boolean(caption)}>
        {caption && <p style={{ '--length': Math.max(46, caption.length) } as React.CSSProperties}>{caption}</p>}
      </footer>

      {(won || cue?.name === 'win') && <Confetti key={won ? 'confetti-end' : `confetti-${cue!.id}`} />}
    </div>
  );
}

function TeamPlate({ id, team }: { id: TeamId; team: Team }) {
  const lines = splitName(team.name);
  const longest = Math.max(...lines.map((line) => line.length));
  return (
    <div className={`plate plate-${id}`}>
      <strong data-lines={lines.length} style={{ '--length': longest } as React.CSSProperties}>
        {lines.map((line, i) => (
          <span key={i}>{line}</span>
        ))}
      </strong>
      <Digits value={team.score} duration={900} />
    </div>
  );
}

/** Dłuższą nazwę łamie na dwa możliwie równe wiersze, żeby litery zostały duże. */
function splitName(name: string): string[] {
  const words = name.trim().split(/\s+/);
  if (name.length <= 10 || words.length < 2) return [name];
  const splits = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')]);
  return splits.reduce((best, split) =>
    Math.max(...split.map((l) => l.length)) < Math.max(...best.map((l) => l.length)) ? split : best,
  );
}

function Digits({ value, duration }: { value: number | null; duration: number }) {
  const shown = useCountUp(value ?? 0, duration);
  const digits = value === null ? null : shown;
  const cols = shown > 999 ? 25 : 19;
  const frame = useMemo(() => (digits === null ? new Dots(cols, 11) : numberFrame(digits, cols, 11)), [digits, cols]);
  return (
    <div className="digits">
      <DotMatrix frame={frame} sweep={0} flip={110} />
    </div>
  );
}

const CONFETTI_COLORS = ['#e9ee3a', '#e5303f', '#2f6bff', '#ffffff', '#ff8ad4', '#ffb02e'];

function Confetti() {
  const [pieces] = useState(() =>
    Array.from({ length: 150 }, (_, i) => ({
      left: `${Math.random() * 100}%`,
      background: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
      animationDelay: `${Math.random() * 2.5}s`,
      animationDuration: `${3 + Math.random() * 3}s`,
      '--drift': `${Math.random() * 20 - 10}cqw`,
      '--spin': `${Math.random() * 1400 - 700}deg`,
    })),
  );
  return (
    <div className="confetti">
      {pieces.map((style, i) => (
        <i key={i} style={style as React.CSSProperties} />
      ))}
    </div>
  );
}

/** Na którą stronę studia pada światło. */
function spotlight({ game }: Snapshot): TeamId | null {
  const { screen, round, final } = game;
  if (screen === 'winner') return leader(game);
  if (screen === 'final' || screen === 'end') return final?.team ?? null;
  if (screen !== 'round' || !round) return null;
  if (round.phase === 'done') return round.awardedTo;
  if (round.phase === 'steal' && round.steal !== 'miss') return otherTeam(round.control!);
  return round.control;
}

function currentQuestion({ game }: Snapshot): string | null {
  const { screen, round, final } = game;
  if (screen === 'round' && round && round.phase !== 'intro') return round.question.text;
  if (screen === 'final' && final?.phase === 'reveal') {
    const step = final.revealed[final.player];
    return final.questions[Math.max(0, Math.floor((step - 1) / 2))]?.text ?? null;
  }
  return null;
}

/** Pudło w pojedynku pokazuje duży krzyżyk tylko na chwilę. */
function useFaceoffMiss(cue: LiveCue | null, faceoff: boolean): TeamId | null {
  const [miss, setMiss] = useState<TeamId | null>(null);
  useEffect(() => {
    if (!faceoff || cue?.name !== 'wrong' || !cue.team) return;
    setMiss(cue.team);
    const timeout = setTimeout(() => setMiss(null), 1600);
    return () => {
      clearTimeout(timeout);
      setMiss(null);
    };
  }, [cue, faceoff]);
  return miss;
}

/** Font dużych napisów musi się wczytać, zanim zamienimy go na kropki. */
function useHeadlineFont() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    void document.fonts.load('800 20px "Barlow"', 'AŁ').then(() => setReady(true));
  }, []);
  return ready;
}

const FIREWORK_STEP = 70;

function useScene({ game, settings }: Snapshot, miss: TeamId | null): { frame: Dots; festive: boolean } {
  const fontReady = useHeadlineFont();
  const { screen, round, final } = game;

  const still = useMemo(() => {
    const blank = new Dots(COLS, ROWS);
    if (!fontReady) return blank;
    if (screen === 'round' && round) return roundFrame(round, miss);
    if (screen === 'final' && final) return finalFrame(final);
    if (screen === 'end' && final) return endFrame(final, settings, blank);
    if (screen === 'winner') return winnerFrame(game, blank);
    return titleFrame(settings, blank);
  }, [fontReady, game, screen, round, final, settings, miss]);

  const celebrates =
    screen === 'title' || screen === 'winner' || (screen === 'end' && !!final && finalSum(final) >= settings.finalTarget);
  const fireworks = useRef(new Fireworks());
  const [animated, setAnimated] = useState<{ still: Dots; frame: Dots } | null>(null);

  useEffect(() => {
    if (!celebrates) return;
    const reserved = withMargin(still);
    let interval: ReturnType<typeof setInterval>;
    // Najpierw niech napis spokojnie przewinie się na tablicę.
    const timeout = setTimeout(() => {
      interval = setInterval(() => {
        const frame = new Dots(COLS, ROWS);
        fireworks.current.step(COLS, ROWS);
        fireworks.current.draw(frame);
        for (let i = 0; i < frame.data.length; i++) if (reserved.data[i]) frame.data[i] = still.data[i]!;
        setAnimated({ still, frame });
      }, FIREWORK_STEP);
    }, 1200);
    return () => {
      clearTimeout(timeout);
      clearInterval(interval);
    };
  }, [celebrates, still]);

  const festive = celebrates && animated?.still === still;
  return festive ? { frame: animated.frame, festive } : { frame: still, festive: false };
}

/** Napis z ciemną obwódką, w którą nie wlatują iskry. */
function withMargin(source: Dots): Dots {
  const result = new Dots(source.cols, source.rows);
  for (let y = 0; y < source.rows; y++) {
    for (let x = 0; x < source.cols; x++) {
      if (!source.get(x, y)) continue;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) result.set(x + dx, y + dy);
    }
  }
  return result;
}
