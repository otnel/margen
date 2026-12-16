import React from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { spanStyle } from './spanStyle';
import { parseMarkdown, type InlineSpan, type MarkdownBlock } from '@/domain/markdown';
import type { Theme } from '@/design/theme';
import { headingMetrics } from './documentPresentation';

export type OpenLink = (kind: 'note' | 'tag', value: string) => void;

function renderSpans(spans: InlineSpan[], theme: Theme, keyPrefix: string, interactive: boolean, openLink?: OpenLink) {
  return spans.map((span, index) => {
    const style = spanStyle(span, theme);
    const onPress = span.noteId && openLink ? () => openLink('note', span.noteId!)
      : span.tag && openLink ? () => openLink('tag', span.tag!)
      : interactive && span.link
      ? () => {
          Linking.openURL(span.link as string).catch(() => {});
        }
      : undefined;
    return (
      <Text
        key={`${keyPrefix}-${index}`}
        style={style}
        onPress={onPress}
        accessibilityRole={onPress ? 'link' : undefined}
        accessibilityLabel={onPress ? span.text : undefined}
      >
        {span.text}
      </Text>
    );
  });
}

interface BlockProps {
  onToggleTask?: (offset: number) => void;
  openLink?: OpenLink;
  block: MarkdownBlock;
  index: number;
  theme: Theme;
  interactive: boolean;
  flushEnd?: boolean;
  renderMedia?: (attachmentId: string, widthScale: number) => React.ReactNode;
}

function Block({ block, index, theme, interactive, flushEnd, renderMedia, openLink, onToggleTask }: BlockProps) {
  const c = theme.colors;
  const key = `b${index}`;
  const bottom = (space: number) => flushEnd ? 0 : space;
  switch (block.type) {
    case 'rule':
      return <View style={{ height: 1, backgroundColor: c.divider, marginVertical: 12 }} />;
    case 'callout':
      return <View style={{ padding: 12, backgroundColor: c.accentSoft, borderRadius: 8, borderCurve: 'continuous', marginBottom: bottom(12) }}>
        <Text style={[theme.typography.label, { color: c.accent, fontWeight: '700', marginBottom: 4 }]}>
          {block.mark === '!' ? '¡Importante!' : 'Pregunta'}
        </Text>
        <Text style={[theme.typography.noteBody, { color: c.text }]} selectable={interactive}>
          {renderSpans(block.spans, theme, key, interactive, openLink)}
        </Text>
      </View>;
    case 'task':
      return <View style={{ flexDirection: 'row', alignItems: 'flex-start', marginLeft: -12 }}>
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: block.checked }}
          accessibilityLabel={block.spans.map(s => s.text).join('') || 'Tarea'} disabled={!onToggleTask}
          onPress={() => onToggleTask?.(block.offset)}
          style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: 22, height: 22, borderWidth: 1.5, borderColor: block.checked ? c.accent : c.controlBorder,
            backgroundColor: block.checked ? c.accent : 'transparent', borderRadius: 6, alignItems: 'center', justifyContent: 'center' }}>
            {block.checked && <Text allowFontScaling={false} style={{ color: c.onAccent, fontSize: 15 }}>✓</Text>}
          </View>
        </Pressable>
        <Text style={[theme.typography.noteBody, { color: c.text, flex: 1, paddingVertical: 11 },
          block.checked && { color: c.muted, textDecorationLine: 'line-through' }]}>
          {renderSpans(block.spans, theme, key, interactive, openLink)}
        </Text>
      </View>;
    case 'heading': {
      const { fontSize, lineHeight } = headingMetrics(block.level);
      return (
        <Text style={[theme.typography.noteHeading, { color: c.text, fontSize, lineHeight, marginTop: index === 0 ? 0 : 8, marginBottom: bottom(10) }]} accessibilityRole="header">
          {renderSpans(block.spans, theme, key, interactive, openLink)}
        </Text>
      );
    }
    case 'paragraph':
      return (
        <Text style={[theme.typography.noteBody, { color: c.text, marginBottom: bottom(14) }]} selectable={interactive}>
          {renderSpans(block.spans, theme, key, interactive, openLink)}
        </Text>
      );
    case 'quote':
      return (
        <View style={{ borderLeftWidth: 2, borderLeftColor: c.divider, paddingLeft: 12, marginBottom: bottom(14) }}>
          <Text style={[theme.typography.noteBody, { color: c.muted, fontStyle: 'italic' }]} selectable={interactive}>
            {renderSpans(block.spans, theme, key, interactive, openLink)}
          </Text>
        </View>
      );
    case 'list':
      return (
        <View style={{ marginBottom: bottom(12), gap: 4 }}>
          {block.items.map((item, itemIndex) => (
            <View key={`${key}-${itemIndex}`} style={styles.listRow}>
              <Text style={[theme.typography.noteBody, { color: c.muted, minWidth: 16 }]}>{block.markers[itemIndex]}</Text>
              <Text style={[theme.typography.noteBody, { color: c.text, flex: 1 }]} selectable={interactive}>
                {renderSpans(item, theme, `${key}-${itemIndex}`, interactive, openLink)}
              </Text>
            </View>
          ))}
        </View>
      );
    case 'code':
      return (
        <View style={{ backgroundColor: c.subtle, borderRadius: 6, padding: 12, marginBottom: bottom(14) }}>
          <Text style={[theme.typography.code, { color: c.text }]} selectable={interactive}>{block.text}</Text>
        </View>
      );
    case 'media':
      return renderMedia ? <>{renderMedia(block.attachmentId, block.widthScale)}</> : null;
    default:
      return null;
  }
}

/** Vista previa de lectura: renderiza Markdown básico sin HTML ni scripts. */
export function MarkdownPreview({
  markdown,
  theme,
  interactive = true,
  embedded = false,
  openLink,
  onToggleTask,
  renderMedia,
}: {
  onToggleTask?: (offset: number) => void;
  openLink?: OpenLink;
  markdown: string;
  theme: Theme;
  interactive?: boolean;
  /** The surrounding editor block owns the trailing gap. */
  embedded?: boolean;
  renderMedia?: (attachmentId: string, widthScale: number) => React.ReactNode;
}) {
  const blocks = parseMarkdown(markdown);
  if (!blocks.length) {
    return <Text style={[theme.typography.noteBody, { color: theme.colors.muted }]}>Esta nota está vacía.</Text>;
  }
  return (
    <View>
      {blocks.map((block, index) => (
        <Block key={index} block={block} index={index} theme={theme} interactive={interactive} openLink={openLink}
          onToggleTask={onToggleTask} flushEnd={embedded && index === blocks.length - 1} renderMedia={renderMedia} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  listRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 4 },
});
