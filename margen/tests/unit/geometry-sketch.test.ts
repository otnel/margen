import { describe, expect, test } from 'bun:test';
import { decodeStoredSketch } from '../../src/domain/sketch';
import { displayInkColor } from '../../src/domain/sketch';
import {
  TAU, DEG_TO_RAD, angleOnArc, arcEndPoint, arcPath, arcStartPoint, circlePath, compassGuideToElement, compassHandleAt,
  createArc, createCircle, createSegment, defaultCompassGuide, defaultRulerGuide, degToRad, distancePointToElement,
  elementBounds, elementPath, formatNumber, moveElement, normalizeDeg, normalizeRad, projectOnRuler,
  radToDeg, rulerFromParams, rulerHandleAt, rulerParams, sanitizeElement, segmentAngleDeg, segmentLength,
} from '../../src/domain/geometry';
import { addElement, addStroke, buildStrokePath, createEmptySketch, createStroke, eraseAt, sketchToSvg, validateSketchDocument, cloneSketch, sketchBounds } from '../../src/domain/sketch';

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
