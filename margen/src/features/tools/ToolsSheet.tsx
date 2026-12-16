import React, { useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/buttons';
import { Icon } from '@/components/Icon';
import { focusRingStyle, useFocusRing } from '@/components/interaction';
import { SectionLabel } from '@/components/SectionLabel';
import { Sheet } from '@/components/Sheet';
import { StatTile } from '@/components/StatTile';
import { radius, spacing, touchTarget, touchTargetAndroid } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import type { Edge, NoteWithPlacement } from '@/domain/types';
import {
  buildToolsHub,
  buildToolsStats,
  formatConnectionCount,
  formatMediaNoteCount,
  formatNoteCount,
  formatReadingTime,
  formatToolsNumber,
  TOOLS_VISIBLE_DUPLICATES,
  type ToolsDuplicateEntry,
  type ToolsHub,
  type ToolsTagEntry,
  type ToolsTemplateEntry,
} from './toolsPresentation';

const minimumTarget = Platform.OS === 'android' ? touchTargetAndroid : touchTarget;

export interface ToolsSheetProps {
  visible: boolean;
  onClose: () => void;
  notes: NoteWithPlacement[];
  edges: Edge[];
  onOpenTag: (label: string) => void;
  onNewNoteWithTemplate: (templateId: string) => void;
  onOpenNote: (noteId: string) => void;
  onLocateNote: (noteId: string) => void;
}

/** Centro de herramientas del espacio: resumen, etiquetas, plantillas, duplicados y notas conectadas. */
export function ToolsSheet(props: ToolsSheetProps) {
  if (!props.visible) return null;
  // Al cerrarse se desmonta y el plegado de duplicados vuelve a su estado inicial.
  return <ToolsSheetInner {...props} />;
}

function ToolsSheetInner({
  onClose,
  notes,
  edges,
  onOpenTag,
  onNewNoteWithTemplate,
  onOpenNote,
  onLocateNote,
}: ToolsSheetProps) {
  const theme = useTheme();
  const c = theme.colors;
  const hub = useMemo<ToolsHub>(() => buildToolsHub(notes, edges), [notes, edges]);
  const stats = useMemo(() => buildToolsStats(hub.summary), [hub.summary]);
  const [showAllDuplicates, setShowAllDuplicates] = useState(false);
  const { summary, tags, templates, duplicates } = hub;
  const visibleDuplicates = showAllDuplicates ? duplicates : duplicates.slice(0, TOOLS_VISIBLE_DUPLICATES);
  const hasMoreDuplicates = duplicates.length > TOOLS_VISIBLE_DUPLICATES;

  return (
    <Sheet visible title="Herramientas" onClose={onClose} testID="tools-sheet">
      <View style={styles.section}>
        <SectionLabel label="Resumen" />
        <View style={styles.statGrid}>
          {stats.map((stat) => (
            <StatTile key={stat.key} label={stat.label} value={stat.value} style={styles.statTile} />
          ))}
        </View>
        <View style={styles.readingRow}>
          <Icon name="clock" size={theme.iconSizes.sm} color={c.muted} />
          <Text style={[theme.typography.metadata, { color: c.muted, flexShrink: 1 }]}>
            Tiempo de lectura estimado: {formatReadingTime(summary.readingMinutes)}
            {summary.notesWithMedia > 0 ? ` · ${formatMediaNoteCount(summary.notesWithMedia)}` : ''}
          </Text>
        </View>
        {summary.noteCount === 0 ? (
          <Text style={[theme.typography.metadata, { color: c.muted }]}>
            Este espacio aún no tiene notas. Crea una o empieza con una plantilla.
          </Text>
        ) : null}
      </View>

      <View style={styles.section}>
        <SectionLabel label="Etiquetas" />
        {tags.length === 0 ? (
          <Text style={[theme.typography.metadata, { color: c.muted }]}>
            Añade #etiquetas en tus notas para verlas aquí.
          </Text>
        ) : (
          <View style={styles.chips}>
            {tags.map((tag) => (
              <TagChip key={tag.key} tag={tag} onPress={() => onOpenTag(tag.label)} />
            ))}
          </View>
        )}
      </View>

      <View style={styles.section}>
        <SectionLabel label="Plantillas" />
        <View>
          {templates.map((template, index) => (
            <TemplateRow
              key={template.id}
              template={template}
              last={index === templates.length - 1}
              onPress={() => onNewNoteWithTemplate(template.id)}
            />
          ))}
        </View>
      </View>

      <View style={styles.section}>
        <SectionLabel label="Duplicados" />
        {duplicates.length === 0 ? (
          <Text style={[theme.typography.metadata, { color: c.muted }]}>
            {summary.noteCount < 2
              ? 'Cuando tengas varias notas parecidas aparecerán aquí.'
              : 'No se encontraron posibles duplicados.'}
          </Text>
        ) : (
          <View>
            {visibleDuplicates.map((entry, index) => (
              <DuplicatePairRow
                key={entry.key}
                entry={entry}
                last={index === visibleDuplicates.length - 1}
                onOpenNote={onOpenNote}
                onLocateNote={onLocateNote}
              />
            ))}
            {hasMoreDuplicates && !showAllDuplicates ? (
              <Button
                label="Mostrar más"
                variant="secondary"
                onPress={() => setShowAllDuplicates(true)}
                style={styles.moreButton}
                testID="tools-duplicates-more"
              />
            ) : null}
          </View>
        )}
      </View>

      <View style={styles.section}>
        <SectionLabel label="Más conectadas" />
        {summary.mostConnectedNotes.length === 0 ? (
          <Text style={[theme.typography.metadata, { color: c.muted }]}>
            Conecta notas para ver aquí las más conectadas.
          </Text>
        ) : (
          <View>
            {summary.mostConnectedNotes.map((entry, index) => (
              <NoteLinkRow
                key={entry.noteId}
                title={entry.title}
                meta={formatConnectionCount(entry.connectionCount)}
                last={index === summary.mostConnectedNotes.length - 1}
                onOpen={() => onOpenNote(entry.noteId)}
                onLocate={() => onLocateNote(entry.noteId)}
              />
            ))}
          </View>
        )}
      </View>
    </Sheet>
  );
}

function TagChip({ tag, onPress }: { tag: ToolsTagEntry; onPress: () => void }) {
  const theme = useTheme();
  const c = theme.colors;
  const { focused, onFocus, onBlur } = useFocusRing();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Abrir etiqueta ${tag.label}. ${formatNoteCount(tag.count)}`}
      onPress={onPress}
      onFocus={onFocus}
      onBlur={onBlur}
      android_ripple={{ color: c.subtle }}
      style={({ pressed }) => [
        styles.chip,
        {
          minHeight: minimumTarget,
          borderColor: c.controlBorder,
          backgroundColor: pressed ? c.subtle : c.surface,
        },
        focusRingStyle(c.accent, focused),
      ]}
    >
      <Text style={[theme.typography.label, { color: c.accent }]}>{tag.label}</Text>
      <Text style={[theme.typography.metadata, { color: c.muted }]}>{formatToolsNumber(tag.count)}</Text>
    </Pressable>
  );
}

function TemplateRow({
  template,
  last,
  onPress,
}: {
  template: ToolsTemplateEntry;
  last: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const c = theme.colors;
  const { focused, onFocus, onBlur } = useFocusRing();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Nueva nota con plantilla ${template.label}. ${template.description}`}
      onPress={onPress}
      onFocus={onFocus}
      onBlur={onBlur}
      android_ripple={{ color: c.subtle }}
      style={({ pressed }) => [
        styles.listRow,
        {
          borderBottomColor: last ? 'transparent' : c.divider,
          backgroundColor: pressed ? c.subtle : 'transparent',
        },
        focusRingStyle(c.accent, focused, -2),
      ]}
    >
      <View style={styles.rowIcon}>
        <Icon name={template.icon} size={theme.iconSizes.lg} color={c.text} />
      </View>
      <View style={styles.rowText}>
        <Text style={[theme.typography.rowLabel, { color: c.text }]}>{template.label}</Text>
        <Text style={[theme.typography.metadata, { color: c.muted, marginTop: 2 }]} numberOfLines={2}>
          {template.description}
        </Text>
      </View>
      <Icon name="plus" size={theme.iconSizes.md} color={c.muted} />
    </Pressable>
  );
}

function DuplicatePairRow({
  entry,
  last,
  onOpenNote,
  onLocateNote,
}: {
  entry: ToolsDuplicateEntry;
  last: boolean;
  onOpenNote: (noteId: string) => void;
  onLocateNote: (noteId: string) => void;
}) {
  const theme = useTheme();
  const c = theme.colors;
  return (
    <View style={[styles.pair, { borderBottomColor: last ? 'transparent' : c.divider }]}>
      <Text style={[theme.typography.caption, styles.pairQuestion, { color: c.muted }]}>¿Son la misma idea?</Text>
      <NoteLinkRow
        title={entry.aTitle}
        last={false}
        onOpen={() => onOpenNote(entry.aId)}
        onLocate={() => onLocateNote(entry.aId)}
      />
      <NoteLinkRow
        title={entry.bTitle}
        last
        onOpen={() => onOpenNote(entry.bId)}
        onLocate={() => onLocateNote(entry.bId)}
      />
    </View>
  );
}

function NoteLinkRow({
  title,
  meta,
  last,
  onOpen,
  onLocate,
}: {
  title: string;
  meta?: string;
  last: boolean;
  onOpen: () => void;
  onLocate: () => void;
}) {
  const theme = useTheme();
  const c = theme.colors;
  const openRing = useFocusRing();
  const locateRing = useFocusRing();
  const openLabel = meta ? `Abrir ${title}. ${meta}` : `Abrir ${title}`;
  return (
    <View style={[styles.noteRow, { borderBottomColor: last ? 'transparent' : c.divider }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={openLabel}
        onPress={onOpen}
        onFocus={openRing.onFocus}
        onBlur={openRing.onBlur}
        android_ripple={{ color: c.subtle }}
        style={({ pressed }) => [
          styles.noteMain,
          { minHeight: minimumTarget, backgroundColor: pressed ? c.subtle : 'transparent' },
          focusRingStyle(c.accent, openRing.focused, -2),
        ]}
      >
        <Text style={[theme.typography.label, { color: c.text }]} numberOfLines={2}>
          {title}
        </Text>
        {meta ? (
          <Text style={[theme.typography.caption, { color: c.muted, marginTop: 2 }]}>{meta}</Text>
        ) : null}
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Localizar ${title} en el lienzo`}
        onPress={onLocate}
        onFocus={locateRing.onFocus}
        onBlur={locateRing.onBlur}
        android_ripple={{ color: c.subtle }}
        style={({ pressed }) => [
          styles.locate,
          { minHeight: minimumTarget, minWidth: minimumTarget, backgroundColor: pressed ? c.subtle : 'transparent' },
          focusRingStyle(c.accent, locateRing.focused),
        ]}
      >
        <Text style={[theme.typography.label, { color: c.accent }]} numberOfLines={1}>
          Localizar
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  statGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: spacing.md,
    rowGap: spacing.md,
  },
  statTile: { flexBasis: '47%', flexGrow: 1 },
  readingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingTop: 2,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    borderRadius: radius.full,
    borderWidth: 1,
    overflow: 'hidden',
  },
  listRow: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowIcon: { width: 24, alignItems: 'center', justifyContent: 'center' },
  rowText: { flex: 1, minWidth: 0 },
  pair: { paddingTop: spacing.xs, borderBottomWidth: StyleSheet.hairlineWidth },
  pairQuestion: { paddingVertical: spacing.xs },
  noteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  noteMain: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
    borderRadius: radius.sm,
  },
  locate: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
    borderRadius: radius.sm,
  },
  moreButton: { marginTop: spacing.sm },
});
