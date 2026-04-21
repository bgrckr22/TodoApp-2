import {
  Component,
  ElementRef,
  ViewChild,
  AfterViewInit
} from '@angular/core';
import Konva from 'konva';
import { BoardService } from '../../service/board.service';
import { NodeService } from '../../service/node.service';
import { NodeType } from '../../model/nodeType';
import { ToolService } from '../../../layout/app.nodesidebar/tool.service';
@Component({
  selector: 'app-board',
  templateUrl: './board.component.html',
  styleUrl: './board.component.scss'
})
export class BoardComponent implements AfterViewInit {
  private activeInput: HTMLInputElement | null = null;

  @ViewChild('container', { static: true }) container!: ElementRef;

  boardId: string = "44b8a5e7-dd29-4755-9520-79b167da08ed";
  selectedNodeId: string | null = null;
  stage!: Konva.Stage;
  layer!: Konva.Layer;
  draggingTool: NodeType | null = null;
  ghost: Konva.Rect | null = null;
  nodes: any[] = [];
  edges: any[] = [];

  // ✏️ EDIT STATE
  editingNodeId: string | null = null;
  inputElement: HTMLInputElement | null = null;

  constructor(
    private boardService: BoardService,
    private nodeService: NodeService,
    private toolService: ToolService

  ) {
    // this.toolService.draggingTool$.subscribe(tool => {
    // });
    this.toolService.draggingTool$.subscribe(tool => {
      this.draggingTool = tool;
    });
  }

  ngAfterViewInit(): void {
    this.initKonva();
    this.loadViewport();
    this.getData();
    this.initZoom();
    this.initPan();
  }

  // 🎯 INIT

  // 🔥 LOAD VIEWPORT
  loadViewport() {
    this.boardService.getViewport(this.boardId)
      .subscribe(res => {

        const v = res.data;

        this.stage.position({ x: v.offsetX, y: v.offsetY });
        this.stage.scale({ x: v.zoomLevel, y: v.zoomLevel });
      });
  }

  // 💾 SAVE VIEWPORT
  saveViewport() {
    this.boardService.updateViewport({
      boardId: this.boardId,
      offsetX: this.stage.x(),
      offsetY: this.stage.y(),
      zoomLevel: this.stage.scaleX()
    }).subscribe();
  }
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

  // 🎯 MOUSE MOVE
  this.stage.on('mousemove', () => {

    const pos = this.stage.getPointerPosition();
    if (!pos) return;

    // 👉 TOOL YOKSA NORMAL PAN
    if (!this.draggingTool) {
      this.stage.container().style.cursor = 'default';
      return;
    }

    // 👉 PAN KAPAT
    this.stage.draggable(false);

    const scale = this.stage.scaleX();

    const x = (pos.x - this.stage.x()) / scale;
    const y = (pos.y - this.stage.y()) / scale;

    // 🔥 GHOST OLUŞTUR
    if (!this.ghost) {
      this.ghost = new Konva.Rect({
        width: 180,
        height: 100,
        fill: '#3b82f6',
        opacity: 0.25,
        stroke: '#3b82f6',
        strokeWidth: 1.5,
        dash: [6, 4],
        cornerRadius: 12,
        shadowColor: '#3b82f6',
        shadowBlur: 15,
        shadowOpacity: 0.4
      });

      this.layer.add(this.ghost);
    }

    // ✨ SMOOTH FOLLOW
    this.ghost.position({ x, y });
    this.ghost.scale({ x: 1.02, y: 1.02 });

    this.layer.batchDraw();

    this.stage.container().style.cursor = 'copy';
  });

  // 🎯 DROP
  this.stage.on('mouseup', () => {

    if (!this.draggingTool) return;

    const pos = this.stage.getPointerPosition();
    if (!pos) return;

    const scale = this.stage.scaleX();

    const x = (pos.x - this.stage.x()) / scale;
    const y = (pos.y - this.stage.y()) / scale;

    this.createNodeFromDrag(x, y);

    // 🧹 CLEANUP
    if (this.ghost) {
      this.ghost.destroy();
      this.ghost = null;
    }

    this.toolService.stopDrag();

    this.stage.draggable(true);
    this.stage.container().style.cursor = 'default';
  });
}

 
  createNodeFromDrag(x: number, y: number) {

    const payload = {
      boardId: this.boardId,
      type: this.draggingTool,
      title: 'New Node',
      content: '',
      color: '#ffffff',

      positionX: x,
      positionY: y,

      width: 180,
      height: 100,

      parentId: null,
      orderIndex: null,
      isCompleted: false,
      imageUrl: null,

      zIndex: 1,
      createdDate: new Date(),
      isActive: true
    };

    this.nodeService.create(payload).subscribe(() => {
      this.getData();
    });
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

      let group: Konva.Group;

      switch (node.type) {
        case NodeType.Note:
          group = this.createNoteNode(node);
          break;
        case NodeType.Todo:
          group = this.createTodoNode(node);
          break;
        case NodeType.Column:
          group = this.createColumnNode(node);
          break;
        default:
          group = this.createNoteNode(node);
      }

      this.layer.add(group);
      node._group = group;
    });

    this.layer.draw();
  }

  // 🎨 COLOR
  getNodeColors(node: any) {
    return {
      primary: node.color || '#3b82f6'
    };
  }


  startInlineEdit(node: any, textNode: Konva.Text, cursorIndex: number = 0) {

    const stageRect = this.stage.container().getBoundingClientRect();
    const textPos = textNode.getAbsolutePosition();

    // text gizle
    textNode.hide();
    this.layer.draw();

    const input = document.createElement('input');
    input.value = textNode.text();

    // 📍 pozisyon
    input.style.position = 'absolute';
    input.style.top = `${stageRect.top + textPos.y}px`;
    input.style.left = `${stageRect.left + textPos.x}px`;

    // 📐 boyut
    input.style.width = `${textNode.width()}px`;

    // 🎨 stil
    input.style.fontSize = `${textNode.fontSize()}px`;
    input.style.color = textNode.fill() as string;
    input.style.background = 'transparent';
    input.style.border = 'none';
    input.style.outline = 'none';
    input.style.padding = '0';
    input.style.margin = '0';

    document.body.appendChild(input);
    input.focus();

    // ✨ caret
    input.setSelectionRange(cursorIndex, cursorIndex);

    this.activeInput = input;

    input.onkeydown = (e) => {
      if (e.key === 'Enter') {
        this.commitInlineEdit(node, textNode, input.value);
      }
    };

    input.onblur = () => {
      this.commitInlineEdit(node, textNode, input.value);
    };
  }

  commitInlineEdit(node: any, textNode: Konva.Text, newValue: string) {

    node.title = newValue;
    textNode.text(newValue);

    this.nodeService.updateContent({
      id: node.id,
      title: newValue
    }).subscribe();

    if (this.activeInput) {
      document.body.removeChild(this.activeInput);
      this.activeInput = null;
    }

    textNode.show();
    this.layer.draw();
  }
  startEditAtPointer(node: any, textNode: Konva.Text) {

    const pointer = this.stage.getPointerPosition();
    if (!pointer) return;

    const textPos = textNode.getAbsolutePosition();
    const offsetX = pointer.x - textPos.x;

    const index = this.getCharIndex(textNode, offsetX);

    this.startInlineEdit(node, textNode, index);
  }

  getCharIndex(textNode: Konva.Text, x: number): number {

    const content = textNode.text();
    let currentWidth = 0;

    for (let i = 0; i < content.length; i++) {
      currentWidth += textNode.measureSize(content[i]).width;

      if (currentWidth >= x) {
        return i;
      }
    }

    return content.length;
  }
  finishEditing(node: any, textNode: Konva.Text, value: string) {

    node.title = value;
    textNode.text(value);

    this.nodeService.updateContent({
      id: node.id,
      title: value
    }).subscribe();

    if (this.inputElement) {
      document.body.removeChild(this.inputElement);
      this.inputElement = null;
    }

    textNode.show();
    this.layer.draw();
  }

  // 📝 NOTE
  createNoteNode(node: any): Konva.Group {

    const group = new Konva.Group({
      x: node.positionX,
      y: node.positionY,
      draggable: true
    });

    const background = new Konva.Rect({
      width: 240,
      height: 100,
      fill: node.color || '#facc15',
      opacity: 0.9,
      cornerRadius: 12
    });

    const label = new Konva.Text({
      x: 14,
      y: 14,
      text: node.title || 'Start typing...',
      fontSize: 14,
      fill: '#111827'
    });

    label.on('click', () => {
      this.startEditAtPointer(node, label);
    });

    group.add(background);
    group.add(label);

    this.attachNodeInteractions(group, node);

    return group;
  }

  // ✅ TODO
  createTodoNode(node: any): Konva.Group {

    const colors = this.getNodeColors(node);

    const group = new Konva.Group({
      x: node.positionX,
      y: node.positionY,
      draggable: true
    });

    const background = new Konva.Rect({
      width: 260,
      height: 60,
      fill: '#1f2937',
      stroke: colors.primary,
      strokeWidth: 1.2,
      cornerRadius: 10
    });

    const checkbox = new Konva.Rect({
      x: 14,
      y: 22,
      width: 16,
      height: 16,
      stroke: colors.primary,
      fill: node.isCompleted ? colors.primary : '#1f2937',
      cornerRadius: 4
    });

    checkbox.on('click', () => this.toggleTodo(node));

    const label = new Konva.Text({
      x: 40,
      y: 20,
      text: node.title || 'New Node',
      fontSize: 14,
      fill: node.isCompleted ? '#9ca3af' : '#ffffff',
      textDecoration: node.isCompleted ? 'line-through' : ''
    });

    label.on('click', () => {
      this.startEditAtPointer(node, label);
    });

    group.add(background);
    group.add(checkbox);
    group.add(label);

    this.attachNodeInteractions(group, node);

    return group;
  }
  // 📦 COLUMN
  createColumnNode(node: any): Konva.Group {

    const colors = this.getNodeColors(node);

    const group = new Konva.Group({
      x: node.positionX,
      y: node.positionY,
      draggable: true
    });

    const container = new Konva.Rect({
      width: 260,
      height: 320,
      fill: '#111827',
      cornerRadius: 12
    });

    const header = new Konva.Rect({
      width: 260,
      height: 60,
      fill: colors.primary,
      opacity: 0.9,
      cornerRadius: [12, 12, 0, 0]
    });

    const title = new Konva.Text({
      x: 16,
      y: 16,
      text: node.title || 'Column',
      fontSize: 16,
      fontStyle: 'bold',
      fill: '#ffffff'
    });

    title.on('click', () => {
      this.startEditAtPointer(node, title);
    });

    group.add(container);
    group.add(header);
    group.add(title);

    this.attachNodeInteractions(group, node);

    return group;
  }
  attachNodeInteractions(group: Konva.Group, node: any) {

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

    // hover
    group.on('mouseenter', () => {
      this.stage.container().style.cursor = 'grab';

      new Konva.Tween({
        node: group,
        scaleX: 1.02,
        scaleY: 1.02,
        duration: 0.15,
        easing: Konva.Easings.EaseOut
      }).play();
    });

    group.on('mouseleave', () => {
      this.stage.container().style.cursor = 'default';

      new Konva.Tween({
        node: group,
        scaleX: 1,
        scaleY: 1,
        duration: 0.15,
        easing: Konva.Easings.EaseOut
      }).play();
    });
  }


  toggleTodo(node: any) {

    node.isCompleted = !node.isCompleted;

    this.nodeService.updateContent({
      id: node.id,
      isCompleted: node.isCompleted
    }).subscribe();

    this.draw();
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

  highlightNode(group: Konva.Group) {

    this.layer.find('Group').forEach(g => {
      g.scale({ x: 1, y: 1 });
    });

    group.scale({ x: 1.05, y: 1.05 });

    this.layer.batchDraw();
  }
}