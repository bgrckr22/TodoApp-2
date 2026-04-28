import { Injectable } from "@angular/core";
import { BehaviorSubject } from "rxjs";

@Injectable({ providedIn: 'root' })
export class SelectionService {

  private selectedNode = new BehaviorSubject<any | null>(null);
  selectedNode$ = this.selectedNode.asObservable();

  select(node: any) {
    this.selectedNode.next({ ...node }); // clone
  }

  update(node: any) {
    this.selectedNode.next({ ...node }); // color update vs
  }

  clear() {
    this.selectedNode.next(null);
  }
}