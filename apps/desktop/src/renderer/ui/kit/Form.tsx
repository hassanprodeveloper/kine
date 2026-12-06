'use client';
import {Form as RACForm, type FormProps} from 'react-aria-components/Form';
import {type LabelProps, Label as RACLabel} from 'react-aria-components/Label';
import {type FieldErrorProps, FieldError as RACFieldError} from 'react-aria-components/FieldError';
import {type ButtonProps, Button} from 'react-aria-components/Button';
import {type TextProps} from 'react-aria-components/Text';
import {Text as RACText} from 'react-aria-components/Text';
import './Form.css';
import {Text} from './Content';

export function Form(props: FormProps) {
  return <RACForm {...props} />;
}

export function Label(props: LabelProps) {
  return <RACLabel {...props} />;
}

export function FieldError(props: FieldErrorProps) {
  return <RACFieldError {...props} />;
}

export function Description(props: TextProps) {
  return <Text slot="description" className="field-description" {...props} />;
}

export type FormMessageProps = TextProps & {tone?: 'error' | 'help'};

/** Standalone message under a form (A-U10-3); a field-bound error uses FieldError. */
export function FormMessage({tone = 'error', role, className, ...rest}: FormMessageProps) {
  return (
    <RACText
      {...rest}
      role={role ?? (tone === 'error' ? 'alert' : undefined)}
      data-tone={tone}
      className={['react-aria-FormMessage', className].filter(Boolean).join(' ')}
    />
  );
}

export function FieldButton(props: ButtonProps) {
  return <Button {...props} className="field-Button" />;
}
