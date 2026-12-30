import { useCallback, useEffect, useRef, useState } from 'react';
import type { Action, Cue, Snapshot, Timer } from '../game/types.ts';

export type LiveCue = Cue & { id: number };

const clientId = Math.random().toString(36).slice(2);

let queue: Promise<unknown> = Promise.resolve();

/** Żądania idą po kolei, żeby szybkie kliknięcia nie wyprzedziły się w drodze. */
const post = (path: string, body: unknown) => {
  queue = queue
    .then(() =>
      fetch(`/api/${path}?id=${clientId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
    )
    .catch(() => {
      /* Zerwane połączenie widać po `online`. */
    });
};

export const send = (action: Action) => post('action', action);
export const undo = () => post('undo', {});
export const reportAudio = (on: boolean) => post('audio', { on });

/** Stan gry na żywo z serwera; po zerwaniu połączenia wznawia się sam. */
export function useGame(role: 'panel' | 'tablica') {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [cue, setCue] = useState<LiveCue | null>(null);
  const [online, setOnline] = useState(false);
  const [clockOffset, setClockOffset] = useState(0);

  useEffect(() => {
    let cues = 0;
    const events = new EventSource(`/api/events?role=${role}&id=${clientId}`);
    events.onopen = () => setOnline(true);
    events.onerror = () => setOnline(false);
    events.onmessage = (message) => {
      const data = JSON.parse(message.data) as { snapshot: Snapshot; cue?: Cue };
      setSnapshot(data.snapshot);
      setClockOffset(data.snapshot.now - Date.now());
      if (data.cue) setCue({ ...data.cue, id: ++cues });
    };
    return () => events.close();
  }, [role]);

  return { snapshot, cue, online, clockOffset };
}

/** Pozostałe sekundy, zaokrąglone w górę jak na zegarze w studiu. */
export function useSecondsLeft(timer: Timer | undefined, clockOffset: number): number {
  const read = useCallback(() => {
    if (!timer) return 0;
    const left = timer.endsAt === null ? timer.left : timer.endsAt - (Date.now() + clockOffset);
    return Math.max(0, Math.ceil(left / 1000));
  }, [timer, clockOffset]);

  const [seconds, setSeconds] = useState(read);
  useEffect(() => {
    setSeconds(read());
    if (!timer || timer.endsAt === null) return;
    const interval = setInterval(() => setSeconds(read()), 50);
    return () => clearInterval(interval);
  }, [read, timer]);
  return seconds;
}

/** Płynnie dolicza do nowej wartości, jak licznik punktów. */
export function useCountUp(value: number, duration: number): number {
  const [shown, setShown] = useState(value);
  const current = useRef(value);

  useEffect(() => {
    const from = current.current;
    if (from === value) return;
    const start = performance.now();
    let raf = requestAnimationFrame(function step(now) {
      const t = Math.min(1, Math.max(0, (now - start) / duration));
      current.current = Math.round(from + (value - from) * t);
      setShown(current.current);
      if (t < 1) raf = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);
  return shown;
}
