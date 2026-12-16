import React, { useEffect } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import type { EdgeInsets } from 'react-native-safe-area-context';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import type { Theme } from '@/design/theme';
import { iconSizes, layout, motion, radius, spacing, touchTarget, touchTargetAndroid } from '@/design/tokens';
import { BusyOverlay } from '@/components/BusyOverlay';
import { Button, IconButton } from '@/components/buttons';
import { FloatingPanel } from '@/components/FloatingPanel';
import { Icon } from '@/components/Icon';
import { focusRingStyle, useFocusRing } from '@/components/interaction';
import { deriveSummary, truncate } from '@/domain/text';
import type { NoteWithPlacement } from '@/domain/types';
import { useAnnounceChange } from '@/hooks/useAnnounce';
import { LENS_META, type LensId } from '@/features/lenses/lensPresentation';
import { MOVE_STEP } from './constants';
import type { CanvasScene } from './useCanvasScene';

const EMPTY_TITLE = 'Toca para escribir';
const EMPTY_HINT = 'Mantén pulsada una nota para conectar · pellizca para acercar';
const CONNECT_HINT = 'Toca otra nota o arrastra el punto azul para conectar';
const minimumTarget = Platform.OS === 'android' ? touchTargetAndroid : touchTarget;
/** Barra superior (control de 48 + paddings 4/4) más un respiro de 4. */
const LENS_HINT_TOP_OFFSET = 60;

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
  /** Acción opcional para pasar a la siguiente sugerencia sin decidir; sin callback no se muestra «Siguiente». */
  onSuggestionNext?: () => void;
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
  /** Lente de pensamiento activa; con «explorar» no se muestra pista adicional. */
  lens?: LensId;
  /** Pista de la lente activa; sin un texto no se muestra el chip. */
  lensHint?: string | null;
  /** Salir de la lente activa y volver a «Explorar»; sin callback no se muestra «Salir». */
  onExitLens?: () => void;
  /** Anunciar la pista del chip; desactivarlo si el lienzo ya anuncia el resumen de la lente. */
  announceLensHint?: boolean;
}

/** Capas superpuestas del lienzo: estados vacío/carga/error, sugerencias, mover, selección y trabajo en curso. */
export function CanvasOverlaysHost({
  theme, insets, loading, loadError, notesCount, busyLabel,
  selectionMode, selectedIds, movingNoteId, movingNote, connectMode,
  suggestionView, suggestBusy,
  onRetry, onCreateNoteCentered, onDismissSuggestion, onSuggestionDecision, onSuggestionNext,
  onMoveBy, onFinishMoving, onCancelConnect, onStartMoving, onConnectSelected,
  onExportSelected, onExitSelection, onSelectAll, onDeselectAll,
  lens, lensHint, onExitLens, announceLensHint = true,
}: CanvasOverlaysHostProps) {
  const c = theme.colors;
  const { focused, onFocus, onBlur } = useFocusRing();
  const { focused: lensExitFocused, onFocus: onLensExitFocus, onBlur: onLensExitBlur } = useFocusRing();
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

  const showEmpty = !loading && !loadError && notesCount === 0;
  const reduceMotion = useReducedMotion();
  const hintOpacity = useSharedValue(reduceMotion ? 1 : 0);
  useEffect(() => {
    if (!showEmpty) {
      hintOpacity.value = 0;
      return;
    }
    hintOpacity.value = reduceMotion
      ? 1
      : withTiming(1, { duration: motion.transition, easing: Easing.out(Easing.quad) });
  }, [showEmpty, reduceMotion, hintOpacity]);
  const hintAnimatedStyle = useAnimatedStyle(() => ({ opacity: hintOpacity.value }));

  const suggestionVisible = !!suggestionView && !selectionMode && !movingNoteId && !loading;
  const suggestionMessage = suggestionView && suggestionVisible
    ? `Sugerencia local: ${suggestionView.targetTitle}. ${suggestionView.total} ${suggestionView.total === 1 ? 'conexión' : 'conexiones'}`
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
  useAnnounceChange(connectMode ? CONNECT_HINT : null);
  // `busyLabel` lo anuncia BusyOverlay al cambiar; no duplicar el anuncio aquí.

  const selectionCountLabel = selectedIds.size === 0
    ? 'Toca notas para seleccionarlas'
    : `${selectedIds.size} ${selectedIds.size === 1 ? 'seleccionada' : 'seleccionadas'}`;

  const activeLensMeta = lens && lens !== 'explorar' ? LENS_META[lens] : null;
  const activeLensHint = lensHint?.trim() ?? '';
  const showLensHint = !!activeLensMeta && activeLensHint.length > 0 && !loading && !loadError;
  const lensHintMessage = showLensHint && activeLensMeta
    ? `Lente ${activeLensMeta.label}. ${activeLensHint}${/[.!?]$/.test(activeLensHint) ? '' : '.'}`
    : null;
  useAnnounceChange(announceLensHint ? lensHintMessage : null);

  return (
    <>
      {showEmpty ? (
        <Animated.View
          pointerEvents="box-none"
          style={[
            styles.hintWrap,
            {
              paddingLeft: Math.max(insets.left, spacing.xl),
              paddingRight: Math.max(insets.right, spacing.xl),
            },
            hintAnimatedStyle,
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${EMPTY_TITLE}. Crear nueva nota`}
            accessibilityHint={EMPTY_HINT}
            onPress={onCreateNoteCentered}
            onFocus={onFocus}
            onBlur={onBlur}
            style={({ pressed }) => [
              styles.hintButton,
              { backgroundColor: pressed ? c.subtle : 'transparent' },
              focusRingStyle(c.accent, focused, 2),
            ]}
          >
            <Text style={[styles.hintTitle, { color: c.text }]}>{EMPTY_TITLE}</Text>
            <Text style={[theme.typography.metadata, styles.hintSecondary, { color: c.muted }]}>
              {EMPTY_HINT}
            </Text>
          </Pressable>
        </Animated.View>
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

      {showLensHint && activeLensMeta ? (
        <FloatingPanel
          position="top"
          insetsTop={insets.top}
          topOffset={LENS_HINT_TOP_OFFSET}
          insetsLeft={Math.max(insets.left, spacing.lg)}
          insetsRight={Math.max(insets.right, spacing.lg)}
          maxWidth={480}
          padding={0}
          panelStyle={styles.lensHintPanel}
          accessibilityLiveRegion="polite"
          testID="lens-hint-chip"
        >
          <View style={styles.lensHintRow}>
            <Icon name={activeLensMeta.icon} size={iconSizes.sm} color={c.accent} />
            <Text style={[theme.typography.metadata, { color: c.muted, flex: 1 }]} numberOfLines={2}>
              <Text style={{ color: c.accent, fontWeight: '600' }}>{activeLensMeta.label}</Text>
              <Text>{` · ${activeLensHint}`}</Text>
            </Text>
            {onExitLens ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Salir de la lente y mostrar todas las notas"
                onPress={onExitLens}
                onFocus={onLensExitFocus}
                onBlur={onLensExitBlur}
                android_ripple={{ color: c.subtle }}
                style={({ pressed }) => [
                  styles.lensHintAction,
                  { minHeight: minimumTarget, backgroundColor: pressed ? c.subtle : 'transparent' },
                  focusRingStyle(c.accent, lensExitFocused, -2),
                ]}
              >
                <Text style={[theme.typography.label, { color: c.accent }]}>Salir</Text>
              </Pressable>
            ) : null}
          </View>
        </FloatingPanel>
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
              <View style={styles.suggestionEyebrow}>
                <Icon name="sparkle" size={iconSizes.sm} color={c.accent} />
                <Text style={[theme.typography.caption, styles.eyebrowText, { color: c.accent }]} numberOfLines={1}>
                  Sugerencia local
                </Text>
                <Text style={[theme.typography.caption, { color: c.muted }]} numberOfLines={1}>
                  · {suggestionView.total === 1 ? '1 de 1' : `1 de ${suggestionView.total}`}
                </Text>
              </View>
              <IconButton
                icon="close"
                label="Ignorar sugerencias"
                variant="plain"
                onPress={onDismissSuggestion}
                iconSize={iconSizes.md}
                disabled={suggestBusy}
                testID="suggestion-dismiss"
              />
            </View>
            <View style={styles.suggestionBody}>
              <Text style={[theme.typography.searchTitle, { color: c.text }]} numberOfLines={2}>
                {suggestionView.targetTitle}
              </Text>
              {suggestionView.current.reason?.trim() ? (
                <Text style={[theme.typography.nodeExcerpt, { color: c.muted }]} numberOfLines={3}>
                  {suggestionView.current.reason}
                </Text>
              ) : null}
              <Text style={[theme.typography.caption, { color: c.muted }]}>
                Motor local por palabras clave · revisa antes de conectar
              </Text>
            </View>
            <View style={styles.suggestionActions}>
              <Button
                label="Descartar"
                variant="secondary"
                onPress={() => onSuggestionDecision(false)}
                disabled={suggestBusy}
                testID="suggestion-reject"
              />
              {suggestionView.total > 1 && onSuggestionNext ? (
                <Button
                  label="Siguiente"
                  variant="ghost"
                  onPress={onSuggestionNext}
                  disabled={suggestBusy}
                  testID="suggestion-next"
                />
              ) : null}
              <Button
                label="Conectar"
                icon="link"
                variant="primary"
                onPress={() => onSuggestionDecision(true)}
                disabled={suggestBusy}
                loading={suggestBusy}
                testID="suggestion-accept"
              />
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
            contentContainerStyle={styles.panelContent}
          >
            <View style={styles.padHead}>
              <View style={{ flex: 1 }}>
                <Text style={[theme.typography.label, { color: c.text }]}>Mover nota</Text>
                <Text
                  style={[theme.typography.metadata, { color: c.muted, marginTop: 2 }]}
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
        <FloatingPanel position="bottom" {...panelInsets} accessibilityLiveRegion="polite">
          <View style={styles.connectHintRow}>
            <Text style={[theme.typography.metadata, { color: c.text, flex: 1 }]}>{CONNECT_HINT}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Cancelar"
              onPress={onCancelConnect}
              onFocus={onFocus}
              onBlur={onBlur}
              android_ripple={{ color: c.subtle }}
              style={({ pressed }) => [
                styles.hintAction,
                { backgroundColor: pressed ? c.subtle : 'transparent' },
                focusRingStyle(c.accent, focused, -2),
              ]}
            >
              <Text style={[theme.typography.label, { color: c.accent }]}>Cancelar</Text>
            </Pressable>
          </View>
        </FloatingPanel>
      ) : null}

      {selectionMode && !movingNote && !connectMode ? (
        <FloatingPanel position="bottom" {...panelInsets}>
          <ScrollView
            bounces={false}
            keyboardShouldPersistTaps="handled"
            style={{ maxHeight: cardMaxHeight }}
            contentContainerStyle={styles.panelContent}
          >
            <View style={styles.selectionHead}>
              <Text
                style={selectedIds.size === 0
                  ? [theme.typography.metadata, { color: c.muted, flex: 1 }]
                  : [theme.typography.searchTitle, { color: c.text, flex: 1 }]}
                accessibilityLiveRegion="polite"
              >
                {selectionCountLabel}
              </Text>
              <Button label="Listo" variant="primary" onPress={onExitSelection} />
            </View>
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
            </View>
          </ScrollView>
        </FloatingPanel>
      ) : null}

      <BusyOverlay busyLabel={busyLabel} />
    </>
  );
}

const styles = StyleSheet.create({
  hintWrap: {
    position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center',
  },
  hintButton: {
    minHeight: touchTargetAndroid, maxWidth: 360, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm,
    alignItems: 'center', justifyContent: 'center', borderRadius: radius.lg,
  },
  hintTitle: { fontSize: 19, lineHeight: 27, fontWeight: '500', textAlign: 'center' },
  hintSecondary: { marginTop: spacing.xs, maxWidth: 340, textAlign: 'center' },
  centerOverlay: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  suggestionContent: { gap: spacing.md },
  suggestionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  suggestionEyebrow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, flexShrink: 1 },
  eyebrowText: { fontWeight: '600', letterSpacing: 0.2 },
  suggestionBody: { gap: spacing.xs },
  suggestionActions: {
    flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', gap: spacing.sm,
    marginTop: spacing.xs,
  },
  panelContent: { gap: spacing.md },
  padHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  dpadRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  connectHintRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  hintAction: {
    minHeight: minimumTarget, paddingHorizontal: spacing.md, borderRadius: radius.control,
    alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
  },
  selectionHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  selectionActions: {
    flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', gap: spacing.sm,
  },
  lensHintPanel: { borderRadius: radius.pill },
  lensHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: minimumTarget,
    paddingLeft: spacing.md,
    paddingRight: spacing.xs,
  },
  lensHintAction: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
});
