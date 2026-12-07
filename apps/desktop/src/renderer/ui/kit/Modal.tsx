'use client';
import {Modal as RACModal, type ModalOverlayProps} from 'react-aria-components/Modal';
import './Modal.css';

export interface ModalProps extends ModalOverlayProps {
  /** DUX2: a modal holding unsaved input ignores backdrop clicks; Escape and Cancel still close it. */
  isDirty?: boolean;
}

export function Modal({isDirty = false, isDismissable, ...props}: ModalProps) {
  return <RACModal {...props} isDismissable={isDismissable ?? !isDirty} />;
}
