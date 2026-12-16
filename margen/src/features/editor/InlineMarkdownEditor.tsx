import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, TextInput, View, Text } from 'react-native';
import type { Theme } from '@/design/theme';
import { documentBlockGap } from './documentPresentation';
import { continueList, liveMarkdown } from './liveMarkdown';
import { spanStyle } from './spanStyle';
import { touchTarget, touchTargetAndroid } from '@/design/tokens';
import { MarkdownPreview, type OpenLink } from './MarkdownPreview';
import { paragraphInsertion, replaceSourceRange, type SourceRange } from './sourceRanges';
import { anchorsForRange, resolveAnchorBlock, type EditorAnchors } from './anchorRecovery';
import { buildFlow, type FlowBlock } from './editorFlow';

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

interface FlowTextBlockProps {
  markdown: string;
  start: number;
  end: number;
  theme: Theme;
  openLink: OpenLink;
  onToggleTask: (absoluteOffset: number) => void;
  onActivate: (range: SourceRange) => void;
}

const FlowTextBlock = React.memo(function FlowTextBlock({
  markdown, start, end, theme, openLink, onToggleTask, onActivate,
}: FlowTextBlockProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={markdown}
      accessibilityHint="Toca para editar este bloque"
      onPress={() => onActivate({ start, end })}
      style={({ pressed }) => [blockFrame, { backgroundColor: pressed ? theme.colors.subtle : 'transparent' }]}
    >
      <MarkdownPreview markdown={markdown} theme={theme} interactive={false} openLink={openLink}
        onToggleTask={offset => onToggleTask(start + offset)} embedded />
    </Pressable>
  );
});

/**
 * Documento nativo en bloques: texto Markdown visual y medios integrados en el mismo flujo.
 * El bloque activo se compone con estilos nativos sin perder el texto fuente.
 */
export const InlineMarkdownEditor = forwardRef<InlineEditorHandle, Props>(function InlineMarkdownEditor(
  { value, theme, autoFocus, selection, onChange, onEdit, onSelection, onFocus, onBlur, renderMedia, openLink, onToggleTask }, ref,
) {
  const [anchors, setAnchors] = useState<EditorAnchors | null>(() =>
    autoFocus ? { prefix: '', suffix: '' } : null,
  );
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const pendingParagraph = useRef(false);
  const [editSession, setEditSession] = useState(0);
  const lastSelectionRef = useRef<SourceRange | null>(selection ?? null);
  if (selection) lastSelectionRef.current = selection;
  const valueRef = useRef(value);
  valueRef.current = value;
  const onSelectionRef = useRef(onSelection);
  onSelectionRef.current = onSelection;
  const openLinkRef = useRef(openLink);
  openLinkRef.current = openLink;
  const onToggleTaskRef = useRef(onToggleTask);
  onToggleTaskRef.current = onToggleTask;

  const flow = useMemo(() => buildFlow(value), [value]);
  const resolution = useMemo(
    () => resolveAnchorBlock(value, anchors, selection ?? lastSelectionRef.current),
    [value, anchors, selection],
  );
  const range = resolution?.range ?? null;

  // Después de deshacer/rehacer o una edición externa, re-ancla el bloque recuperado
  // sin tocar editSession: el TextInput activo sigue siendo el mismo.
  useEffect(() => {
    if (resolution?.recovered) setAnchors(resolution.anchors);
  }, [resolution]);

  const activate = useCallback((r: SourceRange) => {
    pendingParagraph.current = false;
    setEditSession(v => v + 1);
    const next = { start: r.end, end: r.end };
    lastSelectionRef.current = next;
    onSelectionRef.current(next);
    setAnchors(anchorsForRange(valueRef.current, r));
  }, []);

  const handleOpenLink = useCallback<OpenLink>((kind, target) => openLinkRef.current(kind, target), []);
  const handleToggleTask = useCallback((offset: number) => onToggleTaskRef.current(offset), []);

  function insertParagraphAfter(offset: number) {
    // Focus an empty virtual block. Merely tapping to write never dirties the note.
    const at = Math.max(0, Math.min(value.length, offset));
    const next = { start: at, end: at };
    lastSelectionRef.current = next;
    onSelection(next);
    setAnchors(anchorsForRange(value, next));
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
        <FlowTextBlock
          key={block.key}
          markdown={block.markdown ?? ''}
          start={block.start}
          end={block.end}
          theme={theme}
          openLink={handleOpenLink}
          onToggleTask={handleToggleTask}
          onActivate={activate}
        />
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
                const next = { start: insertion.range.end, end: insertion.range.end };
                lastSelectionRef.current = next;
                setAnchors(anchorsForRange(insertion.source, insertion.range));
                onChange(insertion.source);
                onSelection(next);
                return;
              }
              const continued = continueList(activeText, text);
              if (continued) {
                const at = range.start + continued.caret;
                const next = { start: at, end: at };
                lastSelectionRef.current = next;
                onEdit(replaceSourceRange(value, range, continued.text), next);
                return;
              }
              onChange(replaceSourceRange(value, range, text));
            }}
            onSelectionChange={(e) => {
              const next = { start: range.start + e.nativeEvent.selection.start, end: range.start + e.nativeEvent.selection.end };
              lastSelectionRef.current = next;
              onSelection(next);
            }}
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
