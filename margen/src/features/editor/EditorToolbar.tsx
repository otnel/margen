import React from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View, type TextStyle } from 'react-native';
import { Icon, type IconName } from '@/components/Icon';
import type { Theme } from '@/design/theme';
import { layout, radius, spacing, touchTarget, touchTargetAndroid } from '@/design/tokens';
import type { MarkdownFormatAction } from '@/domain/markdown';
import type { AttachmentKind } from '@/domain/types';
import type { MediaMoveDirection } from './mediaInteraction';
import type { EditorToolbarMode } from './toolbarPolicy';

const target = Platform.OS === 'android' ? touchTargetAndroid : touchTarget;
interface Tool {
  label: string;
  icon?: IconName;
  glyph?: string;
  textStyle?: TextStyle;
  disabled?: boolean;
  active?: boolean;
  danger?: boolean;
  testID?: string;
  run: () => void;
}
interface Props {
  mode: Exclude<EditorToolbarMode, 'hidden'>;
  theme: Theme;
  bottomInset: number;
  onToggleFormat: () => void;
  onFormat: (action: MarkdownFormatAction) => void;
  onImage: () => void;
  onFile: () => void;
  onSketch: () => void;
  onConnect: () => void;
  onDone: () => void;
  media?: {
    kind: AttachmentKind;
    canMoveUp: boolean;
    canMoveDown: boolean;
    onOpen: () => void;
    onMove: (direction: MediaMoveDirection) => void;
    onContinue: () => void;
    onRemove: () => void;
  };
}

const formats: { action: MarkdownFormatAction; label: string; glyph?: string; icon?: IconName; textStyle?: TextStyle }[] = [
  { action: 'heading', label: 'Encabezado de nivel 2', glyph: 'H2' },
  { action: 'bold', label: 'Negrita', glyph: 'B', textStyle: { fontWeight: '700' } },
  { action: 'italic', label: 'Cursiva', glyph: 'I', textStyle: { fontStyle: 'italic' } },
  { action: 'important', label: 'Importante', glyph: '!' },
  { action: 'task', label: 'Tarea', icon: 'check-square' },
  { action: 'strike', label: 'Tachado', glyph: 'S', textStyle: { textDecorationLine: 'line-through' } },
  { action: 'highlight', label: 'Resaltado', icon: 'pen' },
  { action: 'list', label: 'Lista con viñetas', icon: 'list' },
  { action: 'quote', label: 'Cita', glyph: '❝' },
  { action: 'code', label: 'Código en línea', glyph: '</>' },
  { action: 'link', label: 'Insertar enlace', icon: 'link' },
];

function Control({ tool, theme }: { tool: Tool; theme: Theme }) {
  const c = theme.colors;
  const color = tool.disabled
    ? (tool.icon ? c.disabledIcon : c.disabledText)
    : tool.danger ? c.danger : tool.active ? c.accent : c.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={tool.label}
      accessibilityState={{ disabled: !!tool.disabled, selected: !!tool.active }}
      disabled={tool.disabled}
      onPress={tool.run}
      testID={tool.testID}
      android_ripple={tool.disabled ? undefined : { color: c.subtle }}
      style={({ pressed }) => [styles.control, {
        backgroundColor: tool.active ? c.accentSoft : pressed ? c.subtle : 'transparent',
      }]}
    >
      {tool.icon ? <Icon name={tool.icon} size={theme.iconSizes.lg + 1} color={color} /> :
        <Text allowFontScaling={false} style={[theme.typography.label, { color, fontSize: 17 }, tool.textStyle]}>{tool.glyph}</Text>}
    </Pressable>
  );
}

/** A single contextual instrument row, not a second navigation bar. */
export function EditorToolbar({ mode, theme, bottomInset, onToggleFormat, onFormat, onImage,
  onFile, onSketch, onConnect, onDone, media }: Props) {
  const c = theme.colors;
  const tools: Tool[] = mode === 'media' && media ? [
    { label: media.kind === 'sketch' ? 'Editar boceto' : media.kind === 'file' ? 'Abrir archivo' : 'Ampliar imagen', icon: media.kind === 'sketch' ? 'edit' : media.kind === 'file' ? 'file' : 'eye', run: media.onOpen },
    { label: 'Mover un bloque arriba', icon: 'arrow-up', disabled: !media.canMoveUp, run: () => media.onMove(-1) },
    { label: 'Mover un bloque abajo', icon: 'arrow-down', disabled: !media.canMoveDown, run: () => media.onMove(1) },
    { label: 'Escribir debajo', icon: 'edit', run: media.onContinue },
    { label: 'Retirar medio (se puede deshacer)', icon: 'trash', danger: true, run: media.onRemove },
  ] : mode === 'format' ? formats.map(f => ({ ...f, run: () => onFormat(f.action) })) : [
    { label: 'Formato de texto', glyph: 'Aa', testID: 'format-toggle', run: onToggleFormat },
    { label: 'Insertar imagen', icon: 'image', testID: 'image-button', run: onImage },
    { label: 'Insertar archivo', icon: 'paperclip', testID: 'file-button', run: onFile },
    { label: 'Dibujar', icon: 'pen', testID: 'draw-button', run: onSketch },
    { label: 'Conectar', icon: 'link', testID: 'connect-button', run: onConnect },
  ];
  const exit: Tool = mode === 'format'
    ? { label: 'Volver a herramientas de escritura', icon: 'chevron-left', run: onToggleFormat }
    : { label: mode === 'media' ? 'Deseleccionar medio' : 'Finalizar escritura', icon: 'check', run: onDone };
  return (
    <View accessibilityRole="toolbar" style={[styles.surface, { borderTopColor: c.divider, backgroundColor: c.canvas, paddingBottom: bottomInset }]}>
      <View style={styles.row}>
        <ScrollView key={mode} horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={mode === 'format'}
          style={styles.scroll} contentContainerStyle={styles.tools}>
          {tools.map(tool => <Control key={tool.label} tool={tool} theme={theme} />)}
        </ScrollView>
        <View style={[styles.exit, { borderLeftColor: c.divider }]}><Control tool={exit} theme={theme} /></View>
      </View>
    </View>
  );
}
const styles = StyleSheet.create({
  surface: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', alignSelf: 'center', width: '100%', maxWidth: layout.maxReadingColumn, paddingHorizontal: spacing.sm },
  scroll: { flex: 1 },
  tools: { flexGrow: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  control: { minWidth: target, minHeight: target, paddingHorizontal: 6, paddingVertical: spacing.xs,
    alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm, overflow: 'hidden' },
  exit: { borderLeftWidth: StyleSheet.hairlineWidth, marginLeft: spacing.xs, paddingLeft: spacing.xs },
});
