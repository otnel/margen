import React from 'react';
import { Text } from 'react-native';
import { useTheme } from '@/design/theme';
import { IconButton } from './buttons';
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
  const theme = useTheme();
  const c = theme.colors;
  return (
    <ModalSurface
      variant="sheet"
      visible={visible}
      onClose={onClose}
      scroll={scroll}
      footer={footer}
      testID={testID}
      header={
        <>
          <Text
            style={[theme.typography.sheetTitle, { color: c.text, flex: 1 }]}
            accessibilityRole="header"
          >
            {title}
          </Text>
          <IconButton icon="close" label="Cerrar" onPress={onClose} size={44} />
        </>
      }
    >
      {children}
    </ModalSurface>
  );
}
