import React, { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { IconButton } from '@/components/buttons';
import { useTheme } from '@/design/theme';
import { timingConfig, timingConfigFor } from '@/design/motion';
import { motionCurves, motionDurations } from '@/design/tokens';
import { useAnnounceChange } from '@/hooks/useAnnounce';
import type { Attachment } from '@/domain/types';
import { relativeToUri } from '@/infrastructure/files/fileStore';

const SUPPORTED_ORIENTATIONS: (
  'portrait' | 'portrait-upside-down' | 'landscape' | 'landscape-left' | 'landscape-right'
)[] = ['portrait', 'portrait-upside-down', 'landscape', 'landscape-left', 'landscape-right'];

function viewerLabel(att: Attachment): string {
  return (att.altText ?? '').trim() || (att.name ?? '').trim() || 'Imagen';
}

export interface ImageViewerProps {
  attachment: Attachment | null;
  onClose: () => void;
  onShare?: (att: Attachment) => void;
}

/** Visor de imagen a pantalla completa con fundido breve, Reduce Motion y área segura. */
export function ImageViewer({ attachment, onClose, onShare }: ImageViewerProps) {
  const theme = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const [mounted, setMounted] = useState(!!attachment);
  const [shown, setShown] = useState<Attachment | null>(attachment);
  const progress = useSharedValue(0);
  useAnnounceChange(attachment ? `Vista previa: ${viewerLabel(attachment)}` : null);

  useEffect(() => {
    if (attachment) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- keep media visible during the fade transition
      setShown(attachment);
      if (!mounted) {
        progress.value = reduceMotion ? 1 : 0;
        setMounted(true);
        return;
      }
      progress.value = reduceMotion
        ? 1
        : withTiming(1, timingConfig('transition'));
      return;
    }
    if (!mounted) return;
    if (reduceMotion) {
      progress.value = 0;
      setMounted(false);
      return;
    }
    progress.value = withTiming(
      0,
      timingConfigFor(motionDurations.feedback, motionCurves.standardAccelerate),
      (finished) => {
        'worklet';
        if (finished) runOnJS(setMounted)(false);
      },
    );
  }, [attachment, mounted, reduceMotion, progress]);

  const fadeStyle = useAnimatedStyle(() => ({ opacity: progress.value }));
  const requestClose = useCallback(() => {
    if (attachment) onClose();
  }, [attachment, onClose]);
  const titleLabel = shown ? viewerLabel(shown) : 'Imagen';
  const imageLabel = shown ? (shown.altText ?? '').trim() || 'Imagen' : 'Imagen';

  return (
    <Modal
      visible={mounted}
      transparent
      animationType="none"
      onRequestClose={requestClose}
      statusBarTranslucent
      navigationBarTranslucent
      supportedOrientations={SUPPORTED_ORIENTATIONS}
    >
      {mounted ? <StatusBar style="light" /> : null}
      <View
        style={styles.root}
        role="dialog"
        accessibilityLabel={titleLabel}
        accessibilityViewIsModal
        onAccessibilityEscape={requestClose}
      >
        <Animated.View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { backgroundColor: c.mediaBackdrop }, fadeStyle]}
        />
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={requestClose}
          accessibilityRole="button"
          accessibilityLabel="Cerrar imagen"
        />
        <Animated.View
          pointerEvents="box-none"
          style={[
            styles.content,
            { paddingTop: insets.top + 8, paddingLeft: insets.left + 12, paddingRight: insets.right + 12 },
            fadeStyle,
          ]}
        >
          <View style={styles.header}>
            <Text
              accessibilityRole="header"
              style={[theme.typography.label, { color: c.onMedia, flex: 1 }]}
              numberOfLines={2}
            >
              {shown?.name ?? ''}
            </Text>
            {shown && shown.kind === 'image' ? (
              <IconButton
                icon="share"
                label="Compartir imagen"
                color={c.onMedia}
                onPress={() => onShare?.(shown)}
              />
            ) : null}
            <IconButton icon="close" label="Cerrar vista previa" color={c.onMedia} onPress={requestClose} />
          </View>
          <View pointerEvents="none" style={styles.imageArea}>
            {shown ? (
              <Image
                source={{ uri: relativeToUri(shown.localUri) }}
                style={{ flex: 1 }}
                contentFit="contain"
                accessible
                accessibilityRole="image"
                accessibilityLabel={imageLabel}
              />
            ) : null}
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingBottom: 8, gap: 4 },
  imageArea: { flex: 1 },
});
