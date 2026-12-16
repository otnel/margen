import React from 'react';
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
import { rulerParams, type CompassGuide, type RulerGuide } from '@/domain/geometry';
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
  return (
    <View style={styles.field}>
      <Text style={[theme.typography.caption, { color: c.muted, marginBottom: 3 }]}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        accessibilityLabel={label}
        keyboardType={Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'default'}
        autoCapitalize="none"
        autoCorrect={false}
        selectTextOnFocus
        placeholder="0"
        placeholderTextColor={c.muted}
        style={[
          theme.typography.label,
          styles.fieldInput,
          { color: c.text, borderColor: c.controlBorder, backgroundColor: c.surface },
        ]}
      />
    </View>
  );
}

function PanelShell({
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
          borderTopColor: c.divider,
          backgroundColor: c.canvas,
          paddingLeft: Math.max(leftInset, 12),
          paddingRight: Math.max(rightInset, 12),
        },
      ]}
    >
      {children}
    </View>
  );
}

function PanelScroll({ children }: { children: React.ReactNode }) {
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
  return (
    <PanelShell leftInset={leftInset} rightInset={rightInset}>
      <View style={styles.panelTitleRow}>
        <View style={styles.panelSummary}>
          <Text accessibilityRole="header" style={[theme.typography.label, { color: c.text }]}>Regla</Text>
          <Text
            accessibilityLiveRegion="polite"
            style={[theme.typography.metadata, { color: c.muted, fontVariant: ['tabular-nums'] }]}
          >
            {fmt(params.length)} u · {fmt(params.angleDeg)}°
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
        <PanelScroll>
          <Text style={[theme.typography.caption, { color: c.muted, marginBottom: 8 }]}>
            Medidas en unidades del documento. Mueve el centro o los extremos para ajustar la guía.
          </Text>
          <View style={styles.fieldsRow}>
            <NumField label="X" value={form.x} onChange={(v) => onFieldChange('x', v)} theme={theme} />
            <NumField label="Y" value={form.y} onChange={(v) => onFieldChange('y', v)} theme={theme} />
            <NumField label="Longitud" value={form.length} onChange={(v) => onFieldChange('length', v)} theme={theme} />
            <NumField label="Ángulo (°)" value={form.angle} onChange={(v) => onFieldChange('angle', v)} theme={theme} />
          </View>
        </PanelScroll>
      ) : null}
      {error ? (
        <Text
          style={[theme.typography.caption, { color: c.danger }]}
          accessibilityLiveRegion="polite"
        >
          {error}
        </Text>
      ) : null}
    </PanelShell>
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
  return (
    <PanelShell leftInset={leftInset} rightInset={rightInset}>
      <View style={styles.panelTitleRow}>
        <View style={styles.panelSummary}>
          <Text accessibilityRole="header" style={[theme.typography.label, { color: c.text }]}>
            {guide.arc ? 'Arco' : 'Círculo'}
          </Text>
          <Text
            accessibilityLiveRegion="polite"
            style={[theme.typography.metadata, { color: c.muted, fontVariant: ['tabular-nums'] }]}
          >
            r {fmt(guide.r)} u{guide.arc ? ` · ${fmt(guide.sweepDeg)}°` : ''}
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
        <PanelScroll>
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
        </PanelScroll>
      ) : null}
      {error ? (
        <Text
          style={[theme.typography.caption, { color: c.danger }]}
          accessibilityLiveRegion="polite"
        >
          {error}
        </Text>
      ) : null}
    </PanelShell>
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
  return (
    <PanelShell leftInset={leftInset} rightInset={rightInset}>
      <View style={styles.panelTitleRow}>
        <View style={styles.panelSummary}>
          <Text accessibilityRole="header" style={[theme.typography.label, { color: c.text }]}>Medir</Text>
          <Text
            accessibilityLiveRegion="polite"
            style={[theme.typography.metadata, { color: c.muted, fontVariant: ['tabular-nums'] }]}
          >
            {hasSpan
              ? `${live!.label} · ${live!.angleLabel}`
              : pendingAnchor
                ? 'Toca el segundo punto o arrastra para medir.'
                : 'Arrastra entre dos puntos o toca un objeto para medir.'}
          </Text>
        </View>
        {live ? <Button label="Quitar medida" variant="ghost" onPress={onClear} /> : null}
      </View>
      <Text style={[theme.typography.caption, { color: c.muted }]}>
        {gridEnabled ? 'Ajuste a cuadrícula activo.' : 'Toca o arrastra los extremos; la medida es orientativa.'}
      </Text>
    </PanelShell>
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
  const canAddArc = measurement !== null;
  return (
    <PanelShell leftInset={leftInset} rightInset={rightInset}>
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
    </PanelShell>
  );
}

const styles = StyleSheet.create({
  panelWrap: { borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 4 },
  panelTitleRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 2 },
  panelSummary: { flex: 1, minWidth: 72, paddingVertical: 4 },
  scroll: { maxHeight: 230 },
  scrollContent: { paddingBottom: 4 },
  fieldsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  field: { minWidth: 88, flexGrow: 1, flexBasis: '28%' },
  fieldInput: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 16,
    lineHeight: 22,
  },
  panelActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8, marginTop: 10 },
});
