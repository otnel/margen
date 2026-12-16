import { expect, test } from 'bun:test';
import { fitSketchViewport, zoomSketchViewport, sketchToolOrder } from '../../src/features/sketch/sketchPresentation';
test('fit centers the paper inside the drawable viewport rather than screen chrome',()=>{
  const v=fitSketchViewport(360,600,1000,1000);
  expect(v.scale).toBeCloseTo(0.336);
  expect(v.tx+500*v.scale).toBeCloseTo(180);
  expect(v.ty+500*v.scale).toBeCloseTo(300);
});
test('zoom preserves the world coordinate under the drawable center',()=>{
  const v={scale:0.6,tx:-20,ty:32};
  const next=zoomSketchViewport(v,320,480,1.25);
  expect((160-next.tx)/next.scale).toBeCloseTo((160-v.tx)/v.scale);
  expect((240-next.ty)/next.scale).toBeCloseTo((240-v.ty)/v.scale);
  expect(zoomSketchViewport(v,320,480,100).scale).toBe(8);
  expect(zoomSketchViewport(v,320,480,0)).toEqual(v);
});
test('all six drawing modes are reachable directly, in deliberate order',()=>{
  expect(sketchToolOrder).toEqual(['pen','eraser','ruler','compass','select','hand']);
  expect(new Set(sketchToolOrder).size).toBe(6);
});

test('fit remains usable in short landscape viewports and on large imported drawings',()=>{
  const v=fitSketchViewport(600,180,10000,10000);
  expect(10000*v.scale).toBeLessThanOrEqual(156);
  const z=zoomSketchViewport(v,600,180,1.25);
  expect(z.scale).toBeCloseTo(v.scale*1.25);
  expect((90-z.ty)/z.scale).toBeCloseTo(5000);
});
