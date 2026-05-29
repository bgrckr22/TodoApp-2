import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnDestroy } from '@angular/core';
import { Subscription } from 'rxjs';
import { NodeType } from '../../node/model/nodeType';
import { NodeService } from '../../node/service/node.service';
import { SelectionService } from '../../node/service/selection.service';
import { SidebarService } from '../service/app.sidebar.service';
import { MenuItemService } from '../service/app.menuitem.service';
import { EdgeSelectionService } from '../../edge/services/edge-selection.service';
import { EdgeService } from '../../edge/services/edge.service';
import { Edge } from '../../edge/model/edge';

@Component({
  selector: 'app-node-sidebar',
  templateUrl: './app.nodesidebar.component.html',
  styleUrl: './app.nodesidebar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppNodesidebarComponent implements OnDestroy {

  colors = [
    '#f87171', '#fb923c', '#facc15', '#4ade80',
    '#34d399', '#22d3ee', '#60a5fa', '#a78bfa',
    '#f472b6'
  ];

  selectedNode: any = null;
  selectedEdge: Edge | null = null;
  mode: 'tools' | 'settings' | 'edge-settings' = 'tools';
  nodeType = NodeType;

  private subs = new Subscription();

  constructor(
    private selectionService: SelectionService,
    private nodeService: NodeService,
    private edgeService: EdgeService,
    private sidebarService: SidebarService,
    private menuItemService: MenuItemService,
    private edgeSelectionService: EdgeSelectionService,
    private cdr: ChangeDetectorRef,
  ) {
    this.subs.add(this.selectionService.selectedNode$.subscribe(node => {
      this.selectedNode = node;
      if (node) this.mode = 'settings';
      else if (this.mode === 'settings') this.mode = 'tools';
      this.cdr.markForCheck();
    }));

    this.subs.add(this.sidebarService.sidebar$.subscribe(s => {
      if (s === 'tools') this.mode = 'tools';
      if (s === 'nodes') this.mode = 'settings';
      if (s === 'edges') this.mode = 'edge-settings';
      if (s === null) this.mode = 'tools';
      this.cdr.markForCheck();
    }));

    this.subs.add(this.edgeSelectionService.selectedEdge$.subscribe(edge => {
      this.selectedEdge = edge;
      if (edge) this.mode = 'edge-settings';
      else if (this.mode === 'edge-settings') this.mode = 'tools';
      this.cdr.markForCheck();
    }));
  }

  trackColor(_i: number, c: string) { return c; }

  ngOnDestroy(): void { this.subs.unsubscribe(); }

  openDrawingMode() {
    this.menuItemService.triggerDrawing();
    this.sidebarService.close();
  }

  startDrag(type: NodeType) {
    this.menuItemService.startDrag(type);
  }
  stopDrag() {
    this.menuItemService.stopDrag();
  }
  startEdgeDrag() {
    this.menuItemService.startEdgeDrag();
  }

  setColor(color: string) {
    if (!this.selectedNode) return;
    this.selectedNode.color = color;
    this.selectionService.update(this.selectedNode);
    this.nodeService.updateContent({ id: this.selectedNode.id, color }).subscribe();
  }

  setEdgeColor(color: string) {
    if (!this.selectedEdge) return;
    this.selectedEdge = { ...this.selectedEdge, color };
    this.edgeSelectionService.update(this.selectedEdge.id, { color });
    this.edgeService.update({ ...this.selectedEdge, color }).subscribe();
  }
}