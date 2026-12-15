import React from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReducedMotion } from 'react-native-reanimated';
import { useTheme } from '@/design/theme';
import { IconButton } from './buttons';

interface SheetProps {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  scroll?: boolean;
  testID?: string;
}

/** Hoja inferior accesible: modal nativo, sin barra de navegación permanente. */
export function Sheet({ visible, title, onClose, children, footer, scroll = true, testID }: SheetProps) {
  const theme = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  return (
    <Modal visible={visible} transparent animationType={reduceMotion ? "none" : "slide"} onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View style={[styles.backdrop, { backgroundColor: c.backdrop }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessible={false} importantForAccessibility="no" />
          <View
            testID={testID}
            accessibilityViewIsModal
            onAccessibilityEscape={onClose}
            style={[styles.panel, { backgroundColor: c.surface, paddingBottom: Math.max(insets.bottom, 12) }]}
          >
            <View style={[styles.header, { borderBottomColor: c.divider }]}>
              <Text style={[theme.typography.noteHeading, { color: c.text, fontSize: 20, lineHeight: 26, flex: 1 }]} accessibilityRole="header">
                {title}
              </Text>
              <IconButton icon="close" label="Cerrar" onPress={onClose} size={44} />
            </View>
            {scroll ? (
              <ScrollView
                style={styles.scroll}
                contentContainerStyle={styles.content}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                {children}
              </ScrollView>
            ) : (
              <View style={[styles.flex, styles.content]}>{children}</View>
            )}
            {footer ? <View style={[styles.footer, { borderTopColor: c.divider }]}>{footer}</View> : null}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  panel: {
    maxHeight: '88%', minHeight: 180, borderTopLeftRadius: 20, borderTopRightRadius: 20, overflow: 'hidden',
  },
  header: {
    flexDirection: 'row', alignItems: 'center', paddingLeft: 20, paddingRight: 8, paddingTop: 12, paddingBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth, gap: 8,
  },
  content: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 16, gap: 12 },
  footer: { paddingHorizontal: 20, paddingTop: 12, gap: 8, borderTopWidth: StyleSheet.hairlineWidth },
});
