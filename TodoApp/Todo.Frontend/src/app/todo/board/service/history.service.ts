import { Injectable } from '@angular/core';

export interface MoveEntry {
  id: string;
  fromX: number; fromY: number;
  toX:   number; toY:   number;
}

export type HistoryEntry =
  | { kind: 'move';   entries: MoveEntry[] }
  | { kind: 'create'; nodeId: string; payload: any }
  | { kind: 'delete'; snapshots: any[] };

@Injectable({ providedIn: 'root' })
export class HistoryService {
  private _undo: HistoryEntry[] = [];
  private _redo: HistoryEntry[] = [];
  private readonly MAX = 50;

  /** User action → push to undo, clear redo. */
  push(entry: HistoryEntry): void {
    this._undo.push(entry);
    if (this._undo.length > this.MAX) this._undo.shift();
    this._redo = [];
  }

  /** Called by redo() to put action back on undo stack. */
  pushUndo(entry: HistoryEntry): void {
    this._undo.push(entry);
    if (this._undo.length > this.MAX) this._undo.shift();
  }

  /** Called by undo() to save reverse action for redo. */
  pushRedo(entry: HistoryEntry): void {
    this._redo.push(entry);
  }

  popUndo(): HistoryEntry | undefined { return this._undo.pop(); }
  popRedo(): HistoryEntry | undefined { return this._redo.pop(); }

  reset(): void { this._undo = []; this._redo = []; }

  get canUndo(): boolean { return this._undo.length > 0; }
  get canRedo(): boolean { return this._redo.length > 0; }
}
