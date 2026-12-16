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
  /** Permite cerrar por fondo y Escape. Falso mientras hay una operación en curso. */
  dismissible?: boolean;
  /** Se llama cuando termina la transición de salida y el diálogo queda oculto. */
  onHidden?: () => void;
}

/** Diálogo modal centrado y accesible para opciones y formularios breves. */
export function CenteredModal({
  visible,
  title,
  onClose,
  children,
  footer,
  testID,
  dismissible = true,
  onHidden,
}: CenteredModalProps) {
  return (
    <ModalSurface
      variant="dialog"
      visible={visible}
      onClose={onClose}
      footer={footer}
      testID={testID}
      dismissible={dismissible}
      onHidden={onHidden}
      accessibilityLabel={title}
      header={<ModalHeader title={title} onClose={onClose} />}
    >
      {children}
    </ModalSurface>
  );
}
