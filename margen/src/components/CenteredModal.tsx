import React from 'react';
import { ModalHeader } from './ModalHeader';
import { ModalSurface } from './ModalSurface';

interface CenteredModalProps {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  testID?: string;
}

/** Diálogo modal centrado y accesible para opciones y formularios breves. */
export function CenteredModal({ visible, title, onClose, children, footer, testID }: CenteredModalProps) {
  return (
    <ModalSurface
      variant="dialog"
      visible={visible}
      onClose={onClose}
      footer={footer}
      testID={testID}
      header={<ModalHeader title={title} onClose={onClose} />}
    >
      {children}
    </ModalSurface>
  );
}
