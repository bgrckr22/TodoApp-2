import {
  Component,
  ElementRef,
  ViewChild,
  AfterViewInit,
  NgZone,
} from '@angular/core';
import Konva from 'konva';
import { BoardService } from '../../service/board.service';
import { NodeService } from '../../service/node.service';
import { NodeType } from '../../model/nodeType';
import { ToolService } from '../../../layout/app.nodesidebar/tool.service';
import { SelectionService } from '../../service/selection.service';
import { SidebarService } from '../../service/sidebar.service';
import { LayoutService } from '../../../layout/service/app.layout.service';
import { NodeRenderer } from '../../../node/components/node.renderer';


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
  private rafPending = false;
  insertionLine: Konva.Line | null = null;
  nodeMap = new Map<string, any>();
  childrenMap = new Map<string, any[]>();



  constructor(
    private boardService: BoardService,
    private nodeService: NodeService,
    private toolService: ToolService,
    private selectionService: SelectionService,
    private sidebarService: SidebarService,
    private layoutService: LayoutService,
    private ngZone: NgZone
  ) {
    this.toolService.draggingTool$.subscribe(tool => {
      this.draggingTool = tool;
    });
    this.listenNodeUpdates();
  }

  ngAfterViewInit(): void {
    this.initKonva();
    this.loadViewport();
    this.getData();
    this.initZoom();
    this.initPan();

    // =============================================
    // 🔥 TRASH WINDOW HELPERS
    // =============================================
    (window as any).showTrash = () => {
      this.showTrash = true;
      // Trash zone'u kaydet — bir sonraki frame'de DOM hazır olur
      setTimeout(() => this.registerTrashZone(), 50);
    };

    (window as any).hideTrash = () => {
      this.showTrash = false;
      (window as any).__trashZone = null;
      (window as any).__isOverTrash = false;
    };

    // 🔥 Hover görsel feedback
    (window as any).setTrashHover = (isHover: boolean) => {
      this.isOverTrash = isHover;
    };

    this.initKeyboard();
    this.initSelectionListener();
  }

  // 🔥 Trash DOM elementinin ekran koordinatlarını global state'e yaz
  private registerTrashZone() {
    const el = this.trashEl?.nativeElement;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    (window as any).__trashZone = {
      x: rect.left,
      y: rect.top,
      w: rect.width,
      h: rect.height
    };
  }

  // 🔥 Node'ları sil (trash drop veya keyboard delete)
  deleteNodes(toDelete: any[]) {
    toDelete.forEach(n => {
      n._group?.destroy();
    });
    this.nodes = this.nodes.filter(n => !toDelete.includes(n));
    this.layer.draw();
    toDelete.forEach(n => {
      this.nodeService.delete(n).subscribe();
    });
    this.selectedGroups = [];
    this.selectedNodeId = null;
    this.selectionService.clear();
  }

  private listenNodeUpdates() {
    this.nodeService.update$.subscribe(updated => {
      const node = this.nodes.find(n => n.id === updated.id);
      if (!node) return;
      node.title = updated.title;
      node.content = updated.content;
      if (node._renderer && node._renderer.update) {
        node._renderer.update(updated);
      }
      this.safeDraw();
    });
  }

  initKeyboard() {
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Delete' || e.key === 'Backspace') {
        const selected = this.nodes.filter(n => n._group?.getAttr('selected'));
        if (selected.length === 0) return;
        this.deleteNodes(selected);
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        this.saveViewport();
        console.log('manual save');
      }
    });
  }

  private safeDraw() {
    if (this.rafPending) return;
    this.rafPending = true;
    requestAnimationFrame(() => {
      this.layer.batchDraw();
      this.rafPending = false;
    });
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
    // MOUSEDOWN
    // =========================
    this.stage.on('mousedown', (e) => {
      if (this.editingNodeId) {
        const editingNode = this.nodes.find(n => n.id === this.editingNodeId);
        if (editingNode && editingNode._group) {
          const textNode = editingNode._group.findOne('Text') as Konva.Text;
          if (textNode) this.finishEditing(editingNode, textNode);
        }
      }

      const clickedOnEmpty = e.target === this.stage || e.target instanceof Konva.Layer;
      if (clickedOnEmpty) {
        this.clearSelectionVisuals();
        this.selectedGroups = [];
        this.selectedNodeId = null;
        this.selectionService.clear();
        this.sidebarService.close();
      }

      if (e.evt.button === 1) {
        this.isPanning = true;
        this.panStart = { x: e.evt.clientX, y: e.evt.clientY };
        this.stage.container().style.cursor = 'grabbing';
        return;
      }

      const isBackground = e.target === this.stage || e.target instanceof Konva.Layer;
      if (!isBackground) return;

      const pos = this.getWorldPointer();
      if (!pos) return;

      this.isSelecting = true;
      this.startPos = pos;

      this.selectionBox = new Konva.Rect({
        x: pos.x, y: pos.y, width: 0, height: 0,
        fill: 'rgba(59,130,246,0.15)', stroke: '#3b82f6',
        dash: [4, 4], listening: false
      });
      this.layer.add(this.selectionBox);
    });

    // =========================
    // MOUSEMOVE
    // =========================
    this.stage.on('mousemove', (e) => {
      if (this.isPanning && this.panStart) {
        const dx = e.evt.clientX - this.panStart.x;
        const dy = e.evt.clientY - this.panStart.y;
        this.stage.x(this.stage.x() + dx);
        this.stage.y(this.stage.y() + dy);
        this.panStart = { x: e.evt.clientX, y: e.evt.clientY };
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

      if (this.draggingTool !== null) {
        const pos = this.getWorldPointer();
        if (!pos) return;
        if (!this.ghost) {
          const colorMap: any = {
            [NodeType.Note]: '#facc15',
            [NodeType.Todo]: '#1f2937',
            [NodeType.Column]: '#111827',
            4: '#334155'
          };
          this.ghost = new Konva.Rect({
            width: 180, height: 100,
            fill: (colorMap[this.draggingTool] || '#ffffff') + '55',
            stroke: '#3b82f6', dash: [6, 4], cornerRadius: 10, listening: false
          });
          this.layer.add(this.ghost);
        }
        this.ghost.position({ x: pos.x, y: pos.y });
      }

      this.safeDraw();
    });

    // =========================
    // MOUSEUP
    // =========================
    this.stage.on('mouseup', (e) => {
      if (this.draggingTool !== null) {
        const pos = this.getWorldPointer();
        if (!pos) return;
        this.createNodeFromDrag(pos.x, pos.y);
        if (this.ghost) { this.ghost.destroy(); this.ghost = null; }
        this.toolService.stopDrag();
        this.draggingTool = null;
        return;
      }

      if (this.isPanning) {
        this.isPanning = false;
        this.panStart = null;
        this.stage.container().style.cursor = 'default';
        this.saveViewport();
        return;
      }

      const clickedOnEmpty = e.target === this.stage || e.target instanceof Konva.Layer;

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
          r.x < box.x + box.width && r.x + r.width > box.x &&
          r.y < box.y + box.height && r.y + r.height > box.y;
        if (hit) {
          g.setAttr('selected', true);
          this.selectedGroups.push(g);
        }
      });

      this.updateSelectionStyles();
      this.resetSelectionBox();
      this.layer.draw();
    });

    window.addEventListener('mouseup', () => {
      this.isDragging = false;
      this.isSelecting = false;
      this.isPanning = false;
      this.stage.container().style.cursor = 'default';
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
    if (this.selectionBox) { this.selectionBox.destroy(); this.selectionBox = null; }
    this.isSelecting = false;
    this.startPos = null;
  }

  createNodeFromDrag(x: number, y: number) {
    const payload = {
      boardId: this.boardId, type: this.draggingTool,
      title: 'New Node', content: '', color: '#ffffff',
      positionX: x, positionY: y, width: 180, height: 100,
      parentId: null, orderIndex: null, isCompleted: false,
      imageUrl: null, zIndex: 1, createdDate: new Date(), isActive: true
    };
    this.nodeService.create(payload).subscribe(() => { this.getData(); });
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

    // 🔥 insertionLine sıfırla
    this.insertionLine = null;

    this.nodes.forEach(node => {
      const renderer = new NodeRenderer(
        node, this.layer, this.nodeService,
        this.selectionService, this.nodes,
        {
          onOpenDocument: (n: any) => this.openDocument(n),
          findColumn: (g: Konva.Group) => this.findIntersectingColumn(g),

          // 🔥 Insert line: width=0 x=0 y=0 ise gizle
          showInsertLine: (y: number, w: number, x: number) => {
            if (w === 0 && x === 0 && y === 0) {
              this.hideInsertLine();
            } else {
              this.showInsertLine(y, w, x);
            }
          },

          getPointer: () => this.getWorldPointer(),
          layout: () => this.layoutColumns(),

          onSelect: (node, group, e) => {
            if (this.isDragging || this.isResizing) return;
            const multi = e.evt.ctrlKey || e.evt.metaKey;
            const selected = group.getAttr('selected');
            if (!multi) { this.clearSelectionVisuals(); this.selectedGroups = []; }
            if (multi && selected) {
              group.setAttr('selected', false);
              this.selectedGroups = this.selectedGroups.filter(g => g !== group);
            } else if (!selected) {
              group.setAttr('selected', true);
              this.selectedGroups.push(group);
            }
            this.selectedNodeId = node.id;
            this.selectionService.select(node);
            this.sidebarService.close();
            this.updateSelectionStyles();
          },

          onDragStart: () => { this.isDragging = true; },
          onDragEnd: () => { this.isDragging = false; },

          onStartEdit: (node, textNode, pointer) => {
            if (!pointer) return;
            this.startEditAtPointer(node, textNode, pointer);
          },

          // 🔥 Trash drop callback
          // onDeleteNodes: (toDelete: any[]) => {
          //   this.deleteNodes(toDelete);
          // }
        }
      );

      const group = renderer.render();
      node._group = group;
      node._renderer = renderer;
    });

    this.layer.draw();
    this.layoutColumns();
  }

  getNodeColors(node: any) {
    return { primary: node.color || '#3b82f6' };
  }

  highlightAllText(textNode: Konva.Text) {
    if (this.selectionRect) this.selectionRect.destroy();
    const rect = new Konva.Rect({
      x: textNode.x(), y: textNode.y(),
      width: textNode.width(), height: textNode.height(),
      fill: 'rgba(59,130,246,0.25)', cornerRadius: 4
    });
    textNode.getParent()?.add(rect);
    rect.moveToBottom();
    this.selectionRect = rect;
  }

  initSelectionListener() {
    this.selectionService.selectedNode$.subscribe(node => {
      if (!node) return;
      const found = this.nodes.find(n => n.id === node.id);
      if (!found) return;
      found.color = node.color;
      if (found._renderer?.applyColor) found._renderer.applyColor();
      this.safeDraw();
    });
  }

  drawCaret(textNode: Konva.Text) {
    if (this.caretNode) this.caretNode.destroy();
    const text = textNode.text();
    const isCentered = textNode.align() === 'center';
    const lineHeight = textNode.fontSize() * textNode.lineHeight();
    let currentX = 0, currentY = 0;
    if (isCentered) {
      const totalWidth = textNode.measureSize(text).width;
      currentX = (textNode.width() - totalWidth) / 2;
    }
    for (let i = 0; i < this.caretIndex; i++) {
      const char = text[i];
      if (char === '\n') { currentY += lineHeight; currentX = 0; continue; }
      const w = textNode.measureSize(char).width;
      if (currentX + w > textNode.width()) { currentY += lineHeight; currentX = 0; }
      currentX += w;
    }
    const OFFSET = 1.5;
    const caretX = textNode.x() + currentX + OFFSET;
    const caretY = textNode.y() + currentY;
    this.caretNode = new Konva.Line({
      points: [caretX, caretY, caretX, caretY + textNode.fontSize()],
      stroke: 'black', strokeWidth: 1
    });
    (textNode.getParent() as Konva.Group).add(this.caretNode);
  }

  commitInlineEdit(node: any, textNode: Konva.Text, value: string) {
    textNode.text(value);
    node.title = value;
    this.nodeService.updateContent({ id: node.id, title: value }).subscribe();
    if (this.activeInput) { this.activeInput.remove(); this.activeInput = null; }
    textNode.show();
    this.layer.draw();
    this.stage.draggable(true);
  }

  getCharIndex(textNode: Konva.Text, pos: { x: number, y: number }): number {
    const lines = (textNode as any).textArr;
    const lineHeight = textNode.fontSize() * textNode.lineHeight();
    let index = 0, currentY = 0;
    for (let line of lines) {
      const lineText = line.text;
      let startX = 0;
      if (textNode.align() === 'center') startX = (textNode.width() - textNode.measureSize(lineText).width) / 2;
      if (textNode.align() === 'right') startX = textNode.width() - textNode.measureSize(lineText).width;
      if (pos.y >= currentY && pos.y <= currentY + lineHeight) {
        let left = 0, right = lineText.length;
        while (left < right) {
          const mid = Math.floor((left + right) / 2);
          if (startX + textNode.measureSize(lineText.slice(0, mid)).width < pos.x) left = mid + 1;
          else right = mid;
        }
        const prevDist = Math.abs(pos.x - (startX + textNode.measureSize(lineText.slice(0, left - 1)).width));
        const currDist = Math.abs(pos.x - (startX + textNode.measureSize(lineText.slice(0, left)).width));
        return index + Math.max(0, prevDist < currDist ? left - 1 : left);
      }
      index += lineText.length;
      if (lines.length > 1) index += 1;
      currentY += lineHeight;
    }
    return textNode.text().length;
  }

  startEditing(node: any, textNode: Konva.Text) {
    if (this.activeInput) return;
    this.editingNodeId = node.id;
    const textarea = document.createElement('textarea');
    textarea.value = textNode.text();
    const textPos = textNode.getAbsolutePosition();
    const stageBox = this.stage.container().getBoundingClientRect();
    const scale = this.stage.scaleX();
    const x = this.stage.x() + textPos.x * scale;
    const y = this.stage.y() + textPos.y * scale;
    textarea.style.position = 'absolute';
    textarea.style.left = stageBox.left + x + 'px';
    textarea.style.top = stageBox.top + y + 'px';
    textarea.style.width = textNode.width() * scale + 'px';
    textarea.style.height = textNode.height() * scale + 'px';
    textarea.style.fontSize = textNode.fontSize() * scale + 'px';
    textarea.style.lineHeight = textNode.lineHeight().toString();
    textarea.style.fontFamily = textNode.fontFamily();
    textarea.style.padding = '0';
    textarea.style.margin = '0';
    textarea.style.border = 'none';
    textarea.style.outline = 'none';
    textarea.style.background = 'transparent';
    textarea.style.color = 'transparent';
    textarea.style.caretColor = 'black';
    textarea.style.resize = 'none';
    textarea.style.overflow = 'hidden';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.setSelectionRange(this.caretIndex, this.caretIndex);
    this.activeInput = textarea;
    this.drawCaret(textNode);
    textarea.addEventListener('input', () => {
      textNode.text(textarea.value);
      this.caretIndex = textarea.selectionStart || 0;
      this.drawCaret(textNode);
      this.safeDraw();
    });
    textarea.addEventListener('keydown', () => {
      setTimeout(() => {
        this.caretIndex = textarea.selectionStart || 0;
        this.drawCaret(textNode);
      }, 0);
    });
    textarea.addEventListener('blur', () => { this.finishEditing(node, textNode); });
  }

  startEditAtPointer(node: any, textNode: Konva.Text, pointer: { x: number; y: number }) {
    if (this.activeInput) return;
    const transform = textNode.getAbsoluteTransform().copy();
    transform.invert();
    const local = transform.point(pointer);
    this.caretIndex = Math.min(this.getCharIndex(textNode, { x: local.x, y: local.y }), textNode.text().length);
    this.startEditing(node, textNode);
  }

  finishEditing(node: any, textNode: Konva.Text | null | undefined) {
    if (!node || !textNode) { this.editingNodeId = null; return; }
    node.title = textNode.text();
    if (this.activeInput) { this.activeInput.remove(); this.activeInput = null; }
    if (this.caretNode) { this.caretNode.destroy(); this.caretNode = null; }
    textNode.show();
    this.editingNodeId = null;
    this.nodeService.updateContent({ id: node.id, title: node.title }).subscribe();
    this.clearCaret();
    this.layer.draw();
  }

  handleEditorClose(updatedDoc: any) {
    this.nodeService.updateContent({ id: updatedDoc.id, title: updatedDoc.title, content: updatedDoc.content })
      .subscribe(() => { this.nodeService.notifyUpdate(updatedDoc); });
    this.layoutService.closeEditor();
  }

  clearSelectionVisuals() {
    this.nodes.forEach(n => {
      const group = n._group as Konva.Group; if (!group) return;
      const bg = group.findOne('.node-bg') as Konva.Rect; if (!bg) return;
      bg.strokeWidth(0); bg.shadowBlur(0); bg.shadowOpacity(0);
      group.setAttr('selected', false);
    });
    this.safeDraw();
  }

  updateSelectionStyles() {
    this.nodes.forEach(n => {
      const group = n._group as Konva.Group; if (!group) return;
      if (n.type === NodeType.Document) {
        const icon = group.findOne('Text') as Konva.Text; if (!icon) return;
        if (group.getAttr('selected')) { icon.shadowColor('#3b82f6'); icon.shadowBlur(50); icon.shadowOpacity(0.9); }
        else { icon.shadowBlur(0); icon.shadowOpacity(0); }
        return;
      }
      const bg = group.findOne('.node-bg') as Konva.Rect; if (!bg) return;
      if (group.getAttr('selected')) {
        bg.stroke('#3b82f6'); bg.strokeWidth(2);
        bg.shadowColor('#3b82f6'); bg.shadowBlur(15); bg.shadowOpacity(0.6);
      } else {
        bg.strokeWidth(0); bg.shadowBlur(0); bg.shadowOpacity(0);
      }
    });
    this.safeDraw();
  }

  // 🔥 Insert line — Konva.Line yerine Konva.Rect kullan, çok daha belirgin
  showInsertLine(y: number, width: number, x: number) {
    if (!this.insertionLine) {
      this.insertionLine = new Konva.Line({
        points: [0, 0, 0, 0],
        stroke: '#3b82f6',
        strokeWidth: 3,          // daha kalın
        shadowColor: '#3b82f6',
        shadowBlur: 8,
        shadowOpacity: 1,
        listening: false
      });
      this.layer.add(this.insertionLine);
    }
    this.insertionLine.points([x, y, x + width, y]);
    this.insertionLine.moveToTop();
    this.insertionLine.visible(true);
    this.layer.batchDraw();
  }

  // 🔥 Insert line'ı gizle (destroy etme, sadece hide)
  hideInsertLine() {
    if (this.insertionLine) {
      this.insertionLine.visible(false);
      this.layer.batchDraw();
    }
  }

  findIntersectingColumn(group: Konva.Group): Konva.Group | null {
    if (!group) return null;
    const rect = group.getClientRect(); if (!rect) return null;
    for (const n of this.nodes) {
      if (n.type !== NodeType.Column || !n._group) continue;
      const colRect = n._group.getClientRect(); if (!colRect) continue;
      const hit =
        rect.x < colRect.x + colRect.width && rect.x + rect.width > colRect.x &&
        rect.y < colRect.y + colRect.height && rect.y + rect.height > colRect.y;
      if (hit) return n._group;
    }
    return null;
  }

  layoutColumns() {
    const columns = this.nodes.filter(n => n.type === NodeType.Column);
    columns.forEach(col => {
      const colGroup = col._group; if (!colGroup) return;
      const colWidth = col.width;
      const children = this.nodes.filter(n => n.parentId === col.id)
        .sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0));
      let y = 70;
      children.forEach(child => {
        const g = child._group; if (!g) return;
        g.position({ x: colGroup.x() + 10, y: colGroup.y() + y });
        const bg = g.findOne('.node-bg') as Konva.Rect;
        if (bg) { bg.width(colWidth - 20); child.width = colWidth - 20; }
        y += (child.height || 60) + 10;
      });
      col.height = Math.max(120, y + 10);
    });
  }

  updateGrid() {
    const scale = this.stage.scaleX();
    const size = 20 * scale;
    this.container.nativeElement.style.backgroundSize = `${size}px ${size}px`;
  }

  toggleTodo(node: any) {
    node.isCompleted = !node.isCompleted;
    const group = node._group;
    const checkbox = group.getChildren()[1] as Konva.Rect;
    const label = group.getChildren().find((n: any) => n instanceof Konva.Text) as Konva.Text;
    if (checkbox) checkbox.fill(node.isCompleted ? node.color : '#1f2937');
    if (label) label.fill(node.isCompleted ? '#9ca3af' : '#ffffff');
    this.safeDraw();
    this.nodeService.updateContent({ id: node.id, isCompleted: node.isCompleted }).subscribe();
  }

  initPan() {
    this.stage.on('dragend', () => { this.saveViewport(); });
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
      const newScale = direction > 0 ? oldScale * scaleBy : oldScale / scaleBy;
      this.stage.scale({ x: newScale, y: newScale });
      this.stage.position({
        x: pointer.x - mousePointTo.x * newScale,
        y: pointer.y - mousePointTo.y * newScale,
      });
      this.stage.batchDraw();
      this.saveViewport();
      this.updateGrid();
    });
  }

  highlightNode(group: Konva.Group) {
    this.nodes.forEach(n => {
      const bg = n._group?.findOne('.node-bg') as Konva.Rect;
      if (bg) { bg.strokeWidth(0); bg.shadowBlur(0); }
    });
    const bg = group.findOne('.node-bg') as Konva.Rect;
    if (bg) { bg.stroke('#3b82f6'); bg.strokeWidth(2); }
    this.safeDraw();
  }

  clearCaret() {
    if (this.caretNode) {
      this.caretNode.destroy();
      this.caretNode = null;
      this.layer.draw();
    }
  }

  createTrash() {
    this.trashGroup = new Konva.Group({ visible: true });
    const bg = new Konva.Circle({ radius: 30, fill: '#2a2a2a', opacity: 0.9 });
    const text = new Konva.Text({ text: '🗑', fontSize: 22, offsetX: 11, offsetY: 11 });
    this.trashGroup.add(bg, text);
    this.trashGroup.position({ x: 80, y: this.stage.height() - 80 });
    this.trashLayer.add(this.trashGroup);
    this.trashLayer.draw();
  }

  openDocument(node: any) {
    this.layoutService.openEditor(node);
  }
}