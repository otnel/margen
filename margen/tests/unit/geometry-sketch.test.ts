import { describe, expect, test } from 'bun:test';
import { decodeStoredSketch } from '../../src/domain/sketch';
import { displayInkColor } from '../../src/domain/sketch';
import {
  TAU, DEG_TO_RAD, angleOnArc, arcEndPoint, arcMidpoint, arcPath, arcPointAt, arcStartPoint, assertFiniteNumber,
  assertFinitePoint, circlePath, clampToBounds, collectSnapTargets, compassGuideToElement, compassHandleAt,
  createArc, createCircle, createSegment, defaultCompassGuide, defaultRulerGuide, degToRad, distancePointToElement,
  distanceToSegment, duplicateElement, elementAtPoint, elementBounds, elementCenter, elementPath, elementSnapPoints,
  findSnapTarget, formatNumber, hitTestElement, isFiniteBounds, isFiniteNumber, isFinitePoint, moveElement,
  normalizeDeg, normalizeRad, projectOnRuler, projectPointAtAngle, quantizeAngleRad, radToDeg, rulerFromParams,
  rulerHandleAt, rulerParams, sanitizeElement, segmentAngleDeg, segmentLength, segmentPointAt, snapAngleDeg,
  snapAngleRad, snapPoint, snapPointToAngle, snapPointToGrid,
} from '../../src/domain/geometry';
import {
  addElement, addStroke, buildStrokePath, createEmptySketch, createStroke, eraseAt, formatViewBox,
  isValidSketchSize, paddedSketchBounds, parseViewBox, requireValidSketchDocument, resolveSketchViewBox,
  sketchBounds, sketchPointCount, sketchSnapTargets, sketchToSvg, validateSketchDocument, cloneSketch,
} from '../../src/domain/sketch';

describe('geometría', () => {
  test('segmentos: longitud, ángulo, rechazo de inválidos', () => {
    const s = createSegment(0, 0, 100, 0, 's1');
    expect(segmentLength(s)).toBe(100);
    expect(segmentAngleDeg(s)).toBe(0);
    expect(segmentAngleDeg(createSegment(0, 0, 0, 10))).toBe(90);
    expect(() => createSegment(0, 0, 0, 0)).toThrow();
    expect(() => createSegment(Number.NaN, 0, 1, 1)).toThrow();
    expect(() => createSegment(Infinity, 0, 1, 1)).toThrow();
    expect(sanitizeElement({ type: 'segment', x1: 0, y1: 0, x2: 10, y2: 0, id: 'ok' })).not.toBeNull();
    expect(sanitizeElement({ type: 'segment', x1: 0, y1: 0, x2: NaN, y2: 0 })).toBeNull();
  });
  test('círculos y arcos: validación, normalización, path y bounds', () => {
    const c = createCircle(50, 50, 20, 'c1');
    expect(circlePath(c)).toBe('M30 50A20 20 0 1 0 70 50A20 20 0 1 0 30 50Z');
    expect(elementBounds(c)).toEqual({ minX: 30, minY: 30, maxX: 70, maxY: 70 });
    expect(() => createCircle(0, 0, -5)).toThrow();
    expect(() => createCircle(0, 0, 0)).toThrow();
    expect(() => createArc(0, 0, 10, 0, 0)).toThrow();
    expect(() => createArc(0, 0, 10, 0, TAU + 1)).toThrow();
    expect(() => createArc(0, 0, 10, NaN, 1)).toThrow();
    const a = createArc(0, 0, 10, degToRad(350), degToRad(40), 'a1');
    expect(radToDeg(a.startRad)).toBeCloseTo(350);
    expect(arcPath(a)).toContain('A10 10 0 0 1');
    expect(distancePointToElement({ x: 10, y: 0 }, a)).toBeCloseTo(0);
    expect(distancePointToElement({ x: 0, y: 10 }, a)).toBeGreaterThan(0.5);
    expect(angleOnArc(degToRad(10), degToRad(350), degToRad(40))).toBe(true);
    expect(angleOnArc(degToRad(180), degToRad(350), degToRad(40))).toBe(false);
    // Barrido negativo cruza 0°
    expect(angleOnArc(degToRad(355), degToRad(10), degToRad(-30))).toBe(true);
    expect(angleOnArc(degToRad(100), degToRad(10), degToRad(-30))).toBe(false);
    const neg = createArc(0, 0, 10, degToRad(10), degToRad(-30), 'a2');
    expect(arcPath(neg)).toContain(' 0 0 ');
    expect(normalizeDeg(-30)).toBe(330);
    expect(normalizeRad(-Math.PI / 2)).toBeCloseTo(1.5 * Math.PI);
  });
  test('mover elemento conserva forma', () => {
    const c = createCircle(10, 10, 5, 'c');
    expect(moveElement(c, 5, -5)).toMatchObject({ cx: 15, cy: 5, r: 5 });
  });
  test('regla: parámetros, proyección y manejadores', () => {
    const guide = rulerFromParams(100, 200, 300, 90);
    expect(guide.p2.x).toBeCloseTo(100);
    expect(guide.p2.y).toBeCloseTo(500);
    const params = rulerParams(guide);
    expect(params.length).toBeCloseTo(300);
    expect(params.angleDeg).toBeCloseTo(90);
    const projected = projectOnRuler({ x: 130, y: 400 }, guide);
    expect(projected.x).toBeCloseTo(100);
    expect(projected.y).toBeCloseTo(400);
    expect(rulerHandleAt({ x: 101, y: 201 }, guide, 12)).toBe('p1');
    expect(rulerHandleAt({ x: 250, y: 250 }, guide, 12)).toBeNull();
    expect(() => rulerFromParams(0, 0, 0, 0)).toThrow();
    const def = defaultRulerGuide(1000, 1000);
    expect(rulerParams(def).angleDeg).toBe(0);
  });
  test('compás: guía a elemento, manejadores y arrastre', () => {
    const guide = { ...defaultCompassGuide(1000, 1000), cx: 100, cy: 100, r: 50, arc: false };
    expect(compassHandleAt({ x: 100, y: 100 }, guide, 10)).toBe('center');
    const circle = compassGuideToElement(guide, 'g1');
    expect(circle.type).toBe('circle');
    const arcGuide = { ...guide, arc: true, startDeg: 0, sweepDeg: 90 };
    const arc = compassGuideToElement(arcGuide, 'g2');
    expect(arc.type).toBe('arc');
    expect(compassHandleAt({ x: 150, y: 100 }, arcGuide, 10)).toBe('start');
    expect(compassHandleAt({ x: 100, y: 150 }, arcGuide, 10)).toBe('end');
  });
});

describe('bocetos', () => {
  test('trazo, path suavizado y grosor con presión', () => {
    const s = createStroke([{ x: 0, y: 0, p: 0.5 }, { x: 10, y: 0, p: 0.5 }, { x: 20, y: 10, p: 0.9 }], { id: 'st1' });
    expect(s.points.length).toBe(3);
    expect(buildStrokePath(s.points).startsWith('M0 0Q10 0 15 5L20 10')).toBe(true);
    const single = createStroke([{ x: 5, y: 5, p: 0.5 }]);
    expect(buildStrokePath(single.points)).toBe('M5 5l0.01 0');
  });
  test('borrador elimina trazos y geometría completos', () => {
    let doc = createEmptySketch();
    doc = addStroke(doc, createStroke([{ x: 10, y: 10, p: 0.5 }, { x: 100, y: 10, p: 0.5 }], { id: 's1' }));
    doc = addElement(doc, createSegment(200, 200, 300, 200, 'g1'));
    expect(eraseAt(doc, { x: 50, y: 14 }, 6)?.strokes.length).toBe(0);
    expect(eraseAt(doc, { x: 250, y: 203 }, 6)?.elements.length).toBe(0);
    expect(eraseAt(doc, { x: 500, y: 500 }, 6)).toBeNull();
  });
  test('SVG de intercambio y validación de documento importado', () => {
    let doc = createEmptySketch();
    doc = addStroke(doc, createStroke([{ x: 10, y: 10, p: 0.5 }, { x: 100, y: 10, p: 0.5 }], { id: 's1' }));
    doc = addElement(doc, createCircle(500, 500, 100, 'c1'));
    doc = addElement(doc, createSegment(100, 100, 300, 100, 'g1'));
    const svg = sketchToSvg(doc);
    expect(svg).toContain('<svg');
    expect(svg).toContain('viewBox="0 0 1000 1000"');
    expect(svg).toContain('stroke="#171717"');
    const parsed = validateSketchDocument(JSON.parse(JSON.stringify(doc)));
    expect(parsed).not.toBeNull();
    expect(parsed!.strokes.length).toBe(1);
    expect(parsed!.elements.length).toBe(2);
    expect(validateSketchDocument({ ...doc, elements: [{ type: 'circle', cx: 0, cy: 0, r: -1 }] })).toBeNull();
    expect(validateSketchDocument({ ...doc, width: 5 })).toBeNull();
    expect(sketchBounds(doc)).not.toBeNull();
    const copy = cloneSketch(doc);
    copy.strokes[0].points[0].x = 999;
    expect(doc.strokes[0].points[0].x).toBe(10);
  });
});

test('theme-aware sketch ink preserves explicit colors and stored/exported ink', () => {
  expect(displayInkColor('#171717','#F5F5F5')).toBe('#F5F5F5');
  expect(displayInkColor('#FF3300','#F5F5F5')).toBe('#FF3300');
  expect(displayInkColor('#171717','#171717')).toBe('#171717');
});

test('stored sketch decoding distinguishes a valid empty drawing from damaged source', () => {
  const doc=createEmptySketch();
  expect(decodeStoredSketch(JSON.stringify(doc),[],doc.width,doc.height)).toEqual(doc);
  expect(()=>decodeStoredSketch('{}',[],doc.width,doc.height)).toThrow();
  expect(()=>decodeStoredSketch('{"strokes":[]}',[],doc.width,doc.height)).toThrow();
  expect(()=>decodeStoredSketch(JSON.stringify({...doc,strokes:[{}]}),[],doc.width,doc.height)).toThrow();
  expect(()=>decodeStoredSketch(JSON.stringify(doc),[],doc.width+1,doc.height)).toThrow();
});

describe('geometría: transformaciones, hit testing y validación', () => {
  test('duplicar crea una copia con id nuevo y desplazamiento', () => {
    const seg = createSegment(0, 0, 100, 0, 's1');
    const copy = duplicateElement(seg);
    expect(copy.id).not.toBe('s1');
    expect(copy).toMatchObject({ type: 'segment', x1: 16, y1: 16, x2: 116, y2: 16 });
    expect(seg.x1).toBe(0);
    const explicit = duplicateElement(seg, { x: 10, y: -5 }, 'copy');
    expect(explicit).toMatchObject({ id: 'copy', x1: 10, y1: -5, x2: 110, y2: -5 });
    const circle = createCircle(50, 50, 20, 'c1');
    expect(duplicateElement(circle, 5)).toMatchObject({ cx: 55, cy: 55, r: 20 });
    expect(() => duplicateElement(circle, Number.NaN)).toThrow();
  });
  test('hitTestElement y elementAtPoint respetan la tolerancia y el orden de dibujado', () => {
    const seg = createSegment(0, 0, 100, 0, 's1');
    const circle = createCircle(100, 100, 50, 'c1');
    expect(hitTestElement(seg, { x: 50, y: 4 }, 5)).toBe(true);
    expect(hitTestElement(seg, { x: 50, y: 6 }, 5)).toBe(false);
    expect(hitTestElement(circle, { x: 150, y: 100 }, 2)).toBe(true);
    expect(hitTestElement(circle, { x: 100, y: 100 }, 50)).toBe(true);
    expect(hitTestElement(circle, { x: 100, y: 100 }, 45)).toBe(false);
    expect(hitTestElement(seg, { x: 50, y: 0 }, Number.NaN)).toBe(false);
    const a = createSegment(0, 0, 100, 0, 'top');
    const b = createSegment(0, 0, 100, 0, 'bottom');
    expect(elementAtPoint([a, b], { x: 50, y: 2 }, 5)?.id).toBe('bottom');
    expect(elementAtPoint([a, b], { x: 50, y: 50 }, 5)).toBeNull();
  });
  test('medidas auxiliares de segmento y arco', () => {
    const seg = createSegment(0, 0, 10, 0, 's');
    expect(segmentPointAt(seg, 0.5)).toEqual({ x: 5, y: 0 });
    expect(segmentPointAt(seg, 5)).toEqual({ x: 10, y: 0 });
    expect(segmentPointAt(seg, Number.NaN)).toEqual({ x: 0, y: 0 });
    expect(elementCenter(seg)).toEqual({ x: 5, y: 0 });
    expect(distanceToSegment({ x: 5, y: 3 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toBeCloseTo(3);
    const arc = createArc(0, 0, 10, 0, Math.PI / 2, 'a');
    expect(arcPointAt(arc, 0)).toEqual({ x: 10, y: 0 });
    expect(arcPointAt(arc, 1).x).toBeCloseTo(0);
    expect(arcPointAt(arc, 1).y).toBeCloseTo(10);
    expect(arcMidpoint(arc).x).toBeCloseTo(10 * Math.cos(Math.PI / 4));
    expect(elementCenter(arc)).toEqual({ x: 0, y: 0 });
  });
  test('validación de números, puntos y bounds finitos', () => {
    expect(isFiniteNumber(3)).toBe(true);
    expect(isFiniteNumber(Number.POSITIVE_INFINITY)).toBe(false);
    expect(() => assertFiniteNumber(Number.NaN, 'x')).toThrow();
    expect(isFinitePoint({ x: 0, y: 1 })).toBe(true);
    expect(isFinitePoint({ x: 0, y: Number.NaN })).toBe(false);
    expect(isFinitePoint(null)).toBe(false);
    expect(() => assertFinitePoint({ x: 0, y: Number.NaN })).toThrow();
    expect(isFiniteBounds({ minX: 0, minY: 0, maxX: 10, maxY: 10 })).toBe(true);
    expect(isFiniteBounds({ minX: 0, minY: 0, maxX: 0, maxY: 10 })).toBe(false);
    expect(isFiniteBounds(null)).toBe(false);
    expect(clampToBounds({ x: -5, y: 20 }, { minX: 0, minY: 0, maxX: 10, maxY: 10 })).toEqual({ x: 0, y: 10 });
  });
});

describe('geometría: snapping a puntos, cuadrícula y ángulos', () => {
  test('snapPoint elige el objetivo más cercano dentro de la tolerancia', () => {
    const targets = [{ x: 100, y: 100 }, { x: 200, y: 100 }];
    expect(snapPoint({ x: 103, y: 104 }, targets, 10)).toEqual({ x: 100, y: 100 });
    expect(snapPoint({ x: 150, y: 150 }, targets, 10)).toEqual({ x: 150, y: 150 });
    expect(snapPoint({ x: 103, y: 104 }, targets, 4)).toEqual({ x: 103, y: 104 });
    expect(findSnapTarget({ x: 103, y: 104 }, targets, 10)).toEqual({
      point: { x: 100, y: 100 }, index: 0, distance: 5,
    });
    expect(findSnapTarget({ x: 150, y: 100 }, targets, 60)?.index).toBe(0);
    expect(findSnapTarget({ x: 103, y: 104 }, targets, Number.NaN)).toBeNull();
  });
  test('snapPointToGrid ajusta a múltiplos y respeta el origen', () => {
    expect(snapPointToGrid({ x: 26, y: 76 }, 50)).toEqual({ x: 50, y: 100 });
    expect(snapPointToGrid({ x: -26, y: -76 }, 50)).toEqual({ x: -50, y: -100 });
    expect(snapPointToGrid({ x: 30, y: 80 }, 50, { x: 10, y: 10 })).toEqual({ x: 10, y: 60 });
    expect(() => snapPointToGrid({ x: 0, y: 0 }, 0)).toThrow();
    expect(() => snapPointToGrid({ x: Number.NaN, y: 0 }, 50)).toThrow();
  });
  test('ángulos: cuantizar, ajustar con tolerancia y envolver 360°', () => {
    expect(radToDeg(quantizeAngleRad(degToRad(-10), 15))).toBeCloseTo(345);
    const snapped = snapAngleRad(degToRad(43), 15, 5);
    expect(snapped.snapped).toBe(true);
    expect(snapped.angleDeg).toBeCloseTo(45);
    const free = snapAngleRad(degToRad(38), 15, 2);
    expect(free.snapped).toBe(false);
    expect(free.angleDeg).toBeCloseTo(38);
    const wrap = snapAngleRad(degToRad(359), 15, 3);
    expect(wrap.snapped).toBe(true);
    expect(wrap.angleDeg).toBeCloseTo(0);
    const deg = snapAngleDeg(88, 15, 5);
    expect(deg.snapped).toBe(true);
    expect(deg.angleDeg).toBeCloseTo(90);
  });
  test('snapPointToAngle conserva el radio y projectPointAtAngle restringe a una dirección', () => {
    const snapped = snapPointToAngle({ x: 0, y: 0 }, { x: 100, y: 5 }, 15, 5);
    expect(snapped.snapped).toBe(true);
    expect(snapped.angleDeg).toBeCloseTo(0);
    expect(snapped.point.y).toBeCloseTo(0);
    expect(snapped.point.x).toBeCloseTo(Math.hypot(100, 5));
    const free = snapPointToAngle({ x: 0, y: 0 }, { x: 100, y: 30 }, 15, 1);
    expect(free.snapped).toBe(false);
    expect(free.point).toEqual({ x: 100, y: 30 });
    const proj = projectPointAtAngle({ x: 10, y: 10 }, { x: 60, y: 40 }, 0);
    expect(proj).toEqual({ x: 60, y: 10 });
  });
  test('elementSnapPoints y collectSnapTargets reúnen extremos y centros', () => {
    const seg = createSegment(0, 0, 10, 0, 's');
    expect(elementSnapPoints(seg)).toEqual([{ x: 0, y: 0 }, { x: 10, y: 0 }]);
    const circle = createCircle(50, 50, 10, 'c');
    expect(elementSnapPoints(circle)).toContainEqual({ x: 50, y: 50 });
    expect(elementSnapPoints(circle)).toContainEqual({ x: 60, y: 50 });
    expect(collectSnapTargets([seg, circle]).length).toBe(7);
  });
});

describe('bocetos: bounds con margen, viewBox y validación', () => {
  test('paddedSketchBounds acota el contenido y falla a la hoja cuando está vacío', () => {
    const empty = createEmptySketch();
    expect(paddedSketchBounds(empty, 0.1)).toEqual({ minX: 0, minY: 0, maxX: 1000, maxY: 1000 });
    let doc = addElement(empty, createSegment(400, 400, 600, 500, 'g1'));
    // sketchBounds añade 4 u por lado: 396..604 (208) y 396..504 (108); pad = 20.8
    const b = paddedSketchBounds(doc, 0.1);
    expect(b.minX).toBeCloseTo(375.2);
    expect(b.minY).toBeCloseTo(375.2);
    expect(b.maxX).toBeCloseTo(624.8);
    expect(b.maxY).toBeCloseTo(524.8);
    const sb = sketchBounds(doc);
    expect(sb).not.toBeNull();
    if (!sb) throw new Error('Expected sketch bounds');
    expect(paddedSketchBounds(doc, 0)).toEqual(sb);
    expect(paddedSketchBounds(doc, Number.NaN)).toEqual(sb);
    expect(paddedSketchBounds(doc, -2)).toEqual(sb);
  });
  test('parseViewBox, formatViewBox y resolveSketchViewBox', () => {
    expect(parseViewBox('0 0 1000 1000')).toEqual({ minX: 0, minY: 0, maxX: 1000, maxY: 1000 });
    expect(parseViewBox('-10, -20, 100, 50')).toEqual({ minX: -10, minY: -20, maxX: 90, maxY: 30 });
    expect(parseViewBox('0 0 0 100')).toBeNull();
    expect(parseViewBox('0 0 100')).toBeNull();
    expect(parseViewBox('0 0 a 100')).toBeNull();
    expect(parseViewBox('0 0 100 100 200')).toBeNull();
    expect(parseViewBox(undefined)).toBeNull();
    expect(formatViewBox({ minX: 10, minY: 20, maxX: 110, maxY: 220 })).toBe('10 20 100 200');
    expect(formatViewBox({ minX: 0, minY: 0, maxX: 0, maxY: 10 })).toBe('0 0 1 1');
    const doc = createEmptySketch();
    expect(resolveSketchViewBox(doc)).toBe('0 0 1000 1000');
    expect(resolveSketchViewBox(doc, { viewBox: '10 20 300 400' })).toBe('10 20 300 400');
    expect(resolveSketchViewBox(doc, { viewBox: 'malo', bounds: { minX: 0, minY: 0, maxX: 100, maxY: 50 } })).toBe('0 0 100 50');
  });
  test('sketchToSvg acepta viewBox, bounds, width y height sin alterar el formato por defecto', () => {
    let doc = createEmptySketch();
    doc = addStroke(doc, createStroke([{ x: 10, y: 10, p: 0.5 }, { x: 100, y: 10, p: 0.5 }], { id: 's1' }));
    const base = sketchToSvg(doc);
    expect(base).toContain('viewBox="0 0 1000 1000" width="1000" height="1000"');
    expect(base).toContain('<rect x="0" y="0" width="1000" height="1000" fill="#FFFFFF"/>');
    const cropped = sketchToSvg(doc, { viewBox: '100 100 200 200', width: 320, height: 240 });
    expect(cropped).toContain('viewBox="100 100 200 200" width="320" height="240"');
    expect(cropped).toContain('<rect x="100" y="100" width="200" height="200" fill="#FFFFFF"/>');
    const bounds = sketchToSvg(doc, { bounds: { minX: 10, minY: 20, maxX: 210, maxY: 120 }, width: '100%', height: '100%' });
    expect(bounds).toContain('viewBox="10 20 200 100" width="100%" height="100%"');
    const transparent = sketchToSvg(doc, { background: null });
    expect(transparent).not.toContain('<rect');
    expect(transparent).toContain('viewBox="0 0 1000 1000"');
    const invalid = sketchToSvg(doc, { viewBox: 'bogus', width: -5, height: 'malo' });
    expect(invalid).toContain('viewBox="0 0 1000 1000" width="1000" height="1000"');
    const zeroBackground = sketchToSvg(doc, { background: '' });
    expect(zeroBackground).not.toContain('<rect');
  });
  test('sketchSnapTargets incluye geometría y solo extremos de trazos', () => {
    let doc = createEmptySketch();
    doc = addElement(doc, createSegment(10, 10, 100, 10, 's'));
    doc = addStroke(doc, createStroke([
      { x: 5, y: 5, p: 0.5 }, { x: 20, y: 20, p: 0.5 }, { x: 30, y: 30, p: 0.5 },
    ], { id: 'st' }));
    const targets = sketchSnapTargets(doc);
    expect(targets).toContainEqual({ x: 10, y: 10 });
    expect(targets).toContainEqual({ x: 100, y: 10 });
    expect(targets).toContainEqual({ x: 5, y: 5 });
    expect(targets).toContainEqual({ x: 30, y: 30 });
    expect(targets).not.toContainEqual({ x: 20, y: 20 });
  });
  test('helpers de validación de tamaño y documento', () => {
    expect(isValidSketchSize(100, 10000)).toBe(true);
    expect(isValidSketchSize(99, 1000)).toBe(false);
    expect(isValidSketchSize(10001, 1000)).toBe(false);
    expect(isValidSketchSize(Number.NaN, 1000)).toBe(false);
    const doc = createEmptySketch();
    expect(requireValidSketchDocument(doc)).toEqual(doc);
    expect(() => requireValidSketchDocument({ ...doc, width: 5 })).toThrow();
    const withStroke = addStroke(doc, createStroke([{ x: 0, y: 0, p: 0.5 }, { x: 1, y: 1, p: 0.5 }]));
    expect(sketchPointCount(withStroke)).toBe(2);
    expect(sketchPointCount(doc)).toBe(0);
  });
});
