import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { NodeType } from '../../board/model/nodeType';
import { ToolService } from './tool.service';
import { NodeService } from '../../board/service/node.service';
import { SelectionService } from '../../board/service/selection.service';

@Component({
  selector: 'app-node-sidebar',
  templateUrl: './app.nodesidebar.component.html',
  styleUrl: './app.nodesidebar.component.scss'
})
export class AppNodesidebarComponent {


  colors = [
    '#f87171', '#fb923c', '#facc15', '#4ade80',
    '#34d399', '#22d3ee', '#60a5fa', '#a78bfa',
    '#f472b6'
  ];

  selectedNode: any = null;

  constructor(
    private selectionService: SelectionService,
    private nodeService: NodeService
  ) {
    this.selectionService.selectedNode$.subscribe(node => {
      this.selectedNode = node;
    });
  }

  setColor(color: string) {
    if (!this.selectedNode) return;

    this.selectedNode.color = color;

    // 🔥 BOARD'A GÖNDER
    this.selectionService.update(this.selectedNode);

    // 🔥 BACKEND
    this.nodeService.updateContent({
      id: this.selectedNode.id,
      color: color
    }).subscribe();
  }
}