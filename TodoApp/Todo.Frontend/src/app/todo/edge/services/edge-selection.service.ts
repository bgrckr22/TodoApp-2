import { Injectable } from '@angular/core';
import { BehaviorSubject, Subject } from 'rxjs';
import { Edge } from '../model/edge';

@Injectable({ providedIn: 'root' })
export class EdgeSelectionService {

  private _selected = new BehaviorSubject<Edge | null>(null);
  selectedEdge$ = this._selected.asObservable();

  private _update = new Subject<{ id: string; props: Partial<Edge> }>();
  edgeUpdate$ = this._update.asObservable();

  select(edge: Edge | null) {
    this._selected.next(edge);
  }

  clear() {
    this._selected.next(null);
  }

  update(id: string, props: Partial<Edge>) {
    this._update.next({ id, props });
  }
}
