import type { TextareaHTMLAttributes } from 'react';
import { cx } from './cx';

export interface TextAreaProps extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'size'> {
  /**
   * Kept for API compatibility. The design has one textarea (`k-input--area`) and no size modifier,
   * so `md` and `lg` render the same (reported as Unspecified).
   */
  size?: 'md' | 'lg';
}

export function TextArea({ className, ...props }: TextAreaProps) {
  const { size, ...rest } = props;
  void size; // no size modifier exists in the design
  return (
    <div className={cx('k-input k-input--area', rest.disabled === true && 'k-input--disabled', className)}>
      <textarea {...rest} />
    </div>
  );
}
