import { describe, expect, test } from 'bun:test';
import { fitBoundsViewport } from '../../src/features/sketch/screen/sketchViewport';
import { sketchExportLayout, sketchExportSvg } from '../../src/features/sketch/screen/sketchExport';
import { fitSketchViewport, type SketchViewState } from '../../src/features/sketch/sketchPresentation';
import {
  addElement,
  addStroke,
  createEmptySketch,
  createStroke,
  formatViewBox,
  paddedSketchBounds,
  parseViewBox,
} from '../../src/domain/sketch';
import { createCircle, createSegment, type Bounds } from '../../src/domain/geometry';
import type { SketchDocument } from '../../src/domain/types';

function segmentDoc(x1: number, y1: number, x2: number, y2: number): SketchDocument {
  return addElement(createEmptySketch(), createSegment(x1, y1, x2, y2, 'g1'));
}

function screenPoint(view: SketchViewState, x: number, y: number) {
  return { x: view.tx + x * view.scale, y: view.ty + y * view.scale };
}

describe('sketchViewport.fitBoundsViewport', () => {
  test('con bounds en el origen coincide con fitSketchViewport', () => {
    const bounds: Bounds = { minX: 0, minY: 0, maxX: 1000, maxY: 1000 };
    const view = fitBoundsViewport(360, 600, bounds);
    const base = fitSketchViewport(360, 600, 1000, 1000);
    expect(view).toEqual(base);
    expect(view.scale).toBeCloseTo(0.336, 12);
    expect(view.tx).toBeCloseTo(12, 12);
    expect(view.ty).toBeCloseTo(132, 12);
  });

  test('centra el rectángulo de contenido en el viewport para distintos orígenes y tamaños', () => {
    const cases: Array<{ w: number; h: number; bounds: Bounds }> = [
      { w: 360, h: 600, bounds: { minX: 0, minY: 0, maxX: 200, maxY: 100 } },
      { w: 360, h: 600, bounds: { minX: 100, minY: 200, maxX: 200, maxY: 250 } },
      { w: 320, h: 480, bounds: { minX: -500, minY: -300, maxX: -100, maxY: 900 } },
      { w: 1200, h: 400, bounds: { minX: 40, minY: -20, maxX: 140, maxY: 80 } },
      { w: 600, h: 180, bounds: { minX: 0, minY: 0, maxX: 10000, maxY: 10000 } },
    ];
    for (const { w, h, bounds } of cases) {
      const view = fitBoundsViewport(w, h, bounds);
      const width = Math.max(1, bounds.maxX - bounds.minX);
      const height = Math.max(1, bounds.maxY - bounds.minY);
      const centerX = bounds.minX + width / 2;
      const centerY = bounds.minY + height / 2;
      const center = screenPoint(view, centerX, centerY);
      expect(center.x).toBeCloseTo(w / 2, 9);
      expect(center.y).toBeCloseTo(h / 2, 9);
      expect(Number.isFinite(view.scale)).toBe(true);
      expect(Number.isFinite(view.tx)).toBe(true);
      expect(Number.isFinite(view.ty)).toBe(true);
      expect(view.scale).toBeGreaterThan(0);
    }
  });

  test('cambiar el origen del contenido traslada el lienzo sin cambiar la escala', () => {
    const a = fitBoundsViewport(500, 400, { minX: 0, minY: 0, maxX: 100, maxY: 50 });
    const b = fitBoundsViewport(500, 400, { minX: 30, minY: -20, maxX: 130, maxY: 30 });
    expect(a.scale).toBeCloseTo(4, 12);
    expect(b.scale).toBeCloseTo(a.scale, 12);
    expect(b.tx).toBeCloseTo(a.tx - 30 * a.scale, 12);
    expect(b.ty).toBeCloseTo(a.ty + 20 * a.scale, 12);
  });

  test('bounds degenerados usan tamaño mínimo 1 y centran la caja efectiva', () => {
    const point = fitBoundsViewport(360, 600, { minX: 5, minY: 5, maxX: 5, maxY: 5 });
    expect(point).toEqual({ scale: 4, tx: 158, ty: 278 });
    expect(point.tx + 5.5 * point.scale).toBeCloseTo(180, 12);
    expect(point.ty + 5.5 * point.scale).toBeCloseTo(300, 12);

    const line = fitBoundsViewport(360, 600, { minX: 5, minY: 0, maxX: 5, maxY: 50 });
    expect(line).toEqual({ scale: 4, tx: 158, ty: 200 });
    expect(line.tx + 5.5 * line.scale).toBeCloseTo(180, 12);
    expect(line.ty + 25 * line.scale).toBeCloseTo(300, 12);
  });

  test('respeta los topes de escala mínimo y máximo del viewport de bocetos', () => {
    const tiny = fitBoundsViewport(360, 600, { minX: 0, minY: 0, maxX: 10, maxY: 10 });
    expect(tiny.scale).toBe(4);
    expect(tiny).toEqual({ scale: 4, tx: 160, ty: 280 });

    const huge = fitBoundsViewport(600, 180, { minX: 0, minY: 0, maxX: 1_000_000, maxY: 1_000_000 });
    expect(huge.scale).toBe(0.001);
    expect(huge.tx).toBeCloseTo(-200, 9);
    expect(huge.ty).toBeCloseTo(-410, 9);
    expect(screenPoint(huge, 500_000, 500_000).x).toBeCloseTo(300, 9);
    expect(screenPoint(huge, 500_000, 500_000).y).toBeCloseTo(90, 9);
  });

  test('contenido normal deja margen de 24 unidades y no muta los bounds', () => {
    const bounds: Bounds = { minX: 1, minY: 2, maxX: 3, maxY: 4 };
    const copy = { ...bounds };
    const view = fitBoundsViewport(360, 600, bounds);
    expect(bounds).toEqual(copy);

    const normal = fitBoundsViewport(360, 600, { minX: 0, minY: 0, maxX: 200, maxY: 100 });
    expect(normal.scale).toBeCloseTo(1.68, 12);
    expect(200 * normal.scale).toBeLessThanOrEqual(360 - 24 + 1e-9);
    expect(100 * normal.scale).toBeLessThanOrEqual(600 - 24 + 1e-9);
  });
});

describe('sketchExport.sketchExportLayout', () => {
  test('documento vacío exporta la hoja completa', () => {
    const layout = sketchExportLayout(createEmptySketch());
    expect(layout).toEqual({
      bounds: { minX: 0, minY: 0, maxX: 1000, maxY: 1000 },
      viewBox: '0 0 1000 1000',
      width: 1000,
      height: 1000,
    });
    expect(sketchExportLayout(createEmptySketch(), 400)).toMatchObject({
      bounds: { minX: 0, minY: 0, maxX: 1000, maxY: 1000 },
      viewBox: '0 0 1000 1000',
      width: 400,
      height: 400,
    });
  });

  test('ajusta el viewBox al contenido con margen proporcional y conserva proporción', () => {
    const doc = segmentDoc(400, 400, 600, 400);
    const layout = sketchExportLayout(doc, 1000);
    expect(layout.bounds.minX).toBeCloseTo(387.68, 9);
    expect(layout.bounds.minY).toBeCloseTo(387.68, 9);
    expect(layout.bounds.maxX).toBeCloseTo(612.32, 9);
    expect(layout.bounds.maxY).toBeCloseTo(412.32, 9);
    expect(layout.viewBox).toBe('387.68 387.68 224.64 24.64');
    expect(layout.viewBox).toBe(formatViewBox(layout.bounds));
    expect(layout.width).toBe(1000);
    expect(layout.height).toBe(110);
    expect(Math.max(layout.width, layout.height)).toBe(1000);

    const parsed = parseViewBox(layout.viewBox);
    expect(parsed).not.toBeNull();
    expect(parsed!.minX).toBeCloseTo(layout.bounds.minX, 2);
    expect(parsed!.minY).toBeCloseTo(layout.bounds.minY, 2);
    expect(parsed!.maxX).toBeCloseTo(layout.bounds.maxX, 2);
    expect(parsed!.maxY).toBeCloseTo(layout.bounds.maxY, 2);
  });

  test('orientación vertical simétrica intercambia ancho y alto', () => {
    const vertical = sketchExportLayout(segmentDoc(400, 400, 400, 600), 1000);
    expect(vertical.viewBox).toBe('387.68 387.68 24.64 224.64');
    expect(vertical.width).toBe(110);
    expect(vertical.height).toBe(1000);
  });

  test('maxEdge escala el lado mayor y no altera bounds ni viewBox', () => {
    const doc = segmentDoc(400, 400, 600, 400);
    const full = sketchExportLayout(doc, 1000);
    const half = sketchExportLayout(doc, 500);
    expect(half.width).toBe(500);
    expect(half.height).toBe(55);
    expect(half.bounds).toEqual(full.bounds);
    expect(half.viewBox).toBe(full.viewBox);
  });

  test('maxEdge inválido vuelve a 1000 y valores diminutos garantizan al menos 1 u', () => {
    const doc = segmentDoc(400, 400, 600, 400);
    const expected = sketchExportLayout(doc, 1000);
    for (const invalid of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(sketchExportLayout(doc, invalid)).toEqual(expected);
    }
    const tiny = sketchExportLayout(doc, 2);
    expect(tiny.width).toBe(2);
    expect(tiny.height).toBe(1);
  });

  test('conserva contenido fuera de la hoja sin recortarlo', () => {
    const outer = sketchExportLayout(segmentDoc(-100, -100, 100, 100), 1000);
    expect(outer.viewBox).toBe('-112.32 -112.32 224.64 224.64');
    expect(outer.width).toBe(1000);
    expect(outer.height).toBe(1000);
    const parsed = parseViewBox(outer.viewBox);
    expect(parsed?.minX).toBeCloseTo(-112.32, 2);
    expect(parsed?.maxX).toBeCloseTo(112.32, 2);
  });

  test('coincide con paddedSketchBounds para trazos y geometría combinados sin mutar el documento', () => {
    const doc = addElement(
      addStroke(
        createEmptySketch(),
        createStroke([{ x: 100, y: 100, p: 0.5 }, { x: 200, y: 150, p: 0.5 }], { id: 's1' }),
      ),
      createCircle(500, 500, 40, 'c1'),
    );
    const snapshot = JSON.stringify(doc);
    const layout = sketchExportLayout(doc);
    expect(layout.bounds).toEqual(paddedSketchBounds(doc));
    expect(layout.viewBox).toBe(formatViewBox(paddedSketchBounds(doc)));
    expect(Math.max(layout.width, layout.height)).toBe(1000);
    expect(layout.width).toBeGreaterThanOrEqual(1);
    expect(layout.height).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify(doc)).toBe(snapshot);
  });
});

describe('sketchExport.sketchExportSvg', () => {
  test('documento vacío usa la hoja completa con fondo blanco y sin trazos', () => {
    const svg = sketchExportSvg(createEmptySketch());
    expect(svg).toContain('viewBox="0 0 1000 1000" width="1000" height="1000"');
    expect(svg).toContain('<rect x="0" y="0" width="1000" height="1000" fill="#FFFFFF"/>');
    expect(svg).not.toContain('<path');
  });

  test('usa el viewBox y dimensiones calculados por sketchExportLayout', () => {
    const doc = segmentDoc(400, 400, 600, 400);
    const layout = sketchExportLayout(doc, 500);
    const svg = sketchExportSvg(doc, { maxEdge: 500 });
    expect(svg).toContain(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${layout.viewBox}" width="${layout.width}" height="${layout.height}">`,
    );
    expect(svg).toContain('viewBox="387.68 387.68 224.64 24.64" width="500" height="55"');
    expect(svg).toContain('<rect x="387.68" y="387.68" width="224.64" height="24.64" fill="#FFFFFF"/>');
    expect(svg).toContain('<path d="M400 400L600 400" stroke="#171717" stroke-width="2"/>');
  });

  test('opciones de fondo: por defecto blanco, null o vacío transparente, color personalizado', () => {
    const doc = segmentDoc(400, 400, 600, 400);
    expect(sketchExportSvg(doc)).toContain('fill="#FFFFFF"');
    expect(sketchExportSvg(doc, { background: undefined })).toContain('fill="#FFFFFF"');
    expect(sketchExportSvg(doc, { background: null })).not.toContain('<rect');
    expect(sketchExportSvg(doc, { background: '' })).not.toContain('<rect');
    expect(sketchExportSvg(doc, { background: '#FAFAFA' })).toContain('fill="#FAFAFA"');
  });

  test('inkOverride sustituye el color de trazos y geometría solo cuando se indica', () => {
    const doc = addElement(
      addStroke(
        createEmptySketch(),
        createStroke(
          [{ x: 10, y: 10, p: 1 }, { x: 110, y: 10, p: 1 }],
          { color: '#FF3300', width: 4, id: 's1' },
        ),
      ),
      createCircle(500, 500, 20, 'c1'),
    );
    const plain = sketchExportSvg(doc);
    expect(plain).toContain('d="M10 10L110 10" stroke="#FF3300" stroke-width="5.2"');
    expect(plain).toContain('stroke="#171717" stroke-width="2"');
    expect(sketchExportSvg(doc, { inkOverride: null })).toContain('stroke="#FF3300"');

    const themed = sketchExportSvg(doc, { inkOverride: '#80BFFF' });
    expect(themed.match(/stroke="#80BFFF"/g)?.length).toBe(2);
    expect(themed).not.toContain('#FF3300');
    expect(themed).not.toContain('stroke="#171717"');
  });

  test('maxEdge inválido produce el mismo SVG que el valor por defecto', () => {
    const doc = segmentDoc(400, 400, 600, 400);
    const base = sketchExportSvg(doc);
    for (const invalid of [0, -100, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(sketchExportSvg(doc, { maxEdge: invalid })).toBe(base);
    }
  });

  test('exportar no muta el documento', () => {
    const doc = addElement(
      addStroke(createEmptySketch(), createStroke([{ x: 1, y: 2, p: 0.5 }, { x: 3, y: 4, p: 0.7 }], { id: 's' })),
      createSegment(-10, 20, 30, 40, 'g'),
    );
    const snapshot = JSON.stringify(doc);
    sketchExportSvg(doc, { maxEdge: 320, background: null, inkOverride: '#000000' });
    expect(JSON.stringify(doc)).toBe(snapshot);
  });
});
