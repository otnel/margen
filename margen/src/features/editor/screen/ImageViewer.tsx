import React, { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { IconButton } from '@/components/buttons';
import { useTheme } from '@/design/theme';
import { motion } from '@/design/tokens';
import type { Attachment } from '@/domain/types';
import { relativeToUri } from '@/infrastructure/files/fileStore';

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
        : withTiming(1, { duration: motion.transition, easing: Easing.out(Easing.cubic) });
      return;
    }
    if (!mounted) return;
    if (reduceMotion) {
      progress.value = 0;
      setMounted(false);
      return;
    }
    progress.value = withTiming(0, { duration: 160, easing: Easing.in(Easing.cubic) }, (finished) => {
      'worklet';
      if (finished) runOnJS(setMounted)(false);
    });
  }, [attachment, mounted, reduceMotion, progress]);

  const fadeStyle = useAnimatedStyle(() => ({ opacity: progress.value }));
  const requestClose = useCallback(() => {
    if (attachment) onClose();
  }, [attachment, onClose]);

  return (
    <Modal
      visible={mounted}
      transparent
      animationType="none"
      onRequestClose={requestClose}
      statusBarTranslucent
    >
      {mounted ? <StatusBar style="light" /> : null}
      <View
        style={styles.root}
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
          accessible={false}
          importantForAccessibility="no"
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
            <Text style={[theme.typography.label, { color: c.onMedia, flex: 1 }]} numberOfLines={1}>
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
                accessibilityLabel={shown.name}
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
