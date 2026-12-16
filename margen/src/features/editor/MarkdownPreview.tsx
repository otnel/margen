import React, { memo, useMemo } from 'react';
import { Linking, Platform, Text, View } from 'react-native';
import { Checkbox } from '@/components/Checkbox';
import { spanStyle } from './spanStyle';
import type { InlineSpan, MarkdownBlock } from '@/domain/markdown';
import type { Theme } from '@/design/theme';
import { touchTarget, touchTargetAndroid } from '@/design/tokens';
import { documentBlockGap, documentMetrics, headingMetrics, monoFontFamily } from './documentPresentation';
import { parseMarkdownCached } from './markdownCache';

export type OpenLink = (kind: 'note' | 'tag', value: string) => void;

const checkboxTarget = Platform.OS === 'android' ? touchTargetAndroid : touchTarget;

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
  const s = theme.spacing;
  const r = theme.radius;
  const m = documentMetrics;
  const key = `b${index}`;
  const bottom = (space: number) => flushEnd ? 0 : space;
  switch (block.type) {
    case 'rule':
      return <View style={{ height: 1, backgroundColor: c.noteHairline, marginVertical: m.ruleMargin }} />;
    case 'callout':
      return (
        <View style={{ padding: s.md, backgroundColor: c.accentSoft, borderRadius: r.card, borderCurve: 'continuous', marginBottom: bottom(documentBlockGap) }}>
          <Text style={[theme.typography.label, { color: c.accent, fontWeight: theme.typography.noteHeading.fontWeight, marginBottom: s.xs }]}>
            {block.mark === '!' ? '¡Importante!' : 'Pregunta'}
          </Text>
          <Text style={[theme.typography.noteBody, { color: c.text }]} selectable={interactive} selectionColor={c.accent}>
            {renderSpans(block.spans, theme, key, interactive, openLink)}
          </Text>
        </View>
      );
    case 'task': {
      const label = block.spans.map(span => span.text).join('') || 'Tarea';
      return (
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', marginLeft: -s.md }}>
          <Checkbox
            checked={block.checked}
            onToggle={() => onToggleTask?.(block.offset)}
            label={label}
            disabled={!onToggleTask}
            hideLabel
          />
          <Text style={[theme.typography.noteBody, {
              color: c.text, flex: 1,
              paddingVertical: Math.max(0, (checkboxTarget - theme.typography.noteBody.lineHeight) / 2),
            },
            block.checked && { color: c.muted, textDecorationLine: 'line-through' }]} selectionColor={c.accent}>
            {renderSpans(block.spans, theme, key, interactive, openLink)}
          </Text>
        </View>
      );
    }
    case 'heading': {
      const { fontSize, lineHeight, fontWeight, letterSpacing } = headingMetrics(block.level);
      return (
        <Text
          style={[theme.typography.noteHeading, {
            color: c.text, fontSize, lineHeight, fontWeight, letterSpacing,
            marginTop: index === 0 ? 0 : s.md,
            marginBottom: bottom(s.sm),
          }]}
          accessibilityRole="header"
        >
          {renderSpans(block.spans, theme, key, interactive, openLink)}
        </Text>
      );
    }
    case 'paragraph':
      return (
        <Text style={[theme.typography.noteBody, { color: c.text, marginBottom: bottom(documentBlockGap) }]} selectable={interactive} selectionColor={c.accent}>
          {renderSpans(block.spans, theme, key, interactive, openLink)}
        </Text>
      );
    case 'quote':
      return (
        <View style={{ borderLeftWidth: m.quoteRuleWidth, borderLeftColor: c.noteHairline, paddingLeft: m.quoteIndent, marginBottom: bottom(documentBlockGap) }}>
          <Text style={[theme.typography.noteBody, { color: c.muted, fontStyle: 'italic' }]} selectable={interactive} selectionColor={c.accent}>
            {renderSpans(block.spans, theme, key, interactive, openLink)}
          </Text>
        </View>
      );
    case 'list':
      return (
        <View style={{ marginBottom: bottom(documentBlockGap), gap: m.listGap }}>
          {block.items.map((item, itemIndex) => (
            <View key={`${key}-${itemIndex}`} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: m.listGap }}>
              <Text style={[theme.typography.noteBody, { color: c.muted, minWidth: s.lg }]}>{block.markers[itemIndex]}</Text>
              <Text style={[theme.typography.noteBody, { color: c.text, flex: 1 }]} selectable={interactive} selectionColor={c.accent}>
                {renderSpans(item, theme, `${key}-${itemIndex}`, interactive, openLink)}
              </Text>
            </View>
          ))}
        </View>
      );
    case 'code':
      return (
        <View style={{ backgroundColor: c.subtle, borderRadius: m.codeRadius, padding: m.codePadding, marginBottom: bottom(documentBlockGap) }}>
          <Text style={[theme.typography.code, {
            color: c.text, lineHeight: m.codeLineHeight, fontFamily: monoFontFamily(Platform.OS),
          }]} selectable={interactive} selectionColor={c.accent}>{block.text}</Text>
        </View>
      );
    case 'media':
      return renderMedia ? <>{renderMedia(block.attachmentId, block.widthScale)}</> : null;
    default:
      return null;
  }
}

export interface MarkdownPreviewProps {
  onToggleTask?: (offset: number) => void;
  openLink?: OpenLink;
  markdown: string;
  theme: Theme;
  interactive?: boolean;
  /** The surrounding editor block owns the trailing gap. */
  embedded?: boolean;
  renderMedia?: (attachmentId: string, widthScale: number) => React.ReactNode;
}

/** Vista previa de lectura: renderiza Markdown básico sin HTML ni scripts. */
function MarkdownPreviewComponent({
  markdown,
  theme,
  interactive = true,
  embedded = false,
  openLink,
  onToggleTask,
  renderMedia,
}: MarkdownPreviewProps) {
  const blocks = useMemo(() => parseMarkdownCached(markdown), [markdown]);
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

export const MarkdownPreview = memo(MarkdownPreviewComponent);
