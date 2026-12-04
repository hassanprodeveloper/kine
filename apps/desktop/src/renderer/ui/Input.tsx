import type { InputHTMLAttributes, ReactNode } from 'react';
import { cx } from './cx';

export type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  /** Content inside the same box, after the input (a unit dropdown). */
  after?: ReactNode;
};

/** TextField.md: the `k-input` wrapper draws the field and its focus ring; every other prop goes to the `<input>`. */
export function Input({ className, after, ...rest }: InputProps) {
  return (
    <div className={cx('k-input', rest.disabled === true && 'k-input--disabled', className)}>
      <input {...rest} />
      {after}
    </div>
  );
}
