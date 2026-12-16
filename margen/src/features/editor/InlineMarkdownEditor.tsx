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
import { scanDocumentLines, stripMediaTokens } from '@/domain/mediaTokens';
import type { InlineSpan } from '@/domain/markdown';
import { stripMarkdownInline } from '@/domain/text';
import { parseMarkdownCached } from './markdownCache';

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
const noBlocks: FlowBlock[] = [];
const noNodes: React.ReactNode[] = [];
/** Altura mínima del bloque vacío inicial: seis líneas de cuerpo y un respiro. */
const emptyBlockMinHeight = (theme: Theme) => theme.typography.noteBody.lineHeight * 6 + theme.spacing.xs;

function spansText(spans: InlineSpan[]): string {
  return spans.map(span => span.text).join('');
}

/** Texto legible del bloque inactivo: contenido renderizado, nunca sintaxis Markdown cruda. */
function plainMarkdownLabel(markdown: string): string {
  const parts: string[] = [];
  for (const block of parseMarkdownCached(markdown)) {
    switch (block.type) {
      case 'media':
      case 'rule':
        break;
      case 'code':
        if (block.text.trim()) parts.push(block.text);
        break;
      case 'callout':
        parts.push(`${block.mark === '!' ? '¡Importante!' : 'Pregunta'}: ${spansText(block.spans)}`);
        break;
      case 'task':
        parts.push(`${block.checked ? 'Tarea completada' : 'Tarea pendiente'}: ${spansText(block.spans)}`);
        break;
      case 'heading':
      case 'quote':
      case 'paragraph':
        parts.push(spansText(block.spans));
        break;
      case 'list':
        for (const item of block.items) parts.push(spansText(item));
        break;
    }
  }
  return parts.join('\n').trim() || stripMarkdownInline(stripMediaTokens(markdown)).trim() || markdown.trim();
}

/** Un bloque es código solo si no contiene ninguna línea de prosa. */
function isCodeOnly(text: string): boolean {
  if (!text.trim()) return false;
  let hasProse = false;
  scanDocumentLines(text, item => {
    if (item.kind === 'text' && item.line.trim()) hasProse = true;
  });
  return !hasProse;
}

interface FlowTextBlockProps {
  blockKey: string;
  markdown: string;
  theme: Theme;
  openLink: OpenLink;
  onToggleTask: (blockKey: string, offset: number) => void;
  onActivate: (blockKey: string) => void;
}

/** Los offsets vigentes se resuelven por clave desde el flujo actual, no como props. */
const FlowTextBlock = React.memo(function FlowTextBlock({
  blockKey, markdown, theme, openLink, onToggleTask, onActivate,
}: FlowTextBlockProps) {
  const plain = useMemo(() => plainMarkdownLabel(markdown), [markdown]);
  const toggleTask = useCallback((offset: number) => onToggleTask(blockKey, offset), [blockKey, onToggleTask]);
  return (
    <Pressable
      accessible={false}
      accessibilityRole="button"
      accessibilityLabel={plain}
      accessibilityHint="Toca para editar este bloque"
      onPress={() => onActivate(blockKey)}
      style={({ pressed }) => [blockFrame, { backgroundColor: pressed ? theme.colors.subtle : 'transparent' }]}
    >
      <MarkdownPreview markdown={markdown} theme={theme} interactive={false} openLink={openLink}
        onToggleTask={toggleTask} embedded />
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
  const flowRef = useRef(flow);
  flowRef.current = flow;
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
  const handleToggleTask = useCallback((blockKey: string, offset: number) => {
    const block = flowRef.current.find(item => item.key === blockKey && item.kind === 'text');
    if (block) onToggleTaskRef.current(block.start + offset);
  }, []);
  const handleActivateBlock = useCallback((blockKey: string) => {
    const block = flowRef.current.find(item => item.key === blockKey && item.kind === 'text');
    if (block) activate({ start: block.start, end: block.end });
  }, [activate]);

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

  const renderFlow = useCallback((blocks: FlowBlock[]) => {
    return blocks.map((block) => {
      if (block.kind === 'media') {
        return (
          <React.Fragment key={block.key}>
            {(renderMedia && block.attachmentId ? renderMedia(block.attachmentId, block.widthScale ?? 1) : null) ?? (
              <Text style={[theme.typography.metadata, { color: theme.colors.muted, paddingVertical: theme.spacing.md }]} accessibilityLabel="Medio no disponible">Medio no disponible</Text>
            )}
          </React.Fragment>
        );
      }
      return (
        <FlowTextBlock
          key={block.key}
          blockKey={block.key}
          markdown={block.markdown ?? ''}
          theme={theme}
          openLink={handleOpenLink}
          onToggleTask={handleToggleTask}
          onActivate={handleActivateBlock}
        />
      );
    });
  }, [theme, renderMedia, handleOpenLink, handleToggleTask, handleActivateBlock]);

  const rangeStart = range?.start;
  const rangeEnd = range?.end;
  const hasRange = rangeStart != null && rangeEnd != null;
  const before = useMemo(
    () => (rangeStart != null && rangeEnd != null ? flow.filter((b) => b.end <= rangeStart) : noBlocks),
    [flow, rangeStart, rangeEnd],
  );
  const after = useMemo(
    () => (rangeStart != null && rangeEnd != null ? flow.filter((b) => b.start >= rangeEnd) : noBlocks),
    [flow, rangeStart, rangeEnd],
  );

  const activeText = rangeStart != null && rangeEnd != null ? value.slice(rangeStart, rangeEnd) : '';
  const spans = useMemo(
    () => liveMarkdown(activeText).map((span) => ({ text: span.text, style: spanStyle(span, theme) })),
    [activeText, theme],
  );
  const activeIsCode = useMemo(() => isCodeOnly(activeText), [activeText]);
  const activeLabel = useMemo(() => {
    if (rangeStart == null) return 'Bloque editable de la nota';
    let beforeCount = 0;
    let total = 0;
    for (const block of flow) {
      if (block.kind !== 'text') continue;
      total += 1;
      if (block.end <= rangeStart) beforeCount += 1;
    }
    if (!total) return 'Bloque editable de la nota';
    return `Bloque editable de la nota, bloque ${Math.min(beforeCount + 1, total)} de ${total}`;
  }, [flow, rangeStart]);
  const idleNodes = useMemo(() => (hasRange ? noNodes : renderFlow(flow)), [hasRange, flow, renderFlow]);
  const beforeNodes = useMemo(() => renderFlow(before), [before, renderFlow]);
  const afterNodes = useMemo(() => renderFlow(after), [after, renderFlow]);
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
            autoCorrect={!activeIsCode}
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
            accessibilityLabel={activeLabel}
            accessibilityHint="Escribe en Markdown. El formato se aplica mientras escribes."
            testID="editor-input"
            style={[
              theme.typography.noteBody,
              {
                color: theme.colors.text,
                padding: 0,
                minHeight: range.start === 0 && range.end === 0 ? emptyBlockMinHeight(theme) : blockTarget - documentBlockGap,
              },
            ]}
          >
            <Text>{spans.map((span, i) => <Text key={i} style={span.style}>{span.text}</Text>)}</Text>
          </TextInput>
          </View>
  ) : null;
  // A flat sibling list preserves media identity when switching the active block.
  // Previously the before/after branches remounted images and reset loaded ratios.
  return (
    <View style={{ flexGrow: 1 }}>
      {range ? [...beforeNodes, activeEditor, ...afterNodes] : [...idleNodes,
          <Pressable key="write-end"
            accessibilityRole="button"
            accessibilityLabel="Continuar escribiendo"
            accessibilityHint="Abre un párrafo nuevo al final de la nota"
            onPress={focusEnd}
            android_ripple={{ color: theme.colors.subtle }}
            style={({ pressed }) => ({
              minHeight: blockTarget, flexGrow: 1, paddingVertical: theme.spacing.sm,
              backgroundColor: pressed ? theme.colors.subtle : 'transparent',
            })}
          >
            {!value.trim() ? (
              <Text style={[theme.typography.noteBody, { color: theme.colors.muted }]}>Escribe o usa / para ver comandos</Text>
            ) : null}
          </Pressable>
      ]}
    </View>
  );
});
