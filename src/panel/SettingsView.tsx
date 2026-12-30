import { send } from '../client/useGame.ts';
import type { Settings, Snapshot } from '../game/types.ts';
import { Field } from './Field.tsx';

const SHORTCUTS: [keys: string, meaning: string][] = [
  ['Enter', 'następny krok, ten z dolnego paska'],
  ['1–7', 'odkryj odpowiedź'],
  ['X', 'błąd drużyny, która teraz odpowiada'],
  ['← →', 'po pojedynku: grają czerwoni albo niebiescy'],
  ['Spacja', 'start i stop zegara w finale'],
  ['Ctrl Z', 'cofnij'],
];

export function SettingsView({ snapshot }: { snapshot: Snapshot }) {
  const { settings } = snapshot;
  const set = (patch: Partial<Settings>) => send({ type: 'settings', patch });
  const number = (value: number, label: string, onChange: (value: number) => void) => (
    <label>
      {label}
      <Field
        inputMode="numeric"
        value={value}
        onCommit={(text) => Number(text) > 0 && onChange(Math.round(Number(text)))}
      />
    </label>
  );

  return (
    <div className="settings-view">
      <section>
        <h2>Tablica</h2>
        <label>
          Tytuł
          <Field value={settings.title} maxLength={24} onCommit={(title) => set({ title: title.trim() })} />
        </label>
        <label>
          Podtytuł
          <Field value={settings.subtitle} maxLength={30} onCommit={(subtitle) => set({ subtitle: subtitle.trim() })} />
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={settings.showQuestion}
            onChange={(e) => set({ showQuestion: e.target.checked })}
          />
          Pokazuj treść pytania pod tablicą
        </label>
        <label>
          Głośność
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={settings.volume}
            onChange={(e) => set({ volume: Number(e.target.value) })}
          />
        </label>
      </section>

      <section>
        <h2>Zasady</h2>
        {number(settings.target, 'Punkty dające finał', (target) => set({ target }))}
        {number(settings.finalTarget, 'Punkty wygrywające finał', (finalTarget) => set({ finalTarget }))}
        {number(settings.finalSeconds[0], 'Czas pierwszej osoby (s)', (s) => set({ finalSeconds: [s, settings.finalSeconds[1]] }))}
        {number(settings.finalSeconds[1], 'Czas drugiej osoby (s)', (s) => set({ finalSeconds: [settings.finalSeconds[0], s] }))}
      </section>

      <section>
        <h2>Gra</h2>
        <p>Nowa gra zeruje punkty i rundy. Nazwy drużyn i oznaczenia użytych pytań zostają.</p>
        <button className="ghost" onClick={() => send({ type: 'newGame' })}>
          Nowa gra
        </button>
        <button className="ghost" onClick={() => send({ type: 'title' })}>
          Pokaż ekran tytułowy z dżinglem
        </button>
        <h2>Skróty</h2>
        <dl>
          {SHORTCUTS.map(([keys, meaning]) => (
            <div key={keys}>
              <dt>
                <kbd>{keys}</kbd>
              </dt>
              <dd>{meaning}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
