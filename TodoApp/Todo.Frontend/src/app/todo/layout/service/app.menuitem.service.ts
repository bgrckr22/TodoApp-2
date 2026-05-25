import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { NodeType } from '../../node/model/nodeType';

@Injectable({ providedIn: 'root' })
export class MenuItemService {

  private selectedTool = new BehaviorSubject<NodeType | null>(null);
  selectedTool$ = this.selectedTool.asObservable();

  private draggingTool = new BehaviorSubject<NodeType | null>(null);
  draggingTool$ = this.draggingTool.asObservable();

  private draggingEdge = new BehaviorSubject<boolean>(false);
  draggingEdge$ = this.draggingEdge.asObservable();

  setTool(tool: NodeType) {
    this.selectedTool.next(tool);
  }

  startDrag(tool: NodeType) {
    this.draggingTool.next(tool);
  }

  stopDrag() {
    this.draggingTool.next(null);
  }

  startEdgeDrag() {
    this.draggingEdge.next(true);
  }

  stopEdgeDrag() {
    this.draggingEdge.next(false);
  }
}
