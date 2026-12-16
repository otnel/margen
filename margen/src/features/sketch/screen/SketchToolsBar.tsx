import React from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Icon } from '@/components/Icon';
import { controlPressedOpacity, touchTarget, touchTargetAndroid } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import {
  sketchAuxToolMeta,
  sketchScaleLabel,
  sketchToolMeta,
  sketchToolOrder,
  type SketchTool,
} from '../sketchPresentation';
import type { SketchEditorTool } from './sketchScreenTypes';

const target = Platform.OS === 'android' ? touchTargetAndroid : touchTarget;
const AUX_MODES: readonly SketchEditorTool[] = ['measure', 'protractor'];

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

/** Barra de instrumentos: seis herramientas base + medir, transportador, cuadrícula y zoom. */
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
  const pressedFeedback = (pressed: boolean) =>
    pressed ? { opacity: controlPressedOpacity, transform: [{ scale: 0.96 }] } : null;

  const renderTool = (key: SketchTool) => {
    const item = sketchToolMeta[key];
    const active = tool === key;
    return (
      <Pressable
        key={key}
        accessibilityRole="button"
        accessibilityLabel={item.label}
        accessibilityHint={item.hint}
        accessibilityState={{ selected: active }}
        testID={`sketch-tool-${key}`}
        onPress={() => onTool(key)}
        style={({ pressed }) => [
          styles.target,
          { backgroundColor: active ? c.accentSoft : pressed ? c.subtle : 'transparent' },
          pressedFeedback(pressed),
        ]}
      >
        <Icon name={item.icon} size={23} color={active ? c.accent : c.text} />
        {active ? <View pointerEvents="none" style={[styles.activeMark, { backgroundColor: c.accent }]} /> : null}
      </Pressable>
    );
  };

  const renderAuxTool = (key: 'measure' | 'protractor') => {
    const item = sketchAuxToolMeta[key];
    const active = tool === key;
    return (
      <Pressable
        key={key}
        accessibilityRole="button"
        accessibilityLabel={item.label}
        accessibilityHint={item.hint}
        accessibilityState={{ selected: active }}
        testID={`sketch-tool-${key}`}
        onPress={() => onTool(key)}
        style={({ pressed }) => [
          styles.target,
          { backgroundColor: active ? c.accentSoft : pressed ? c.subtle : 'transparent' },
          pressedFeedback(pressed),
        ]}
      >
        <Icon name={key === 'measure' ? 'measure' : 'protractor'} size={22} color={active ? c.accent : c.text} />
        {active ? <View pointerEvents="none" style={[styles.activeMark, { backgroundColor: c.accent }]} /> : null}
      </Pressable>
    );
  };

  const gridMeta = sketchAuxToolMeta.grid;
  return (
    <View
      accessibilityRole="toolbar"
      accessibilityLabel="Herramientas de dibujo"
      style={[
        styles.surface,
        {
          borderTopColor: c.divider,
          backgroundColor: c.canvas,
          paddingBottom: bottomInset,
          paddingLeft: Math.max(leftInset, 4),
          paddingRight: Math.max(rightInset, 4),
        },
      ]}
    >
      <View style={styles.row}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator
          keyboardShouldPersistTaps="always"
          style={styles.scroll}
          contentContainerStyle={styles.controls}
        >
          {sketchToolOrder.map(renderTool)}
          <View style={[styles.separator, { backgroundColor: c.divider }]} />
          {AUX_MODES.map((key) => renderAuxTool(key as 'measure' | 'protractor'))}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={gridMeta.label}
            accessibilityHint={gridMeta.hint}
            accessibilityState={{ selected: gridEnabled }}
            testID="sketch-tool-grid"
            onPress={onToggleGrid}
            style={({ pressed }) => [
              styles.target,
              { backgroundColor: gridEnabled ? c.accentSoft : pressed ? c.subtle : 'transparent' },
              pressedFeedback(pressed),
            ]}
          >
            <Icon name="grid" size={22} color={gridEnabled ? c.accent : c.text} />
            {gridEnabled ? <View pointerEvents="none" style={[styles.activeMark, { backgroundColor: c.accent }]} /> : null}
          </Pressable>
          <View style={[styles.separator, { backgroundColor: c.divider }]} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Alejar boceto"
            onPress={() => onZoom(0.8)}
            style={({ pressed }) => [
              styles.target,
              { backgroundColor: pressed ? c.subtle : 'transparent' },
              pressedFeedback(pressed),
            ]}
          >
            <Icon name="minus" size={19} color={c.text} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Acercar boceto"
            onPress={() => onZoom(1.25)}
            style={({ pressed }) => [
              styles.target,
              { backgroundColor: pressed ? c.subtle : 'transparent' },
              pressedFeedback(pressed),
            ]}
          >
            <Icon name="plus" size={19} color={c.text} />
          </Pressable>
        </ScrollView>
        <View style={[styles.fixed, { borderLeftColor: c.divider }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Ajustar vista, zoom ${zoomLabel}`}
            accessibilityHint="También puedes acercar o alejar con dos dedos"
            accessibilityActions={[
              { name: 'increment', label: 'Acercar' },
              { name: 'decrement', label: 'Alejar' },
            ]}
            onAccessibilityAction={(event) => {
              const action = event.nativeEvent.actionName;
              if (action === 'increment') onZoom(1.25);
              if (action === 'decrement') onZoom(0.8);
            }}
            onPress={onFit}
            style={({ pressed }) => [
              styles.fit,
              { backgroundColor: pressed ? c.subtle : 'transparent' },
              pressedFeedback(pressed),
            ]}
          >
            <Icon name="fit" size={18} color={c.text} />
            <Text style={[theme.typography.caption, { color: c.muted, fontVariant: ['tabular-nums'] }]}>
              {zoomLabel}
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  surface: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 4 },
  row: { width: '100%', maxWidth: 720, alignSelf: 'center', flexDirection: 'row', alignItems: 'center' },
  scroll: { flex: 1 },
  controls: { flexDirection: 'row', alignItems: 'center', flexGrow: 1, paddingVertical: 2 },
  target: {
    minWidth: target,
    minHeight: target,
    paddingHorizontal: 6,
    paddingVertical: 4,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 6,
  },
  activeMark: { position: 'absolute', bottom: 3, width: 12, height: 2, borderRadius: 1 },
  separator: { width: StyleSheet.hairlineWidth, height: 22, marginHorizontal: 4 },
  fixed: { borderLeftWidth: StyleSheet.hairlineWidth, paddingLeft: 4, marginLeft: 4, justifyContent: 'center' },
  fit: {
    minWidth: target,
    minHeight: target,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
});
