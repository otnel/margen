import React from 'react';
import { Text } from 'react-native';
import { useTheme } from '@/design/theme';
import { IconButton } from './buttons';

export interface ModalHeaderProps {
  title: string;
  onClose: () => void;
  closeLabel?: string;
}

/** Cabecera compartida por hojas y diálogos: título editorial y cierre alineado. */
export function ModalHeader({ title, onClose, closeLabel = 'Cerrar' }: ModalHeaderProps) {
  const theme = useTheme();
  const c = theme.colors;
  return (
    <>
      <Text
        style={[theme.typography.sheetTitle, { color: c.text, flex: 1 }]}
        accessibilityRole="header"
      >
        {title}
      </Text>
      <IconButton
        icon="close"
        label={closeLabel}
        onPress={onClose}
        size={theme.touchTarget}
        iconSize={theme.iconSizes.xl}
      />
    </>
  );
}
