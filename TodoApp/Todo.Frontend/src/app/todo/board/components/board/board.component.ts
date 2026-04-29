import {
  Component,
  ElementRef,
  ViewChild,
  AfterViewInit,
  NgZone
} from '@angular/core';
import Konva from 'konva';
import { BoardService } from '../../service/board.service';
import { NodeService } from '../../service/node.service';
import { NodeType } from '../../model/nodeType';
import { ToolService } from '../../../layout/app.nodesidebar/tool.service';
import { SelectionService } from '../../service/selection.service';
import { SidebarService } from '../../service/sidebar.service';
@Component({
  selector: 'app-board',
  templateUrl: './board.component.html',
  styleUrl: './board.component.scss'
})
export class BoardComponent implements AfterViewInit {

  @ViewChild('container', { static: true }) container!: ElementRef;
  @ViewChild('trashEl') trashEl!: ElementRef;

  showTrash: boolean = false;
  isOverTrash: boolean = false;

  activeInput: HTMLTextAreaElement | null = null;
  boardId: string = "44b8a5e7-dd29-4755-9520-79b167da08ed";
  selectedNodeId: string | null = null;
  stage!: Konva.Stage;
  layer!: Konva.Layer;
  draggingTool: NodeType | null = null;
  ghost: Konva.Rect | null = null;
  nodes: any[] = [];
  edges: any[] = [];
  caretIndex: number = 0;
  caretNode: Konva.Line | null = null;
  trashGroup!: Konva.Group;
  trashLayer!: Konva.Layer;
  isDragging: boolean = false;
  isResizing: boolean = false;


  selectionBox: Konva.Rect | null = null;
  isSelecting = false;
  startPos: { x: number; y: number } | null = null;
  selectedGroups: Konva.Group[] = [];
  isPanning = false;
  panStart: { x: number, y: number } | null = null;


  isTextHighlighted: boolean = false;
  selectionRect: Konva.Rect | null = null;
  editingNodeId: string | null = null;
  inputElement: HTMLInputElement | null = null;

  constructor(
    private boardService: BoardService,
    private nodeService: NodeService,
    private toolService: ToolService,
    private selectionService: SelectionService,
    private sidebarService: SidebarService,
    private ngZone: NgZone


  ) {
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

    this.initSelectionListener();
  }
  loadViewport() {
    this.boardService.getViewport(this.boardId)
      .subscribe(res => {

        const v = res.data;

        this.stage.position({ x: v.offsetX, y: v.offsetY });
        this.stage.scale({ x: v.zoomLevel, y: v.zoomLevel });
      });
  }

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
      draggable: false
    });

    this.layer = new Konva.Layer();
    this.trashLayer = new Konva.Layer();

    this.stage.add(this.layer);
    this.stage.add(this.trashLayer);    


    // =========================
    // 🟢 MOUSEDOWN
    // =========================
    this.stage.on('mousedown', (e) => {
      if (e.evt.button === 1) {
        this.isPanning = true;

        this.panStart = {
          x: e.evt.clientX,
          y: e.evt.clientY
        };

        this.stage.container().style.cursor = 'grabbing';
        return; 
      }
      if (e.target === this.stage && !this.isDragging) {

        this.selectedGroups = [];
        this.selectedNodeId = null;

        this.selectionService.clear();
        this.sidebarService.close();

        this.clearSelectionVisuals();
      }

      if (e.target !== this.stage) {
        this.isSelecting = false;
        return;
      }

      const pos = this.getWorldPointer();
      if (!pos) return;

      this.isSelecting = true;
      this.startPos = pos;

      this.selectionBox = new Konva.Rect({
        x: pos.x,
        y: pos.y,
        width: 0,
        height: 0,
        fill: 'rgba(59,130,246,0.15)',
        stroke: '#3b82f6',
        dash: [4, 4],
        listening: false
      });

      this.layer.add(this.selectionBox);
    });

    window.addEventListener('mouseup', () => {
      this.isDragging = false;
      this.isSelecting = false;
      this.isPanning = false;
      this.isResizing = false;

      this.stage.container().style.cursor = 'default';
    });
    // =========================
    // 🟡 MOUSEMOVE
    // =========================
    this.stage.on('mousemove', (e) => {
      if (this.isPanning && this.panStart) {

        const dx = e.evt.clientX - this.panStart.x;
        const dy = e.evt.clientY - this.panStart.y;

        this.stage.x(this.stage.x() + dx);
        this.stage.y(this.stage.y() + dy);

        this.panStart = {
          x: e.evt.clientX,
          y: e.evt.clientY
        };

        this.stage.batchDraw();
        return; 
      }

      if (this.isSelecting && this.selectionBox && this.startPos) {

        const pos = this.getWorldPointer();
        if (!pos) return;

        const x = Math.min(this.startPos.x, pos.x);
        const y = Math.min(this.startPos.y, pos.y);

        const w = Math.abs(pos.x - this.startPos.x);
        const h = Math.abs(pos.y - this.startPos.y);

        this.selectionBox.setAttrs({ x, y, width: w, height: h });
      }

      const target = e.target;

      if (target?.name() === 'resize-handle') {
        this.stage.container().style.cursor = 'nwse-resize';
      } else if (target?.getParent()?.className === 'Group') {
        this.stage.container().style.cursor = 'grab';
      } else {
        this.stage.container().style.cursor = 'default';
      }

      this.layer.batchDraw();
    });
    // =========================
    // 🔴 MOUSEUP
    // =========================
    this.stage.on('mouseup', (e) => {

      if (this.isPanning) {
        this.isPanning = false;
        this.panStart = null;

        this.stage.container().style.cursor = 'default';

        this.saveViewport();
        return;
      }
      const clickedOnEmpty =
        e.target === this.stage ||
        e.target.getClassName() === 'Layer';

      if (!this.isSelecting || !this.selectionBox) {

        if (clickedOnEmpty) {

          this.selectedGroups = [];
          this.selectedNodeId = null;

          this.selectionService.clear();
          this.sidebarService.close();

          this.clearSelectionVisuals();
        }

        this.resetSelectionBox();
        return;
      }

      const box = this.selectionBox.getClientRect();

      this.selectedGroups = [];

      this.nodes.forEach(n => {
        const g = n._group;
        if (!g) return;

        const r = g.getClientRect();

        const hit =
          r.x < box.x + box.width &&
          r.x + r.width > box.x &&
          r.y < box.y + box.height &&
          r.y + r.height > box.y;

        if (hit) {
          g.setAttr('selected', true);
          this.selectedGroups.push(g);
        }
      });

      this.updateSelectionStyles();

      this.resetSelectionBox();
      this.layer.draw();
    });
  }
  getWorldPointer() {
    const pos = this.stage.getPointerPosition();
    if (!pos) return null;

    const scale = this.stage.scaleX();

    return {
      x: (pos.x - this.stage.x()) / scale,
      y: (pos.y - this.stage.y()) / scale
    };
  }

  resetSelectionBox() {
    if (this.selectionBox) {
      this.selectionBox.destroy();
      this.selectionBox = null;
    }

    this.isSelecting = false;
    this.startPos = null;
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
  getNodeColors(node: any) {
    return {
      primary: node.color || '#3b82f6'
    };
  }
  highlightAllText(textNode: Konva.Text) {

    if (this.selectionRect) {
      this.selectionRect.destroy();
    }

    const rect = new Konva.Rect({
      x: textNode.x(),
      y: textNode.y(),
      width: textNode.width(),
      height: textNode.height(),
      fill: 'rgba(59,130,246,0.25)',
      cornerRadius: 4
    });

    textNode.getParent()?.add(rect);
    rect.moveToBottom(); // text üstte kalsın

    this.selectionRect = rect;
  }
  initSelectionListener() {
    this.selectionService.selectedNode$.subscribe(node => {

      if (!node) return;

      const found = this.nodes.find(n => n.id === node.id);
      if (!found || !found._group) return;

      found.color = node.color;

      this.applyNodeColor(found._group, found);

      this.layer.batchDraw();
    });
  }
  drawCaret(textNode: Konva.Text) {

    if (this.caretNode) {
      this.caretNode.destroy();
    }

    const text = textNode.text();

    let currentX = 0;
    let currentY = 0;

    const lineHeight = textNode.fontSize() * textNode.lineHeight();

    for (let i = 0; i < this.caretIndex; i++) {

      const char = text[i];

      if (char === '\n') {
        currentY += lineHeight;
        currentX = 0;
        continue;
      }

      const w = textNode.measureSize(char).width;

      if (currentX + w > textNode.width()) {
        currentY += lineHeight;
        currentX = 0;
      }

      currentX += w;
    }

    // 🔥 KRİTİK FIX (BU SATIR HER ŞEY)
    const OFFSET = 1.5; // 👈 bunu 1 - 3 arası oynatabilirsin

    const caretX = textNode.x() + currentX + OFFSET;
    const caretY = textNode.y() + currentY;

    this.caretNode = new Konva.Line({
      points: [caretX, caretY, caretX, caretY + textNode.fontSize()],
      stroke: 'black',
      strokeWidth: 1
    });

    (textNode.getParent() as Konva.Group).add(this.caretNode);
  }

  startEditing(node: any, textNode: Konva.Text) {

    if (this.activeInput) return;

    const textarea = document.createElement('textarea');
    textarea.value = textNode.text();

    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.setSelectionRange(this.caretIndex, this.caretIndex);
    document.body.appendChild(textarea);
    textarea.focus();

    // 🔥 caret başlangıcı
    textarea.setSelectionRange(this.caretIndex, this.caretIndex);

    this.activeInput = textarea;

    // 🔥 caret çiz
    this.drawCaret(textNode);

    textarea.addEventListener('input', () => {

      const value = textarea.value;

      textNode.text(value);

      this.caretIndex = textarea.selectionStart || 0;

      this.drawCaret(textNode);

      // auto resize
      const newHeight = textNode.height() + 50;

      if (newHeight > node.height) {
        node.height = newHeight;

        const bg = node._group.findOne('Rect');
        if (bg) bg.height(newHeight);
      }

      this.layer.batchDraw();
    });

    textarea.addEventListener('keydown', () => {
      setTimeout(() => {
        this.caretIndex = textarea.selectionStart || 0;
        this.drawCaret(textNode);
      }, 0);
    });

    textarea.addEventListener('blur', () => {
      this.finishEditing(node, textNode);
    });
  }
  commitInlineEdit(node: any, textNode: Konva.Text, value: string) {

    textNode.text(value);
    node.title = value;

    this.nodeService.updateContent({
      id: node.id,
      title: value
    }).subscribe();

    if (this.activeInput) {
      this.activeInput.remove();
      this.activeInput = null;
    }

    textNode.show();
    this.layer.draw();
    this.stage.draggable(true); // 🔥 EKLE

  }
  startEditAtPointer(node: any, textNode: Konva.Text) {

    const pointer = this.stage.getPointerPosition();
    if (!pointer) return;

    const textPos = textNode.getAbsolutePosition();

    const localX = pointer.x - textPos.x;
    const localY = pointer.y - textPos.y;

    const index = this.getCharIndex(textNode, { x: localX, y: localY });

    this.caretIndex = index;

    this.startEditing(node, textNode);
  }
  getCharIndex(textNode: Konva.Text, pos: { x: number, y: number }): number {

    const lines = (textNode as any).textArr; // 🔥 Konva'nın gerçek satırları
    const lineHeight = textNode.fontSize() * textNode.lineHeight();

    let index = 0;
    let currentY = 0;

    for (let line of lines) {

      const text = line.text;
      let currentX = 0;

      // 👉 doğru satır mı
      if (pos.y >= currentY && pos.y <= currentY + lineHeight) {

        for (let i = 0; i < text.length; i++) {

          const charWidth = textNode.measureSize(text[i]).width;
          const center = currentX + charWidth / 2;

          // 🔥 ORTA NOKTA FIX
          if (pos.x <= center) {
            return index + i;
          }

          currentX += charWidth;
        }

        return index + text.length;
      }

      index += text.length;
      currentY += lineHeight;
    }

    return index;
  }
  finishEditing(node: any, textNode: Konva.Text) {

    node.title = textNode.text();

    if (this.caretNode) {
      this.caretNode.destroy();
      this.caretNode = null;
    }

    if (this.activeInput) {
      this.activeInput.remove();
      this.activeInput = null;
    }

    this.nodeService.updateContent({
      id: node.id,
      title: node.title
    }).subscribe();

    this.layer.draw();
  }
  private createBaseGroup(node: any): Konva.Group {
    return new Konva.Group({
      x: node.positionX,
      y: node.positionY,
      draggable: true,
      id: node.id
    });
  }
  private handleNoteTextClick(node: any, textNode: Konva.Text) {

    if (this.selectedNodeId !== node.id) {

      this.selectedNodeId = node.id;

      this.highlightNode(node._group);

      this.selectionRect?.destroy();
      this.selectionRect = null;
      this.isTextHighlighted = false;

      return;
    }

    if (!this.isTextHighlighted) {
      this.highlightAllText(textNode);
      this.isTextHighlighted = true;
      return;
    }

    const pointer = this.stage.getPointerPosition();
    if (!pointer) return;

    const pos = textNode.getAbsolutePosition();

    const index = this.getCharIndex(textNode, {
      x: pointer.x - pos.x,
      y: pointer.y - pos.y
    });

    this.caretIndex = index;

    this.selectionRect?.destroy();
    this.selectionRect = null;
    this.isTextHighlighted = false;

    this.startEditing(node, textNode);
  }
  handleNodeInteraction(group: Konva.Group, node: any) {

    group.on('mousedown', (e) => {
      if (this.isDragging || this.isResizing) return;
      if (e.evt.button !== 0) return;

      const isMultiKey = e.evt.ctrlKey || e.evt.metaKey;
      const alreadySelected = group.getAttr('selected');

      if (!isMultiKey && !alreadySelected) {
        this.nodes.forEach(n => {
          n._group?.setAttr('selected', false);
        });
        this.selectedGroups = [];
      }

      if (!alreadySelected) {
        group.setAttr('selected', true);
        this.selectedGroups.push(group);
      }
      this.selectedNodeId = node.id;
      this.ngZone.run(() => {
        this.selectionService.select(node);
      });

      this.updateSelectionStyles();
    });
  }

  clearSelectionVisuals() {

    this.nodes.forEach(n => {

      const group = n._group as Konva.Group;
      if (!group) return;

      const bg = group.findOne('.node-bg') as Konva.Rect;
      if (!bg) return;

      // 🔥 reset style
      bg.strokeWidth(0);
      bg.shadowBlur(0);
      bg.shadowOpacity(0);

      group.setAttr('selected', false);
    });

    this.layer.batchDraw();
  }
  updateSelectionStyles() {

    this.nodes.forEach(n => {

      const group = n._group as Konva.Group;
      const bg = group.findOne('.node-bg') as Konva.Rect;

      if (!bg) return;

      if (group.getAttr('selected')) {

        bg.stroke('#3b82f6');
        bg.strokeWidth(2);

        // 🔥 CSS glow gibi
        bg.shadowColor('#3b82f6');
        bg.shadowBlur(15);
        bg.shadowOpacity(0.6);

      } else {

        bg.strokeWidth(0);
        bg.shadowBlur(0);
      }
    });

    this.layer.batchDraw();
  }
  createNoteNode(node: any): Konva.Group {

    const group = this.createBaseGroup(node);
    const width = node.width || 240;

    const bg = new Konva.Rect({
      width,
      height: node.height || 120,
      fill: node.color || '#facc15',
      cornerRadius: 12,
      name: 'node-bg'
    });

    const label = new Konva.Text({
      x: 14,
      y: 12,
      text: node.title || 'Start typing...',
      fontSize: 14,
      fontStyle: 'bold',
      fill: '#111827'
    });

    const content = new Konva.Text({
      x: 14,
      y: 36,
      width: width - 28,
      text: node.content || '',
      fontSize: 13,
      fill: '#1f2937',
      wrap: 'word',
      lineHeight: 1.4
    });

    group.add(bg, label, content);

    this.handleNodeInteraction(group, node);

    label.on('dblclick', () => this.startEditAtPointer(node, label));
    content.on('dblclick', () => this.startEditAtPointer(node, content));

    this.addResizeHandle(group, bg, node);
    this.attachNodeInteractions(group, node);

    return group;
  }
  createTodoNode(node: any): Konva.Group {

    const group = this.createBaseGroup(node);
    const colors = this.getNodeColors(node);
    const width = node.width || 260;
    const bg = new Konva.Rect({
      width,
      height: node.height || 60,
      fill: '#1f2937',
      stroke: node.color || '#3b82f6',
      name: 'node-bg',
      strokeWidth: 1.2,
      cornerRadius: 10
    });
    const checkbox = new Konva.Rect({
      x: 14,
      y: 22,
      width: 16,
      height: 16,
      stroke: colors.primary,
      name: 'todo-checkbox',
      fill: node.isCompleted ? colors.primary : '#1f2937',
      cornerRadius: 4
    });

    checkbox.on('click', (e) => {
      e.cancelBubble = true;
      this.toggleTodo(node);
    });

    const label = new Konva.Text({
      x: 40,
      y: 20,
      width: width - 50,
      text: node.title || 'New Node',
      fontSize: 14,
      fill: node.isCompleted ? '#9ca3af' : '#ffffff'
    });

    group.add(bg, checkbox, label);

    this.handleNodeInteraction(group, node);
    this.addResizeHandle(group, bg, node);
    this.attachNodeInteractions(group, node);

    return group;
  }
  createColumnNode(node: any): Konva.Group {

    const group = this.createBaseGroup(node);
    const colors = this.getNodeColors(node);
    const width = node.width || 260;

    const container = new Konva.Rect({
      width,
      height: node.height || 320,
      fill: '#111827',
      name: 'node-bg',
      cornerRadius: 12
    });

    const header = new Konva.Rect({
      width,
      height: 60,
      fill: colors.primary,
      opacity: 0.9,
      name: 'column-header',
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

    title.on('dblclick', () => this.startEditAtPointer(node, title));

    group.add(container, header, title);

    this.handleNodeInteraction(group, node);

    this.addResizeHandle(group, container, node);
    this.attachNodeInteractions(group, node);

    return group;
  }
  applyNodeColor(group: Konva.Group, node: any) {

    switch (node.type) {

      case NodeType.Note: {
        const bg = group.findOne('.node-bg') as Konva.Rect;
        if (bg) bg.fill(node.color);
        break;
      }

      case NodeType.Todo: {
        const bg = group.findOne('.node-bg') as Konva.Rect;
        const checkbox = group.findOne('.todo-checkbox') as Konva.Rect;

        if (bg) bg.stroke(node.color);

        if (checkbox) {
          checkbox.stroke(node.color);
          checkbox.fill(node.isCompleted ? node.color : '#1f2937');
        }

        break;
      }

      case NodeType.Column: {
        const header = group.findOne('.column-header') as Konva.Rect;
        if (header) header.fill(node.color);
        break;
      }
    }
  }
  attachNodeInteractions(group: Konva.Group, node: any) {

    group.on('dragstart', () => {

      this.isDragging = true;

      (group as any)._lastX = group.x();
      (group as any)._lastY = group.y();

      // 🔥 multi mi?
      (group as any)._isMulti = this.selectedGroups.includes(group);

      this.trashEl.nativeElement.classList.add('show');
    });

    group.on('dragmove', () => {

      const dx = group.x() - (group as any)._lastX;
      const dy = group.y() - (group as any)._lastY;

      if ((group as any)._isMulti) {
        this.selectedGroups.forEach(g => {
          if (g !== group) {
            g.x(g.x() + dx);
            g.y(g.y() + dy);
          }
        });
      }

      (group as any)._lastX = group.x();
      (group as any)._lastY = group.y();

      const trashRect = this.trashEl.nativeElement.getBoundingClientRect();
      const nodeRect = group.getClientRect();
      const containerRect = this.stage.container().getBoundingClientRect();

      const nodeScreen = {
        left: containerRect.left + nodeRect.x,
        top: containerRect.top + nodeRect.y,
        right: containerRect.left + nodeRect.x + nodeRect.width,
        bottom: containerRect.top + nodeRect.y + nodeRect.height
      };

      const isInside =
        nodeScreen.right > trashRect.left &&
        nodeScreen.left < trashRect.right &&
        nodeScreen.bottom > trashRect.top &&
        nodeScreen.top < trashRect.bottom;

      this.isOverTrash = isInside;
      this.trashEl.nativeElement.classList.toggle('active', isInside);
    });

    group.on('dragend', () => {

      setTimeout(() => {
        this.isDragging = false;
      }, 0);

      this.trashEl.nativeElement.classList.remove('show');
      this.trashEl.nativeElement.classList.remove('active');

      if (this.isOverTrash) {

        const targets = (group as any)._isMulti
          ? this.selectedGroups
          : [group];

        targets.forEach(g => {
          const n = this.nodes.find(x => x._group === g);
          if (!n) return;

          this.nodeService.delete(n).subscribe();

          g.destroy();
          this.nodes = this.nodes.filter(x => x.id !== n.id);
        });

        this.layer.draw();
        this.selectedGroups = [];

        return;
      }

      const targets = (group as any)._isMulti
        ? this.selectedGroups
        : [group];

      targets.forEach(g => {

        const n = this.nodes.find(x => x._group === g);
        if (!n) return;

        n.positionX = g.x();
        n.positionY = g.y();

        this.nodeService.updateLayout({
          id: n.id,
          positionX: n.positionX,
          positionY: n.positionY
        }).subscribe();
      });

      this.isOverTrash = false;
    });
  }

  updateGrid() {
    const scale = this.stage.scaleX();

    const size = 20 * scale;

    this.container.nativeElement.style.backgroundSize = `${size}px ${size}px`;
  }
  addResizeHandle(group: Konva.Group, background: Konva.Rect, node: any) {

    const resizeHandle = new Konva.Circle({
      x: background.width(),
      y: background.height(),
      radius: 6,
      fill: '#3b82f6',
      stroke: '#fff',
      strokeWidth: 2,
      draggable: true,
      name: 'resize-handle'
    });

    resizeHandle.hide();

    group.on('mouseenter', () => {
      background.stroke('#3b82f6');
      background.strokeWidth(2);
      this.stage.container().style.cursor = 'grab';
      resizeHandle.show();
      this.layer.batchDraw();
    });

    group.on('mouseleave', () => {
      background.strokeWidth(0);
      this.stage.container().style.cursor = 'default';
      resizeHandle.hide();
      this.layer.batchDraw();
    });

    resizeHandle.on('mouseenter', () => {
      this.stage.container().style.cursor = 'nwse-resize';
    });

    resizeHandle.on('mouseleave', () => {
      this.stage.container().style.cursor = 'grab';
    });

    resizeHandle.on('dragstart', () => {

      this.isResizing = true; 
      this.stage.container().style.cursor = 'nwse-resize';
      this.stage.draggable(false);
    });

    resizeHandle.on('dragmove', () => {

      const newWidth = resizeHandle.x();
      const newHeight = resizeHandle.y();

      if (newWidth < 120 || newHeight < 60) return;

      background.width(newWidth);
      background.height(newHeight);

      resizeHandle.position({
        x: newWidth,
        y: newHeight
      });

      const header = group.findOne('.column-header') as Konva.Rect;
      if (header) {
        header.width(newWidth);
      }

      const texts = group.find('Text');
      texts.forEach((t: any) => {
        if (t !== texts[0]) {
          t.width(newWidth - 28);
        }
      });

      this.layer.batchDraw();
    });

    resizeHandle.on('dragend', () => {

      this.stage.container().style.cursor = 'default';
      this.stage.draggable(true);

      this.isResizing = false;
      this.isDragging = false;
      this.isSelecting = false;

      const width = background.width();
      const height = background.height();

      node.width = width;
      node.height = height;

      this.nodeService.updateLayout({
        id: node.id,
        width,
        height,
        positionX: group.x(),
        positionY: group.y()
      }).subscribe();
    });

    group.add(resizeHandle);
  }
  toggleTodo(node: any) {

    node.isCompleted = !node.isCompleted;

    const group = node._group;

    const checkbox = group.getChildren()[1] as Konva.Rect;
    const label = group.getChildren().find((n: any) => n instanceof Konva.Text) as Konva.Text;

    if (checkbox) {
      checkbox.fill(node.isCompleted ? node.color : '#1f2937');
    }

    if (label) {
      label.fill(node.isCompleted ? '#9ca3af' : '#ffffff');
    }

    this.layer.batchDraw();

    this.nodeService.updateContent({
      id: node.id,
      isCompleted: node.isCompleted
    }).subscribe();
  }
  initPan() {
    this.stage.on('dragend', () => {
      this.saveViewport();
    });
  }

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
      this.updateGrid();

    });
  }

  highlightNode(group: Konva.Group) {

    this.nodes.forEach(n => {
      const bg = n._group?.findOne('.node-bg') as Konva.Rect;
      if (bg) {
        bg.strokeWidth(0);
        bg.shadowBlur(0);
      }
    });

    const bg = group.findOne('.node-bg') as Konva.Rect;

    if (bg) {
      bg.stroke('#3b82f6');
      bg.strokeWidth(2);
    }

    this.layer.batchDraw();
  }

  createTrash() {

    this.trashGroup = new Konva.Group({
      visible: true // ✅ FALSE OLMAYACAK
    });

    const bg = new Konva.Circle({
      radius: 30,
      fill: '#2a2a2a',
      opacity: 0.9
    });

    const text = new Konva.Text({
      text: '🗑',
      fontSize: 22,
      offsetX: 11,
      offsetY: 11
    });

    this.trashGroup.add(bg);
    this.trashGroup.add(text);

    this.trashGroup.position({
      x: 80,
      y: this.stage.height() - 80
    });

    this.trashLayer.add(this.trashGroup);
    this.trashLayer.draw();
  }
}