import React, { useState } from 'react';
import type { Theme } from '@/design/theme';
import { SketchToolsBar } from './screen/SketchToolsBar';
import type { SketchEditorTool } from './screen/sketchScreenTypes';
import type { SketchTool } from './sketchPresentation';

interface Props {
  theme: Theme;
  tool: SketchTool;
  onTool: (tool: SketchTool) => void;
  scale: number;
  onZoom: (factor: number) => void;
  onFit: () => void;
  bottomInset: number;
  leftInset: number;
  rightInset: number;
  /** Estado opcional de cuadrícula; si falta, el componente mantiene uno local. */
  gridEnabled?: boolean;
  onToggleGrid?: () => void;
}

/**
 * @deprecated Usa `SketchToolsBar` directamente. Se conserva como envoltorio
 * para no duplicar la barra de herramientas que ya está en uso.
 */
export function SketchToolStrip({
  tool,
  onTool,
  scale,
  onZoom,
  onFit,
  bottomInset,
  leftInset,
  rightInset,
  gridEnabled,
  onToggleGrid,
}: Props) {
  const [localGrid, setLocalGrid] = useState(false);
  const grid = gridEnabled ?? localGrid;
  const toggleGrid = onToggleGrid ?? (() => setLocalGrid((enabled) => !enabled));
  return (
    <SketchToolsBar
      tool={tool}
      gridEnabled={grid}
      scale={scale}
      bottomInset={bottomInset}
      leftInset={leftInset}
      rightInset={rightInset}
      onTool={(next: SketchEditorTool) => onTool(next as SketchTool)}
      onToggleGrid={toggleGrid}
      onZoom={onZoom}
      onFit={onFit}
    />
  );
}
