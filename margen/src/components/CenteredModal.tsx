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
  /** Se llama cuando termina la transición de salida y el diálogo queda oculto. */
  onHidden?: () => void;
}

/** Diálogo modal centrado y accesible para opciones y formularios breves. */
export function CenteredModal({ visible, title, onClose, children, footer, testID, onHidden }: CenteredModalProps) {
  return (
    <ModalSurface
      variant="dialog"
      visible={visible}
      onClose={onClose}
      footer={footer}
      testID={testID}
      onHidden={onHidden}
      accessibilityLabel={title}
      header={<ModalHeader title={title} onClose={onClose} />}
    >
      {children}
    </ModalSurface>
  );
}
