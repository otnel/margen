import React, { useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { IconButton } from '@/components/buttons';
import { useTheme } from '@/design/theme';
import { touchTarget, touchTargetAndroid } from '@/design/tokens';
import { normalizeText } from '@/domain/text';
import type { FormatResult } from '@/domain/markdown';
import { listWritingCandidates } from '@/infrastructure/db/repository';
import { commands, filterChoices, replaceTrigger, runCommand, writingChoices, type Choice, type Command, type Trigger } from './commands';

const emojis = ['💡', '✅', '📌', '📝', '✨', '🎯', '❤️', '😊', '🔥', '🌱', '🚀', '⭐', '🔍', '👀', '🧠', '📚'];
const ios = Platform.OS === 'ios';
const target = ios ? touchTarget : touchTargetAndroid;

interface Props {
  body: string;
  trigger: Trigger;
  noteId: string;
  workspaceId: string;
  bottomInset: number;
  onApply: (edit: FormatResult) => void;
  onDismiss: () => void;
}

export function WritingBar({ body, trigger, noteId, workspaceId, bottomInset, onApply, onDismiss }: Props) {
  const theme = useTheme(), c = theme.colors;
  const [submenu, setSubmenu] = useState<'Emoji' | 'Sugerir' | null>(null);
  const [message, setMessage] = useState('');
  const [candidates, setCandidates] = useState<Choice[] | null>(null);
  const suggest = submenu === 'Sugerir';
  const needsNotes = suggest || trigger.kind !== '/';
  const context = needsNotes ? replaceTrigger(body, trigger, '').text : '';
  useEffect(() => {
    if (!needsNotes) return;
    let active = true;
    writingChoices(trigger.kind, context, listWritingCandidates(workspaceId, noteId), () => active).then(
      notes => { if (active) setCandidates(notes); },
      () => { if (active) setMessage('No se pudieron leer las notas. Vuelve a intentarlo.'); },
    );
    return () => { active = false; };
  }, [needsNotes, noteId, workspaceId, context, trigger.kind]);

  const choices = useMemo(() => candidates && needsNotes
    ? filterChoices(candidates, trigger) : [], [candidates, needsNotes, trigger]);
  const matches = commands.filter(cmd => normalizeText(cmd).startsWith(trigger.query));
  const emojiMode = submenu === 'Emoji';
  function execute(cmd: Command) {
    setMessage('');
    if (cmd === 'Emoji' || cmd === 'Sugerir') {
      setSubmenu(cmd);
      return;
    }
    const result = runCommand(body, trigger, cmd);
    if (result) onApply(result);
    else setMessage('Escribe algo para resumir.');
  }

  function item(label: string, action: () => void, hint?: string, key = label) {
    return <Pressable key={key} accessibilityRole="button" accessibilityLabel={hint ? label + ', coincide en ' + hint : label}
      onPress={action} android_ripple={{ color: c.accentSoft }}
      style={({ pressed }) => [styles.option, { backgroundColor: ios && pressed ? c.accentSoft : 'transparent' }]}>
      <Text numberOfLines={1} style={[theme.typography.label, { color: c.text, fontSize: emojiMode ? 23 : 16 }]}>{label}</Text>
      {hint ? <Text numberOfLines={1} style={[theme.typography.caption, { color: c.muted }]}>{hint}</Text> : null}
    </Pressable>;
  }

  const empty = !candidates ? 'Buscando…' : suggest ? 'Sin coincidencias en otras notas.'
    : trigger.kind === '#' ? 'Escribe la etiqueta y deja un espacio.' : 'No hay otras notas que coincidan.';
  const info = message || (needsNotes && !choices.length ? empty : !needsNotes && !emojiMode && !matches.length ? 'Sin comandos' : '');
  return <View style={[styles.bar, { backgroundColor: c.canvas, borderColor: c.divider, paddingBottom: bottomInset }]}>
    <ScrollView key={submenu ?? trigger.kind} horizontal keyboardShouldPersistTaps="always" style={{ flex: 1 }}
      contentContainerStyle={styles.items} accessibilityLabel="Opciones de escritura">
      {info ? <Text accessibilityLiveRegion="polite" style={[theme.typography.label, { color: c.muted, paddingHorizontal: 12 }]}>{info}</Text>
        : emojiMode ? emojis.map(symbol => item(symbol, () => onApply(replaceTrigger(body, trigger, symbol))))
        : needsNotes ? choices.slice(0, 30).map(({ label, value, hint }) => item(label,
          () => onApply(replaceTrigger(body, trigger, value + (/\s/.test(body[trigger.end] ?? '') ? '' : ' '))), hint, value))
        : matches.map(cmd => item(cmd, () => execute(cmd)))}
    </ScrollView>
    <IconButton icon={submenu ? 'chevron-left' : 'close'} label={submenu ? 'Volver a comandos' : 'Cerrar sugerencias'}
      onPress={() => { if (submenu) { setSubmenu(null); setMessage(''); } else onDismiss(); }} />
  </View>;
}

const styles = StyleSheet.create({
  bar: { width: '100%', maxWidth: 720, alignSelf: 'center', flexDirection: 'row', alignItems: 'center',
    paddingTop: 4, paddingHorizontal: 8, borderTopWidth: StyleSheet.hairlineWidth },
  items: { alignItems: 'center' },
  option: { minHeight: target, minWidth: target, maxWidth: 240, alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 12, paddingVertical: 4, borderRadius: ios ? 8 : 12, borderCurve: 'continuous', overflow: 'hidden' },
});
