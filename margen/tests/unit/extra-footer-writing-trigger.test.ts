import { describe, expect, test } from 'bun:test';
import {
  dismissedSnapshot,
  isSameTrigger,
  resolveWritingTrigger,
  writingBarKey,
  type DismissedTrigger,
} from '../../src/features/editor/screen/useWritingTrigger';
import { writingTrigger, type Trigger } from '../../src/features/editor/commands';

const trigger = (overrides: Partial<Trigger> = {}): Trigger => ({
  start: 4,
  end: 7,
  kind: '/',
  query: 're',
  ...overrides,
});

describe('clave estable de la barra de escritura', () => {
  test('teclear la consulta no cambia la clave ni remonta la barra', () => {
    const before = trigger({ end: 7, query: 're' });
    const after = trigger({ end: 9, query: 'res' });
    expect(writingBarKey('n1', before)).toBe('n1:/:4');
    expect(writingBarKey('n1', after)).toBe(writingBarKey('n1', before));
  });

  test('cambiar de nota, de tipo o de ancla sí produce una clave nueva', () => {
    const base = trigger();
    expect(writingBarKey('n2', base)).not.toBe(writingBarKey('n1', base));
    expect(writingBarKey('n1', trigger({ kind: '@' }))).not.toBe(writingBarKey('n1', base));
    expect(writingBarKey('n1', trigger({ start: 5 }))).not.toBe(writingBarKey('n1', base));
  });
});

describe('cierre persistente del disparador', () => {
  const dismissed: DismissedTrigger = { start: 4, kind: '/', query: 're' };

  test('la instantánea conserva solo posición, tipo y consulta', () => {
    const snapshot = dismissedSnapshot(trigger({ end: 99 }));
    expect(snapshot).toEqual(dismissed);
    expect('end' in snapshot).toBe(false);
  });

  test('misma posición, tipo y consulta siguen cerrados', () => {
    expect(isSameTrigger(trigger(), dismissed)).toBe(true);
    expect(resolveWritingTrigger(trigger(), dismissed, true)).toEqual({
      trigger: null,
      dismissed,
    });
  });

  test('cualquier cambio del disparador limpia el cierre y muestra el nuevo', () => {
    const byQuery = trigger({ query: 'res', end: 9 });
    expect(isSameTrigger(byQuery, dismissed)).toBe(false);
    expect(resolveWritingTrigger(byQuery, dismissed, true)).toEqual({
      trigger: byQuery,
      dismissed: null,
    });

    const byKind = trigger({ kind: '@' });
    expect(resolveWritingTrigger(byKind, dismissed, true)).toEqual({
      trigger: byKind,
      dismissed: null,
    });

    const byStart = trigger({ start: 5, end: 8 });
    expect(resolveWritingTrigger(byStart, dismissed, true)).toEqual({
      trigger: byStart,
      dismissed: null,
    });
  });

  test('desaparecer el disparador activo también limpia el cierre', () => {
    expect(isSameTrigger(null, dismissed)).toBe(false);
    expect(resolveWritingTrigger(null, dismissed, true)).toEqual({
      trigger: null,
      dismissed: null,
    });
  });

  test('sin cierre previo se muestra el disparador en cuanto hay cursor activo', () => {
    const raw = trigger();
    expect(resolveWritingTrigger(raw, null, true)).toEqual({
      trigger: raw,
      dismissed: null,
    });
    expect(resolveWritingTrigger(raw, null, false)).toEqual({
      trigger: null,
      dismissed: null,
    });
  });

  test('desactivar el editor conserva el cierre si al volver sigue el mismo disparador', () => {
    // Una hoja o vista previa desactiva el editor: no debe descartar el cierre.
    expect(resolveWritingTrigger(null, dismissed, false)).toEqual({
      trigger: null,
      dismissed,
    });
    // Al volver con el mismo cursor y consulta, la barra sigue cerrada.
    expect(resolveWritingTrigger(trigger(), dismissed, true)).toEqual({
      trigger: null,
      dismissed,
    });
    // Si mientras tanto cambió el disparador, al volver se limpia y se muestra.
    const changed = trigger({ query: 'otra', end: 9 });
    expect(resolveWritingTrigger(changed, dismissed, true)).toEqual({
      trigger: changed,
      dismissed: null,
    });
  });

  test('los disparadores reales mantienen la identidad mientras solo crece la consulta', () => {
    const bodyBefore = 'hola /re';
    const bodyAfter = 'hola /res';
    const rawBefore = writingTrigger(bodyBefore, { start: bodyBefore.length, end: bodyBefore.length })!;
    const rawAfter = writingTrigger(bodyAfter, { start: bodyAfter.length, end: bodyAfter.length })!;
    expect(rawBefore.kind).toBe('/');
    expect(rawAfter.kind).toBe('/');
    expect(rawBefore.start).toBe(rawAfter.start);
    expect(writingBarKey('n1', rawBefore)).toBe(writingBarKey('n1', rawAfter));
    expect(resolveWritingTrigger(rawAfter, dismissedSnapshot(rawBefore), true)).toEqual({
      trigger: rawAfter,
      dismissed: null,
    });
  });
});
