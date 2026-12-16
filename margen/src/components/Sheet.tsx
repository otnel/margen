import React from 'react';
import { ModalHeader } from './ModalHeader';
import { ModalSurface } from './ModalSurface';

interface SheetProps {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  scroll?: boolean;
  testID?: string;
  /** Permite cerrar por fondo, Escape y arrastre. Falso mientras hay una operación en curso. */
  dismissible?: boolean;
  /** Se llama cuando termina la transición de salida y la hoja queda oculta. */
  onHidden?: () => void;
}

/** Hoja inferior accesible: superficie propia con gesto de arrastre, sin menús nativos. */
export function Sheet({
  visible,
  title,
  onClose,
  children,
  footer,
  scroll = true,
  testID,
  dismissible = true,
  onHidden,
}: SheetProps) {
  return (
    <ModalSurface
      variant="sheet"
      visible={visible}
      onClose={onClose}
      scroll={scroll}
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
