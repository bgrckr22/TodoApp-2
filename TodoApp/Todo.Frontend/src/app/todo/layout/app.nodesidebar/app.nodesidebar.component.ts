import { Component, OnInit } from '@angular/core';
import { NodeType } from '../../board/model/nodeType';
import { ToolService } from './tool.service';

@Component({
  selector: 'app-node-sidebar',
  templateUrl: './app.nodesidebar.component.html',
  styleUrl: './app.nodesidebar.component.scss'
})
export class AppNodesidebarComponent implements OnInit {

  selectedTool: NodeType | null = null;

  constructor(private toolService: ToolService) { }

  ngOnInit() {
    this.toolService.selectedTool$.subscribe(tool => {
      this.selectedTool = tool;
    });
  }

  tools = [
    { type: NodeType.Document, label: 'Document', icon: 'pi pi-file' },
    { type: NodeType.Column, label: 'Column', icon: 'pi pi-bars' },
    { type: NodeType.Note, label: 'Note', icon: 'pi pi-pencil' },
    { type: NodeType.Todo, label: 'Todo', icon: 'pi pi-check-square' },
    { type: NodeType.Image, label: 'Image', icon: 'pi pi-image' },
    { type: NodeType.Person, label: 'Person', icon: 'pi pi-user' }
  ];

  select(type: NodeType) {
    this.toolService.setTool(type);
  }

  startDrag(type: NodeType) {
    this.toolService.startDrag(type);
  }
}