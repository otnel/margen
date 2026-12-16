import React from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { spacing } from '@/design/tokens';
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
  /** Pinta el diálogo dentro de la superficie modal activa en lugar de un Modal nativo. */
  embedded?: boolean;
  /** Registra esta superficie como anfitriona de otros diálogos (falso para el diálogo raíz). */
  hostsDialogs?: boolean;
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
  embedded = false,
  hostsDialogs = true,
}: ConfirmDialogProps) {
  const theme = useTheme();
  const c = theme.colors;
  const { width } = useWindowDimensions();
  const stacked = width < 360;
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
      accessibilityLabel={title}
      embedded={embedded}
      hostsDialogs={hostsDialogs}
    >
      <Text
        accessibilityRole="header"
        style={[theme.typography.sheetTitle, { color: c.text }]}
      >
        {title}
      </Text>
      {message ? (
        <Text style={[theme.typography.noteBody, { color: c.muted }]}>{message}</Text>
      ) : null}
      {error ? (
        <Text
          accessibilityLiveRegion="polite"
          style={[theme.typography.metadata, { color: c.danger }]}
        >
          {error}
        </Text>
      ) : null}
      <View style={[styles.actions, stacked ? styles.actionsStacked : null]}>
        {showCancel ? (
          <Button
            label={cancelLabel}
            variant="secondary"
            onPress={onCancel}
            disabled={busy}
            style={stacked ? undefined : styles.actionButton}
            testID={testID ? `${testID}-cancel` : undefined}
          />
        ) : null}
        <Button
          label={confirmLabel}
          variant={destructive ? 'danger' : 'primary'}
          onPress={onConfirm}
          loading={busy}
          style={stacked ? undefined : styles.actionButton}
          testID={testID ? `${testID}-confirm` : undefined}
        />
      </View>
    </ModalSurface>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.xl,
    paddingBottom: spacing.xl,
    gap: spacing.md,
  },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs },
  actionsStacked: { flexDirection: 'column' },
  actionButton: { flex: 1 },
});
