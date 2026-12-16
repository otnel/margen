import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { IconButton } from '@/components/buttons';
import { useTheme, type Theme } from '@/design/theme';
import { radius, spacing, touchTarget, touchTargetAndroid } from '@/design/tokens';
import { useAnnounceChange } from '@/hooks/useAnnounce';
import { normalizeText } from '@/domain/text';
import type { FormatResult } from '@/domain/markdown';
import { isNoteTagsReady } from '@/infrastructure/db/database';
import { listTagCandidates, listWritingCandidates } from '@/infrastructure/db/repository';
import { commands, filterChoices, replaceTrigger, runCommand, tagChoices, writingChoices, type Choice, type Command, type Trigger } from './commands';

const emojis = ['💡', '✅', '📌', '📝', '✨', '🎯', '❤️', '😊', '🔥', '🌱', '🚀', '⭐', '🔍', '👀', '🧠', '📚'] as const;
const emojiNames: Record<string, string> = {
  '💡': 'Bombilla',
  '✅': 'Marca de verificación',
  '📌': 'Pin',
  '📝': 'Nota',
  '✨': 'Destellos',
  '🎯': 'Diana',
  '❤️': 'Corazón',
  '😊': 'Sonrisa',
  '🔥': 'Fuego',
  '🌱': 'Brote',
  '🚀': 'Cohete',
  '⭐': 'Estrella',
  '🔍': 'Lupa',
  '👀': 'Ojos',
  '🧠': 'Cerebro',
  '📚': 'Libros',
};
const ios = Platform.OS === 'ios';
const target = ios ? touchTarget : touchTargetAndroid;
const notesError = 'No se pudieron leer las notas. Vuelve a intentarlo.';
/** Espera antes de escanear las candidatas del espacio para no hacerlo por cada letra. */
const SCAN_DEBOUNCE_MS = 180;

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
  /** Nombre legible para lector de pantalla cuando la etiqueta visible es un símbolo. */
  spokenLabel?: string;
  onPick: (kind: PickKind, value: string) => void;
}

const OptionRow = React.memo(function OptionRow({ label, value, kind, hint, emojiMode, theme, spokenLabel, onPick }: OptionRowProps) {
  const c = theme.colors;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={hint ? label + ', coincide en ' + hint : spokenLabel ?? label}
      onPress={() => onPick(kind, value)}
      android_ripple={{ color: c.accentSoft }}
      style={({ pressed }) => [styles.option, { backgroundColor: ios && pressed ? c.accentSoft : 'transparent' }]}
    >
      <Text numberOfLines={2} style={[emojiMode ? theme.typography.sheetTitle : theme.typography.rowLabel, { color: c.text }]}>{label}</Text>
      {hint ? <Text numberOfLines={2} style={[theme.typography.caption, { color: c.muted }]}>{hint}</Text> : null}
    </Pressable>
  );
});

function resultSummary(count: number): string {
  if (count === 0) return 'Sin coincidencias';
  return count === 1 ? '1 sugerencia' : `${count} sugerencias`;
}

export function WritingBar({ body, trigger, noteId, workspaceId, bottomInset, onApply, onDismiss }: Props) {
  const theme = useTheme(), c = theme.colors;
  const [submenu, setSubmenu] = useState<'Emoji' | 'Sugerir' | null>(null);
  const [message, setMessage] = useState('');
  const [scan, setScan] = useState<{ key: string; choices: Choice[] } | null>(null);
  const requestRef = useRef(0);
  const suggest = submenu === 'Sugerir';
  const triggerKind = trigger.kind;
  const triggerQuery = trigger.query;
  const triggerStart = trigger.start;
  const triggerEnd = trigger.end;
  const needsNotes = suggest || triggerKind !== '/';
  const isTag = triggerKind === '#';
  const baseKey = `${workspaceId}|${noteId}|${triggerKind}|${triggerStart}`;
  // Las etiquetas se consultan por prefijo: un tecleo nuevo invalida el escaneo
  // anterior, pero se conservan sus opciones hasta que llega la respuesta.
  const scanKey = isTag ? `${baseKey}|${triggerQuery}` : baseKey;
  // Un disparador nuevo no reutiliza las candidatas del anterior.
  const candidates = scan && (scan.key === scanKey || (isTag && scan.key.startsWith(`${baseKey}|`)))
    ? scan.choices : null;
  const context = useMemo(
    () => needsNotes ? body.slice(0, triggerStart) + body.slice(triggerEnd) : '',
    [needsNotes, body, triggerStart, triggerEnd],
  );
  useEffect(() => {
    if (!needsNotes) return;
    let active = true;
    const request = ++requestRef.current;
    const timer = setTimeout(() => {
      // Mientras el índice `note_tags` se completa tras una actualización, se
      // escanean los cuerpos (ruta existente) para que `#` siga sugiriendo.
      const pending = triggerKind === '#' && isNoteTagsReady()
        ? listTagCandidates(workspaceId, triggerQuery, 30).then(tagChoices)
        : writingChoices(triggerKind, context, listWritingCandidates(workspaceId, noteId), () => active);
      pending.then(
        notes => {
          if (!active || request !== requestRef.current) return;
          setScan({ key: scanKey, choices: notes });
          setMessage(current => current === notesError ? '' : current);
        },
        () => { if (active && request === requestRef.current) setMessage(notesError); },
      );
    }, SCAN_DEBOUNCE_MS);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [needsNotes, noteId, workspaceId, context, triggerKind, triggerQuery, scanKey]);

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
  const resultCount = emojiMode ? emojis.length : needsNotes ? choices.length : matches.length;
  const searching = needsNotes && !candidates;
  const announcement = message || (searching ? '' : resultSummary(resultCount));
  useAnnounceChange(announcement);

  const items = useMemo(() => {
    if (info) {
      return <Text accessibilityLiveRegion="polite" style={[theme.typography.label, { color: c.muted, paddingHorizontal: spacing.md }]}>{info}</Text>;
    }
    if (emojiMode) {
      return emojis.map(symbol => (
        <OptionRow key={symbol} label={symbol} value={symbol} kind="emoji" emojiMode theme={theme} onPick={pick}
          spokenLabel={emojiNames[symbol] ? `Emoji ${emojiNames[symbol]}` : symbol} />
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

  return (
    <View style={[styles.wrap, { paddingBottom: bottomInset }]}>
      <View style={[styles.pill, { backgroundColor: c.surface, borderColor: c.noteHairline }]}>
        <ScrollView key={submenu ?? triggerKind} horizontal keyboardShouldPersistTaps="always" style={{ flex: 1 }}
          contentContainerStyle={styles.items} accessibilityRole="list" accessibilityLabel="Opciones de escritura">
          {items}
        </ScrollView>
        <IconButton icon={submenu ? 'chevron-left' : 'close'} label={submenu ? 'Volver a comandos' : 'Cerrar sugerencias'}
          onPress={() => { if (submenu) { setSubmenu(null); setMessage(''); } else onDismiss(); }} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', paddingHorizontal: spacing.xs },
  pill: { width: '100%', maxWidth: 420, alignSelf: 'center', flexDirection: 'row', alignItems: 'center',
    minHeight: 52, paddingHorizontal: spacing.xs, paddingVertical: spacing.xs, borderRadius: 24,
    borderWidth: 1, marginBottom: 10 },
  items: { alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.xs },
  option: { minHeight: target, minWidth: target, maxWidth: 300, alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: spacing.md, paddingVertical: spacing.xs, borderRadius: radius.pill,
    borderCurve: 'continuous', overflow: 'hidden' },
});
