import type { PackScope } from '@/domain/contextPack';
import type { Suggestion } from '@/domain/types';

export type SheetName = 'workspace' | 'search' | 'outline' | 'menu' | 'export' | 'connect' | 'connections' | 'tools' | null;

export interface NoteMenuState {
  noteId: string;
  mode: 'main' | 'more';
}

export type SuggestionFlowState = { sourceId: string; items: Suggestion[] } | null;

export type ConnectModeState = { sourceId: string } | null;
export type ConnectDragState = { sourceId: string; x: number; y: number } | null;
export type ConnectState = { sourceId: string; presetTargetId?: string | null } | null;
export type ExportConfigState = { scope: PackScope; baseIds: string[] } | null;
