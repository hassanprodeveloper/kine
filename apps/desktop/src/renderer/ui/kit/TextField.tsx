'use client';
import {
  Input,
  TextField as AriaTextField,
  TextArea as AriaTextArea,
  type TextFieldProps as AriaTextFieldProps,
  type ValidationResult
} from 'react-aria-components/TextField';
import {Label, FieldError, Description} from './Form';
import './TextField.css';
import type React from 'react';

export interface TextFieldProps<T = HTMLInputElement> extends AriaTextFieldProps {
  label?: string;
  description?: string;
  errorMessage?: string | ((validation: ValidationResult) => string);
  placeholder?: string;
  inputRef?: React.Ref<T>;
}

export function TextField({
  label,
  description,
  errorMessage,
  placeholder,
  inputRef,
  ...props
}: TextFieldProps) {
  return (
    <AriaTextField {...props}>
      {label && <Label>{label}</Label>}
      <Input ref={inputRef} className="react-aria-Input inset" placeholder={placeholder} />
      {description && <Description>{description}</Description>}
      <FieldError>{errorMessage}</FieldError>
    </AriaTextField>
  );
}

export function TextArea({
  label,
  description,
  errorMessage,
  placeholder,
  inputRef,
  ...props
}: TextFieldProps<HTMLTextAreaElement>) {
  return (
    <AriaTextField {...props}>
      <Label>{label}</Label>
      <AriaTextArea
        ref={inputRef}
        className="react-aria-TextArea inset"
        placeholder={placeholder}
      />
      {description && <Description>{description}</Description>}
      <FieldError>{errorMessage}</FieldError>
    </AriaTextField>
  );
}

/** Bare fields (A-U1-T07-1): the primitives with the kit classes, forwarding native props and events (`onChange(e)`, `id`, `data-*`). */
export function FieldInput({className, ...props}: React.ComponentProps<typeof Input>) {
  return <Input {...props} className={['react-aria-Input inset', className].filter(Boolean).join(' ')} />;
}

export function FieldTextArea({className, ...props}: React.ComponentProps<typeof AriaTextArea>) {
  return <AriaTextArea {...props} className={['react-aria-TextArea inset', className].filter(Boolean).join(' ')} />;
}
