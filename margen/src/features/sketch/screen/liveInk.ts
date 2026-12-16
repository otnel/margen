import { clamp, formatNumber } from '@/domain/geometry';
import type { StrokePoint } from '@/domain/types';
import { DEFAULT_STROKE_WIDTH } from '@/domain/sketch';

export interface LiveInkSnapshot {
  active: boolean;
  path: string;
  width: number;
}

const EMPTY_SNAPSHOT: LiveInkSnapshot = { active: false, path: '', width: DEFAULT_STROKE_WIDTH };

/** Mismo cálculo que strokeRenderWidth pero con la presión media acumulada. */
export function liveStrokeWidth(averagePressure: number, baseWidth = DEFAULT_STROKE_WIDTH): number {
  const avg = Number.isFinite(averagePressure) ? averagePressure : 0.5;
  return baseWidth * clamp(0.7 + 0.6 * avg, 0.6, 1.5);
}

type Listener = (snapshot: LiveInkSnapshot) => void;

/**
 * Almacén mutable del trazo vivo. No es estado de React: el gesto escribe en
 * cada movimiento (ruta incremental O(1)) y solo la capa de tinta viva escucha.
 */
export class LiveInkStore {
  private points: StrokePoint[] = [];
  private prefix = '';
  private path = '';
  private pressureSum = 0;
  private baseWidth = DEFAULT_STROKE_WIDTH;
  private width = DEFAULT_STROKE_WIDTH;
  private active = false;
  private snapshot: LiveInkSnapshot = EMPTY_SNAPSHOT;
  private listeners = new Set<Listener>();

  getSnapshot = (): LiveInkSnapshot => this.snapshot;

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Inicia un trazo con su primer punto. */
  start(first: StrokePoint, baseWidth = DEFAULT_STROKE_WIDTH): void {
    this.points = [];
    this.prefix = '';
    this.path = '';
    this.pressureSum = 0;
    this.baseWidth = baseWidth;
    this.width = baseWidth;
    this.active = true;
    this.pushPoint(first);
    this.emit();
  }

  /** Añade un punto; devuelve false si el trazo no está activo. */
  append(point: StrokePoint): boolean {
    if (!this.active) return false;
    this.pushPoint(point);
    this.emit();
    return true;
  }

  /** Puntos acumulados (copia) para confirmar el trazo al soltar. */
  getPoints(): StrokePoint[] {
    return this.points.map((pt) => ({ ...pt }));
  }

  getLastPoint(): StrokePoint | null {
    return this.points[this.points.length - 1] ?? null;
  }

  reset(): void {
    if (!this.active && this.points.length === 0) return;
    this.points = [];
    this.prefix = '';
    this.path = '';
    this.pressureSum = 0;
    this.width = this.baseWidth;
    this.active = false;
    this.emit();
  }

  private pushPoint(point: StrokePoint): void {
    const clean: StrokePoint = { x: point.x, y: point.y, p: Number.isFinite(point.p) ? point.p : 0.5 };
    const count = this.points.length;
    if (count === 0) {
      this.points.push(clean);
      this.prefix = `M${formatNumber(clean.x)} ${formatNumber(clean.y)}`;
      this.path = `${this.prefix}l0.01 0`;
    } else if (count === 1) {
      this.points.push(clean);
      this.path = `${this.prefix}L${formatNumber(clean.x)} ${formatNumber(clean.y)}`;
    } else {
      const prev = this.points[count - 1];
      const midX = (prev.x + clean.x) / 2;
      const midY = (prev.y + clean.y) / 2;
      this.prefix += `Q${formatNumber(prev.x)} ${formatNumber(prev.y)} ${formatNumber(midX)} ${formatNumber(midY)}`;
      this.points.push(clean);
      this.path = `${this.prefix}L${formatNumber(clean.x)} ${formatNumber(clean.y)}`;
    }
    this.pressureSum += clamp(clean.p, 0, 1);
    this.width = liveStrokeWidth(this.pressureSum / this.points.length, this.baseWidth);
  }

  private emit(): void {
    this.snapshot = { active: this.active, path: this.path, width: this.width };
    for (const listener of this.listeners) listener(this.snapshot);
  }
}
