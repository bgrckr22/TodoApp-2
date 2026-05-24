import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { NodeType } from '../../node/model/nodeType';
import { NodeService } from '../../node/service/node.service';
import { SelectionService } from '../../node/service/selection.service';
import { SidebarService } from '../service/app.sidebar.service';
import { MenuItemService } from '../service/app.menuitem.service';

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
    private menuItemService: MenuItemService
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
    this.menuItemService.startDrag(type);
  }
  stopDrag() {
    this.menuItemService.stopDrag();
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