import React from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReducedMotion } from 'react-native-reanimated';
import { radius } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { IconButton } from './buttons';

interface CenteredModalProps {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  testID?: string;
}

/** Diálogo modal centrado y accesible para opciones y formularios breves. */
export function CenteredModal({ visible, title, onClose, children, footer, testID }: CenteredModalProps) {
  const theme = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  return (
    <Modal visible={visible} transparent animationType={reduceMotion ? 'none' : 'fade'} onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View
          style={[
            styles.backdrop,
            {
              backgroundColor: c.backdrop,
              paddingTop: insets.top + 24,
              paddingBottom: insets.bottom + 24,
            },
          ]}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessible={false} importantForAccessibility="no" />
          <View
            testID={testID}
            accessibilityViewIsModal
            onAccessibilityEscape={onClose}
            style={[styles.dialog, { backgroundColor: c.surface, borderColor: c.divider }]}
          >
            <View style={[styles.header, { borderBottomColor: c.divider }]}>
              <Text style={[theme.typography.noteHeading, { color: c.text, fontSize: 20, lineHeight: 26, flex: 1 }]} accessibilityRole="header">
                {title}
              </Text>
              <IconButton icon="close" label="Cerrar" onPress={onClose} size={44} />
            </View>
            <ScrollView
              style={styles.scroll}
              contentContainerStyle={styles.content}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {children}
            </ScrollView>
            {footer ? <View style={[styles.footer, { borderTopColor: c.divider }]}>{footer}</View> : null}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  backdrop: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 20 },
  dialog: {
    width: '100%', maxWidth: 400, maxHeight: '100%', borderRadius: radius.sheet, borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden', elevation: 12, shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 20, shadowOffset: { width: 0, height: 10 },
  },
  header: {
    flexDirection: 'row', alignItems: 'center', paddingLeft: 20, paddingRight: 8, paddingTop: 12, paddingBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth, gap: 8,
  },
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 18, gap: 12 },
  footer: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 14, gap: 8, borderTopWidth: StyleSheet.hairlineWidth },
});
