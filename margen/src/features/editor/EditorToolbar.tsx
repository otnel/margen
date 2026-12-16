import React from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View, type TextStyle } from 'react-native';
import { Icon, type IconName } from '@/components/Icon';
import { focusRingStyle, useFocusRing, withAlpha } from '@/components/interaction';
import type { Theme } from '@/design/theme';
import {
  controlPressedOpacity,
  radius,
  spacing,
  touchTarget,
  touchTargetAndroid,
} from '@/design/tokens';
import type { MarkdownFormatAction } from '@/domain/markdown';
import type { AttachmentKind } from '@/domain/types';
import type { MediaMoveDirection } from './mediaInteraction';
import type { EditorToolbarMode } from './toolbarPolicy';

const target = Platform.OS === 'android' ? touchTargetAndroid : touchTarget;
const pillMaxWidth = 420;
interface Tool {
  label: string;
  hint?: string;
  icon?: IconName;
  glyph?: string;
  textStyle?: TextStyle;
  disabled?: boolean;
  active?: boolean;
  primary?: boolean;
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
  const { focused, onFocus, onBlur } = useFocusRing();
  const color = tool.disabled
    ? (tool.icon ? c.disabledIcon : c.disabledText)
    : tool.danger ? c.danger : tool.active || tool.primary ? c.accent : c.text;
  const rippleColor = tool.danger
    ? withAlpha(c.danger, theme.scheme === 'dark' ? 0.22 : 0.14)
    : withAlpha(c.accent, theme.scheme === 'dark' ? 0.2 : 0.12);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={tool.label}
      accessibilityHint={tool.hint}
      accessibilityState={{ disabled: !!tool.disabled, selected: !!tool.active }}
      disabled={tool.disabled}
      onPress={tool.run}
      onFocus={onFocus}
      onBlur={onBlur}
      testID={tool.testID}
      android_ripple={tool.disabled ? undefined : { color: rippleColor }}
      style={({ pressed }) => {
        const active = pressed && !tool.disabled;
        return [
          styles.control,
          {
            backgroundColor: tool.active ? c.accentSoft : active ? c.subtle : 'transparent',
            borderColor: tool.active ? c.accent : 'transparent',
          },
          active ? { opacity: controlPressedOpacity, transform: [{ scale: 0.96 }] } : null,
          focused ? styles.focusOverflow : null,
          focusRingStyle(c.accent, focused),
        ];
      }}
    >
      {tool.icon ? (
        <Icon name={tool.icon} size={theme.iconSizes.xl} color={color} />
      ) : (
        <Text
          numberOfLines={1}
          style={[
            theme.typography.noteBody,
            { color, fontWeight: '600' },
            tool.textStyle,
          ]}
        >
          {tool.glyph}
        </Text>
      )}
    </Pressable>
  );
}

/** A single contextual instrument row, floating as a pill above the page. */
export function EditorToolbar({ mode, theme, bottomInset, onToggleFormat, onFormat, onImage,
  onFile, onSketch, onConnect, onDone, media }: Props) {
  const c = theme.colors;
  const tools: Tool[] = mode === 'media' && media ? [
    {
      label: media.kind === 'sketch' ? 'Editar boceto' : media.kind === 'file' ? 'Abrir archivo' : 'Ampliar imagen',
      hint: media.kind === 'sketch'
        ? 'Abre el boceto para editarlo.'
        : media.kind === 'file'
          ? 'Abre el menú para compartir el archivo.'
          : 'Abre la imagen a pantalla completa.',
      icon: media.kind === 'sketch' ? 'edit' : media.kind === 'file' ? 'file' : 'eye',
      run: media.onOpen,
    },
    { label: 'Mover un bloque arriba', icon: 'arrow-up', disabled: !media.canMoveUp, run: () => media.onMove(-1) },
    { label: 'Mover un bloque abajo', icon: 'arrow-down', disabled: !media.canMoveDown, run: () => media.onMove(1) },
    { label: 'Escribir debajo', hint: 'Coloca el cursor en un párrafo nuevo debajo del medio.', icon: 'edit', run: media.onContinue },
    { label: 'Retirar medio (se puede deshacer)', icon: 'trash', danger: true, run: media.onRemove },
  ] : mode === 'format' ? formats.map(f => ({ ...f, run: () => onFormat(f.action) })) : [
    { label: 'Formato de texto', hint: 'Abre encabezados, énfasis, listas y citas.', glyph: 'Aa', testID: 'format-toggle', run: onToggleFormat },
    { label: 'Insertar imagen', hint: 'Elige una imagen de la galería.', icon: 'image', testID: 'image-button', run: onImage },
    { label: 'Insertar archivo', hint: 'Elige un archivo del dispositivo.', icon: 'paperclip', testID: 'file-button', run: onFile },
    { label: 'Dibujar', hint: 'Abre un lienzo de dibujo nuevo.', icon: 'pen', testID: 'draw-button', run: onSketch },
    { label: 'Conectar', hint: 'Elige una nota de este espacio para conectarla.', icon: 'link', testID: 'connect-button', run: onConnect },
  ];
  const exit: Tool = mode === 'format'
    ? { label: 'Volver a herramientas de escritura', hint: 'Cierra las opciones de formato.', icon: 'chevron-left', run: onToggleFormat }
    : {
      label: mode === 'media' ? 'Deseleccionar medio' : 'Finalizar escritura',
      hint: mode === 'media' ? 'El medio sigue en la nota.' : 'Oculta el teclado y las herramientas.',
      icon: 'check',
      primary: true,
      run: onDone,
    };
  const toolbarLabel = mode === 'format'
    ? 'Herramientas de formato'
    : mode === 'media' ? 'Acciones del medio seleccionado' : 'Herramientas de escritura';
  return (
    <View style={[styles.wrap, { paddingBottom: bottomInset }]}>
      <View
        accessibilityRole="toolbar"
        accessibilityLabel={toolbarLabel}
        style={[styles.pill, { backgroundColor: c.surface, borderColor: c.noteHairline }]}
      >
        <ScrollView key={mode} horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={mode === 'format'}
          style={styles.scroll} contentContainerStyle={styles.tools}>
          {tools.map(tool => <Control key={tool.label} tool={tool} theme={theme} />)}
        </ScrollView>
        <View style={[styles.divider, { backgroundColor: c.noteHairline }]} />
        <Control tool={exit} theme={theme} />
      </View>
    </View>
  );
}
const styles = StyleSheet.create({
  wrap: { alignItems: 'center', paddingHorizontal: spacing.xs },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    width: '100%',
    maxWidth: pillMaxWidth,
    minHeight: 52,
    paddingHorizontal: 10,
    paddingVertical: spacing.xs,
    borderRadius: 28,
    borderWidth: 1,
    marginBottom: 10,
  },
  scroll: { flex: 1 },
  tools: { flexGrow: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2 },
  divider: { width: 1, height: 24, marginHorizontal: spacing.xs },
  control: { minWidth: target, minHeight: target, paddingHorizontal: spacing.xs, paddingVertical: spacing.xs,
    alignItems: 'center', justifyContent: 'center', borderRadius: radius.full, borderWidth: 1, overflow: 'hidden' },
  // El anillo de foco se dibuja fuera de la caja; al enfocar deja de recortarse.
  focusOverflow: { overflow: 'visible' },
});
