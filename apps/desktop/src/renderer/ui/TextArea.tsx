import type { TextareaHTMLAttributes } from 'react';
import styles from './TextArea.module.css';

export interface TextAreaProps extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'size'> {
  /** `lg` = composer-style field (script paste, prompt), `--radius-lg`. */
  size?: 'md' | 'lg';
}

export function TextArea({ size = 'md', className, ...rest }: TextAreaProps) {
  const cls = [styles['textarea'], styles[size], className].filter(Boolean).join(' ');
  return <textarea className={cls} {...rest} />;
}
