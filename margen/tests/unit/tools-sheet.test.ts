import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const source = readFileSync(resolve(import.meta.dir, '../../src/features/tools/ToolsSheet.tsx'), 'utf8');

describe('ToolsSheet', () => {
  test('usa la hoja compartida con título Herramientas y sin alertas del sistema', () => {
    expect(source).toContain("from '@/components/Sheet'");
    expect(source).toContain('title="Herramientas"');
    expect(source).not.toContain('Alert');
    expect(source).not.toMatch(/Alert\.alert/);
  });

  test('exporta la interfaz de props y llama a los callbacks del lienzo', () => {
    expect(source).toContain('export interface ToolsSheetProps');
    for (const prop of [
      'visible: boolean',
      'onClose: () => void',
      'notes: NoteWithPlacement[]',
      'edges: Edge[]',
      'onOpenTag: (label: string) => void',
      'onNewNoteWithTemplate: (templateId: string) => void',
      'onOpenNote: (noteId: string) => void',
      'onLocateNote: (noteId: string) => void',
    ]) {
      expect(source).toContain(prop);
    }
    expect(source).toContain('onOpenTag(tag.label)');
    expect(source).toContain('onNewNoteWithTemplate(template.id)');
    expect(source).toContain('onOpenNote(entry.aId)');
    expect(source).toContain('onOpenNote(entry.bId)');
    expect(source).toContain('onOpenNote(entry.noteId)');
    expect(source).toContain('onLocateNote(entry.aId)');
    expect(source).toContain('onLocateNote(entry.bId)');
    expect(source).toContain('onLocateNote(entry.noteId)');
  });

  test('incluye las secciones, el plegado de duplicados y áreas táctiles accesibles', () => {
    for (const label of [
      'Resumen',
      'Etiquetas',
      'Plantillas',
      'Duplicados',
      'Más conectadas',
      '¿Son la misma idea?',
      'Mostrar más',
      'Localizar',
    ]) {
      expect(source).toContain(label);
    }
    expect(source).toContain('TOOLS_VISIBLE_DUPLICATES');
    expect(source).toContain('accessibilityLabel');
    expect(source).toContain('Abrir etiqueta ${tag.label}. ${formatNoteCount(tag.count)}');
    expect(source).toContain('Nueva nota con plantilla ${template.label}. ${template.description}');
    expect(source).toContain('Localizar ${title} en el lienzo');
    expect(source).toContain('testID="tools-sheet"');
    expect(source).toContain('testID="tools-duplicates-more"');
    expect(source).toContain('touchTargetAndroid');
    expect(source).toContain('minimumTarget');
  });

  test('adopta el kit compartido para secciones y estadísticas', () => {
    expect(source).toContain("from '@/components/SectionLabel'");
    expect(source).toContain("from '@/components/StatTile'");
    for (const label of ['Resumen', 'Etiquetas', 'Plantillas', 'Duplicados', 'Más conectadas']) {
      expect(source).toContain(`<SectionLabel label="${label}" />`);
    }
    expect(source).toContain('<StatTile');
    expect(source).toContain('buildToolsStats');
    expect(source).not.toContain('SectionHeading');
  });
});
