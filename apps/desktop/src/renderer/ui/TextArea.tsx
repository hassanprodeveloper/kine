import type { TextareaHTMLAttributes } from 'react';
import { FieldTextArea } from './kit';

export interface TextAreaProps extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'size'> {
  /** Kept for API compatibility; the design has one textarea, so `md` and `lg` render the same. */
  size?: 'md' | 'lg';
}

export function TextArea(props: TextAreaProps) {
  const { size, ...rest } = props;
  void size; // no size modifier exists in the design
  return <FieldTextArea {...rest} />;
}
