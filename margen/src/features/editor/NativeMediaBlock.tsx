import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Icon } from '@/components/Icon';
import type { Theme } from '@/design/theme';
import { controlPressedOpacity, radius, spacing, touchTarget, touchTargetAndroid } from '@/design/tokens';
import type { Attachment, SketchDocument } from '@/domain/types';
import { relativeToUri } from '@/infrastructure/files/fileStore';
import { clampWidthScale } from '@/domain/mediaTokens';
import { paddedSketchBounds } from '@/domain/sketch';
import { resizeMediaScale } from './mediaInteraction';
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
  onRemove?: () => void;
  onWidthChange?: (scale: number) => void;
}

/**
 * Medio nativo dentro del documento: imagen a proporción original, boceto sobre el papel
 * o archivo discreto. Sin contenedores grises, sin nombres ni tamaños permanentes.
 */
export function NativeMediaBlock({
  attachment, sketchDoc, widthScale, mediaWidth, theme, selected, readOnly = false,
  onSelect, onOpen, onRemove, onWidthChange,
}: NativeMediaBlockProps) {
  const c = theme.colors;
  const [imageStatus, setImageStatus] = useState<{ uri: string; ratio?: number; error?: boolean } | null>(null);
  const ratio = imageStatus?.uri === attachment.localUri ? imageStatus.ratio ?? 1.5 : 1.5;
  const imageError = imageStatus?.uri === attachment.localUri && imageStatus.error;
  const committedScale = clampWidthScale(widthScale);
  const [draftScale, setDraftScale] = useState<number | null>(null);
  const scale = selected && !readOnly ? draftScale ?? committedScale : committedScale;
  const width = Math.min(mediaWidth, Math.max(1, Math.round(mediaWidth * scale)));
  const resizing = useRef<{ start: number; available: number; cancelled: boolean } | null>(null);
  const targetSize = Platform.OS === 'android' ? touchTargetAndroid : touchTarget;
  const altText = (attachment.altText ?? '').trim();
  const attachName = (attachment.name ?? '').trim();
  const imageLabel = altText || (attachName ? `Imagen: ${attachName}` : 'Imagen adjunta');
  const sketchLabel = altText || (attachName && attachName.toLowerCase() !== 'boceto' ? `Boceto: ${attachName}` : 'Boceto');
  const fileLabel = `Archivo: ${attachName || 'adjunto'}${altText ? `. ${altText}` : ''}`;
  const fileReadOnlyLabel = `Archivo adjunto: ${attachName || 'adjunto'}${altText ? `. ${altText}` : ''}`;
  const selectHint = selected
    ? 'Toca para abrir'
    : 'Toca para seleccionar y mostrar las herramientas';
  const mediaActions = [
    ...(onOpen ? [{ name: 'open', label: 'Abrir' }] : []),
    ...(onRemove ? [{ name: 'remove', label: 'Retirar medio' }] : []),
  ];
  const handleAccessibilityAction = (actionName: string) => {
    if (actionName === 'open' || actionName === 'activate') onOpen?.();
    else if (actionName === 'remove') onRemove?.();
  };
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
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderWidth: 2, borderColor: c.accent, borderRadius: radius.card }]} />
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
        <View pointerEvents="none" style={{width:12,height:20,borderRadius:radius.full,backgroundColor:c.surface,borderWidth:1.5,borderColor:c.accent}} />
      </View> : null}
    </View>
  ) : null;

  const handlePress = () => {
    if (readOnly) return;
    if (selected) {
      onOpen?.();
    } else {
      onSelect?.();
    }
  };

  if (attachment.kind === 'file') {
    const row = (
      <View
        style={[
          styles.fileRow,
          selected && !readOnly ? { backgroundColor: c.accentSoft, borderRadius: radius.control } : null,
        ]}
      >
        <Icon name="file" size={theme.iconSizes.md} color={c.text} />
        <Text style={[theme.typography.noteBody, { color: c.text, flexShrink: 1 }]} numberOfLines={2}>
          {attachment.name}
        </Text>
      </View>
    );
    const fileBody = readOnly ? (
      <View style={styles.wrap} accessible accessibilityRole="text" accessibilityLabel={fileReadOnlyLabel}>{row}</View>
    ) : (
      <View style={styles.wrap}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={fileLabel}
          accessibilityHint={selectHint}
          accessibilityState={{ selected }}
          accessibilityActions={mediaActions}
          onAccessibilityAction={event => handleAccessibilityAction(event.nativeEvent.actionName)}
          onPress={handlePress}
          android_ripple={{ color: c.subtle }}
          style={({ pressed }) => [styles.filePress, pressed && !selected ? { backgroundColor: c.subtle } : null]}
        >
          {row}
        </Pressable>
      </View>
    );
    return fileBody;
  }

  if (attachment.kind === 'sketch') {
    // El boceto se funde con el papel: sin fondo ni marco. Encuadramos el
    // contenido real (con margen) para que el trazo ocupe el ancho de la columna
    // en lugar de perderse dentro de la hoja de 1000 x 1000.
    const minSketchHeight = 180;
    const sketchBounds = sketchDoc ? paddedSketchBounds(sketchDoc, 0.06) : null;
    const boundsWidth = sketchBounds ? Math.max(1, sketchBounds.maxX - sketchBounds.minX) : 1;
    const boundsHeight = sketchBounds ? Math.max(1, sketchBounds.maxY - sketchBounds.minY) : 1;
    const height = sketchBounds
      ? Math.max(minSketchHeight, Math.min(Math.round(width * 1.5), Math.round(width * (boundsHeight / boundsWidth))))
      : minSketchHeight;
    const visual = sketchDoc ? (
      <SketchPreview
        doc={sketchDoc}
        width={width}
        height={height}
        background={null}
        foreground={c.text}
        geometryColor={c.text}
        minStrokeWidth={1.5}
        bounds={sketchBounds ?? undefined}
      />
    ) : (
      <View style={{ width, minHeight: 48, justifyContent: 'center' }}><Text style={[theme.typography.metadata, { color: c.muted }]}>Boceto no disponible</Text></View>
    );
    if (readOnly) {
      return (
        <View style={[styles.wrap, styles.mediaWrap]} accessible accessibilityRole="image" accessibilityLabel={sketchLabel}>
          {visual}
        </View>
      );
    }
    return (
      <View style={[styles.wrap, styles.mediaWrap]}>
        <View style={styles.mediaPress}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={sketchLabel}
          accessibilityHint={selectHint}
          accessibilityState={{ selected }}
          accessibilityActions={mediaActions}
          onAccessibilityAction={event => handleAccessibilityAction(event.nativeEvent.actionName)}
          onPress={handlePress}
          android_ripple={{ color: c.subtle }}
          style={({ pressed }) => [styles.mediaPress, pressed && !selected ? { opacity: controlPressedOpacity } : null]}
        >
          {visual}
        </Pressable>
        {selection}
        </View>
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
      <View style={[styles.wrap, styles.mediaWrap]} accessible accessibilityRole="image" accessibilityLabel={imageLabel}>
        {image}
      </View>
    );
  }
  return (
    <View style={[styles.wrap, styles.mediaWrap]}>
      <View style={styles.mediaPress}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={imageLabel}
        accessibilityHint={selectHint}
        accessibilityState={{ selected }}
        accessibilityActions={mediaActions}
        onAccessibilityAction={event => handleAccessibilityAction(event.nativeEvent.actionName)}
        onPress={handlePress}
        android_ripple={{ color: c.subtle }}
        style={({ pressed }) => [styles.mediaPress, pressed && !selected ? { opacity: controlPressedOpacity } : null]}
      >
        {image}
      </Pressable>
      {selection}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', marginBottom: spacing.lg },
  mediaWrap: { alignItems: 'flex-start' },
  mediaPress: { alignSelf: 'flex-start' },
  resizeTarget: { position:'absolute', justifyContent:'center', alignItems:'flex-end', zIndex:1 },
  filePress: { minHeight: Platform.OS === 'android' ? touchTargetAndroid : touchTarget, minWidth: Platform.OS === 'android' ? touchTargetAndroid : touchTarget, justifyContent: 'center' },
  fileRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: Platform.OS === 'android' ? touchTargetAndroid : touchTarget, paddingVertical: spacing.xs },
});
