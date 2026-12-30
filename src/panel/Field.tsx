import { useState } from 'react';

type InputProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>;

interface Props extends InputProps {
  value: string | number;
  onCommit: (value: string) => void;
}

/** Pole, które zapisuje się po Enterze lub wyjściu, a Escape przywraca poprzednią wartość. */
export function Field({ value, onCommit, ...props }: Props) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      {...props}
      value={draft ?? value}
      onChange={(e) => setDraft(e.target.value)}
      onFocus={(e) => e.target.select()}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') setDraft(null);
      }}
      onBlur={() => {
        if (draft !== null && draft !== String(value)) onCommit(draft);
        setDraft(null);
      }}
    />
  );
}
