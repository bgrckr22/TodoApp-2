import { Component, ElementRef, OnInit, ViewChild } from '@angular/core';
import Konva from 'konva';
import { BoardService } from '../../service/board.service';

@Component({
  selector: 'app-board',
  templateUrl: './board.component.html',
  styleUrl: './board.component.scss'
})


export class BoardComponent implements OnInit {
  @ViewChild('container', { static: true }) container!: ElementRef;

  boardId: string = "44b8a5e7-dd29-4755-9520-79b167da08ed";

  stage!: Konva.Stage;
  layer!: Konva.Layer;

  nodes: any[] = [];
  edges: any[] = [];

  constructor(private boardService: BoardService) { }

  ngOnInit(): void {
    this.initKonva();
    this.getData();
  }

  initKonva() {
    this.stage = new Konva.Stage({
      container: this.container.nativeElement,
      width: window.innerWidth,
      height: window.innerHeight,
      draggable: true
    });

    this.layer = new Konva.Layer();
    this.stage.add(this.layer);
  }

  getData() {
    this.boardService.getBoardSpace(this.boardId)
      .subscribe((res: any) => {

        this.nodes = res.data.nodes;
        this.edges = res.data.edges;

        this.draw();
      });
  }

  draw() {
    this.layer.destroyChildren();

    this.nodes.forEach(node => {

      const group = new Konva.Group({
        x: node.positionX,
        y: node.positionY,
        draggable: true
      });

      const rect = new Konva.Rect({
        width: node.width || 180,
        height: node.height || 100,
        fill: node.color || '#ffffff',
        stroke: '#ccc',
        cornerRadius: 10,
        shadowBlur: 5,
        shadowOpacity: 0.2
      });

      const text = new Konva.Text({
        x: 10,
        y: 10,
        text: node.title || '',
        fontSize: 14,
        fill: '#333',
        width: (node.width || 180) - 20
      });

      group.add(rect);
      group.add(text);

      group.on('dragmove', () => {
        node.positionX = group.x();
        node.positionY = group.y();

        this.updateEdges(); 
      });

      this.layer.add(group);

      node._group = group;
    });

    this.layer.draw();
    this.updateEdges();
  }

  
  updateEdges() {

    this.layer.find('Arrow').forEach(a => a.destroy());

    this.edges.forEach(edge => {

      const source = this.nodes.find(n => n.id === edge.sourceNodeId);
      const target = this.nodes.find(n => n.id === edge.targetNodeId);

      if (!source || !target) return;

      const arrow = new Konva.Arrow({
        points: [
          source._group.x() + 90,
          source._group.y() + 50,
          target._group.x() + 90,
          target._group.y() + 50
        ],
        stroke: edge.color || '#888',
        fill: edge.color || '#888',
        pointerLength: 8,
        pointerWidth: 8
      });

      this.layer.add(arrow);
    });

    this.layer.draw();
  }

  
}