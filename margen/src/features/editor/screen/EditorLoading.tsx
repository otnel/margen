import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/buttons';
import { useTheme } from '@/design/theme';

export interface EditorLoadingProps {
  loadError: string | null;
  onBack: () => void;
}

/** Estado inicial del editor: carga o error recuperable sin tocar el contenido. */
export function EditorLoading({ loadError, onBack }: EditorLoadingProps) {
  const theme = useTheme();
  const c = theme.colors;
  return (
    <View style={[styles.center, { backgroundColor: c.canvas }]}>
      {loadError ? (
        <>
          <Text style={[theme.typography.noteHeading, { color: c.text, fontSize: 20, textAlign: 'center', marginBottom: 8 }]}>
            No se pudo abrir la nota
          </Text>
          <Text style={[theme.typography.noteBody, { color: c.muted, textAlign: 'center', marginBottom: 16 }]}>
            {loadError}
          </Text>
          <Button label="Volver al lienzo" variant="primary" onPress={onBack} />
        </>
      ) : (
        <ActivityIndicator color={c.muted} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
});
