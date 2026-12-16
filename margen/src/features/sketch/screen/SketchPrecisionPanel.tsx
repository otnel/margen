import React, { useEffect, useState } from 'react';
import {
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useTheme, type Theme } from '@/design/theme';
import { Button, IconButton } from '@/components/buttons';
import { focusRingStyle, useFocusRing } from '@/components/interaction';
import { layout, radius, spacing, touchTarget, touchTargetAndroid } from '@/design/tokens';
import { rulerParams, type CompassGuide, type RulerGuide } from '@/domain/geometry';
import { useAnnounceChange } from '@/hooks/useAnnounce';
import {
  measureAngle,
  measureBetween,
  type Measurement,
} from '../sketchTools';
import {
  fmt,
  type CompassForm,
  type ProtractorState,
  type RulerForm,
  type RulerPreview,
} from './sketchScreenTypes';

const minimumTarget = Platform.OS === 'android' ? touchTargetAndroid : touchTarget;

/** Retrasa lecturas que cambian con el arrastre para no encolar anuncios por frame. */
function useSettledText(value: string | null, delayMs = 450): string | null {
  const [settled, setSettled] = useState<string | null>(value);

  useEffect(() => {
    if (value === null) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- limpia la lectura pendiente al desaparecer
      setSettled(null);
      return;
    }
    const timer = setTimeout(() => setSettled(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);

  return settled;
}

export function NumField({
  label,
  value,
  onChange,
  theme,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  theme: Theme;
}) {
  const c = theme.colors;
  const { focused, onFocus, onBlur } = useFocusRing();
  return (
    <View style={styles.field}>
      <Text style={[theme.typography.caption, { color: c.muted, marginBottom: spacing.xs }]}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        accessibilityLabel={label}
        keyboardType={Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'decimal-pad'}
        autoCapitalize="none"
        autoCorrect={false}
        selectTextOnFocus
        placeholder="0"
        placeholderTextColor={c.muted}
        onFocus={onFocus}
        onBlur={onBlur}
        style={[
          theme.typography.inputBody,
          styles.fieldInput,
          {
            color: c.text,
            borderColor: focused ? c.accent : c.controlBorder,
            backgroundColor: c.surface,
            minHeight: minimumTarget,
          },
          focusRingStyle(c.accent, focused),
        ]}
      />
    </View>
  );
}

/** Superficie común de los paneles del boceto: tarjeta blanca con hairline y columna legible centrada. */
export function SketchPanelShell({
  children,
  leftInset,
  rightInset,
}: {
  children: React.ReactNode;
  leftInset: number;
  rightInset: number;
}) {
  const theme = useTheme();
  const c = theme.colors;
  return (
    <View
      style={[
        styles.panelWrap,
        {
          paddingLeft: Math.max(leftInset, spacing.md),
          paddingRight: Math.max(rightInset, spacing.md),
        },
      ]}
    >
      <View
        style={[
          styles.panelCard,
          {
            backgroundColor: c.surface,
            borderColor: c.noteHairline,
          },
        ]}
      >
        <View style={styles.panelColumn}>{children}</View>
      </View>
    </View>
  );
}

/** Desplazamiento compartido de los campos numéricos; mantiene el teclado al pulsar. */
export function SketchPanelScroll({ children }: { children: React.ReactNode }) {
  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.scrollContent}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      showsVerticalScrollIndicator={false}
    >
      {children}
    </ScrollView>
  );
}

interface RulerPanelProps {
  guide: RulerGuide;
  form: RulerForm;
  error: string | null;
  precisionOpen: boolean;
  leftInset: number;
  rightInset: number;
  onTogglePrecision: () => void;
  onAddSegment: () => void;
  onFieldChange: (key: keyof RulerForm, value: string) => void;
}

export function RulerPanel({
  guide,
  form,
  error,
  precisionOpen,
  leftInset,
  rightInset,
  onTogglePrecision,
  onAddSegment,
  onFieldChange,
}: RulerPanelProps) {
  const theme = useTheme();
  const c = theme.colors;
  const params = rulerParams(guide);
  const summary = `${fmt(params.length)} u · ${fmt(params.angleDeg)}°`;
  const readout = useSettledText(`Regla: longitud ${fmt(params.length)} unidades, ángulo ${fmt(params.angleDeg)} grados`);
  useAnnounceChange(readout);
  useAnnounceChange(error);
  return (
    <SketchPanelShell leftInset={leftInset} rightInset={rightInset}>
      <View style={styles.panelTitleRow}>
        <View style={styles.panelSummary}>
          <Text accessibilityRole="header" style={[theme.typography.label, { color: c.text }]}>Regla</Text>
          <Text
            accessibilityLiveRegion="polite"
            style={[theme.typography.metadata, { color: c.muted, fontVariant: ['tabular-nums'] }]}
          >
            {summary}
          </Text>
        </View>
        <Button label={precisionOpen ? 'Cerrar' : 'Valores'} variant="ghost" onPress={onTogglePrecision} />
        <IconButton
          icon="plus"
          label="Añadir segmento"
          color={c.accent}
          onPress={onAddSegment}
          disabled={!!error}
          testID="ruler-add"
        />
      </View>
      {precisionOpen ? (
        <SketchPanelScroll>
          <Text style={[theme.typography.caption, { color: c.muted, marginBottom: spacing.sm }]}>
            Medidas en unidades del documento. Mueve el centro o los extremos para ajustar la guía.
          </Text>
          <View style={styles.fieldsRow}>
            <NumField label="Posición X" value={form.x} onChange={(v) => onFieldChange('x', v)} theme={theme} />
            <NumField label="Posición Y" value={form.y} onChange={(v) => onFieldChange('y', v)} theme={theme} />
            <NumField label="Longitud" value={form.length} onChange={(v) => onFieldChange('length', v)} theme={theme} />
            <NumField label="Ángulo (°)" value={form.angle} onChange={(v) => onFieldChange('angle', v)} theme={theme} />
          </View>
        </SketchPanelScroll>
      ) : null}
      {error ? (
        <Text
          style={[theme.typography.caption, { color: c.danger }]}
          accessibilityLiveRegion="polite"
        >
          {error}
        </Text>
      ) : null}
    </SketchPanelShell>
  );
}

interface CompassPanelProps {
  guide: CompassGuide;
  form: CompassForm;
  error: string | null;
  precisionOpen: boolean;
  leftInset: number;
  rightInset: number;
  onTogglePrecision: () => void;
  onArcModeToggle: () => void;
  onConfirm: () => void;
  onFieldChange: (key: keyof CompassForm, value: string) => void;
  onReset: () => void;
}

export function CompassPanel({
  guide,
  form,
  error,
  precisionOpen,
  leftInset,
  rightInset,
  onTogglePrecision,
  onArcModeToggle,
  onConfirm,
  onFieldChange,
  onReset,
}: CompassPanelProps) {
  const theme = useTheme();
  const c = theme.colors;
  const summary = `r ${fmt(guide.r)} u${guide.arc ? ` · ${fmt(guide.sweepDeg)}°` : ''}`;
  const readout = useSettledText(
    `${guide.arc ? 'Arco' : 'Círculo'}: radio ${fmt(guide.r)} unidades${
      guide.arc ? `, apertura ${fmt(guide.sweepDeg)} grados` : ''
    }`,
  );
  useAnnounceChange(readout);
  useAnnounceChange(error);
  return (
    <SketchPanelShell leftInset={leftInset} rightInset={rightInset}>
      <View style={styles.panelTitleRow}>
        <View style={styles.panelSummary}>
          <Text accessibilityRole="header" style={[theme.typography.label, { color: c.text }]}>
            {guide.arc ? 'Arco' : 'Círculo'}
          </Text>
          <Text
            accessibilityLiveRegion="polite"
            style={[theme.typography.metadata, { color: c.muted, fontVariant: ['tabular-nums'] }]}
          >
            {summary}
          </Text>
        </View>
        <Button label={guide.arc ? 'Círculo' : 'Arco'} variant="ghost" onPress={onArcModeToggle} />
        <Button label={precisionOpen ? 'Cerrar' : 'Valores'} variant="ghost" onPress={onTogglePrecision} />
        <IconButton
          icon="check"
          label={guide.arc ? 'Añadir arco' : 'Añadir círculo'}
          color={c.accent}
          onPress={onConfirm}
          disabled={!!error}
          testID="compass-confirm"
        />
      </View>
      {precisionOpen ? (
        <SketchPanelScroll>
          <View style={styles.fieldsRow}>
            <NumField label="Centro X" value={form.x} onChange={(v) => onFieldChange('x', v)} theme={theme} />
            <NumField label="Centro Y" value={form.y} onChange={(v) => onFieldChange('y', v)} theme={theme} />
            <NumField label="Radio" value={form.r} onChange={(v) => onFieldChange('r', v)} theme={theme} />
            {guide.arc ? (
              <>
                <NumField label="Ángulo inicial (°)" value={form.start} onChange={(v) => onFieldChange('start', v)} theme={theme} />
                <NumField label="Apertura (°)" value={form.sweep} onChange={(v) => onFieldChange('sweep', v)} theme={theme} />
              </>
            ) : null}
          </View>
          <View style={styles.panelActions}>
            <Button label="Restablecer guía" variant="ghost" onPress={onReset} />
          </View>
        </SketchPanelScroll>
      ) : null}
      {error ? (
        <Text
          style={[theme.typography.caption, { color: c.danger }]}
          accessibilityLiveRegion="polite"
        >
          {error}
        </Text>
      ) : null}
    </SketchPanelShell>
  );
}

interface MeasurePanelProps {
  measurement: Measurement | null;
  preview: RulerPreview | null;
  gridEnabled: boolean;
  leftInset: number;
  rightInset: number;
  onClear: () => void;
}

export function MeasurePanel({
  measurement,
  preview,
  gridEnabled,
  leftInset,
  rightInset,
  onClear,
}: MeasurePanelProps) {
  const theme = useTheme();
  const c = theme.colors;
  const live = preview ? measureBetween(preview.start, preview.end) : measurement;
  const liveSpan = live ? live.distance : 0;
  const hasSpan = liveSpan > 0.5;
  const pendingAnchor = !measurement && preview !== null && !hasSpan;
  const statusText = hasSpan
    ? `${live!.label} · ${live!.angleLabel}`
    : pendingAnchor
      ? 'Toca el segundo punto o arrastra para medir.'
      : 'Arrastra entre dos puntos o toca un objeto para medir.';
  const readout = useSettledText(hasSpan && live ? `Medida: ${live.label}, ${live.angleLabel}` : statusText);
  useAnnounceChange(readout);
  return (
    <SketchPanelShell leftInset={leftInset} rightInset={rightInset}>
      <View style={styles.panelTitleRow}>
        <View style={styles.panelSummary}>
          <Text accessibilityRole="header" style={[theme.typography.label, { color: c.text }]}>Medir</Text>
          <Text
            accessibilityLiveRegion="polite"
            style={[theme.typography.metadata, { color: c.muted, fontVariant: ['tabular-nums'] }]}
          >
            {statusText}
          </Text>
        </View>
        {live ? <Button label="Quitar medida" variant="ghost" onPress={onClear} /> : null}
      </View>
      <Text style={[theme.typography.caption, { color: c.muted }]}>
        {gridEnabled ? 'Ajuste a cuadrícula activo.' : 'Toca o arrastra los extremos; la medida es orientativa.'}
      </Text>
    </SketchPanelShell>
  );
}

interface ProtractorPanelProps {
  protractor: ProtractorState;
  gridEnabled: boolean;
  error: string | null;
  leftInset: number;
  rightInset: number;
  onReset: () => void;
  onAddArc: () => void;
}

export function ProtractorPanel({
  protractor,
  gridEnabled,
  error,
  leftInset,
  rightInset,
  onReset,
  onAddArc,
}: ProtractorPanelProps) {
  const theme = useTheme();
  const c = theme.colors;
  const { points, measurement } = protractor;
  const live = measurement
    ?? (points.length >= 3 ? measureAngle(points[0], points[1], points[2]) : null);
  let summary: string;
  if (live) summary = `Ángulo ${live.label}`;
  else if (points.length === 0) summary = 'Toca el vértice del ángulo.';
  else if (points.length === 1) summary = 'Toca o arrastra el primer rayo.';
  else if (points.length === 2) summary = 'Toca o arrastra el segundo rayo.';
  else summary = 'Suelta para medir el ángulo.';
  const readout = useSettledText(summary);
  useAnnounceChange(readout);
  useAnnounceChange(error);
  const canAddArc = measurement !== null;
  return (
    <SketchPanelShell leftInset={leftInset} rightInset={rightInset}>
      <View style={styles.panelTitleRow}>
        <View style={styles.panelSummary}>
          <Text accessibilityRole="header" style={[theme.typography.label, { color: c.text }]}>Transportador</Text>
          <Text
            accessibilityLiveRegion="polite"
            style={[theme.typography.metadata, { color: c.muted, fontVariant: ['tabular-nums'] }]}
          >
            {summary}
          </Text>
        </View>
        {canAddArc ? (
          <Button
            label="Añadir arco"
            variant="ghost"
            onPress={onAddArc}
            disabled={!!error}
            testID="protractor-add-arc"
          />
        ) : null}
        {points.length > 0 || measurement ? (
          <Button label="Nueva medición" variant="ghost" onPress={onReset} />
        ) : null}
      </View>
      <Text style={[theme.typography.caption, { color: c.muted }]}>
        {gridEnabled
          ? 'Ajuste a cuadrícula activo. Toca o arrastra para colocar cada punto.'
          : 'Toca o arrastra para colocar el vértice y los dos rayos.'}
      </Text>
      {error ? (
        <Text style={[theme.typography.caption, { color: c.danger }]} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </SketchPanelShell>
  );
}

const styles = StyleSheet.create({
  panelWrap: { paddingVertical: spacing.xs },
  panelCard: {
    width: '100%',
    maxWidth: layout.maxReadingColumn,
    alignSelf: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.note,
    padding: spacing.lg,
  },
  panelColumn: { width: '100%' },
  panelTitleRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 2 },
  panelSummary: { flex: 1, minWidth: 72, paddingVertical: spacing.xs },
  scroll: { maxHeight: 230 },
  scrollContent: { paddingBottom: spacing.xs },
  fieldsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  field: { minWidth: 88, flexGrow: 1, flexBasis: '28%' },
  fieldInput: {
    borderWidth: 1,
    borderRadius: radius.control,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  panelActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: spacing.sm, marginTop: spacing.md },
});
