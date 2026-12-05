import type { InputHTMLAttributes, ReactNode } from 'react';
import { FieldInput } from './kit';

export type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  /** Content inside the same box, after the input (a unit dropdown). */
  after?: ReactNode;
};

/** Shim over the kit bare field (A-U1-T07-1); every prop goes to the input. */
export function Input({ after, ...rest }: InputProps) {
  const { title, ...props } = rest;
  // An empty title would be a `title=""` attribute (G10); omit it.
  const field = <FieldInput {...props} {...(title === undefined || title === '' ? {} : { title })} />;
  if (after === undefined || after === null) return field;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
      {field}
      {after}
    </div>
  );
}
