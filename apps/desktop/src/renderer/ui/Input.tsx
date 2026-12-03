import type { InputHTMLAttributes } from 'react';
import { cx } from './cx';

export type InputProps = InputHTMLAttributes<HTMLInputElement>;

/** TextField.md: the `k-input` wrapper draws the field and its focus ring; every other prop goes to the `<input>`. */
export function Input({ className, ...rest }: InputProps) {
  return (
    <div className={cx('k-input', rest.disabled === true && 'k-input--disabled', className)}>
      <input {...rest} />
    </div>
  );
}
