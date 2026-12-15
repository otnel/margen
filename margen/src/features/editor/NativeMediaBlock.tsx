import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Icon, type IconName } from '@/components/Icon';
import type { Theme } from '@/design/theme';
import type { Attachment, SketchDocument } from '@/domain/types';
import { relativeToUri } from '@/infrastructure/files/fileStore';
import { clampWidthScale } from '@/domain/mediaTokens';
import { resizeMediaScale, type MediaMoveDirection } from './mediaInteraction';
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
  onContinue?: () => void;
  onMove?: (direction: MediaMoveDirection) => void;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
}

interface ActionProps {
  icon: IconName;
  label: string;
  onPress: () => void;
  theme: Theme;
  danger?: boolean;
  disabled?: boolean;
  iconOnly?: boolean;
}

function MediaAction({ icon, label, onPress, theme, danger, disabled, iconOnly }: ActionProps) {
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
        iconOnly && styles.iconAction,
        { backgroundColor: pressed ? c.subtle : 'transparent', opacity: disabled ? 0.4 : 1 },
      ]}
    >
      <Icon name={icon} size={15} color={fg} />
      {!iconOnly ? <Text style={[theme.typography.caption, { color: fg, fontWeight: '600' }]}>{label}</Text> : null}
    </Pressable>
  );
}

/**
 * Medio nativo dentro del documento: imagen a proporción original, boceto sobre el papel
 * o archivo discreto. Sin contenedores grises, sin nombres ni tamaños permanentes.
 */
export function NativeMediaBlock({
  attachment, sketchDoc, widthScale, mediaWidth, theme, selected, readOnly = false,
  onSelect, onOpen, onWidthChange, onRemove, onContinue, onMove, canMoveUp=false, canMoveDown=false,
}: NativeMediaBlockProps) {
  const c = theme.colors;
  const [imageStatus, setImageStatus] = useState<{ uri: string; ratio?: number; error?: boolean } | null>(null);
  const ratio = imageStatus?.uri === attachment.localUri ? imageStatus.ratio ?? 1.5 : 1.5;
  const imageError = imageStatus?.uri === attachment.localUri && imageStatus.error;
  const lastTapRef = useRef(0);
  const committedScale = clampWidthScale(widthScale);
  const [draftScale, setDraftScale] = useState<number | null>(null);
  const scale = selected && !readOnly ? draftScale ?? committedScale : committedScale;
  const width = Math.min(mediaWidth, Math.max(1, Math.round(mediaWidth * scale)));
  const resizing = useRef<{ start: number; available: number; cancelled: boolean } | null>(null);
  const targetSize = Platform.OS === 'android' ? 48 : 44;
  const resize = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: () => { setDraftScale(null); resizing.current = { start: committedScale, available: mediaWidth, cancelled: false }; },
    onPanResponderMove: (_, g) => {
      const session = resizing.current;
      if (!session || session.cancelled) return;
      if (g.numberActiveTouches > 1) { session.cancelled = true; setDraftScale(null); return; }
      setDraftScale(resizeMediaScale(session.start, g.dx, session.available));
    },
    onPanResponderRelease: (_, g) => {
      const session = resizing.current;
      resizing.current = null;
      if (session && !session.cancelled) {
        const next = resizeMediaScale(session.start, g.dx, session.available);
        if (next !== session.start) onWidthChange?.(next);
      }
      setDraftScale(null);
    },
    onPanResponderTerminate: () => { resizing.current = null; setDraftScale(null); },
    onPanResponderTerminationRequest: () => true,
  }), [committedScale, mediaWidth, onWidthChange]);
  useEffect(() => {
    if (!selected || readOnly) resizing.current = null;
  }, [selected, readOnly]);

  // Selection is an overlay, not an extra border in the document layout.
  const selection = selected && !readOnly ? (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderWidth: 1, borderColor: c.accent, borderRadius: 4 }]} />
      {onWidthChange ? <View
        {...resize.panHandlers}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Ancho del medio"
        accessibilityHint="Arrastra horizontalmente para cambiar el tamaño"
        accessibilityValue={{ min:35, max:100, now:Math.round(scale*100), text:Math.round(scale*100)+'%' }}
        accessibilityActions={[{name:'increment',label:'Ampliar'},{name:'decrement',label:'Reducir'}]}
        onAccessibilityAction={event => {
          const action=event.nativeEvent.actionName;
          if (action==='increment' || action==='decrement') onWidthChange(clampWidthScale(committedScale+(action==='increment'?0.125:-0.125)));
        }}
        style={[styles.resizeTarget,{width:targetSize,height:targetSize,right:0,top:'50%',marginTop:-targetSize/2}]}
      >
        <View pointerEvents="none" style={{width:10,height:18,borderRadius:5,backgroundColor:c.surface,borderWidth:1.5,borderColor:c.accent}} />
      </View> : null}
    </View>
  ) : null;

  const handlePress = () => {
    if (readOnly) return;
    const now = Date.now();
    if (selected && lastTapRef.current > 0 && now - lastTapRef.current < 450) {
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
      {onMove && canMoveUp ? <MediaAction icon="arrow-up" label="Mover un bloque arriba" iconOnly theme={theme} onPress={() => onMove(-1)} /> : null}
      {onMove && canMoveDown ? <MediaAction icon="arrow-down" label="Mover un bloque abajo" iconOnly theme={theme} onPress={() => onMove(1)} /> : null}
      {onContinue ? <MediaAction icon="edit" label="Escribir debajo" theme={theme} onPress={onContinue} /> : null}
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
      <SketchPreview doc={sketchDoc} width={width} height={height} background={null} foreground={c.text} geometryColor={c.text} />
    ) : (
      <View style={{ width, minHeight: 48, justifyContent: 'center' }}><Text style={[theme.typography.metadata, { color: c.muted }]}>Boceto no disponible</Text></View>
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
        <View style={styles.mediaPress}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Boceto"
          accessibilityHint="Toca para seleccionar; toca dos veces para editar el boceto"
          onPress={handlePress}
          style={styles.mediaPress}
        >
          {visual}
        </Pressable>
        {selection}
        </View>
        {actions}
      </View>
    );
  }

  // Imagen
  const image = imageError ? (
    <View style={{ minHeight: 48, width, justifyContent: 'center' }}><Text style={[theme.typography.metadata, { color: c.muted }]}>Imagen no disponible</Text></View>
  ) : (
    <Image
      source={{ uri: relativeToUri(attachment.localUri) }}
      style={{ width, aspectRatio: ratio }}
      contentFit="contain"
      onError={() => setImageStatus({ uri: attachment.localUri, error: true })}
      onLoad={(e) => {
        const src = (e as unknown as { source?: { width?: number; height?: number } }).source;
        if (src?.width && src?.height && src.width > 0 && src.height > 0) setImageStatus({ uri: attachment.localUri, ratio: src.width / src.height });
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
      <View style={styles.mediaPress}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={attachment.altText || 'Imagen adjunta'}
        accessibilityHint="Toca para seleccionar; toca dos veces para ampliar"
        onPress={handlePress}
        style={styles.mediaPress}
      >
        {image}
      </Pressable>
      {selection}
      </View>
      {actions}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', marginBottom: 18 },
  mediaWrap: { alignItems: 'flex-start' },
  mediaPress: { alignSelf: 'flex-start' },
  resizeTarget: { position:'absolute', justifyContent:'center', alignItems:'flex-end', zIndex:1 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  action: {
    minHeight: Platform.OS === 'android' ? 48 : 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    borderRadius: 6,
  },
  iconAction: { minWidth: Platform.OS === 'android' ? 48 : 44, paddingHorizontal: 0, justifyContent: 'center' },
  filePress: { minHeight: 44, justifyContent: 'center' },
  fileRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingVertical: 6 },
});
