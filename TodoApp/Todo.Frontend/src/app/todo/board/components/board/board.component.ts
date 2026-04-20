import {
  Component,
  ElementRef,
  ViewChild,
  AfterViewInit
} from '@angular/core';
import Konva from 'konva';
import { BoardService } from '../../service/board.service';
import { NodeService } from '../../service/node.service';

@Component({
  selector: 'app-board',
  templateUrl: './board.component.html',
  styleUrl: './board.component.scss'
})
export class BoardComponent implements AfterViewInit {

  @ViewChild('container', { static: true }) container!: ElementRef;

  boardId: string = "44b8a5e7-dd29-4755-9520-79b167da08ed";

  stage!: Konva.Stage;
  layer!: Konva.Layer;

  nodes: any[] = [];
  edges: any[] = [];

  viewport = {
    x: 0,
    y: 0,
    scale: 1
  };

  constructor(
    private boardService: BoardService,
    private nodeService: NodeService
  ) {}

  ngAfterViewInit(): void {
    this.initKonva();
    this.loadViewport();
    this.getData();
    this.initZoom();
    this.initPan();
  }

  // 🎯 KONVA INIT
  initKonva() {
    const el = this.container.nativeElement;

    this.stage = new Konva.Stage({
      container: el,
      width: el.clientWidth,
      height: el.clientHeight,
      draggable: true
    });

    this.layer = new Konva.Layer();
    this.stage.add(this.layer);
  }

  // 🔥 VIEWPORT LOAD
  loadViewport() {
    this.boardService.getViewport(this.boardId)
      .subscribe(res => {

        const v = res.data;

        this.viewport = {
          x: v.offsetX,
          y: v.offsetY,
          scale: v.zoomLevel
        };

        this.stage.position({ x: v.offsetX, y: v.offsetY });
        this.stage.scale({ x: v.zoomLevel, y: v.zoomLevel });
      });
  }

  // 💾 SAVE
  saveViewport() {
    this.boardService.updateViewport({
      boardId: this.boardId,
      offsetX: this.stage.x(),
      offsetY: this.stage.y(),
      zoomLevel: this.stage.scaleX()
    }).subscribe();
  }

  // 🚀 DATA
  getData() {
    this.boardService.getBoardSpace(this.boardId)
      .subscribe((res: any) => {
        this.nodes = res.data.nodes;
        this.edges = res.data.edges;
        this.draw();
      });
  }

  // 🎯 DRAW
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
        fill: node.color || '#fff',
        stroke: '#ccc',
        cornerRadius: 10
      });

      const text = new Konva.Text({
        x: 10,
        y: 10,
        text: node.title || '',
        fontSize: 14,
        fill: '#333'
      });

      group.add(rect);
      group.add(text);

      // node drag
      group.on('dragmove', () => {
        this.updateEdges();
      });

      group.on('dragend', () => {
        node.positionX = group.x();
        node.positionY = group.y();

        this.nodeService.updateLayout({
          id: node.id,
          positionX: node.positionX,
          positionY: node.positionY
        }).subscribe();

        this.saveViewport();
      });

      this.layer.add(group);
      node._group = group;
    });

    this.updateEdges();
    this.layer.draw();
  }

  // 🔗 EDGES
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
        stroke: '#888',
        fill: '#888'
      });

      this.layer.add(arrow);
    });

    this.layer.batchDraw();
  }

  // 🎮 PAN
  initPan() {
    this.stage.on('dragend', () => {
      this.saveViewport();
    });
  }

  // 🔍 ZOOM
  initZoom() {
    this.stage.on('wheel', (e) => {
      e.evt.preventDefault();

      const oldScale = this.stage.scaleX();
      const pointer = this.stage.getPointerPosition();

      if (!pointer) return;

      const scaleBy = 1.05;

      const mousePointTo = {
        x: (pointer.x - this.stage.x()) / oldScale,
        y: (pointer.y - this.stage.y()) / oldScale,
      };

      const direction = e.evt.deltaY > 0 ? -1 : 1;

      const newScale = direction > 0
        ? oldScale * scaleBy
        : oldScale / scaleBy;

      this.stage.scale({ x: newScale, y: newScale });

      const newPos = {
        x: pointer.x - mousePointTo.x * newScale,
        y: pointer.y - mousePointTo.y * newScale,
      };

      this.stage.position(newPos);
      this.stage.batchDraw();

      this.saveViewport();
    });
  }
}