import { describe, expect, test } from 'bun:test';
import { placePopover } from '../../src/features/canvas/popover';
import { allocateConnectorPorts, buildCanvasRoutes, hitCanvasRoutes, stableDetailLevel } from '../../src/features/canvas/spatial';
import { composeNote, canvasText } from '../../src/features/canvas/composition';
import {
  edgeArrowD,
  edgePathD,
  naturalGeometry,
  routeEdge,
  rectForNote,
  sampleGeometry,
  type Rect,
} from '../../src/features/canvas/layout';
import type { NoteWithPlacement } from '../../src/domain/types';
import { controlPressedOpacity, darkColors, lightColors, radius } from '../../src/design/tokens';

function note(body: string, extra: Partial<NoteWithPlacement> = {}): NoteWithPlacement {
  return {
    id: 'n',
    workspaceId: 'w',
    bodyFormat: 'markdown',
    body,
    preview: '',
    revision: 1,
    createdAt: '',
    updatedAt: '',
    placement: { noteId: 'n', workspaceId: 'w', x: 0, y: 0, width: 208, height: 104 },
    attachmentCount: 0,
    imageUri: null,
    hasSketch: false,
    ...extra,
  };
}

describe('sistema de composición de notas', () => {
  test('un pensamiento breve es un fragmento grande y compacto', () => {
    const comp = composeNote(note('Memoria'));
    expect(comp.kind).toBe('fragment');
    expect(comp.surface).toBe('ink');
    expect(comp.width).toBeGreaterThanOrEqual(144);
    expect(comp.width).toBeLessThan(200);
    expect(comp.paddingX).toBe(16);
    expect(comp.paddingY).toBe(16);
    expect(comp.radius).toBe(14);
    expect(comp.titleFontSize).toBe(20);
    expect(comp.titleLineHeight).toBe(28);
    expect(comp.titleFontWeight).toBe('600');
    expect(comp.titleLetterSpacing).toBeCloseTo(-0.3);
    expect(comp.maxTitleLines).toBe(2);
    expect(comp.showTitle).toBe(true);
    expect(comp.displayExcerpt).toBe('');
    expect(comp.maxExcerptLines).toBe(0);
    expect(comp.estimatedHeight).toBeLessThan(80);
  });

  test('un párrafo usa prosa con extracto multilínea y más ancho', () => {
    const comp = composeNote(note('# Idea de producto\n\nUn bloc de notas que conecta ideas y conserva el contexto de cada pensamiento.'));
    expect(comp.kind).toBe('heading');
    expect(comp.width).toBe(280);
    expect(comp.paddingX).toBe(16);
    expect(comp.paddingY).toBe(16);
    expect(comp.gap).toBe(8);
    expect(comp.titleFontSize).toBe(22);
    expect(comp.titleLineHeight).toBe(30);
    expect(comp.titleFontWeight).toBe('600');
    expect(comp.excerptFontSize).toBe(15);
    expect(comp.excerptLineHeight).toBe(23);
    expect(comp.maxExcerptLines).toBe(5);
    expect(comp.displayTitle).toBe('Idea de producto');
    expect(comp.displayExcerpt).toContain('Un bloc de notas');
    expect(comp.maxExcerptLines).toBeGreaterThanOrEqual(3);
    expect(comp.width).toBeGreaterThan(composeNote(note('Memoria')).width);
    const prose = composeNote(note('Apuntes de lectura\nUna nota larga sobre memoria, aprendizaje y repaso espaciado para recordar mejor.'));
    expect(prose.kind).toBe('prose');
    expect(prose.surface).toBe('paper');
    expect(prose.displayTitle).toBe('Apuntes de lectura');
    expect(prose.displayExcerpt).toContain('Una nota larga');
    expect(prose.width).toBe(272);
    expect(prose.paddingX).toBe(16);
    expect(prose.paddingY).toBe(16);
    expect(prose.gap).toBe(8);
    expect(prose.radius).toBe(14);
    expect(prose.titleFontSize).toBe(19);
    expect(prose.titleLineHeight).toBe(27);
    expect(prose.titleFontWeight).toBe('600');
    expect(prose.excerptFontSize).toBe(16);
    expect(prose.excerptLineHeight).toBe(24);
    expect(prose.maxExcerptLines).toBe(5);
    expect(prose.maxTitleLines).toBe(3);
  });

  test('canvasText separa título y extracto en prosa y conserva encabezados', () => {
    const prose = canvasText('Apuntes de lectura\nUna nota larga sobre memoria.\nOtra línea breve.', 'prose');
    expect(prose.title.map(span => span.text).join('')).toBe('Apuntes de lectura');
    expect(prose.excerpt.map(span => span.text).join('')).toBe('Una nota larga sobre memoria.\nOtra línea breve.');
    const heading = canvasText('# Viaje\n\nDía uno', 'heading');
    expect(heading.title.map(span => span.text).join('')).toBe('Viaje');
    expect(heading.excerpt.map(span => span.text).join('')).toBe('Día uno');
  });

  test('una imagen manda y un bloque de código usa monoespaciada', () => {
    const media = composeNote(note('Foto del pizarrón\nIdeas de la sesión', { imageUri: 'file:///foto.png', attachmentCount: 1 }));
    expect(media.kind).toBe('media');
    expect(media.mediaHeight).toBe(184);
    expect(media.width).toBe(288);
    expect(media.paddingX).toBe(16);
    expect(media.paddingY).toBe(16);
    expect(media.gap).toBe(6);
    expect(media.titleFontSize).toBe(18);
    expect(media.titleLineHeight).toBe(26);
    expect(media.titleFontWeight).toBe('500');
    expect(media.excerptFontSize).toBe(15);
    expect(media.excerptLineHeight).toBe(23);
    expect(media.maxTitleLines).toBe(3);
    expect(media.maxExcerptLines).toBe(4);
    expect(media.metaText).toBe('');
    expect(media.width).toBeGreaterThan(240);
    const onlyImage = composeNote(note('', { imageUri: 'file:///foto.png', attachmentCount: 1 }));
    expect(onlyImage.kind).toBe('media');
    expect(onlyImage.showTitle).toBe(false);
    expect(onlyImage.displayTitle).toBe('Imagen');
    expect(onlyImage.mediaHeight).toBe(184);
    const two = composeNote(note('Dos adjuntos', { imageUri: 'file:///foto.png', attachmentCount: 2 }));
    expect(two.metaText).toBe('2 adjuntos');
    const code = composeNote(note('```ts\nconst memoria = 1;\n```'));
    expect(code.kind).toBe('code');
    expect(code.width).toBe(292);
    expect(code.paddingX).toBe(16);
    expect(code.paddingY).toBe(16);
    expect(code.gap).toBe(8);
    expect(code.titleFontSize).toBe(15);
    expect(code.titleLineHeight).toBe(23);
    expect(code.titleFontWeight).toBe('500');
    expect(code.excerptFontSize).toBe(14);
    expect(code.excerptLineHeight).toBe(22);
    expect(code.maxTitleLines).toBe(6);
    expect(code.titleFontFamily).toBe('monospace');
    expect(code.excerptFontFamily).toBe('monospace');
  });

  test('los adjuntos sin texto reciben un título legible y los bocetos se anuncian', () => {
    expect(composeNote(note('', { hasSketch: true, attachmentCount: 1 })).displayTitle).toBe('Boceto');
    expect(composeNote(note('', { hasSketch: true, attachmentCount: 1 })).metaText).toBe('');
    expect(composeNote(note('Nota', { hasSketch: true, attachmentCount: 1 })).metaText).toBe('Boceto');
    expect(composeNote(note('Nota', { attachmentCount: 3 })).metaText).toBe('3 adjuntos');
  });

  test('el modo compacto conserva la huella espacial, sin texto centrado', () => {
    const prose = composeNote(note('Título de la nota\nExtracto largo que se oculta en zoom compacto.'));
    const compact = composeNote(note('Título de la nota\nExtracto largo que se oculta en zoom compacto.'));
    expect(compact.compactHeight).toBe(compact.estimatedHeight);
    expect(compact.titleFontSize).toBe(prose.titleFontSize);
    expect(compact.titleFontWeight).toBe(prose.titleFontWeight);
  });
});

describe('conectores arquitectónicos', () => {
  const a: Rect = { x: 0, y: 100, w: 176, h: 60 };
  const b: Rect = { x: 520, y: 100, w: 236, h: 80 };

  test('sin obstáculos conserva la ruta natural y el vector de llegada', () => {
    const route = routeEdge(a, b, []);
    expect(route.kind).toBe('straight');
    expect(route.d).toBe(edgePathD(a, b));
    expect(route.arrowBase.x).toBe(b.x);
    expect(route.arrowBase.ux).toBeCloseTo(1);
    expect(route.arrowBase.uy).toBeCloseTo(0);
    const diag = routeEdge(a, { x: 520, y: 620, w: 236, h: 80 }, []);
    expect(diag.kind).toBe('curve');
    expect(diag.d).toBe(edgePathD(a, { x: 520, y: 620, w: 236, h: 80 }));
  });

  test('rodea una nota intermedia por un pasillo libre con esquinas suaves', () => {
    const obstacle: Rect = { x: 250, y: 60, w: 140, h: 140 };
    const route = routeEdge(a, b, [obstacle], { clearance: 10, cornerRadius: 10 });
    expect(route.kind).toBe('detour');
    // Polilínea redondeada: líneas + curvas cuadráticas de esquina.
    expect(route.d).toContain('Q');
    expect(route.d).not.toContain('C 0');
    // Ningún punto muestreado entra en el obstáculo (con su holgura).
    for (const p of route.samples) {
      const inside = p.x > obstacle.x - 10 && p.x < obstacle.x + obstacle.w + 10 && p.y > obstacle.y - 10 && p.y < obstacle.y + obstacle.h + 10;
      // los extremos tocan las notas, no el obstáculo
      expect(inside).toBe(false);
    }
    expect(route.arrowBase.x).toBe(b.x);
    expect(route.arrowBase.ux).toBeCloseTo(1);
    expect(Number.isFinite(route.labelPoint.x)).toBe(true);
    expect(Number.isFinite(route.labelPoint.y)).toBe(true);
  });

  test('rodea un obstáculo en una conexión vertical', () => {
    const top: Rect = { x: 0, y: 0, w: 236, h: 60 };
    const bottom: Rect = { x: 0, y: 520, w: 236, h: 80 };
    const blocker: Rect = { x: 40, y: 200, w: 160, h: 100 };
    const route = routeEdge(top, bottom, [blocker], { clearance: 10, cornerRadius: 10 });
    expect(route.kind).toBe('detour');
    expect(route.d).toContain('Q');
    for (const p of route.samples) {
      const inside = p.x > blocker.x - 10 && p.x < blocker.x + blocker.w + 10 && p.y > blocker.y - 10 && p.y < blocker.y + blocker.h + 10;
      expect(inside).toBe(false);
    }
    expect(route.arrowBase.y).toBe(bottom.y);
    expect(Math.abs(route.arrowBase.uy)).toBeCloseTo(1);
  });

  test('la flecha es un chevron abierto y las muestras de la curva son finitas', () => {
    const diag: Rect = { x: 520, y: 420, w: 236, h: 80 };
    const g = naturalGeometry(a, diag);
    expect(g.kind).toBe('curve');
    const samples = sampleGeometry(g, 8);
    expect(samples.length).toBe(9);
    for (const p of samples) expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true);
    const arrow = edgeArrowD(a, diag, 1);
    expect(arrow).toMatch(/^M[^A-Z]+L[^A-Z]+L/);
    expect(arrow).not.toContain('Z');
  });

  test('tokens de papel: la superficie de nota mantiene contraste de texto', () => {
    const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const lum = (v: number[]) => {
      const l = v.map((x) => { const s = x / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
      return l[0] * 0.2126 + l[1] * 0.7152 + l[2] * 0.0722;
    };
    const ratio = (x: number[], y: number[]) => (Math.max(lum(x), lum(y)) + 0.05) / (Math.min(lum(x), lum(y)) + 0.05);
    for (const c of [lightColors, darkColors]) {
      expect(ratio(rgb(c.text), rgb(c.noteSurface))).toBeGreaterThanOrEqual(4.5);
      expect(ratio(rgb(c.muted), rgb(c.noteSurface))).toBeGreaterThanOrEqual(4.5);
      expect(c.noteSurface).not.toBe(c.canvas);
    }
    expect(lightColors.canvas).toBe('#FCFCFC');
    expect(lightColors.noteSurface).toBe('#FFFFFF');
    expect(lightColors.noteHairline).toBe('#E2E2E2');
    expect(radius.note).toBe(14);
    expect(controlPressedOpacity).toBeLessThan(1);
  });
});

test('render and selection share the exact routed geometry', () => {
  const a = note('A'), b = note('B'), obstacle = note('Barrier');
  a.id = 'a'; b.id = 'b'; obstacle.id = 'c';
  b.placement.x = 600; obstacle.placement.x = 250;
  const edge = { id: 'e', workspaceId: 'w', sourceId: 'a', targetId: 'b', type: 'relacionada', directed: false, provenance: 'manual', createdAt: '' } as const;
  const routes = buildCanvasRoutes([a,b,obstacle],[edge],'detail');
  expect(routes.length).toBe(1);
  const point = routes[0].route.samples[Math.floor(routes[0].route.samples.length / 2)];
  expect(hitCanvasRoutes(routes,point.x,point.y,10)?.id).toBe('e');
  expect(hitCanvasRoutes(routes,-500,-500,10)).toBeNull();
});

test('context menu stays beside its source and inside safe areas', () => {
  const anchor = {x:100,y:260,w:150,h:80};
  const result = placePopover(anchor,{w:204,h:150},{width:400,height:800},{top:40,bottom:24});
  expect(result.y).toBeGreaterThanOrEqual(anchor.y + anchor.h);
  expect(result.x).toBeGreaterThanOrEqual(12);
  expect(result.x + 204).toBeLessThanOrEqual(388);
});

test('context menu respects side and bottom safe areas when anchored at the corner', () => {
  const anchor = { x: 330, y: 700, w: 60, h: 60 };
  const viewport = { width: 400, height: 800 };
  const insets = { top: 44, bottom: 34, left: 20, right: 16 };
  const size = { w: 200, h: 150 };
  const result = placePopover(anchor, size, viewport, insets);
  expect(result.x).toBeGreaterThanOrEqual(insets.left + 12);
  expect(result.x + size.w).toBeLessThanOrEqual(viewport.width - insets.right - 12);
  expect(result.y).toBeGreaterThanOrEqual(insets.top + 12);
  expect(result.y + size.h).toBeLessThanOrEqual(viewport.height - insets.bottom - 12);
});

test('oversized popover stays pinned inside the top-left safe area', () => {
  const result = placePopover(
    { x: 100, y: 100, w: 10, h: 10 },
    { w: 1000, h: 2000 },
    { width: 400, height: 800 },
    { top: 40, bottom: 24, left: 8, right: 8 },
  );
  expect(result).toEqual({ x: 20, y: 52 });
});

test('zoom thresholds have hysteresis in both directions', () => {
  expect(stableDetailLevel(0.65,'detail')).toBe('detail');
  expect(stableDetailLevel(0.65,'compact')).toBe('compact');
  expect(stableDetailLevel(0.59,'detail')).toBe('compact');
  expect(stableDetailLevel(0.35,'overview')).toBe('overview');
  expect(stableDetailLevel(0.35,'compact')).toBe('compact');
  expect(stableDetailLevel(0.39,'overview')).toBe('compact');
});
test('parallel facing relationships have separated and deterministic ports', () => {
  const a = note('Source'); a.id='a';
  const b = note('Target'); b.id='b'; b.placement.x=700;
  const edges = ['1','2','3'].map(id=>({id,workspaceId:'w',sourceId:'a',targetId:'b',type:'relacionada',directed:false,provenance:'manual',createdAt:''} as const));
  const r = buildCanvasRoutes([a,b],edges,'detail');
  expect(new Set(r.map(x=>x.route.samples[0].y)).size).toBe(3);
  expect(buildCanvasRoutes([a,b],[...edges].reverse(),'detail').find(x=>x.edge.id==='1')?.route.d).toBe(r[0].route.d);
});

test('sketch composition reserves a visual surface before loading the preview', () => {
  const sketch = composeNote(note('', { hasSketch:true, attachmentCount:1, sketchAttachmentId:'sk' }));
  expect(sketch.kind).toBe('media');
  expect(sketch.mediaHeight).toBeGreaterThan(100);
  expect(sketch.showTitle).toBe(false);
  expect(sketch.displayTitle).toBe('Boceto');
});
test('connector ports remain stable when another neighbor leaves the viewport', () => {
  const a = note('A',{id:'a'}), b = note('B',{id:'b'}), c = note('C',{id:'c'});
  b.placement.x=700; c.placement.x=700; c.placement.y=180;
  const edge = (id:string,targetId:string)=>({id,workspaceId:'w',sourceId:'a',targetId,type:'relacionada',directed:false,provenance:'manual',createdAt:''} as const);
  const edges=[edge('ab','b'),edge('ac','c')];
  const rects=new Map([a,b,c].map(n=>[n.id,rectForNote(n)]));
  const offsets=allocateConnectorPorts(rects,edges);
  const all=buildCanvasRoutes([a,b,c],edges,'detail',offsets);
  const subset=buildCanvasRoutes([a,b],[edges[0]],'detail',offsets);
  expect(subset[0].route.samples[0]).toEqual(all[0].route.samples[0]);
  expect(subset[0].route.arrowBase).toEqual(all[0].route.arrowBase);
});

test('an incident connector retains its offscreen endpoint without mounting the other note', () => {
  const a=note('A',{id:'a'}), b=note('B',{id:'b'});
  b.placement.x=12000;
  const edge={id:'edge',workspaceId:'w',sourceId:'a',targetId:'b',type:'relacionada',directed:false,provenance:'manual',createdAt:''} as const;
  const rects=new Map([a,b].map(n=>[n.id,rectForNote(n)]));
  const route=buildCanvasRoutes([a],[edge],'detail',allocateConnectorPorts(rects,[edge]),rects);
  expect(route.length).toBe(1);
  expect(route[0].targetRect).toEqual(rects.get('b')!);
  expect(route[0].route.samples.at(-1)?.x).toBeGreaterThan(10000);
});

test('brief thoughts and standalone media do not require permanent cards', () => {
  expect(composeNote(note('Memoria')).surface).toBe('ink');
  expect(composeNote(note('# Título\n\nTexto')).surface).toBe('paper');
  const image=composeNote(note('',{imageUri:'file:///photo.png',attachmentCount:1}));
  expect(image.surface).toBe('media');
  expect(image.paddingY).toBe(0);
  expect(image.radius).toBe(14);
  expect(image.mediaHeight).toBe(184);
  expect(image.estimatedHeight).toBe(image.mediaHeight!);
  expect(composeNote(note('Fotografía con texto',{imageUri:'file:///photo.png',attachmentCount:1})).surface).toBe('paper');
  expect(composeNote(note('~~~js\nconst a=1;\n~~~')).kind).toBe('code');
});
