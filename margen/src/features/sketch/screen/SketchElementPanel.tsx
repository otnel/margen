import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/design/theme';
import { Button } from '@/components/buttons';
import { elementLabel } from '@/domain/geometry';
import type { GeometryElement } from '@/domain/types';
import { NumField } from './SketchPrecisionPanel';
import type { ElementForm } from './sketchScreenTypes';

interface SketchElementPanelProps {
  selectedElement: GeometryElement | null;
  form: ElementForm | null;
  error: string | null;
  precisionOpen: boolean;
  leftInset: number;
  rightInset: number;
  onTogglePrecision: () => void;
  onFieldChange: (key: keyof ElementForm, value: string) => void;
  onApply: () => void;
  onDelete: () => void;
  onDuplicate: () => void;
}

export function SketchElementPanel({
  selectedElement,
  form,
  error,
  precisionOpen,
  leftInset,
  rightInset,
  onTogglePrecision,
  onFieldChange,
  onApply,
  onDelete,
  onDuplicate,
}: SketchElementPanelProps) {
  const theme = useTheme();
  const c = theme.colors;
  const hasSelection = !!selectedElement && !!form;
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
      <View style={styles.panelTitleRow}>
        <View style={styles.panelSummary}>
          <Text accessibilityRole="header" style={[theme.typography.label, { color: c.text }]}>
            {selectedElement ? elementLabel(selectedElement) : 'Seleccionar objeto'}
          </Text>
          {!selectedElement ? (
            <Text style={[theme.typography.caption, { color: c.muted }]}>
              Toca un segmento, círculo o arco. Arrastra para moverlo.
            </Text>
          ) : null}
        </View>
        {hasSelection ? (
          <Button label={precisionOpen ? 'Cerrar' : 'Valores'} variant="ghost" onPress={onTogglePrecision} />
        ) : null}
      </View>

      {hasSelection ? (
        <View style={styles.quickActions}>
          <Button
            label="Duplicar"
            icon="duplicate"
            variant="secondary"
            onPress={onDuplicate}
            testID="element-duplicate"
          />
          <Button
            label="Eliminar"
            icon="trash"
            variant="danger"
            onPress={onDelete}
            testID="element-delete"
          />
        </View>
      ) : null}

      {error && !precisionOpen ? (
        <Text style={[theme.typography.caption, { color: c.danger }]} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}

      {hasSelection && precisionOpen && form ? (
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.fieldsRow}>
            {form.kind === 'segment' ? (
              <>
                <NumField label="X1" value={form.x1 ?? ''} onChange={(v) => onFieldChange('x1', v)} theme={theme} />
                <NumField label="Y1" value={form.y1 ?? ''} onChange={(v) => onFieldChange('y1', v)} theme={theme} />
                <NumField label="X2" value={form.x2 ?? ''} onChange={(v) => onFieldChange('x2', v)} theme={theme} />
                <NumField label="Y2" value={form.y2 ?? ''} onChange={(v) => onFieldChange('y2', v)} theme={theme} />
              </>
            ) : (
              <>
                <NumField label="Centro X" value={form.cx ?? ''} onChange={(v) => onFieldChange('cx', v)} theme={theme} />
                <NumField label="Centro Y" value={form.cy ?? ''} onChange={(v) => onFieldChange('cy', v)} theme={theme} />
                <NumField label="Radio" value={form.r ?? ''} onChange={(v) => onFieldChange('r', v)} theme={theme} />
                {form.kind === 'arc' ? (
                  <>
                    <NumField label="Ángulo inicial (°)" value={form.start ?? ''} onChange={(v) => onFieldChange('start', v)} theme={theme} />
                    <NumField label="Apertura (°)" value={form.sweep ?? ''} onChange={(v) => onFieldChange('sweep', v)} theme={theme} />
                  </>
                ) : null}
              </>
            )}
          </View>
          {error ? (
            <Text style={[theme.typography.caption, { color: c.danger, marginTop: 6 }]} accessibilityLiveRegion="polite">
              {error}
            </Text>
          ) : null}
          <View style={styles.panelActions}>
            <Button
              label="Aplicar cambios"
              icon="check"
              variant="primary"
              onPress={onApply}
              disabled={!!error}
              testID="element-apply"
            />
          </View>
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panelWrap: { borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 4 },
  panelTitleRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 2 },
  panelSummary: { flex: 1, minWidth: 72, paddingVertical: 4 },
  quickActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 4 },
  scroll: { maxHeight: 250 },
  scrollContent: { paddingBottom: 4 },
  fieldsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  panelActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8, marginTop: 10 },
});
