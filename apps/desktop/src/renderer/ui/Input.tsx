import type { InputHTMLAttributes, ReactNode } from 'react';
import { FieldInput } from './kit';

export type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  /** Content inside the same box, after the input (a unit dropdown). */
  after?: ReactNode;
};

/** Shim over the kit bare field (A-U1-T07-1); every prop goes to the input. */
export function Input({ after, ...rest }: InputProps) {
  const field = <FieldInput {...rest} />;
  if (after === undefined || after === null) return field;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
      {field}
      {after}
    </div>
  );
}
