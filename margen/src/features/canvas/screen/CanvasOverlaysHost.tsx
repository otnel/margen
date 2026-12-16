import React from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import type { EdgeInsets } from 'react-native-safe-area-context';
import type { Theme } from '@/design/theme';
import { iconSizes, layout, radius, spacing, touchTargetAndroid } from '@/design/tokens';
import { BusyOverlay } from '@/components/BusyOverlay';
import { Button, IconButton } from '@/components/buttons';
import { FloatingPanel } from '@/components/FloatingPanel';
import { Icon } from '@/components/Icon';
import { focusRingStyle, useFocusRing } from '@/components/interaction';
import { deriveSummary, truncate } from '@/domain/text';
import type { NoteWithPlacement } from '@/domain/types';
import { useAnnounceChange } from '@/hooks/useAnnounce';
import { HintChip } from '@/features/canvas/CanvasOverlays';
import { MOVE_STEP } from './constants';
import type { CanvasScene } from './useCanvasScene';

interface CanvasOverlaysHostProps {
  theme: Theme;
  insets: EdgeInsets;
  loading: boolean;
  loadError: string | null;
  notesCount: number;
  busyLabel: string | null;
  selectionMode: boolean;
  selectedIds: ReadonlySet<string>;
  movingNoteId: string | null;
  movingNote: NoteWithPlacement | null;
  connectMode: { sourceId: string } | null;
  suggestionView: CanvasScene['suggestionView'];
  suggestBusy: boolean;
  onRetry: () => void;
  onCreateNoteCentered: () => void;
  onDismissSuggestion: () => void;
  onSuggestionDecision: (accept: boolean) => void;
  onMoveBy: (dx: number, dy: number) => void;
  onFinishMoving: () => void;
  onCancelConnect: () => void;
  onStartMoving: (id: string) => void;
  onConnectSelected: () => void;
  onExportSelected: () => void;
  onExitSelection: () => void;
  /** Acción opcional para seleccionar todas las notas; sin callback el botón no se muestra. */
  onSelectAll?: () => void;
  /** Acción opcional para vaciar la selección; sin callback el botón no se muestra. */
  onDeselectAll?: () => void;
}

/** Capas superpuestas del lienzo: estados vacío/carga/error, sugerencias, mover, selección y trabajo en curso. */
export function CanvasOverlaysHost({
  theme, insets, loading, loadError, notesCount, busyLabel,
  selectionMode, selectedIds, movingNoteId, movingNote, connectMode,
  suggestionView, suggestBusy,
  onRetry, onCreateNoteCentered, onDismissSuggestion, onSuggestionDecision,
  onMoveBy, onFinishMoving, onCancelConnect, onStartMoving, onConnectSelected,
  onExportSelected, onExitSelection, onSelectAll, onDeselectAll,
}: CanvasOverlaysHostProps) {
  const c = theme.colors;
  const { focused, onFocus, onBlur } = useFocusRing();
  const { height: windowHeight } = useWindowDimensions();
  const cardMaxHeight = Math.max(140, windowHeight - insets.top - insets.bottom - 140);
  // FloatingPanel ya respeta las safe areas; aquí el llamador las recibe como prop,
  // así que se pasan explícitas con el mismo margen mínimo que usaban las tarjetas.
  const panelInsets = {
    insetsLeft: Math.max(insets.left, spacing.lg),
    insetsRight: Math.max(insets.right, spacing.lg),
    insetsBottom: Math.max(insets.bottom, spacing.md),
    bottomOffset: spacing.sm,
  };

  const suggestionVisible = !!suggestionView && !selectionMode && !movingNoteId && !loading;
  const suggestionMessage = suggestionView && suggestionVisible
    ? `Sugerencia de IA: ${suggestionView.targetTitle}. ${suggestionView.total} ${suggestionView.total === 1 ? 'conexión' : 'conexiones'}`
    : null;
  useAnnounceChange(suggestionMessage);

  const selectionVisible = selectionMode && !movingNote && !connectMode;
  const selectionMessage = selectionVisible
    ? selectedIds.size === 0
      ? 'Toca notas para seleccionarlas'
      : `${selectedIds.size} ${selectedIds.size === 1 ? 'seleccionada' : 'seleccionadas'}`
    : null;
  useAnnounceChange(selectionMessage);

  const movingNoteTitle = movingNote ? truncate(deriveSummary(movingNote.body).title, 34) : '';
  const movingPosition = movingNote
    ? `X ${Math.round(movingNote.placement.x)}, Y ${Math.round(movingNote.placement.y)}`
    : null;
  const moveMessage = movingNote && !selectionMode ? `${movingNoteTitle}. Posición ${movingPosition}` : null;
  useAnnounceChange(moveMessage);
  // `busyLabel` lo anuncia BusyOverlay al cambiar; no duplicar el anuncio aquí.

  return (
    <>
      {!loading && !loadError && notesCount === 0 ? (
        <View style={styles.hintWrap} pointerEvents="box-none">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Toca para escribir. Crear nueva nota"
            onPress={onCreateNoteCentered}
            onFocus={onFocus}
            onBlur={onBlur}
            style={({ pressed }) => [
              styles.hintButton,
              { backgroundColor: pressed ? c.subtle : 'transparent' },
              focusRingStyle(c.accent, focused, 2),
            ]}
          >
            <Text style={[theme.typography.canvasHint, { color: c.muted }]}>Toca para escribir</Text>
          </Pressable>
        </View>
      ) : null}

      {loading ? (
        <View
          style={styles.centerOverlay}
          pointerEvents="none"
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel="Cargando espacio"
          accessibilityLiveRegion="polite"
        >
          <ActivityIndicator color={c.muted} accessible={false} />
        </View>
      ) : null}

      {loadError ? (
        <View
          style={[
            styles.centerOverlay,
            {
              backgroundColor: c.canvas,
              paddingTop: insets.top + spacing.xl,
              paddingBottom: insets.bottom + spacing.xl,
              paddingLeft: Math.max(insets.left, spacing.xl),
              paddingRight: Math.max(insets.right, spacing.xl),
            },
          ]}
        >
          <ScrollView
            bounces={false}
            contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center' }}
            style={{ width: '100%', maxWidth: layout.sheetMaxWidth }}
          >
            <Text style={[theme.typography.sheetTitle, { color: c.text, textAlign: 'center', marginBottom: spacing.sm }]}>No se pudo abrir el espacio</Text>
            <Text style={[theme.typography.noteBody, { color: c.muted, textAlign: 'center', marginBottom: spacing.lg }]}>{loadError}</Text>
            <Button label="Reintentar" variant="primary" onPress={onRetry} />
          </ScrollView>
        </View>
      ) : null}

      {suggestionView && suggestionVisible ? (
        <FloatingPanel position="bottom" {...panelInsets} accessibilityLiveRegion="polite">
          <ScrollView
            bounces={false}
            keyboardShouldPersistTaps="handled"
            style={{ maxHeight: cardMaxHeight }}
            contentContainerStyle={styles.suggestionContent}
          >
            <View style={styles.suggestionHead}>
              <Icon name="sparkle" size={iconSizes.sm} color={c.accent} />
              <Text style={[theme.typography.caption, { color: c.accent, fontWeight: '700', flex: 1 }]}>
                Sugerencia de IA · {suggestionView.total === 1 ? '1 de 1' : `1 de ${suggestionView.total}`}
              </Text>
              <IconButton icon="close" label="Ignorar sugerencias" onPress={onDismissSuggestion} iconSize={iconSizes.md} disabled={suggestBusy} />
            </View>
            <Text style={[theme.typography.rowLabel, { color: c.text }]} numberOfLines={3}>{suggestionView.targetTitle}</Text>
            <Text style={[theme.typography.metadata, { color: c.muted }]}>{suggestionView.current.reason} Motor local por palabras clave; revisa antes de aceptar.</Text>
            <View style={styles.suggestionActions}>
              <Button label="Rechazar" onPress={() => onSuggestionDecision(false)} disabled={suggestBusy} style={{ flex: 1 }} />
              <Button label="Aceptar" icon="check" variant="primary" onPress={() => onSuggestionDecision(true)} disabled={suggestBusy} loading={suggestBusy} style={{ flex: 1 }} />
            </View>
          </ScrollView>
        </FloatingPanel>
      ) : null}

      {movingNote && !selectionMode ? (
        <FloatingPanel position="bottom" {...panelInsets}>
          <ScrollView
            bounces={false}
            keyboardShouldPersistTaps="handled"
            style={{ maxHeight: cardMaxHeight }}
            contentContainerStyle={styles.padContent}
          >
            <View style={styles.padHead}>
              <View style={{ flex: 1 }}>
                <Text style={[theme.typography.label, { color: c.text }]}>Mover nota</Text>
                <Text
                  style={[theme.typography.metadata, { color: c.muted }]}
                  numberOfLines={3}
                  accessibilityLiveRegion="polite"
                  accessibilityLabel={`${movingNoteTitle}. Posición ${movingPosition}`}
                  accessibilityValue={{ text: `Posición ${movingPosition}` }}
                >
                  {movingNoteTitle} · {movingPosition}
                </Text>
              </View>
              <Button label="Listo" variant="primary" onPress={onFinishMoving} />
            </View>
            <View style={styles.dpadRow}>
              <IconButton icon="arrow-left" label="Mover a la izquierda" variant="outlined" onPress={() => onMoveBy(-MOVE_STEP, 0)} />
              <IconButton icon="arrow-up" label="Mover hacia arriba" variant="outlined" onPress={() => onMoveBy(0, -MOVE_STEP)} />
              <IconButton icon="arrow-down" label="Mover hacia abajo" variant="outlined" onPress={() => onMoveBy(0, MOVE_STEP)} />
              <IconButton icon="arrow-right" label="Mover a la derecha" variant="outlined" onPress={() => onMoveBy(MOVE_STEP, 0)} />
            </View>
          </ScrollView>
        </FloatingPanel>
      ) : null}

      {connectMode ? (
        <HintChip
          label="Toca otra nota o arrastra el punto azul para conectar"
          actionLabel="Cancelar"
          bottomInset={insets.bottom}
          leftInset={insets.left}
          rightInset={insets.right}
          onAction={onCancelConnect}
        />
      ) : null}

      {selectionMode && !movingNote && !connectMode ? (
        <FloatingPanel position="bottom" {...panelInsets}>
          <ScrollView
            bounces={false}
            keyboardShouldPersistTaps="handled"
            style={{ maxHeight: cardMaxHeight }}
            contentContainerStyle={styles.padContent}
          >
            <Text style={[theme.typography.label, { color: c.text }]} accessibilityLiveRegion="polite">
              {selectedIds.size === 0 ? 'Toca notas para seleccionarlas' : `${selectedIds.size} ${selectedIds.size === 1 ? 'seleccionada' : 'seleccionadas'}`}
            </Text>
            <View style={styles.selectionActions}>
              {onSelectAll && notesCount > 0 && selectedIds.size < notesCount ? (
                <Button label="Seleccionar todo" variant="ghost" onPress={onSelectAll} testID="selection-select-all" />
              ) : null}
              {onDeselectAll && selectedIds.size > 0 ? (
                <Button label="Deseleccionar todo" variant="ghost" onPress={onDeselectAll} testID="selection-deselect-all" />
              ) : null}
              {selectedIds.size === 1 ? (
                <Button label="Mover" icon="move" onPress={() => onStartMoving([...selectedIds][0])} />
              ) : null}
              {selectedIds.size === 2 ? (
                <Button label="Conectar" icon="link" onPress={onConnectSelected} />
              ) : null}
              <Button
                label="Exportar"
                icon="share"
                disabled={selectedIds.size === 0}
                onPress={onExportSelected}
              />
              <Button label="Listo" variant="primary" onPress={onExitSelection} />
            </View>
          </ScrollView>
        </FloatingPanel>
      ) : null}

      <BusyOverlay busyLabel={busyLabel} />
    </>
  );
}

const styles = StyleSheet.create({
  hintWrap: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  hintButton: { minHeight: touchTargetAndroid, paddingHorizontal: spacing.lg, alignItems: 'center', justifyContent: 'center', borderRadius: radius.lg },
  centerOverlay: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  suggestionContent: { gap: spacing.sm },
  suggestionHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  suggestionActions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.xs },
  padContent: { gap: spacing.md },
  padHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  dpadRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  selectionActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: spacing.sm },
});
