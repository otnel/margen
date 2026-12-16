import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { IconButton } from '@/components/buttons';
import { useTheme, type Theme } from '@/design/theme';
import { layout, radius, spacing, touchTarget, touchTargetAndroid } from '@/design/tokens';
import { normalizeText } from '@/domain/text';
import type { FormatResult } from '@/domain/markdown';
import { listWritingCandidates } from '@/infrastructure/db/repository';
import { commands, filterChoices, replaceTrigger, runCommand, writingChoices, type Choice, type Command, type Trigger } from './commands';

const emojis = ['💡', '✅', '📌', '📝', '✨', '🎯', '❤️', '😊', '🔥', '🌱', '🚀', '⭐', '🔍', '👀', '🧠', '📚'] as const;
const ios = Platform.OS === 'ios';
const target = ios ? touchTarget : touchTargetAndroid;
const notesError = 'No se pudieron leer las notas. Vuelve a intentarlo.';

interface Props {
  body: string;
  trigger: Trigger;
  noteId: string;
  workspaceId: string;
  bottomInset: number;
  onApply: (edit: FormatResult) => void;
  onDismiss: () => void;
}

type PickKind = 'emoji' | 'note' | 'command';

interface OptionRowProps {
  label: string;
  value: string;
  kind: PickKind;
  hint?: string;
  emojiMode: boolean;
  theme: Theme;
  onPick: (kind: PickKind, value: string) => void;
}

const OptionRow = React.memo(function OptionRow({ label, value, kind, hint, emojiMode, theme, onPick }: OptionRowProps) {
  const c = theme.colors;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={hint ? label + ', coincide en ' + hint : label}
      onPress={() => onPick(kind, value)}
      android_ripple={{ color: c.accentSoft }}
      style={({ pressed }) => [styles.option, { backgroundColor: ios && pressed ? c.accentSoft : 'transparent' }]}
    >
      <Text numberOfLines={1} style={[theme.typography.label, { color: c.text, fontSize: emojiMode ? 23 : 16 }]}>{label}</Text>
      {hint ? <Text numberOfLines={1} style={[theme.typography.caption, { color: c.muted }]}>{hint}</Text> : null}
    </Pressable>
  );
});

export function WritingBar({ body, trigger, noteId, workspaceId, bottomInset, onApply, onDismiss }: Props) {
  const theme = useTheme(), c = theme.colors;
  const [submenu, setSubmenu] = useState<'Emoji' | 'Sugerir' | null>(null);
  const [message, setMessage] = useState('');
  const [candidates, setCandidates] = useState<Choice[] | null>(null);
  const suggest = submenu === 'Sugerir';
  const triggerKind = trigger.kind;
  const triggerQuery = trigger.query;
  const triggerStart = trigger.start;
  const triggerEnd = trigger.end;
  const needsNotes = suggest || triggerKind !== '/';
  const context = useMemo(
    () => needsNotes ? body.slice(0, triggerStart) + body.slice(triggerEnd) : '',
    [needsNotes, body, triggerStart, triggerEnd],
  );
  useEffect(() => {
    if (!needsNotes) return;
    let active = true;
    writingChoices(triggerKind, context, listWritingCandidates(workspaceId, noteId), () => active).then(
      notes => {
        if (!active) return;
        setCandidates(notes);
        setMessage(current => current === notesError ? '' : current);
      },
      () => { if (active) setMessage(notesError); },
    );
    return () => { active = false; };
  }, [needsNotes, noteId, workspaceId, context, triggerKind]);

  const filterTrigger = useMemo<Trigger>(
    () => ({ start: 0, end: 0, kind: triggerKind, query: triggerQuery }),
    [triggerKind, triggerQuery],
  );
  const choices = useMemo(
    () => candidates && needsNotes ? filterChoices(candidates, filterTrigger) : [],
    [candidates, needsNotes, filterTrigger],
  );
  const matches = useMemo(
    () => commands.filter(cmd => normalizeText(cmd).startsWith(triggerQuery)),
    [triggerQuery],
  );
  const emojiMode = submenu === 'Emoji';

  const latest = useRef({ body, trigger, onApply });
  latest.current = { body, trigger, onApply };
  const pick = useCallback((kind: PickKind, value: string) => {
    const current = latest.current;
    if (kind === 'emoji') {
      current.onApply(replaceTrigger(current.body, current.trigger, value));
      return;
    }
    if (kind === 'note') {
      const suffix = /\s/.test(current.body[current.trigger.end] ?? '') ? '' : ' ';
      current.onApply(replaceTrigger(current.body, current.trigger, value + suffix));
      return;
    }
    setMessage('');
    if (value === 'Emoji' || value === 'Sugerir') {
      setSubmenu(value);
      return;
    }
    const result = runCommand(current.body, current.trigger, value as Command);
    if (result) current.onApply(result);
    else setMessage('Escribe algo para resumir.');
  }, []);

  const empty = !candidates ? 'Buscando…' : suggest ? 'Sin coincidencias en otras notas.'
    : triggerKind === '#' ? 'Escribe la etiqueta y deja un espacio.' : 'No hay otras notas que coincidan.';
  const info = message || (needsNotes && !choices.length ? empty : !needsNotes && !emojiMode && !matches.length ? 'Sin comandos' : '');

  const items = useMemo(() => {
    if (info) {
      return <Text accessibilityLiveRegion="polite" style={[theme.typography.label, { color: c.muted, paddingHorizontal: spacing.md }]}>{info}</Text>;
    }
    if (emojiMode) {
      return emojis.map(symbol => (
        <OptionRow key={symbol} label={symbol} value={symbol} kind="emoji" emojiMode theme={theme} onPick={pick} />
      ));
    }
    if (needsNotes) {
      return choices.slice(0, 30).map(({ label, value, hint }) => (
        <OptionRow key={value} label={label} value={value} kind="note" hint={hint} emojiMode={false} theme={theme} onPick={pick} />
      ));
    }
    return matches.map(cmd => (
      <OptionRow key={cmd} label={cmd} value={cmd} kind="command" emojiMode={false} theme={theme} onPick={pick} />
    ));
  }, [info, emojiMode, needsNotes, choices, matches, theme, pick, c.muted]);

  return <View style={[styles.bar, { backgroundColor: c.canvas, borderColor: c.divider, paddingBottom: bottomInset }]}>
    <ScrollView key={submenu ?? triggerKind} horizontal keyboardShouldPersistTaps="always" style={{ flex: 1 }}
      contentContainerStyle={styles.items} accessibilityLabel="Opciones de escritura">
      {items}
    </ScrollView>
    <IconButton icon={submenu ? 'chevron-left' : 'close'} label={submenu ? 'Volver a comandos' : 'Cerrar sugerencias'}
      onPress={() => { if (submenu) { setSubmenu(null); setMessage(''); } else onDismiss(); }} />
  </View>;
}

const styles = StyleSheet.create({
  bar: { width: '100%', maxWidth: layout.maxReadingColumn, alignSelf: 'center', flexDirection: 'row', alignItems: 'center',
    paddingTop: spacing.xs, paddingHorizontal: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth },
  items: { alignItems: 'center' },
  option: { minHeight: target, minWidth: target, maxWidth: 240, alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: spacing.md, paddingVertical: spacing.xs, borderRadius: ios ? radius.control : radius.lg,
    borderCurve: 'continuous', overflow: 'hidden' },
});
