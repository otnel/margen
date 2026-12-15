import React from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { parseMarkdown, type InlineSpan, type MarkdownBlock } from '@/domain/markdown';
import type { Theme } from '@/design/theme';

function renderSpans(spans: InlineSpan[], theme: Theme, keyPrefix: string) {
  const c = theme.colors;
  return spans.map((span, index) => {
    const style: object[] = [{ color: c.text }];
    if (span.bold) style.push({ fontWeight: '700' });
    if (span.italic) style.push({ fontStyle: 'italic' });
    if (span.code) style.push({ fontFamily: 'monospace', fontSize: 15, backgroundColor: c.subtle });
    if (span.link) style.push({ color: c.accent, textDecorationLine: 'underline' });
    const onPress = span.link
      ? () => {
          Linking.openURL(span.link as string).catch(() => {});
        }
      : undefined;
    return (
      <Text
        key={`${keyPrefix}-${index}`}
        style={style}
        onPress={onPress}
        accessibilityRole={span.link ? 'link' : undefined}
        accessibilityLabel={span.link ? `${span.text}, enlace` : undefined}
      >
        {span.text}
      </Text>
    );
  });
}

function Block({ block, index, theme }: { block: MarkdownBlock; index: number; theme: Theme }) {
  const c = theme.colors;
  const key = `b${index}`;
  switch (block.type) {
    case 'heading': {
      const fontSize = block.level === 1 ? 26 : block.level === 2 ? 22 : 19;
      const lineHeight = fontSize + 8;
      return (
        <Text style={[theme.typography.noteHeading, { color: c.text, fontSize, lineHeight, marginTop: index === 0 ? 0 : 8, marginBottom: 10 }]} accessibilityRole="header">
          {renderSpans(block.spans, theme, key)}
        </Text>
      );
    }
    case 'paragraph':
      return (
        <Text style={[theme.typography.noteBody, { color: c.text, marginBottom: 14 }]} selectable>
          {renderSpans(block.spans, theme, key)}
        </Text>
      );
    case 'quote':
      return (
        <View style={{ borderLeftWidth: 2, borderLeftColor: c.divider, paddingLeft: 12, marginBottom: 14 }}>
          <Text style={[theme.typography.noteBody, { color: c.muted, fontStyle: 'italic' }]} selectable>
            {renderSpans(block.spans, theme, key)}
          </Text>
        </View>
      );
    case 'list':
      return (
        <View style={{ marginBottom: 12, gap: 4 }}>
          {block.items.map((item, itemIndex) => (
            <View key={`${key}-${itemIndex}`} style={styles.listRow}>
              <Text style={[theme.typography.noteBody, { color: c.muted, width: 16 }]}>•</Text>
              <Text style={[theme.typography.noteBody, { color: c.text, flex: 1 }]} selectable>
                {renderSpans(item, theme, `${key}-${itemIndex}`)}
              </Text>
            </View>
          ))}
        </View>
      );
    case 'code':
      return (
        <View style={{ backgroundColor: c.subtle, borderRadius: 6, padding: 12, marginBottom: 14 }}>
          <Text style={[theme.typography.code, { color: c.text }]} selectable>{block.text}</Text>
        </View>
      );
    default:
      return null;
  }
}

/** Vista previa de lectura: renderiza Markdown básico sin HTML ni scripts. */
export function MarkdownPreview({ markdown, theme }: { markdown: string; theme: Theme }) {
  const blocks = parseMarkdown(markdown);
  if (!blocks.length) {
    return <Text style={[theme.typography.noteBody, { color: theme.colors.muted }]}>Esta nota está vacía.</Text>;
  }
  return (
    <View>
      {blocks.map((block, index) => (
        <Block key={index} block={block} index={index} theme={theme} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  listRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 4 },
});
