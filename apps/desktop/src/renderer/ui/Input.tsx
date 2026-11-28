import type { InputHTMLAttributes } from 'react';
import styles from './Input.module.css';

export type InputProps = InputHTMLAttributes<HTMLInputElement>;

export function Input({ className, ...rest }: InputProps) {
  const cls = [styles['input'], className].filter(Boolean).join(' ');
  return <input className={cls} {...rest} />;
}
