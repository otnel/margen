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
}

/** Hoja inferior accesible: superficie propia con gesto de arrastre, sin menús nativos. */
export function Sheet({ visible, title, onClose, children, footer, scroll = true, testID }: SheetProps) {
  return (
    <ModalSurface
      variant="sheet"
      visible={visible}
      onClose={onClose}
      scroll={scroll}
      footer={footer}
      testID={testID}
      header={<ModalHeader title={title} onClose={onClose} />}
    >
      {children}
    </ModalSurface>
  );
}
