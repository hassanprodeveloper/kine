'use client';
import type {HTMLAttributes} from 'react';
import {
  Dialog as RACDialog,
  DialogTrigger as RACDialogTrigger,
  Heading,
  type DialogProps,
  type DialogTriggerProps
} from 'react-aria-components/Dialog';
import './Dialog.css';

export function Dialog(props: DialogProps) {
  return <RACDialog {...props} />;
}

export function DialogTrigger(props: DialogTriggerProps) {
  return <RACDialogTrigger {...props} />;
}

/** The scrolling part of a Dialog (DUX5): heading and footer stay fixed while this scrolls. */
export function DialogBody({className, ...props}: HTMLAttributes<HTMLDivElement>) {
  return <div {...props} className={['kit-DialogBody', className].filter(Boolean).join(' ')} />;
}

/** P0-4: the Dialog's actions, right-aligned and separated from the body. */
export function DialogFooter({className, ...props}: HTMLAttributes<HTMLDivElement>) {
  return <div {...props} className={['kit-DialogFooter', className].filter(Boolean).join(' ')} />;
}

export {Heading};
