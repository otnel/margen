import React, { useCallback, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type PressableProps,
} from 'react-native';
import { Icon, type IconName } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { focusRingStyle, useFocusRing, withAlpha } from '@/components/interaction';
import {
  controlPressedOpacity,
  iconSizes,
  layout,
  radius,
  spacing,
  touchTarget,
  touchTargetAndroid,
} from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { useAnnounce } from '@/hooks/useAnnounce';
import {
  sketchAuxToolMeta,
  sketchInstrumentMeta,
  sketchScaleLabel,
  sketchToolMeta,
  sketchToolOrder,
  type SketchTool,
} from '../sketchPresentation';
import type { SketchEditorTool } from './sketchScreenTypes';

const target = Platform.OS === 'android' ? touchTargetAndroid : touchTarget;
const AUX_MODES: readonly ('measure' | 'protractor')[] = ['measure', 'protractor'];

interface SketchToolsBarProps {
  tool: SketchEditorTool;
  gridEnabled: boolean;
  scale: number;
  bottomInset: number;
  leftInset: number;
  rightInset: number;
  onTool: (tool: SketchEditorTool) => void;
  onToggleGrid: () => void;
  onZoom: (factor: number) => void;
  onFit: () => void;
}

interface ToolButtonProps {
  icon: IconName;
  /** Nombre accesible; por defecto el texto visible. */
  label: string;
  hint?: string;
  selected?: boolean;
  checked?: boolean;
  expanded?: boolean;
  role?: 'button' | 'switch';
  iconSize?: number;
  /** Texto visible opcional (p. ej. «Más» o el porcentaje de zoom). */
  text?: string;
  textVariant?: 'label' | 'metadata';
  onPress: () => void;
  testID?: string;
  accessibilityActions?: PressableProps['accessibilityActions'];
  onAccessibilityAction?: PressableProps['onAccessibilityAction'];
}

/**
 * Botón de instrumento: objetivo 44/48, ripple Android, foco visible y
 * selección indicada con fondo + borde + marca de verificación (no solo color).
 */
function ToolButton({
  icon,
  label,
  hint,
  selected,
  checked,
  expanded,
  role = 'button',
  iconSize = iconSizes.xxl,
  text,
  textVariant = 'label',
  onPress,
  testID,
  accessibilityActions,
  onAccessibilityAction,
}: ToolButtonProps) {
  const theme = useTheme();
  const c = theme.colors;
  const { focused, onFocus, onBlur } = useFocusRing();
  const isActive = role === 'switch' ? !!checked : !!selected;
  const rippleColor = withAlpha(c.accent, theme.scheme === 'dark' ? 0.2 : 0.12);
  const state = role === 'switch'
    ? { checked: !!checked }
    : { selected: !!selected, ...(expanded !== undefined ? { expanded } : {}) };
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={state}
      accessibilityActions={accessibilityActions}
      onAccessibilityAction={onAccessibilityAction}
      onPress={onPress}
      onFocus={onFocus}
      onBlur={onBlur}
      testID={testID}
      android_ripple={{ color: rippleColor }}
      style={({ pressed }) => [
        styles.target,
        text ? styles.targetWithLabel : null,
        {
          backgroundColor: isActive ? c.accentSoft : pressed ? c.subtle : 'transparent',
          borderColor: isActive ? c.accent : 'transparent',
        },
        pressed ? { opacity: controlPressedOpacity, transform: [{ scale: 0.96 }] } : null,
        focusRingStyle(c.accent, focused),
      ]}
    >
      <View style={styles.targetContent}>
        <Icon name={icon} size={iconSize} color={isActive ? c.accent : c.text} />
        {text ? (
          <Text
            style={[
              textVariant === 'metadata' ? theme.typography.metadata : theme.typography.label,
              {
                color: isActive ? c.accent : c.text,
                fontVariant: textVariant === 'metadata' ? ['tabular-nums'] : undefined,
              },
            ]}
          >
            {text}
          </Text>
        ) : null}
        {text && isActive ? (
          <Icon name="check" size={iconSizes.sm} color={c.accent} strokeWidth={2.2} />
        ) : null}
      </View>
      {!text && isActive ? (
        <View
          pointerEvents="none"
          style={[
            styles.activeBadge,
            { backgroundColor: c.accent, borderColor: c.accentSoft },
          ]}
        >
          <Icon name="check" size={10} color={c.onAccent} strokeWidth={2.6} />
        </View>
      ) : null}
    </Pressable>
  );
}

interface SheetRowProps {
  icon: IconName;
  label: string;
  description: string;
  active?: boolean;
  checked?: boolean;
  role?: 'button' | 'switch';
  onPress: () => void;
  testID?: string;
  hideDivider?: boolean;
}

function SheetRow({
  icon,
  label,
  description,
  active,
  checked,
  role = 'button',
  onPress,
  testID,
  hideDivider,
}: SheetRowProps) {
  const theme = useTheme();
  const c = theme.colors;
  const { focused, onFocus, onBlur } = useFocusRing();
  const isActive = role === 'switch' ? !!checked : !!active;
  const rippleColor = withAlpha(c.accent, theme.scheme === 'dark' ? 0.2 : 0.12);
  const state = role === 'switch' ? { checked: !!checked } : { selected: !!active };
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityHint={description}
      accessibilityState={state}
      onPress={onPress}
      onFocus={onFocus}
      onBlur={onBlur}
      testID={testID}
      android_ripple={{ color: rippleColor }}
      style={({ pressed }) => [
        styles.sheetRow,
        {
          borderBottomWidth: hideDivider ? 0 : StyleSheet.hairlineWidth,
          borderBottomColor: c.divider,
          backgroundColor: isActive ? c.accentSoft : pressed ? c.subtle : 'transparent',
        },
        pressed ? { opacity: controlPressedOpacity } : null,
        focusRingStyle(c.accent, focused, -2),
      ]}
    >
      <View
        style={[
          styles.sheetIcon,
          {
            borderColor: isActive ? c.accent : 'transparent',
            backgroundColor: isActive ? c.surface : 'transparent',
          },
        ]}
      >
        <Icon name={icon} size={iconSizes.lg} color={isActive ? c.accent : c.text} />
      </View>
      <View style={styles.sheetText}>
        <Text style={[theme.typography.rowLabel, { color: c.text }]}>{label}</Text>
        <Text style={[theme.typography.metadata, { color: c.muted, marginTop: 2 }]}>{description}</Text>
      </View>
      {role === 'switch' ? (
        <View
          style={[
            styles.switchBox,
            {
              borderColor: isActive ? c.accent : c.controlBorder,
              backgroundColor: isActive ? c.accent : 'transparent',
            },
          ]}
        >
          {isActive ? <Icon name="check" size={14} color={c.onAccent} strokeWidth={2.4} /> : null}
        </View>
      ) : (
        <View
          style={[styles.rowCheckSlot, { opacity: isActive ? 1 : 0 }]}
          pointerEvents="none"
          accessibilityElementsHidden={!isActive}
          importantForAccessibility={isActive ? 'auto' : 'no-hide-descendants'}
        >
          <Icon name="check" size={iconSizes.md} color={c.accent} strokeWidth={2.2} />
        </View>
      )}
    </Pressable>
  );
}

/** Barra de instrumentos: seis herramientas base, zoom y ajustar; auxiliares en «Más». */
export function SketchToolsBar({
  tool,
  gridEnabled,
  scale,
  bottomInset,
  leftInset,
  rightInset,
  onTool,
  onToggleGrid,
  onZoom,
  onFit,
}: SketchToolsBarProps) {
  const theme = useTheme();
  const c = theme.colors;
  const zoomLabel = sketchScaleLabel(scale);
  const announce = useAnnounce();
  const [moreOpen, setMoreOpen] = useState(false);
  const [viewportWidth, setViewportWidth] = useState(0);
  const [contentWidth, setContentWidth] = useState(0);
  const overflowing = contentWidth > viewportWidth + 1;
  const auxActive = tool === 'measure' || tool === 'protractor';
  const moreActive = auxActive || gridEnabled;

  const handleScrollLayout = useCallback((event: LayoutChangeEvent) => {
    setViewportWidth(event.nativeEvent.layout.width);
  }, []);
  const handleContentSizeChange = useCallback((width: number) => {
    setContentWidth(width);
  }, []);

  const toggleGrid = () => {
    announce(gridEnabled ? 'Cuadrícula desactivada' : 'Cuadrícula activada');
    onToggleGrid();
  };

  const renderTool = (key: SketchTool) => {
    const meta = sketchInstrumentMeta[key];
    const active = tool === key;
    return (
      <ToolButton
        key={key}
        icon={sketchToolMeta[key].icon}
        label={meta.label}
        hint={meta.hint}
        selected={active}
        onPress={() => onTool(key)}
        testID={`sketch-tool-${key}`}
      />
    );
  };

  const moreLabel = `Más instrumentos${
    auxActive ? `, activo: ${sketchInstrumentMeta[tool].label}` : ''
  }${gridEnabled ? ', cuadrícula activada' : ''}`;

  return (
    <View
      accessibilityRole="toolbar"
      accessibilityLabel="Herramientas de dibujo"
      style={[
        styles.surface,
        {
          paddingBottom: bottomInset,
          paddingLeft: Math.max(leftInset, spacing.md),
          paddingRight: Math.max(rightInset, spacing.md),
        },
      ]}
    >
      <View
        style={[
          styles.pill,
          { backgroundColor: c.surface, borderColor: c.noteHairline },
        ]}
      >
        <View style={styles.row}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={overflowing}
            keyboardShouldPersistTaps="always"
            style={styles.scroll}
            contentContainerStyle={styles.controls}
            onLayout={handleScrollLayout}
            onContentSizeChange={handleContentSizeChange}
          >
            {sketchToolOrder.map(renderTool)}
            <ToolButton
              icon="minus"
              iconSize={iconSizes.lg}
              label="Alejar boceto"
              onPress={() => onZoom(0.8)}
              testID="sketch-zoom-out"
            />
            <ToolButton
              icon="plus"
              iconSize={iconSizes.lg}
              label="Acercar boceto"
              onPress={() => onZoom(1.25)}
              testID="sketch-zoom-in"
            />
          </ScrollView>
          <View style={styles.fixed}>
            <ToolButton
              icon="more"
              iconSize={iconSizes.lg}
              label={moreLabel}
              hint="Abre medir, transportador y cuadrícula."
              text="Más"
              selected={moreActive}
              expanded={moreOpen}
              onPress={() => setMoreOpen(true)}
              testID="sketch-tool-more"
            />
            <ToolButton
              icon="fit"
              iconSize={iconSizes.md}
              label={`Ajustar vista, zoom ${zoomLabel}`}
              hint="También puedes acercar o alejar con dos dedos"
              text={zoomLabel}
              textVariant="metadata"
              onPress={onFit}
              testID="sketch-fit"
              accessibilityActions={[
                { name: 'increment', label: 'Acercar' },
                { name: 'decrement', label: 'Alejar' },
              ]}
              onAccessibilityAction={(event) => {
                const action = event.nativeEvent.actionName;
                if (action === 'increment') onZoom(1.25);
                if (action === 'decrement') onZoom(0.8);
              }}
            />
          </View>
        </View>
      </View>

      <Sheet
        visible={moreOpen}
        title="Más instrumentos"
        onClose={() => setMoreOpen(false)}
        testID="sketch-more-sheet"
      >
        <View>
          {AUX_MODES.map((key) => (
            <SheetRow
              key={key}
              icon={sketchAuxToolMeta[key].icon}
              label={sketchInstrumentMeta[key].label}
              description={sketchInstrumentMeta[key].hint}
              active={tool === key}
              onPress={() => {
                setMoreOpen(false);
                onTool(key);
              }}
              testID={`sketch-tool-${key}`}
            />
          ))}
          <SheetRow
            icon={sketchAuxToolMeta.grid.icon}
            label={sketchInstrumentMeta.grid.label}
            description={sketchInstrumentMeta.grid.hint}
            role="switch"
            checked={gridEnabled}
            onPress={toggleGrid}
            testID="sketch-tool-grid"
            hideDivider
          />
        </View>
        <Text style={[theme.typography.caption, { color: c.muted, marginTop: spacing.md }]}>
          Medir, transportador y cuadrícula están aquí; la barra principal mantiene siempre lápiz,
          borrador, regla, compás, selección y mano.
        </Text>
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  surface: { paddingTop: spacing.xs },
  pill: {
    width: '100%',
    maxWidth: layout.maxReadingColumn,
    alignSelf: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    // Píldora flotante: radio 28 = media altura de los controles de 48 dp + aire.
    borderRadius: 28,
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.xs,
    overflow: 'hidden',
  },
  row: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
  },
  scroll: { flex: 1 },
  controls: { flexDirection: 'row', alignItems: 'center', flexGrow: 1 },
  target: {
    minWidth: target,
    minHeight: target,
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.xs,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.control,
    borderWidth: 1,
    overflow: 'hidden',
  },
  targetWithLabel: { paddingHorizontal: spacing.sm },
  targetContent: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs },
  activeBadge: {
    position: 'absolute',
    top: spacing.xs,
    right: spacing.xs,
    width: iconSizes.sm,
    height: iconSizes.sm,
    borderRadius: radius.full,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fixed: {
    paddingLeft: spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
  },
  sheetRow: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.sm,
  },
  sheetIcon: {
    width: 36,
    height: 36,
    borderWidth: 1,
    borderRadius: radius.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetText: { flex: 1, minWidth: 0 },
  rowCheckSlot: {
    width: spacing.xl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  switchBox: {
    width: spacing.xl,
    height: spacing.xl,
    borderWidth: 1,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
