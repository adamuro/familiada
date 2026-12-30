import { useEffect, useRef, useState } from 'react';
import { reportAudio, useGame, useSecondsLeft } from '../client/useGame.ts';
import { Sounds } from './sounds.ts';
import { Stage } from './Stage.tsx';

export function BoardPage() {
  const { snapshot, cue, online, clockOffset } = useGame('tablica');
  const sounds = useRef<Sounds>(null);
  const [audio, setAudio] = useState(false);
  const [clicked, setClicked] = useState(() => matchMedia('(display-mode: fullscreen)').matches);
  const idle = useIdleCursor();

  useEffect(() => {
    const s = new Sounds();
    sounds.current = s;
    const update = () => setAudio(s.ready);
    s.onStateChange(update);
    update();
    return () => s.close();
  }, []);

  useEffect(() => {
    if (online) reportAudio(audio);
  }, [audio, online]);

  const volume = snapshot?.settings.volume;
  useEffect(() => {
    if (volume !== undefined && sounds.current) sounds.current.volume = volume;
  }, [volume]);

  useEffect(() => {
    if (cue) sounds.current?.play(cue.name);
  }, [cue]);

  // Zegar finału tyka na tablicy.
  const timer = snapshot?.game.final?.timer;
  const running = timer?.endsAt != null;
  const seconds = useSecondsLeft(timer, clockOffset);
  const lastSecond = useRef(0);
  useEffect(() => {
    if (running && seconds < lastSecond.current) sounds.current?.play(seconds === 0 ? 'timeup' : 'tick');
    lastSecond.current = seconds;
  }, [running, seconds]);

  useWakeLock();

  const start = () => {
    setClicked(true);
    void sounds.current?.unlock();
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
  };

  return (
    <div className="board" data-idle={idle} onClick={start}>
      {snapshot && (
        <Stage
          snapshot={snapshot}
          cue={cue}
          clockOffset={clockOffset}
          onFlip={(count, duration) => sounds.current?.flip(count, duration)}
        />
      )}
      {!online ? (
        <p className="notice">Brak połączenia z serwerem. Czy <code>npm run dev</code> nadal działa?</p>
      ) : (
        !(audio && clicked) && <p className="notice">Kliknij gdziekolwiek: pełny ekran i dźwięk</p>
      )}
    </div>
  );
}

function useIdleCursor() {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    let timeout: ReturnType<typeof setTimeout>;
    const wake = () => {
      setIdle(false);
      clearTimeout(timeout);
      timeout = setTimeout(() => setIdle(true), 2000);
    };
    wake();
    window.addEventListener('pointermove', wake);
    return () => {
      clearTimeout(timeout);
      window.removeEventListener('pointermove', wake);
    };
  }, []);
  return idle;
}

/** Telewizor nie powinien zgasnąć w połowie opowieści prowadzącego. */
function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | undefined;
    let done = false;
    const request = async () => {
      if (document.visibilityState !== 'visible') return;
      const next = await navigator.wakeLock?.request('screen').catch(() => undefined);
      if (done) void next?.release();
      else lock = next;
    };
    void request();
    document.addEventListener('visibilitychange', request);
    return () => {
      done = true;
      document.removeEventListener('visibilitychange', request);
      void lock?.release();
    };
  }, []);
}
