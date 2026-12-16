import React from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/design/theme';
import { Button } from '@/components/buttons';
import { Icon } from '@/components/Icon';
import { focusRingStyle, useFocusRing, withAlpha } from '@/components/interaction';
import {
  controlPressedOpacity,
  iconSizes,
  radius,
  spacing,
  touchTarget,
  touchTargetAndroid,
} from '@/design/tokens';
import { elementLabel } from '@/domain/geometry';
import type { GeometryElement } from '@/domain/types';
import { useAnnounceChange } from '@/hooks/useAnnounce';
import { sketchElementName } from '../sketchPresentation';
import { NumField, SketchPanelScroll, SketchPanelShell } from './SketchPrecisionPanel';
import type { ElementForm } from './sketchScreenTypes';

const minimumTarget = Platform.OS === 'android' ? touchTargetAndroid : touchTarget;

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
  /**
   * Lista completa de elementos geométricos para el navegador accesible.
   * Si no se pasa, el navegador muestra solo el elemento seleccionado.
   */
  elements?: readonly GeometryElement[];
  /** Selecciona un elemento desde la lista accesible. */
  onSelectElement?: (element: GeometryElement) => void;
}

interface ElementRowProps {
  element: GeometryElement;
  index: number;
  selected: boolean;
  canSelect: boolean;
  onSelect: (element: GeometryElement) => void;
}

function ElementRow({ element, index, selected, canSelect, onSelect }: ElementRowProps) {
  const theme = useTheme();
  const c = theme.colors;
  const { focused, onFocus, onBlur } = useFocusRing();
  const name = sketchElementName(element, index);
  const description = elementLabel(element);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Seleccionar ${name}. ${description}`}
      accessibilityHint={selected ? 'Elemento seleccionado.' : 'Toca para seleccionar este objeto.'}
      accessibilityState={{ selected, disabled: !canSelect }}
      disabled={!canSelect}
      onPress={() => onSelect(element)}
      onFocus={onFocus}
      onBlur={onBlur}
      testID={`element-item-${index}`}
      android_ripple={canSelect ? { color: withAlpha(c.accent, theme.scheme === 'dark' ? 0.18 : 0.1) } : undefined}
      style={({ pressed }) => [
        styles.elementRow,
        {
          borderColor: selected ? c.accent : c.divider,
          backgroundColor: selected ? c.accentSoft : pressed && canSelect ? c.subtle : 'transparent',
        },
        pressed && canSelect ? { opacity: controlPressedOpacity } : null,
        focusRingStyle(c.accent, focused, -2),
      ]}
    >
      <View style={styles.elementRowText}>
        <Text style={[theme.typography.rowLabel, { color: c.text }]}>{name}</Text>
        <Text style={[theme.typography.metadata, { color: c.muted }]}>{description}</Text>
      </View>
      {selected ? (
        <Icon name="check" size={iconSizes.md} color={c.accent} />
      ) : canSelect ? (
        <Text style={[theme.typography.metadata, styles.elementRowAction, { color: c.accent }]}>
          Seleccionar
        </Text>
      ) : null}
    </Pressable>
  );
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
  elements,
  onSelectElement,
}: SketchElementPanelProps) {
  const theme = useTheme();
  const c = theme.colors;
  const hasSelection = !!selectedElement && !!form;
  const list = elements ?? (selectedElement ? [selectedElement] : []);
  const selectedIndex = selectedElement ? list.findIndex((el) => el.id === selectedElement.id) : -1;
  const canNavigate = !!onSelectElement && list.length > 1;
  const selectAt = (index: number) => {
    if (!onSelectElement || list.length === 0) return;
    const normalized = ((index % list.length) + list.length) % list.length;
    onSelectElement(list[normalized]);
  };
  const onPrevious = () => selectAt(selectedIndex >= 0 ? selectedIndex - 1 : list.length - 1);
  const onNext = () => selectAt(selectedIndex >= 0 ? selectedIndex + 1 : 0);
  const selectedName = selectedElement
    ? selectedIndex >= 0
      ? sketchElementName(selectedElement, selectedIndex)
      : elementLabel(selectedElement)
    : null;
  const selectedDescription = selectedElement && selectedIndex >= 0 ? elementLabel(selectedElement) : null;
  const selectionMessage = selectedElement && selectedIndex >= 0
    ? `Seleccionado ${sketchElementName(selectedElement, selectedIndex)}. ${elementLabel(selectedElement)}`
    : null;
  useAnnounceChange(selectionMessage);
  useAnnounceChange(error);

  return (
    <SketchPanelShell leftInset={leftInset} rightInset={rightInset}>
      <View style={styles.panelTitleRow}>
        <View style={styles.panelSummary}>
          <Text accessibilityRole="header" style={[theme.typography.label, { color: c.text }]}>
            {selectedName ?? 'Seleccionar objeto'}
          </Text>
          {selectedDescription ? (
            <Text style={[theme.typography.caption, { color: c.muted }]}>{selectedDescription}</Text>
          ) : selectedElement ? null : (
            <Text style={[theme.typography.caption, { color: c.muted }]}>
              Toca un segmento, círculo o arco en el lienzo o elígelo en la lista. Arrastra para moverlo.
            </Text>
          )}
        </View>
        {hasSelection ? (
          <Button label={precisionOpen ? 'Cerrar' : 'Valores'} variant="ghost" onPress={onTogglePrecision} />
        ) : null}
      </View>

      {list.length > 0 ? (
        <View style={styles.navigator}>
          <View style={styles.navigatorHeader}>
            <View style={styles.navigatorTitle}>
              <Text accessibilityRole="header" style={[theme.typography.label, { color: c.text }]}>
                Elementos
              </Text>
              <Text
                accessibilityLiveRegion="polite"
                style={[theme.typography.metadata, { color: c.muted, fontVariant: ['tabular-nums'] }]}
              >
                {selectedIndex >= 0 ? `${selectedIndex + 1} de ${list.length}` : `${list.length} en el boceto`}
              </Text>
            </View>
            <View style={styles.navigatorButtons}>
              <Button
                label="Anterior"
                variant="ghost"
                onPress={onPrevious}
                disabled={!canNavigate}
                testID="element-prev"
              />
              <Button
                label="Siguiente"
                variant="ghost"
                onPress={onNext}
                disabled={!canNavigate}
                testID="element-next"
              />
            </View>
          </View>
          {!precisionOpen ? (
            <ScrollView
              style={styles.elementList}
              contentContainerStyle={styles.elementListContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {list.map((element, index) => (
                <ElementRow
                  key={element.id}
                  element={element}
                  index={index}
                  selected={element.id === selectedElement?.id}
                  canSelect={!!onSelectElement}
                  onSelect={onSelectElement ?? (() => undefined)}
                />
              ))}
            </ScrollView>
          ) : null}
        </View>
      ) : null}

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
      ) : list.length > 0 && onSelectElement ? (
        <View style={styles.quickActions}>
          <Button
            label="Seleccionar"
            icon="check"
            variant="secondary"
            onPress={() => onSelectElement(list[0])}
            testID="element-select"
          />
        </View>
      ) : null}

      {error && !precisionOpen ? (
        <Text style={[theme.typography.caption, { color: c.danger }]} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}

      {hasSelection && precisionOpen && form ? (
        <SketchPanelScroll>
          <View style={styles.fieldsRow}>
            {form.kind === 'segment' ? (
              <>
                <NumField label="Inicio X" value={form.x1 ?? ''} onChange={(v) => onFieldChange('x1', v)} theme={theme} />
                <NumField label="Inicio Y" value={form.y1 ?? ''} onChange={(v) => onFieldChange('y1', v)} theme={theme} />
                <NumField label="Fin X" value={form.x2 ?? ''} onChange={(v) => onFieldChange('x2', v)} theme={theme} />
                <NumField label="Fin Y" value={form.y2 ?? ''} onChange={(v) => onFieldChange('y2', v)} theme={theme} />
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
            <Text
              style={[theme.typography.caption, { color: c.danger, marginTop: spacing.xs }]}
              accessibilityLiveRegion="polite"
            >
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
        </SketchPanelScroll>
      ) : null}
    </SketchPanelShell>
  );
}

const styles = StyleSheet.create({
  panelTitleRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 2 },
  panelSummary: { flex: 1, minWidth: 72, paddingVertical: spacing.xs },
  navigator: { marginTop: spacing.xs },
  navigatorHeader: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.xs },
  navigatorTitle: { flex: 1, minWidth: 96, flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', gap: spacing.sm },
  navigatorButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  elementList: { maxHeight: 148 },
  elementListContent: { paddingBottom: spacing.xs, gap: spacing.xs },
  elementRow: {
    minHeight: minimumTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.control,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    overflow: 'hidden',
  },
  elementRowText: { flex: 1, minWidth: 0 },
  elementRowAction: { flexShrink: 1, maxWidth: '38%', textAlign: 'right' },
  quickActions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginVertical: spacing.xs },
  fieldsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  panelActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: spacing.sm, marginTop: spacing.md },
});
