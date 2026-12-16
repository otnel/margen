import { useCallback, useMemo, useRef, useState, type RefObject } from 'react';
import {
  compassGuideToElement,
  createArc,
  createSegment,
  duplicateElement,
  rulerFromParams,
  type CompassGuide,
  type RulerGuide,
} from '@/domain/geometry';
import { addElement, replaceElement } from '@/domain/sketch';
import type { GeometryElement, SketchDocument } from '@/domain/types';
import * as haptics from '@/design/haptics';
import { protractorArcParams, type ProtractorMeasurement } from '../sketchTools';
import {
  compassFormFromGuide,
  elementFromForm,
  elementToForm,
  parseNum,
  rulerFormFromGuide,
  type CompassForm,
  type ElementForm,
  type RulerForm,
} from './sketchScreenTypes';

export interface UseSketchInstrumentsOptions {
  doc: SketchDocument;
  docRef: RefObject<SketchDocument>;
  commitDoc: (next: SketchDocument) => void;
}

export interface SketchInstrumentsApi {
  rulerGuide: RulerGuide | null;
  rulerRef: RefObject<RulerGuide | null>;
  rulerForm: RulerForm;
  rulerError: string | null;
  compassGuide: CompassGuide | null;
  compassRef: RefObject<CompassGuide | null>;
  compassForm: CompassForm;
  compassError: string | null;
  protractorError: string | null;
  addProtractorArc: (measurement: ProtractorMeasurement | null) => void;
  clearProtractorError: () => void;
  selectedElementId: string | null;
  selectedElement: GeometryElement | null;
  elementForm: ElementForm | null;
  elementError: string | null;
  updateRulerGuide: (g: RulerGuide) => void;
  updateCompassGuide: (g: CompassGuide) => void;
  updateRulerField: (key: keyof RulerForm, value: string) => void;
  updateCompassField: (key: keyof CompassForm, value: string) => void;
  setCompassArcMode: (arc: boolean) => void;
  confirmCompass: () => void;
  addRulerSegment: () => void;
  selectElement: (el: GeometryElement | null) => void;
  syncElementForm: (el: GeometryElement | null) => void;
  clearSelection: () => void;
  /** Descarta selección, formulario y errores de instrumentos (p. ej. al limpiar el boceto). */
  resetInstruments: () => void;
  updateElementField: (key: keyof ElementForm, value: string) => void;
  applyElementChanges: () => void;
  deleteSelectedElement: () => void;
  duplicateSelectedElement: () => void;
  setRulerError: (value: string | null) => void;
  setCompassError: (value: string | null) => void;
  setElementError: (value: string | null) => void;
}

/** Guías de regla/compás, selección geométrica y formularios numéricos. */
export function useSketchInstruments({
  doc,
  docRef,
  commitDoc,
}: UseSketchInstrumentsOptions): SketchInstrumentsApi {
  const [rulerGuide, setRulerGuide] = useState<RulerGuide | null>(null);
  const [compassGuide, setCompassGuide] = useState<CompassGuide | null>(null);
  const [rulerForm, setRulerForm] = useState<RulerForm>({ x: '', y: '', length: '', angle: '' });
  const [rulerError, setRulerError] = useState<string | null>(null);
  const [compassForm, setCompassForm] = useState<CompassForm>({ x: '', y: '', r: '', start: '-90', sweep: '180' });
  const [compassError, setCompassError] = useState<string | null>(null);
  const [protractorError, setProtractorError] = useState<string | null>(null);
  const [selectedElementId, setSelectedElementId] = useState<string | null>(null);
  const [elementForm, setElementForm] = useState<ElementForm | null>(null);
  const [elementError, setElementError] = useState<string | null>(null);

  const rulerRef = useRef<RulerGuide | null>(null);
  const compassRef = useRef<CompassGuide | null>(null);

  const updateRulerGuide = useCallback((g: RulerGuide) => {
    rulerRef.current = g;
    setRulerGuide(g);
    setRulerForm(rulerFormFromGuide(g));
  }, []);

  const updateCompassGuide = useCallback((g: CompassGuide) => {
    compassRef.current = g;
    setCompassGuide(g);
    setCompassForm(compassFormFromGuide(g));
  }, []);

  const updateRulerField = useCallback((key: keyof RulerForm, value: string) => {
    const next = { ...rulerForm, [key]: value };
    setRulerForm(next);
    const x = parseNum(next.x);
    const y = parseNum(next.y);
    const length = parseNum(next.length);
    const angle = parseNum(next.angle);
    if (x === null || y === null || length === null || angle === null) {
      setRulerError('Introduce números válidos en todos los campos.');
      return;
    }
    try {
      const g = rulerFromParams(x, y, length, angle);
      rulerRef.current = g;
      setRulerGuide(g);
      setRulerError(null);
    } catch (e) {
      setRulerError(e instanceof Error ? e.message : 'Valores inválidos para la regla.');
    }
  }, [rulerForm]);

  const updateCompassField = useCallback((key: keyof CompassForm, value: string) => {
    const next = { ...compassForm, [key]: value };
    setCompassForm(next);
    const base = compassRef.current;
    if (!base) return;
    const x = parseNum(next.x);
    const y = parseNum(next.y);
    const r = parseNum(next.r);
    if (x === null || y === null || r === null) {
      setCompassError('Introduce un centro y un radio válidos.');
      return;
    }
    let startDeg = base.startDeg;
    let sweepDeg = base.sweepDeg;
    if (base.arc) {
      const start = parseNum(next.start);
      const sweep = parseNum(next.sweep);
      if (start === null || sweep === null) {
        setCompassError('Introduce ángulos válidos para el arco.');
        return;
      }
      startDeg = start;
      sweepDeg = sweep;
    }
    const candidate: CompassGuide = { ...base, cx: x, cy: y, r, startDeg, sweepDeg };
    try {
      compassGuideToElement(candidate);
      compassRef.current = candidate;
      setCompassGuide(candidate);
      setCompassError(null);
    } catch (e) {
      setCompassError(e instanceof Error ? e.message : 'Valores inválidos para el compás.');
    }
  }, [compassForm]);

  const setCompassArcMode = useCallback((arc: boolean) => {
    const base = compassRef.current;
    if (!base) return;
    const next: CompassGuide = {
      ...base,
      arc,
      startDeg: arc ? -90 : base.startDeg,
      sweepDeg: arc ? 180 : base.sweepDeg,
    };
    updateCompassGuide(next);
    setCompassError(null);
  }, [updateCompassGuide]);

  const confirmCompass = useCallback(() => {
    const guide = compassRef.current;
    if (!guide) return;
    try {
      const el = compassGuideToElement(guide);
      commitDoc(addElement(docRef.current, el));
      haptics.impactLight();
    } catch (e) {
      setCompassError(e instanceof Error ? e.message : 'No se pudo añadir el elemento al boceto.');
    }
  }, [commitDoc, docRef]);

  const addRulerSegment = useCallback(() => {
    const guide = rulerRef.current;
    if (!guide) return;
    try {
      const el = createSegment(guide.p1.x, guide.p1.y, guide.p2.x, guide.p2.y);
      commitDoc(addElement(docRef.current, el));
      haptics.impactLight();
    } catch (e) {
      setRulerError(e instanceof Error ? e.message : 'No se pudo añadir el segmento al boceto.');
    }
  }, [commitDoc, docRef]);

  const clearProtractorError = useCallback(() => setProtractorError(null), []);

  /** Confirma un arco con el centro/ángulo medidos por el transportador. */
  const addProtractorArc = useCallback((measurement: ProtractorMeasurement | null) => {
    if (!measurement) return;
    try {
      const params = protractorArcParams(measurement.vertex, measurement.from, measurement.to);
      const el = createArc(params.cx, params.cy, params.r, params.startRad, params.sweepRad);
      commitDoc(addElement(docRef.current, el));
      setProtractorError(null);
      haptics.impactLight();
    } catch (e) {
      setProtractorError(e instanceof Error ? e.message : 'No se pudo añadir el arco al boceto.');
    }
  }, [commitDoc, docRef]);

  const selectElement = useCallback((el: GeometryElement | null) => {
    setSelectedElementId(el?.id ?? null);
    setElementForm(el ? elementToForm(el) : null);
    setElementError(null);
  }, []);

  const syncElementForm = useCallback((el: GeometryElement | null) => {
    setElementForm(el ? elementToForm(el) : null);
    setElementError(null);
  }, []);

  const clearSelection = useCallback(() => selectElement(null), [selectElement]);

  const resetInstruments = useCallback(() => {
    setSelectedElementId(null);
    setElementForm(null);
    setElementError(null);
    setRulerError(null);
    setCompassError(null);
    setProtractorError(null);
  }, []);

  const selectedElement = useMemo(
    () => (selectedElementId ? doc.elements.find((el) => el.id === selectedElementId) ?? null : null),
    [doc.elements, selectedElementId],
  );

  const updateElementField = useCallback((key: keyof ElementForm, value: string) => {
    setElementForm((prev) => (prev ? { ...prev, [key]: value } : prev));
    setElementError(null);
  }, []);

  const applyElementChanges = useCallback(() => {
    const el = docRef.current.elements.find((item) => item.id === selectedElementId);
    const form = elementForm;
    if (!el || !form) return;
    try {
      const updated = elementFromForm(el, form);
      commitDoc(replaceElement(docRef.current, updated));
      setElementForm(elementToForm(updated));
      setElementError(null);
      haptics.impactLight();
    } catch (e) {
      setElementError(e instanceof Error ? e.message : 'No se pudo actualizar el elemento.');
    }
  }, [commitDoc, docRef, elementForm, selectedElementId]);

  const deleteSelectedElement = useCallback(() => {
    const id = selectedElementId;
    if (!id) return;
    const next: SketchDocument = {
      ...docRef.current,
      elements: docRef.current.elements.filter((el) => el.id !== id),
    };
    commitDoc(next);
    selectElement(null);
    haptics.impactLight();
  }, [commitDoc, docRef, selectElement, selectedElementId]);

  const duplicateSelectedElement = useCallback(() => {
    const id = selectedElementId;
    if (!id) return;
    const el = docRef.current.elements.find((item) => item.id === id);
    if (!el) return;
    const copy = duplicateElement(el);
    commitDoc(addElement(docRef.current, copy));
    setSelectedElementId(copy.id);
    setElementForm(elementToForm(copy));
    setElementError(null);
    haptics.impactLight();
  }, [commitDoc, docRef, selectedElementId]);

  return {
    rulerGuide,
    rulerRef,
    rulerForm,
    rulerError,
    compassGuide,
    compassRef,
    compassForm,
    compassError,
    protractorError,
    addProtractorArc,
    clearProtractorError,
    selectedElementId,
    selectedElement,
    elementForm,
    elementError,
    updateRulerGuide,
    updateCompassGuide,
    updateRulerField,
    updateCompassField,
    setCompassArcMode,
    confirmCompass,
    addRulerSegment,
    selectElement,
    syncElementForm,
    clearSelection,
    resetInstruments,
    updateElementField,
    applyElementChanges,
    deleteSelectedElement,
    duplicateSelectedElement,
    setRulerError,
    setCompassError,
    setElementError,
  };
}
