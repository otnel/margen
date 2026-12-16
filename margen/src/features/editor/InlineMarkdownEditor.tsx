import React, { forwardRef, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, TextInput, View, Text } from 'react-native';
import type { Theme } from '@/design/theme';
import { findMediaRanges } from '@/domain/mediaTokens';
import { documentBlockGap } from './documentPresentation';
import { continueList, liveMarkdown } from './liveMarkdown';
import { spanStyle } from './spanStyle';
import { touchTarget, touchTargetAndroid } from '@/design/tokens';
import { MarkdownPreview, type OpenLink } from './MarkdownPreview';
import { markdownRanges, paragraphInsertion, rangeFromAnchors, replaceSourceRange, type SourceRange } from './sourceRanges';

export interface InlineEditorHandle {
  focus(): void;
  finish(): void;
  /** Abre un párrafo nuevo al final del documento y enfoca la escritura. */
  focusEnd(): void;
  insertParagraphAfter(offset: number): void;
}
interface Props {
  openLink: OpenLink;
  onToggleTask: (offset: number) => void;
  value: string;
  theme: Theme;
  autoFocus: boolean;
  selection?: SourceRange;
  onChange: (source: string) => void;
  onEdit: (source: string, selection: SourceRange) => void;
  onSelection: (selection: SourceRange) => void;
  onFocus: () => void;
  onBlur: () => void;
  /** Renderiza un bloque de medio nativo (imagen, boceto o archivo) en su posición del documento. */
  renderMedia?: (attachmentId: string, widthScale: number) => React.ReactNode;
}

const blockTarget = Platform.OS === 'android' ? touchTargetAndroid : touchTarget;
const blockFrame = { minHeight: blockTarget, paddingBottom: documentBlockGap };

interface FlowBlock {
  key: string;
  kind: 'text' | 'media';
  start: number;
  end: number;
  markdown?: string;
  attachmentId?: string;
  widthScale?: number;
}

function buildFlow(value: string): FlowBlock[] {
  const media = findMediaRanges(value);
  const blocks: FlowBlock[] = [];
  const pushText = (start: number, end: number) => {
    if (end <= start) return;
    const chunk = value.slice(start, end);
    if (!chunk.trim()) return;
    for (const r of markdownRanges(chunk)) {
      if (r.end <= r.start) continue;
      blocks.push({
        key: `t${start + r.start}:${start + r.end}`,
        kind: 'text',
        start: start + r.start,
        end: start + r.end,
        markdown: chunk.slice(r.start, r.end),
      });
    }
  };
  let cursor = 0;
  const occurrences = new Map<string, number>();
  for (const m of media) {
    const occurrence = occurrences.get(m.attachmentId) ?? 0;
    occurrences.set(m.attachmentId, occurrence + 1);
    pushText(cursor, m.start);
    blocks.push({
      key: `m:${m.attachmentId}:${occurrence}`,
      kind: 'media',
      start: m.start,
      end: m.end,
      attachmentId: m.attachmentId,
      widthScale: m.widthScale,
    });
    cursor = m.end;
  }
  pushText(cursor, value.length);
  return blocks;
}

/**
 * Documento nativo en bloques: texto Markdown visual y medios integrados en el mismo flujo.
 * El bloque activo se compone con estilos nativos sin perder el texto fuente.
 */
export const InlineMarkdownEditor = forwardRef<InlineEditorHandle, Props>(function InlineMarkdownEditor(
  { value, theme, autoFocus, selection, onChange, onEdit, onSelection, onFocus, onBlur, renderMedia, openLink, onToggleTask }, ref,
) {
  const [anchors, setAnchors] = useState<{ prefix: string; suffix: string } | null>(() =>
    autoFocus ? { prefix: '', suffix: '' } : null,
  );
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const pendingParagraph = useRef(false);
  const [editSession, setEditSession] = useState(0);
  const flow = useMemo(() => buildFlow(value), [value]);
  const active = anchors ? rangeFromAnchors(value, anchors.prefix, anchors.suffix) : null;
  const range = active;

  function activate(r: SourceRange) {
    pendingParagraph.current = false;
    setEditSession(v => v + 1);
    onSelection({ start: r.end, end: r.end });
    setAnchors({ prefix: value.slice(0, r.start), suffix: value.slice(r.end) });
  }

  function insertParagraphAfter(offset: number) {
    // Focus an empty virtual block. Merely tapping to write never dirties the note.
    const at = Math.max(0, Math.min(value.length, offset));
    onSelection({ start: at, end: at });
    setAnchors({ prefix: value.slice(0, at), suffix: value.slice(at) });
    pendingParagraph.current = true;
    setEditSession(v => v + 1);
  }

  function focusEnd() {
    insertParagraphAfter(value.length);
  }

  function focus() {
    if (range) {
      input.current?.focus();
      return;
    }
    const firstText = flow.find((b) => b.kind === 'text');
    if (firstText) activate({ start: firstText.start, end: firstText.end });
    else focusEnd();
  }

  function finish() {
    input.current?.blur();
    pendingParagraph.current = false;
    setAnchors(null);
    onBlur();
  }

  useImperativeHandle(ref, () => ({ focus, finish, focusEnd, insertParagraphAfter }));

  function renderFlow(blocks: FlowBlock[]) {
    return blocks.map((block) => {
      if (block.kind === 'media') {
        return (
          <React.Fragment key={block.key}>
            {(renderMedia && block.attachmentId ? renderMedia(block.attachmentId, block.widthScale ?? 1) : null) ?? (
              <Text style={[theme.typography.metadata, { color: theme.colors.muted, paddingVertical: 12 }]} accessibilityLabel="Medio no disponible">Medio no disponible</Text>
            )}
          </React.Fragment>
        );
      }
      return (
        <Pressable
          key={block.key}
          accessibilityRole="button"
          accessibilityLabel={block.markdown}
          accessibilityHint="Toca para editar este bloque"
          onPress={() => activate({ start: block.start, end: block.end })}
          style={({ pressed }) => [blockFrame, { backgroundColor: pressed ? theme.colors.subtle : 'transparent' }]}
        >
          <MarkdownPreview markdown={block.markdown ?? ''} theme={theme} interactive={false} openLink={openLink}
            onToggleTask={offset => onToggleTask(block.start + offset)} embedded />
        </Pressable>
      );
    });
  }

  const before = range ? flow.filter((b) => b.end <= range.start) : [];
  const after = range ? flow.filter((b) => b.start >= range.end) : [];

  const activeText = range ? value.slice(range.start, range.end) : '';
  const spans = useMemo(() => liveMarkdown(activeText), [activeText]);
  // Fabric adjusts selection while reconciling attributed text. Apply an explicit
  // command's selection after that adjustment, never over a later keystroke.
  const revision = useRef(0);
  const start = range?.start;
  useLayoutEffect(() => {
    if (start == null || !selection || !input.current) return;
    const field = input.current;
    const version = ++revision.current;
    const local = (at: number) => Math.max(0, Math.min(activeText.length, at - start));
    const restore = () => {
      if (input.current === field && revision.current === version) {
        field.setSelection(local(selection.start), local(selection.end));
      }
    };
    requestAnimationFrame(() => Platform.OS === 'ios' ? restore() : requestAnimationFrame(restore));
  }, [activeText, selection, start]);
  const activeEditor = range ? (
          <View key="active-editor" style={blockFrame}>
          <TextInput
            key={`edit-${editSession}`}
            ref={input}
            multiline
            autoFocus
            selectionColor={theme.colors.accent}
            underlineColorAndroid="transparent"
            autoCorrect={false}
            onChangeText={(text) => {
              revision.current++;
              if (pendingParagraph.current && range.start === range.end) {
                if (!text) return;
                const insertion = paragraphInsertion(value, range.start, text);
                pendingParagraph.current = false;
                setAnchors({ prefix: insertion.source.slice(0, insertion.range.start), suffix: insertion.source.slice(insertion.range.end) });
                onChange(insertion.source);
                onSelection({ start: insertion.range.end, end: insertion.range.end });
                return;
              }
              const continued = continueList(activeText, text);
              if (continued) {
                const at = range.start + continued.caret;
                onEdit(replaceSourceRange(value, range, continued.text), { start: at, end: at });
                return;
              }
              onChange(replaceSourceRange(value, range, text));
            }}
            onSelectionChange={(e) =>
              onSelection({ start: range.start + e.nativeEvent.selection.start, end: range.start + e.nativeEvent.selection.end })
            }
            onFocus={onFocus}
            onBlur={onBlur}
            scrollEnabled={false}
            textAlignVertical="top"
            placeholder="Escribe o usa / para ver comandos"
            placeholderTextColor={theme.colors.muted}
            accessibilityLabel="Bloque de nota editable"
            accessibilityHint="Markdown del bloque activo"
            testID="editor-input"
            style={[
              theme.typography.noteBody,
              { color: theme.colors.text, padding: 0, minHeight: range.start === 0 && range.end === 0 ? 160 : blockTarget - documentBlockGap },
            ]}
          >
            <Text>{spans.map((span, i) => <Text key={i} style={spanStyle(span, theme)}>{span.text}</Text>)}</Text>
          </TextInput>
          </View>
  ) : null;
  // A flat sibling list preserves media identity when switching the active block.
  // Previously the before/after branches remounted images and reset loaded ratios.
  return (
    <View style={{ flexGrow: 1 }}>
      {range ? [...renderFlow(before), activeEditor, ...renderFlow(after)] : [...renderFlow(flow),
          <Pressable key="write-end"
            accessibilityRole="button"
            accessibilityLabel="Continuar escribiendo"
            onPress={focusEnd}
            style={{ minHeight: 48, flexGrow: 1, paddingVertical: 8 }}
          >
            {!value.trim() ? (
              <Text style={[theme.typography.noteBody, { color: theme.colors.muted }]}>Escribe o usa / para ver comandos</Text>
            ) : null}
          </Pressable>
      ]}
    </View>
  );
});
