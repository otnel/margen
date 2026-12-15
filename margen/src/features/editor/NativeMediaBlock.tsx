import React, { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Icon, type IconName } from '@/components/Icon';
import type { Theme } from '@/design/theme';
import type { Attachment, SketchDocument } from '@/domain/types';
import { relativeToUri } from '@/infrastructure/files/fileStore';
import { clampWidthScale } from '@/domain/mediaTokens';
import { SketchPreview } from '@/features/sketch/SketchPreview';

interface NativeMediaBlockProps {
  attachment: Attachment;
  sketchDoc?: SketchDocument;
  widthScale: number;
  mediaWidth: number;
  theme: Theme;
  selected: boolean;
  readOnly?: boolean;
  onSelect?: () => void;
  onOpen?: () => void;
  onWidthChange?: (scale: number) => void;
  onRemove?: () => void;
}

interface ActionProps {
  icon: IconName;
  label: string;
  onPress: () => void;
  theme: Theme;
  danger?: boolean;
  disabled?: boolean;
}

function MediaAction({ icon, label, onPress, theme, danger, disabled }: ActionProps) {
  const c = theme.colors;
  const fg = danger ? c.danger : c.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.action,
        { backgroundColor: pressed ? c.subtle : c.surface, borderColor: danger ? c.divider : c.divider, opacity: disabled ? 0.4 : 1 },
      ]}
    >
      <Icon name={icon} size={15} color={fg} />
      <Text style={[theme.typography.caption, { color: fg, fontWeight: '600' }]}>{label}</Text>
    </Pressable>
  );
}

/**
 * Medio nativo dentro del documento: imagen a proporción original, boceto sobre el papel
 * o archivo discreto. Sin contenedores grises, sin nombres ni tamaños permanentes.
 */
export function NativeMediaBlock({
  attachment, sketchDoc, widthScale, mediaWidth, theme, selected, readOnly = false,
  onSelect, onOpen, onWidthChange, onRemove,
}: NativeMediaBlockProps) {
  const c = theme.colors;
  const [ratio, setRatio] = useState(1.5);
  const lastTapRef = useRef(0);
  const scale = clampWidthScale(widthScale);
  const width = Math.max(96, Math.round(mediaWidth * scale));

  const handlePress = () => {
    if (readOnly) return;
    const now = Date.now();
    if (selected && now - lastTapRef.current < 450) {
      onOpen?.();
    } else {
      onSelect?.();
    }
    lastTapRef.current = now;
  };

  const actions = selected && !readOnly ? (
    <View style={[styles.actions, { maxWidth: mediaWidth }]}>
      <MediaAction
        icon={attachment.kind === 'sketch' ? 'edit' : 'eye'}
        label={attachment.kind === 'sketch' ? 'Editar boceto' : 'Ampliar'}
        theme={theme}
        onPress={() => onOpen?.()}
      />
      {attachment.kind !== 'file' && onWidthChange ? (
        <>
          <MediaAction
            icon="minus"
            label="Reducir"
            theme={theme}
            disabled={scale <= 0.35}
            onPress={() => onWidthChange?.(clampWidthScale(scale - 0.125))}
          />
          <MediaAction
            icon="plus"
            label="Ampliar tamaño"
            theme={theme}
            disabled={scale >= 1}
            onPress={() => onWidthChange?.(clampWidthScale(scale + 0.125))}
          />
        </>
      ) : null}
      <MediaAction icon="trash" label="Quitar" theme={theme} danger onPress={() => onRemove?.()} />
    </View>
  ) : null;

  if (attachment.kind === 'file') {
    const row = (
      <View
        style={[
          styles.fileRow,
          selected && !readOnly ? { backgroundColor: c.accentSoft, borderRadius: 8, paddingHorizontal: 8 } : null,
        ]}
      >
        <Icon name="file" size={18} color={c.text} />
        <Text style={[theme.typography.noteBody, { color: c.text, flexShrink: 1 }]} numberOfLines={2}>
          {attachment.name}
        </Text>
      </View>
    );
    const fileBody = readOnly ? (
      <View style={styles.wrap} accessible accessibilityRole="text" accessibilityLabel={`Archivo adjunto: ${attachment.name}`}>{row}</View>
    ) : (
      <View style={styles.wrap}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Archivo: ${attachment.name}`}
          accessibilityHint="Toca para seleccionar; toca dos veces para abrir"
          onPress={handlePress}
          style={styles.filePress}
        >
          {row}
        </Pressable>
        {actions}
      </View>
    );
    return fileBody;
  }

  if (attachment.kind === 'sketch') {
    const height = sketchDoc ? Math.max(80, Math.round(width * (sketchDoc.height / Math.max(1, sketchDoc.width)))) : 120;
    const visual = sketchDoc ? (
      <SketchPreview doc={sketchDoc} width={width} height={height} background="#FFFFFF" />
    ) : (
      <View style={{ width, height }} />
    );
    if (readOnly) {
      return (
        <View style={[styles.wrap, styles.mediaWrap]} accessible accessibilityRole="image" accessibilityLabel="Boceto">
          {visual}
        </View>
      );
    }
    return (
      <View style={[styles.wrap, styles.mediaWrap]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Boceto"
          accessibilityHint="Toca para seleccionar; toca dos veces para editar el boceto"
          onPress={handlePress}
          style={[styles.mediaPress, selected ? { borderColor: c.accent, borderWidth: 1.5, borderRadius: 6 } : null]}
        >
          {visual}
        </Pressable>
        {actions}
      </View>
    );
  }

  // Imagen
  const image = (
    <Image
      source={{ uri: relativeToUri(attachment.localUri) }}
      style={{ width, aspectRatio: ratio }}
      contentFit="contain"
      onLoad={(e) => {
        const src = (e as unknown as { source?: { width?: number; height?: number } }).source;
        if (src?.width && src?.height && src.width > 0 && src.height > 0) setRatio(src.width / src.height);
      }}
      accessible={false}
    />
  );
  if (readOnly) {
    return (
      <View style={[styles.wrap, styles.mediaWrap]} accessible accessibilityRole="image" accessibilityLabel={attachment.altText || 'Imagen adjunta'}>
        {image}
      </View>
    );
  }
  return (
    <View style={[styles.wrap, styles.mediaWrap]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={attachment.altText || 'Imagen adjunta'}
        accessibilityHint="Toca para seleccionar; toca dos veces para ampliar"
        onPress={handlePress}
        style={[styles.mediaPress, selected ? { borderColor: c.accent, borderWidth: 1.5, borderRadius: 6 } : null]}
      >
        {image}
      </Pressable>
      {actions}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', marginBottom: 18 },
  mediaWrap: { alignItems: 'flex-start' },
  mediaPress: { alignSelf: 'flex-start' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  action: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
  },
  filePress: { minHeight: 44, justifyContent: 'center' },
  fileRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingVertical: 6 },
});
