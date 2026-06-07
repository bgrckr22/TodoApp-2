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
import { CollaborationService } from '../../board/service/collaboration.service';
import { ProjectMemberService } from '../../member/service/project-member.service';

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
    private collab: CollaborationService,
    private memberService: ProjectMemberService,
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

  get isViewer(): boolean { return this.memberService.isViewer; }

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
    if (this.memberService.isViewer) return;
    this.menuItemService.startEdgeDrag();
  }

  setColor(color: string) {
    if (!this.selectedNode || this.memberService.isViewer) return;
    this.selectedNode.color = color;
    this.selectionService.update(this.selectedNode);
    this.nodeService.updateContent({ id: this.selectedNode.id, color }).subscribe();
    // Broadcast color change to remote users
    this.collab.sendNodeUpdated(this.selectedNode.id, undefined, undefined, color);
  }

  setEdgeColor(color: string) {
    if (!this.selectedEdge || this.memberService.isViewer) return;
    this.selectedEdge = { ...this.selectedEdge, color };
    this.edgeSelectionService.update(this.selectedEdge.id, { color });
    this.edgeService.update({ ...this.selectedEdge, color }).subscribe();
    // Broadcast edge color change using __edge__ prefix so remote users distinguish it from node updates
    if (this.selectedEdge.id) {
      this.collab.sendNodeUpdated(
        this.selectedEdge.id as any,
        undefined,
        '__edge_color__' + color,
        undefined,
      );
    }
  }
}
