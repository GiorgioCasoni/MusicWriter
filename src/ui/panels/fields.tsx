import { useState } from 'react';

interface CommitFieldProps {
  label: string;
  value: string;
  /** Called on Enter or when the field loses the focus, only if the text changed. */
  onCommit: (value: string) => void;
  type?: 'text' | 'number';
  min?: number;
  max?: number;
  testId?: string;
}

/** A text field that changes the document once, when the user is done typing: one undo step. */
export function CommitField({ label, value, onCommit, type = 'text', min, max, testId }: CommitFieldProps) {
  const [text, setText] = useState(value);
  // A new value from the document (undo, another selection) replaces what is in the field.
  const [shown, setShown] = useState(value);
  if (shown !== value) {
    setShown(value);
    setText(value);
  }
  const commit = (): void => {
    if (text !== value) onCommit(text);
  };
  return (
    <label className="field">
      <span>{label}</span>
      <input
        type={type}
        value={text}
        {...(min !== undefined ? { min } : {})}
        {...(max !== undefined ? { max } : {})}
        {...(testId ? { 'data-testid': testId } : {})}
        onChange={(event) => {
          setText(event.target.value);
        }}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            commit();
          } else if (event.key === 'Escape') {
            setText(value);
          }
        }}
      />
    </label>
  );
}

interface ChoiceProps<T extends string> {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  testId?: string;
}

export function Choice<T extends string>({ label, value, options, onChange, testId }: ChoiceProps<T>) {
  return (
    <label className="field">
      <span>{label}</span>
      <select
        value={value}
        {...(testId ? { 'data-testid': testId } : {})}
        onChange={(event) => {
          onChange(event.target.value as T);
        }}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Toggle({
  label,
  checked,
  onChange,
  testId,
  disabled = false,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  testId?: string;
  disabled?: boolean;
}) {
  return (
    <label className="field field-check">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        {...(testId ? { 'data-testid': testId } : {})}
        onChange={(event) => {
          onChange(event.target.checked);
        }}
      />
      <span>{label}</span>
    </label>
  );
}
