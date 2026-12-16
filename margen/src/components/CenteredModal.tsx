import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { useTheme } from '@/design/theme';
import { IconButton } from './buttons';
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
  const theme = useTheme();
  const c = theme.colors;
  return (
    <ModalSurface
      variant="dialog"
      visible={visible}
      onClose={onClose}
      footer={footer}
      testID={testID}
      contentStyle={styles.content}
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

const styles = StyleSheet.create({
  content: { paddingTop: 14, paddingBottom: 18 },
});
