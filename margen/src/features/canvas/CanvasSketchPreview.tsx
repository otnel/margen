import { memo, useEffect, useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { loadSketchForEdit } from '@/application/attachments';
import { buildStrokePath, displayInkColor, normalizeInkColor, sketchBounds, strokeRenderWidth } from '@/domain/sketch';
import { elementPath } from '@/domain/geometry';
import type { SketchDocument } from '@/domain/types';
import type { Theme } from '@/design/theme';

interface Props { attachmentId: string; version: string; width: number; height: number; theme: Theme }

/** Only mounted notes load their sketch; original data is never modified. */
export const CanvasSketchPreview = memo(function CanvasSketchPreview({ attachmentId, version, width, height, theme }: Props) {
  const [state, setState] = useState<{ key: string; doc: SketchDocument | null } | null>(null);
  const key = attachmentId + ':' + version;
  useEffect(() => {
    let active = true;
    loadSketchForEdit(attachmentId).then(record => {
      if (active) setState({ key, doc: record?.doc ?? null });
    }).catch(() => { if (active) setState({ key, doc: null }); });
    return () => { active = false; };
  }, [attachmentId, key]);
  const doc = state?.key === key ? state.doc : null;
  const picture = useMemo(() => {
    if (!doc) return null;
    // Bound the cost of rendering dense drawings in the canvas. Opening the note
    // always shows the complete drawing, never a silently truncated version.
    if (doc.strokes.length + doc.elements.length > 240 || doc.strokes.reduce((sum,s)=>sum+s.points.length,0)>24000) return null;
    const b=sketchBounds(doc);
    if (!b) return null;
    const w=Math.max(24,b.maxX-b.minX), h=Math.max(24,b.maxY-b.minY), pad=Math.max(12,Math.max(w,h)*0.09);
    return {
      box: [b.minX-pad,b.minY-pad,w+2*pad,h+2*pad].join(' '),
      strokes: doc.strokes.map(s=>({id:s.id,d:buildStrokePath(s.points),color:normalizeInkColor(s.color),width:strokeRenderWidth(s)})),
      elements:doc.elements.map(e=>({id:e.id,d:elementPath(e)})),
    };
  }, [doc]);
  if (!picture) {
    const loading = state?.key !== key;
    const label = loading ? 'Cargando boceto' : doc ? 'Boceto' : 'Boceto no disponible';
    return (
      <View
        pointerEvents="none"
        accessible
        accessibilityRole={loading ? 'progressbar' : 'text'}
        accessibilityLabel={label}
        accessibilityState={loading ? { busy: true } : undefined}
        accessibilityLiveRegion="polite"
        style={{ width, height, alignItems: 'center', justifyContent: 'center' }}
      >
        <Text style={[theme.typography.caption, { color: theme.colors.muted }]}>
          {loading ? 'Boceto…' : doc ? 'Boceto' : 'Boceto no disponible'}
        </Text>
      </View>
    );
  }
  return <Svg pointerEvents="none" width={width} height={height} viewBox={picture.box} preserveAspectRatio="xMidYMid meet" accessible={false}>
    {picture.strokes.map(s=><Path key={s.id} d={s.d} fill="none" stroke={displayInkColor(s.color, theme.colors.text)} strokeWidth={s.width} strokeLinecap="round" strokeLinejoin="round"/>)}
    {picture.elements.map(e=><Path key={e.id} d={e.d} fill="none" stroke={theme.colors.text} strokeWidth={2} strokeLinecap="round"/>)}
  </Svg>;
});
