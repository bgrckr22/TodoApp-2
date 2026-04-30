import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { NodeType } from '../../board/model/nodeType';
import { ToolService } from './tool.service';
import { NodeService } from '../../board/service/node.service';
import { SelectionService } from '../../board/service/selection.service';
import { SidebarService } from '../../board/service/sidebar.service';

@Component({
  selector: 'app-node-sidebar',
  templateUrl: './app.nodesidebar.component.html',
  styleUrl: './app.nodesidebar.component.scss'
}) export class AppNodesidebarComponent {

  colors = [
    '#f87171', '#fb923c', '#facc15', '#4ade80',
    '#34d399', '#22d3ee', '#60a5fa', '#a78bfa',
    '#f472b6'
  ];

  selectedNode: any = null;
  mode: 'tools' | 'settings' = 'tools';
  nodeType = NodeType;
  constructor(
    private selectionService: SelectionService,
    private nodeService: NodeService,
    private sidebarService: SidebarService,
    private toolService: ToolService
  ) {

    // 🔥 node değişince mode değiş
    this.selectionService.selectedNode$.subscribe(node => {
      this.selectedNode = node;
      this.mode = node ? 'settings' : 'tools';
    });

    // 🔥 sidebar açılınca mode override
    this.sidebarService.sidebar$.subscribe(s => {
      if (s === 'tools') this.mode = 'tools';
      if (s === 'nodes') this.mode = 'settings';
    });
  }

  startDrag(type: NodeType) {
    this.toolService.startDrag(type);
  }
  stopDrag() {
    this.toolService.stopDrag();
  }
  setColor(color: string) {
    if (!this.selectedNode) return;

    // 🔥 anlık UI update
    this.selectedNode.color = color;
    this.selectionService.update(this.selectedNode);

    // 🔥 backend
    this.nodeService.updateContent({
      id: this.selectedNode.id,
      color: color
    }).subscribe();
  }
}