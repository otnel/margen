import React from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { parseMarkdown, type InlineSpan, type MarkdownBlock } from '@/domain/markdown';
import type { Theme } from '@/design/theme';
import { headingMetrics } from './documentPresentation';

function renderSpans(spans: InlineSpan[], theme: Theme, keyPrefix: string, interactive: boolean) {
  const c = theme.colors;
  return spans.map((span, index) => {
    const style: object[] = [];
    if (span.bold) style.push({ fontWeight: '700' });
    if (span.italic) style.push({ fontStyle: 'italic' });
    if (span.code) style.push({ fontFamily: 'monospace', fontSize: 15, backgroundColor: c.subtle });
    if (span.link) style.push({ color: c.accent, textDecorationLine: 'underline' });
    const onPress = interactive && span.link
      ? () => {
          Linking.openURL(span.link as string).catch(() => {});
        }
      : undefined;
    return (
      <Text
        key={`${keyPrefix}-${index}`}
        style={style}
        onPress={onPress}
        accessibilityRole={interactive && span.link ? 'link' : undefined}
        accessibilityLabel={interactive && span.link ? `${span.text}, enlace` : undefined}
      >
        {span.text}
      </Text>
    );
  });
}

interface BlockProps {
  block: MarkdownBlock;
  index: number;
  theme: Theme;
  interactive: boolean;
  flushEnd?: boolean;
  renderMedia?: (attachmentId: string, widthScale: number) => React.ReactNode;
}

function Block({ block, index, theme, interactive, flushEnd, renderMedia }: BlockProps) {
  const c = theme.colors;
  const key = `b${index}`;
  const bottom = (space: number) => flushEnd ? 0 : space;
  switch (block.type) {
    case 'heading': {
      const { fontSize, lineHeight } = headingMetrics(block.level);
      return (
        <Text style={[theme.typography.noteHeading, { color: c.text, fontSize, lineHeight, marginTop: index === 0 ? 0 : 8, marginBottom: bottom(10) }]} accessibilityRole="header">
          {renderSpans(block.spans, theme, key, interactive)}
        </Text>
      );
    }
    case 'paragraph':
      return (
        <Text style={[theme.typography.noteBody, { color: c.text, marginBottom: bottom(14) }]} selectable={interactive}>
          {renderSpans(block.spans, theme, key, interactive)}
        </Text>
      );
    case 'quote':
      return (
        <View style={{ borderLeftWidth: 2, borderLeftColor: c.divider, paddingLeft: 12, marginBottom: bottom(14) }}>
          <Text style={[theme.typography.noteBody, { color: c.muted, fontStyle: 'italic' }]} selectable={interactive}>
            {renderSpans(block.spans, theme, key, interactive)}
          </Text>
        </View>
      );
    case 'list':
      return (
        <View style={{ marginBottom: bottom(12), gap: 4 }}>
          {block.items.map((item, itemIndex) => (
            <View key={`${key}-${itemIndex}`} style={styles.listRow}>
              <Text style={[theme.typography.noteBody, { color: c.muted, width: 16 }]}>•</Text>
              <Text style={[theme.typography.noteBody, { color: c.text, flex: 1 }]} selectable={interactive}>
                {renderSpans(item, theme, `${key}-${itemIndex}`, interactive)}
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
  renderMedia,
}: {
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
        <Block key={index} block={block} index={index} theme={theme} interactive={interactive} flushEnd={embedded && index === blocks.length - 1} renderMedia={renderMedia} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  listRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 4 },
});
