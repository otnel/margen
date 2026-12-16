import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/design/theme';
import { Button } from './buttons';
import { ModalSurface } from './ModalSurface';

export interface ConfirmDialogProps {
  visible: boolean;
  title: string;
  message?: string;
  confirmLabel: string;
  /** `null` oculta el botón secundario (modo aviso). Por defecto: "Cancelar". */
  cancelLabel?: string | null;
  destructive?: boolean;
  busy?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
  onHidden?: () => void;
  testID?: string;
}

/** Diálogo de confirmación/aviso controlado, con estado de carga y error en línea. */
export function ConfirmDialog({
  visible,
  title,
  message,
  confirmLabel,
  cancelLabel = 'Cancelar',
  destructive,
  busy,
  error,
  onConfirm,
  onCancel,
  onHidden,
  testID,
}: ConfirmDialogProps) {
  const theme = useTheme();
  const c = theme.colors;
  const showCancel = cancelLabel !== null;
  return (
    <ModalSurface
      variant="dialog"
      visible={visible}
      onClose={onCancel}
      dismissible={!busy}
      testID={testID}
      contentStyle={styles.content}
      onHidden={onHidden}
    >
      <Text
        accessibilityRole="header"
        style={[theme.typography.sheetTitle, { color: c.text }]}
      >
        {title}
      </Text>
      {message ? (
        <Text style={[theme.typography.noteBody, { color: c.muted, fontSize: 15, lineHeight: 22 }]}>
          {message}
        </Text>
      ) : null}
      {error ? (
        <Text
          accessibilityLiveRegion="polite"
          style={[theme.typography.metadata, { color: c.danger }]}
        >
          {error}
        </Text>
      ) : null}
      <View style={styles.actions}>
        {showCancel ? (
          <Button
            label={cancelLabel}
            variant="secondary"
            onPress={onCancel}
            disabled={busy}
            style={styles.actionButton}
            testID={testID ? `${testID}-cancel` : undefined}
          />
        ) : null}
        <Button
          label={confirmLabel}
          variant={destructive ? 'danger' : 'primary'}
          onPress={onConfirm}
          loading={busy}
          style={styles.actionButton}
          testID={testID ? `${testID}-confirm` : undefined}
        />
      </View>
    </ModalSurface>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 24, paddingTop: 24, paddingBottom: 20, gap: 10 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 14 },
  actionButton: { flex: 1 },
});
