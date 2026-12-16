import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Sheet } from '@/components/Sheet';
import { SectionLabel } from '@/components/SectionLabel';
import { RowAction } from '@/components/buttons';
import { spacing } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import type { OutlineHeading } from '@/domain/knowledge';
import { NOTE_TEMPLATES } from '@/domain/templates';
import type { Attachment } from '@/domain/types';
import { templateIcon } from './noteTools';

export type EditorSheetName =
  | 'menu'
  | 'connect'
  | 'retained-media'
  | 'templates'
  | 'note-info'
  | 'outline'
  | null;

export interface NoteMenuSheetProps {
  sheet: EditorSheetName;
  previewMode: boolean;
  sourceMode: boolean;
  canUndo: boolean;
  canRedo: boolean;
  retainedMedia: Attachment[];
  onClose: () => void;
  onTogglePreview: () => void;
  onFormat: () => void;
  onToggleSource: () => void;
  onFinishBlock: () => void;
  onImage: () => void;
  onFile: () => void;
  onSketch: () => void;
  onConnect: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onOpenRetained: () => void;
  onDelete: () => void;
  onRecover: (att: Attachment) => void;
  onPurge: (att: Attachment) => void;
  outlineHeadings?: readonly OutlineHeading[];
  onOpenTemplates?: () => void;
  onOpenInfo?: () => void;
  onOpenOutline?: () => void;
  onInsertTemplate?: (templateId: string) => void;
  onCopyMarkdown?: () => void;
  onInsertDate?: () => void;
  onDuplicate?: () => void;
  /** Hay texto seleccionado elegible para desprender en una nota nueva. */
  hasSelection?: boolean;
  /** Evita dobles envíos mientras se crea la nota desprendida. */
  detaching?: boolean;
  onDetachSelection?: () => void;
  /** Se llama cuando termina la salida de una hoja para encadenar la siguiente. */
  onSheetHidden?: () => void;
}

/** Menú «Nota», plantillas y hoja de medios retirados, en superficies nativas propias. */
export function NoteMenuSheet({
  sheet,
  previewMode,
  sourceMode,
  canUndo,
  canRedo,
  retainedMedia,
  onClose,
  onTogglePreview,
  onFormat,
  onToggleSource,
  onFinishBlock,
  onImage,
  onFile,
  onSketch,
  onConnect,
  onUndo,
  onRedo,
  onOpenRetained,
  onDelete,
  onRecover,
  onPurge,
  outlineHeadings = [],
  onOpenTemplates,
  onOpenInfo,
  onOpenOutline,
  onInsertTemplate,
  onCopyMarkdown,
  onInsertDate,
  onDuplicate,
  hasSelection = false,
  detaching = false,
  onDetachSelection,
  onSheetHidden,
}: NoteMenuSheetProps) {
  const theme = useTheme();
  const c = theme.colors;
  const hasOutline = outlineHeadings.length > 0;
  return (
    <>
      <Sheet visible={sheet === 'menu'} title="Nota" onClose={onClose} onHidden={onSheetHidden}>
        <View>
          <SectionLabel label="Edición" style={styles.sectionLabel} />
          <RowAction
            icon="eye"
            label={previewMode ? 'Volver a edición' : 'Vista previa'}
            description={previewMode ? 'Seguir escribiendo en Markdown' : 'Leer la nota con formato renderizado'}
            onPress={onTogglePreview}
          />
          {!previewMode ? (
            <>
              <RowAction
                icon="doc"
                label="Formato de texto"
                description="Encabezados, listas, énfasis y enlaces"
                onPress={onFormat}
              />
              <RowAction
                icon="edit"
                label={sourceMode ? 'Edición por bloques' : 'Editar Markdown completo'}
                description="Conserva el texto original y su sintaxis"
                onPress={onToggleSource}
              />
              {!sourceMode ? (
                <RowAction icon="check" label="Finalizar edición de bloque" onPress={onFinishBlock} />
              ) : null}
              {hasSelection && onDetachSelection ? (
                <RowAction
                  icon="expand"
                  label="Desprender selección en nota nueva"
                  description="Crea una nota enlazada con el fragmento seleccionado"
                  disabled={detaching}
                  testID="menu-detach-selection"
                  onPress={onDetachSelection}
                />
              ) : null}
            </>
          ) : null}
          <RowAction
            icon="undo"
            label="Deshacer"
            description="Revierte el último cambio del documento"
            disabled={!canUndo}
            onPress={onUndo}
          />
          <RowAction
            icon="redo"
            label="Rehacer"
            description="Reaplica el último cambio deshecho"
            disabled={!canRedo}
            onPress={onRedo}
          />

          {!previewMode ? (
            <View style={styles.section}>
              <SectionLabel label="Insertar" style={styles.sectionLabel} />
              {onOpenTemplates ? (
                <RowAction
                  icon="template"
                  label="Plantillas…"
                  description="Inserta una estructura de nota en el cursor"
                  testID="menu-templates"
                  onPress={onOpenTemplates}
                />
              ) : null}
              <RowAction icon="image" label="Insertar imagen" onPress={onImage} />
              <RowAction icon="file" label="Insertar archivo" onPress={onFile} />
              <RowAction icon="sketch" label="Dibujar" onPress={onSketch} />
              {onInsertDate ? (
                <RowAction
                  icon="clock"
                  label="Insertar fecha de hoy"
                  description="Escribe la fecha en el cursor"
                  testID="menu-insert-date"
                  onPress={onInsertDate}
                />
              ) : null}
              <RowAction icon="link" label="Conectar" onPress={onConnect} />
            </View>
          ) : null}

          {(hasOutline && !!onOpenOutline) || !!onOpenInfo ? (
            <View style={styles.section}>
              <SectionLabel label="Herramientas" style={styles.sectionLabel} />
              {hasOutline && onOpenOutline ? (
                <RowAction
                  icon="list"
                  label="Esquema de la nota"
                  description="Revisa los encabezados por nivel"
                  testID="menu-outline"
                  onPress={onOpenOutline}
                />
              ) : null}
              {onOpenInfo ? (
                <RowAction
                  icon="stats"
                  label="Estadísticas"
                  description="Palabras, lectura, etiquetas y enlaces entrantes"
                  testID="menu-info"
                  onPress={onOpenInfo}
                />
              ) : null}
            </View>
          ) : null}

          <View style={styles.section}>
            <SectionLabel label="Documento" style={styles.sectionLabel} />
            {onCopyMarkdown ? (
              <RowAction
                icon="copy"
                label="Copiar Markdown"
                description="Copia el texto fuente de la nota"
                testID="menu-copy-markdown"
                onPress={onCopyMarkdown}
              />
            ) : null}
            {retainedMedia.length > 0 ? (
              <RowAction
                icon="file"
                label="Medios retirados"
                description={`${retainedMedia.length} · Recuperar o eliminar definitivamente`}
                onPress={onOpenRetained}
              />
            ) : null}
            {onDuplicate ? (
              <RowAction
                icon="duplicate"
                label="Duplicar nota"
                description="Crea una copia en este espacio"
                testID="menu-duplicate"
                onPress={onDuplicate}
              />
            ) : null}
            <RowAction
              icon="trash"
              label="Eliminar nota"
              description="Quita también sus conexiones y adjuntos"
              destructive
              onPress={onDelete}
            />
          </View>
        </View>
      </Sheet>

      <Sheet visible={sheet === 'templates'} title="Plantillas" onClose={onClose} onHidden={onSheetHidden} testID="note-templates-sheet">
        <Text style={[theme.typography.metadata, { color: c.muted }]}>
          Se inserta en la posición del cursor. Puedes deshacerlo.
        </Text>
        <View>
          {NOTE_TEMPLATES.map((template, index) => (
            <RowAction
              key={template.id}
              icon={templateIcon(template.icon)}
              label={template.label}
              description={template.description}
              hideDivider={index === NOTE_TEMPLATES.length - 1}
              testID={`template-${template.id}`}
              onPress={() => onInsertTemplate?.(template.id)}
            />
          ))}
        </View>
      </Sheet>

      <Sheet visible={sheet === 'retained-media'} title="Medios retirados" onClose={onClose} onHidden={onSheetHidden}>
        <Text style={[theme.typography.metadata, { color: c.muted }]}>
          Se conservan en el dispositivo hasta que decidas eliminarlos. No forman parte de los paquetes de contexto exportados.
        </Text>
        {retainedMedia.map(att => (
          <View
            key={att.id}
            style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.divider, paddingBottom: 8 }}
          >
            <Text style={[theme.typography.label, { color: c.text }]} numberOfLines={2}>{att.name}</Text>
            <RowAction icon="undo" label="Recuperar" onPress={() => onRecover(att)} />
            <RowAction icon="trash" label="Eliminar definitivamente" destructive onPress={() => onPurge(att)} />
          </View>
        ))}
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: spacing.md },
  sectionLabel: { marginBottom: spacing.xs },
});
