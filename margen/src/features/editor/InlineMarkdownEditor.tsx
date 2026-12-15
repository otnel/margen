import React, { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import { Pressable, TextInput, View, Text } from 'react-native';
import type { Theme } from '@/design/theme';
import { MarkdownPreview } from './MarkdownPreview';
import { markdownRanges, rangeFromAnchors, replaceSourceRange, type SourceRange } from './sourceRanges';

export interface InlineEditorHandle { focus(): void; finish(): void }
interface Props {
  value: string;
  theme: Theme;
  autoFocus: boolean;
  selection?: SourceRange;
  onChange: (source: string) => void;
  onSelection: (selection: SourceRange) => void;
  onFocus: () => void;
  onBlur: () => void;
}

/** Visual Markdown by block. Only the active block exposes source syntax.
 * Native selection and IME remain in a TextInput; no lossy HTML conversion.
 */
export const InlineMarkdownEditor = forwardRef<InlineEditorHandle, Props>(function InlineMarkdownEditor(
  { value, theme, autoFocus, selection, onChange, onSelection, onFocus, onBlur }, ref,
) {
  const [anchors, setAnchors] = useState<{ prefix: string; suffix: string } | null>(() => autoFocus || !value.trim() ? { prefix: '', suffix: '' } : null);
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const active = anchors ? rangeFromAnchors(value, anchors.prefix, anchors.suffix) ?? { start: 0, end: value.length } : null;
  const selectionInside = !selection || !active || (selection.start >= active.start && selection.end <= active.end);
  const range = active && !selectionInside ? { start: 0, end: value.length } : active;

  function activate(r: SourceRange) {
    onSelection({ start: r.end, end: r.end });
    setAnchors({ prefix: value.slice(0, r.start), suffix: value.slice(r.end) });
  }
  function focus() {
    if (range) input.current?.focus();
    else activate({ start: 0, end: value.length });
  }
  function finish() {
    input.current?.blur();
    setAnchors(null);
    onBlur();
  }
  useImperativeHandle(ref, () => ({ focus, finish }));

  function renderBlocks(source: string, offset: number) {
    if (!source.trim()) return null;
    return markdownRanges(source).map(r => {
      const start = r.start + offset, end = r.end + offset;
      const markdown = source.slice(r.start, r.end);
      return (
        <Pressable key={start + ':' + end} accessibilityRole="button" accessibilityLabel={markdown}
          accessibilityHint="Toca para editar este bloque" onPress={() => activate({ start, end })}
          style={({ pressed }) => ({ backgroundColor: pressed ? theme.colors.subtle : 'transparent', minHeight: 44 })}>
          <View pointerEvents="none" importantForAccessibility="no-hide-descendants">
            <MarkdownPreview markdown={markdown} theme={theme} interactive={false} />
          </View>
        </Pressable>
      );
    });
  }

  return (
    <View style={{ flexGrow: 1 }}>
      {range ? (
        <>
          {renderBlocks(value.slice(0, range.start), 0)}
          <TextInput key={range.start} ref={input} multiline value={value.slice(range.start, range.end)}
            onChangeText={text => {
              setAnchors({ prefix: value.slice(0, range.start), suffix: value.slice(range.end) });
              onChange(replaceSourceRange(value, range, text));
            }}
            selection={selection ? {
              start: Math.max(0, Math.min(range.end - range.start, selection.start - range.start)),
              end: Math.max(0, Math.min(range.end - range.start, selection.end - range.start)),
            } : undefined}
            onSelectionChange={e => onSelection({ start: range.start + e.nativeEvent.selection.start, end: range.start + e.nativeEvent.selection.end })}
            onFocus={onFocus} onBlur={onBlur} autoFocus scrollEnabled={false} textAlignVertical="top"
            placeholder="Escribe…" placeholderTextColor={theme.colors.muted}
            accessibilityLabel="Bloque de nota editable" accessibilityHint="Markdown del bloque activo"
            testID="editor-input"
            style={[theme.typography.noteBody, { color: theme.colors.text, padding: 0, minHeight: value.trim() ? 48 : 240 }]} />
          {renderBlocks(value.slice(range.end), range.end)}
        </>
      ) : (
        <>
          {renderBlocks(value, 0)}
          <Pressable accessibilityRole="button" accessibilityLabel="Continuar escribiendo"
            onPress={() => activate({ start: 0, end: value.length })}
            style={{ minHeight: 48, flexGrow: 1, paddingVertical: 8 }}>
            {!value.trim() ? <Text style={[theme.typography.noteBody, { color: theme.colors.muted }]}>Escribe…</Text> : null}
          </Pressable>
        </>
      )}
    </View>
  );
});
