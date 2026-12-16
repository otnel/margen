import { useCallback, useEffect, useRef } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

/**
 * Anuncia texto a VoiceOver/TalkBack. `accessibilityLiveRegion` solo funciona en
 * Android; este hook cubre iOS y evita repetir el mismo mensaje seguido.
 */
export function useAnnounce(): (message: string) => void {
  const lastRef = useRef<{ message: string; at: number } | null>(null);

  useEffect(() => () => {
    lastRef.current = null;
  }, []);

  return useCallback((message: string) => {
    const text = message.trim();
    if (!text) return;
    const now = Date.now();
    const last = lastRef.current;
    if (last && last.message === text && now - last.at < 1500) return;
    lastRef.current = { message: text, at: now };
    try {
      if (Platform.OS === 'ios' && typeof AccessibilityInfo.announceForAccessibilityWithOptions === 'function') {
        AccessibilityInfo.announceForAccessibilityWithOptions(text, { queue: true });
      } else {
        AccessibilityInfo.announceForAccessibility(text);
      }
    } catch {
      AccessibilityInfo.announceForAccessibility(text);
    }
  }, []);
}

/** Anuncia cuando `message` cambia y no está vacío. */
export function useAnnounceChange(message: string | null | undefined): void {
  const announce = useAnnounce();
  const previous = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (message === previous.current) return;
    previous.current = message;
    if (message) announce(message);
  }, [message, announce]);
}
