import Konva from 'konva';
import { NodeService } from '../service/node.service';
import { NodeType } from '../../board/model/nodeType';
import { SelectionService } from '../../board/service/selection.service';

interface TodoItem {
  id: string;
  text: string;
  isCompleted: boolean;
}

export interface NodeRendererCallbacks {
  onOpenDocument?: (node: any) => void;
  findColumn?: (group: Konva.Group) => Konva.Group | null;
  showInsertLine?: (y: number, w: number, x: number) => void;
  getPointer?: () => { x: number; y: number } | null;
  layout?: () => void;
  onSelect?: (node: any, group: Konva.Group, e: any) => void;
  onDragStart?: () => void;
  onDragEnd?: () => void;
  onStartEdit?: (node: any, textNode: Konva.Text, pointer: { x: number; y: number } | null) => void;
  onDeleteNodes?: (nodes: any[]) => void;
}

export class NodeRenderer {

  private group!: Konva.Group;
  private previewIndex: number | null = null;
  private previewColumnId: string | null = null;

  // ── Click-timing for double-click detection ────
  private _lastClickTime = 0;
  private _clickCount = 0;
  private _clickTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly DOUBLE_CLICK_MS = 300;

  // ── Drag state guard ──────────────────────────
  private _dragStarted = false;

  // ── Debounce timers ───────────────────────────
  private static _persistTimers = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(
    private node: any,
    private layer: Konva.Layer,
    private nodeService: NodeService,
    private selectionService: SelectionService,
    private nodes: any[],
    private callbacks?: NodeRendererCallbacks
  ) { }


  // ─────────────────────────────────────────────
  // Public API
  // ─────────────────────────────────────────────

  render(): Konva.Group {
    const creators: Record<string, () => Konva.Group> = {
      [NodeType.Note]: () => this.createNoteNode(),
      [NodeType.Todo]: () => this.createTodoNode(),
      [NodeType.Column]: () => this.createColumnNode(),
      [NodeType.Document]: () => this.createDocumentNode(),
    };
    this.group = (creators[this.node.type] ?? creators[NodeType.Note])();
    this.layer.add(this.group);
    return this.group;
  }

  /**
   * Patch only changed properties — does NOT destroy/recreate the group.
   */
  patch(updated: Partial<any>): void {
    const group = this.node._group as Konva.Group;
    if (!group) return;

    let dirty = false;

    if (updated['title'] !== undefined && updated['title'] !== this.node.title) {
      this.node.title = updated['title'];
      const titleNode = this.node._titleNode as Konva.Text;
      titleNode?.text(updated['title']);
      dirty = true;
    }

    if (updated['color'] !== undefined && updated['color'] !== this.node.color) {
      this.node.color = updated['color'];
      this.applyColor();
      dirty = true;
    }

    if (updated['content'] !== undefined && updated['content'] !== this.node.content) {
      this.node.content = updated['content'];
      if (this.node.type === NodeType.Todo) {
        this.rebuildTodoItems(group);
        dirty = true;
      }
    }

    if (dirty) this.layer.batchDraw();
  }

  applyColor(): void {
    const group = this.node._group as Konva.Group;
    if (!group) return;

    const handlers: Record<string, () => void> = {
      [NodeType.Note]: () => {
        (group.findOne('.node-bg') as Konva.Rect)?.fill(this.node.color);
      },
      [NodeType.Todo]: () => {
        const bg = group.findOne('.node-bg') as Konva.Rect;
        const checkboxes = group.find('.todo-checkbox') as Konva.Rect[];
        bg?.stroke(this.node.color);
        checkboxes.forEach(cb => {
          cb.stroke(this.node.color);
          if (cb.fill() !== '#ffffff') cb.fill(this.node.color);
        });
      },
      [NodeType.Column]: () => {
        (group.findOne('.column-top-line') as Konva.Rect)?.fill(this.node.color);
      },
      [NodeType.Document]: () => {
        (this.node._titleNode as Konva.Text)?.fill(this.node.color);
      },
    };

    handlers[this.node.type]?.();
    this.layer.batchDraw();
  }

  addHorizontalResize(group: Konva.Group, container: Konva.Rect, content: Konva.Rect, node: any): void {
    let isResizing = false;

    const handle = new Konva.Rect({
      x: container.width() - 4,
      y: container.height() / 2 - 20,
      width: 8, height: 40,
      fill: '#3b82f6', cornerRadius: 4,
      draggable: true,
      name: 'resize-handle-x',
    });
    handle.hide();

    group.on('mouseenter', () => { handle.show(); this.layer.batchDraw(); });
    group.on('mouseleave', () => { if (!isResizing) { handle.hide(); this.layer.batchDraw(); } });

    handle.on('dragstart', () => { isResizing = true; });
    handle.on('dragmove', () => {
      const newWidth = Math.max(200, handle.x());
      container.width(newWidth);
      content.width(newWidth - 16);
      group.findOne<Konva.Rect>('.column-top-line')?.width(newWidth);
      group.findOne<Konva.Text>('.column-title')?.width(newWidth);
      group.findOne<Konva.Text>('.column-count')?.width(newWidth);
      handle.x(newWidth - 4);
      node.width = newWidth;

      this.nodes
        .filter(n => n.parentId === node.id)
        .forEach(child => {
          const g = child._group as Konva.Group;
          if (!g) return;
          const bg = g.findOne('.node-bg') as Konva.Rect;
          if (bg) { bg.width(newWidth - 20); child.width = newWidth - 20; }
          g.find('Text').forEach((t: any) => t.width?.(newWidth - 40));
        });

      this.layer.batchDraw();
    });
    handle.on('dragend', () => {
      isResizing = false;
      handle.x(node.width - 4);
      this.nodeService.updateLayout({
        id: node.id, width: node.width,
        positionX: group.x(), positionY: group.y(),
      }).subscribe();
    });

    group.add(handle);
  }

  addResizeHandle(group: Konva.Group, background: Konva.Rect): void {
    let isResizing = false;

    const handle = new Konva.Circle({
      x: background.width(), y: background.height(),
      radius: 6, fill: '#3b82f6', stroke: '#fff', strokeWidth: 2,
      draggable: true, name: 'resize-handle',
    });
    handle.hide();

    group.on('mouseenter', () => {
      // FIX #3 — only show hover style when NOT selected
      if (!group.getAttr('selected')) {
        background.stroke('#3b82f6');
        background.strokeWidth(2);
        background.strokeEnabled(true);
      }
      handle.show();
      this.layer.batchDraw();
    });

    group.on('mouseleave', () => {
      if (!isResizing) {
        // FIX #3 — restore correct style based on selection, not just clearing
        if (!group.getAttr('selected')) {
          background.strokeEnabled(false);
          background.strokeWidth(0);
        }
        handle.hide();
        this.layer.batchDraw();
      }
    });

    handle.on('dragstart', () => { isResizing = true; });
    handle.on('dragmove', () => {
      const nw = Math.max(120, handle.x());
      const nh = Math.max(60, handle.y());
      background.width(nw);
      background.height(nh);
      handle.position({ x: nw, y: nh });
      this.node.width = nw;
      this.node.height = nh;
      this.layer.batchDraw();
    });
    handle.on('dragend', () => {
      isResizing = false;
      handle.x(this.node.width);
      handle.y(this.node.height);
      this.nodeService.updateLayout({
        id: this.node.id,
        width: this.node.width, height: this.node.height,
        positionX: group.x(), positionY: group.y(),
      }).subscribe();
    });

    group.add(handle);
  }


  // ─────────────────────────────────────────────
  // Node creators
  // ─────────────────────────────────────────────

  private createNoteNode(): Konva.Group {
    const group = this.createBaseGroup(this.node);

    const bg = new Konva.Rect({
      width: this.node.width || 240,
      height: this.node.height || 120,
      fill: this.node.color || '#facc15',
      cornerRadius: 12,
      name: 'node-bg',
      shadowColor: '#000',
      shadowBlur: 10,
      shadowOpacity: 0.12,
      shadowOffset: { x: 0, y: 2 },
    });

    const text = new Konva.Text({
      x: 14, y: 14,
      width: (this.node.width || 240) - 28,
      text: this.node.title || 'New Node',
      fontSize: 15,
      fontFamily: 'Inter, sans-serif',
      fill: '#1f2937',
      wrap: 'word',
    });

    this.node._titleNode = text;
    group.add(bg, text);

    this.applyParentWidth(group, bg, text);
    this.addResizeHandle(group, bg);
    this.attachNodeInteractions(group);
    return group;
  }

  private createTodoNode(): Konva.Group {
    const ITEM_HEIGHT = 44;
    const PADDING = 10;

    const items = this.initTodoItems();
    const width = this.node.width || 320;
    const height = PADDING * 2 + items.length * ITEM_HEIGHT;
    this.node.height = height;

    const group = this.createBaseGroup(this.node);

    const bg = new Konva.Rect({
      width, height,
      fill: '#ffffff',
      stroke: this.node.color || '#e5e7eb',
      strokeWidth: 1,
      cornerRadius: 10,
      shadowColor: '#000', shadowBlur: 10, shadowOpacity: 0.06,
      shadowOffset: { x: 0, y: 2 },
      name: 'node-bg',
    });
    group.add(bg);

    items.forEach((item, index) => {
      const y = PADDING + index * ITEM_HEIGHT;
      this.buildTodoItem(group, item, index, y, width);
    });

    const parent = this.nodes.find(n => n.id === this.node.parentId);
    if (parent) {
      bg.width(parent.width - 20);
      this.node.width = parent.width - 20;
    }

    group.on('click', (e) => {
      const target = e.target;

      if (target.name() === 'todo-checkbox') {
        e.evt.stopPropagation();
        (e as any).cancelBubble = true;
        const index = target.attrs['itemIndex'] as number;
        if (index !== undefined && items[index]) {
          this.toggleTodoItem(items[index], target as unknown as Konva.Rect, group, index);
        }
        return;
      }

      if (target.name() === 'todo-label') {
        e.evt.stopPropagation();
        (e as any).cancelBubble = true;
        const index = target.attrs['itemIndex'] as number;
        if (index !== undefined && items[index]) {
          this.startTodoEditing(items[index], target as unknown as Konva.Text, index, group);
        }
        return;
      }
    });

    this.addResizeHandle(group, bg);
    this.attachNodeInteractions(group);
    return group;
  }

  private createColumnNode(): Konva.Group {
    const group = this.createBaseGroup(this.node);
    const width = this.node.width || 280;
    const height = this.node.height || 200;

    const container = new Konva.Rect({
      width, height,
      fill: '#ffffff', cornerRadius: 14,
      shadowColor: '#000', shadowBlur: 10, shadowOpacity: 0.08,
      shadowOffset: { x: 0, y: 4 },
      name: 'node-bg',
    });
    const topLine = new Konva.Rect({
      width, height: 4,
      fill: this.node.color || '#ef4444',
      cornerRadius: [14, 14, 0, 0],
      name: 'column-top-line',
    });
    const title = new Konva.Text({
      y: 12, width,
      text: this.node.title || 'Column',
      fontSize: 16, fontStyle: 'bold', fill: '#1f2937',
      align: 'center', name: 'column-title',
    });
    const countText = new Konva.Text({
      y: 32, width, fontSize: 13, fill: '#6b7280',
      align: 'center', name: 'column-count',
    });
    const contentArea = new Konva.Rect({
      x: 8, y: 60,
      width: width - 16, height: height - 68,
      fill: '#f3f4f6', cornerRadius: 10,
      name: 'column-content',
    });

    this.node._titleNode = title;
    group.add(container, topLine, title, countText, contentArea);

    this.addHorizontalResize(group, container, contentArea, this.node);
    this.attachNodeInteractions(group);

    Promise.resolve().then(() => {
      this.reflowColumn(this.node);
      this.updateColumnCount(this.node);
    });

    return group;
  }

  private createDocumentNode(): Konva.Group {
    const group = this.createBaseGroup(this.node);
    const colors = this.getNodeColors(this.node);

    const bg = new Konva.Rect({ name: 'node-bg', fill: 'transparent' });
    const icon = new Konva.Text({ text: '📄', name: 'doc-icon' });
    const title = new Konva.Text({
      text: this.node.title || 'Document',
      name: 'doc-title',
      fill: colors.primary,
    });

    this.node._titleNode = title;
    group.add(bg, icon, title);

    this.updateDocumentMode(group);
    this.attachNodeInteractions(group);

    // FIX #3 — use our custom double-click detector instead of Konva's dblclick
    // (Konva's dblclick can conflict with single-click selection logic)
    group.on('dblclick', () => this.callbacks?.onOpenDocument?.(this.node));

    return group;
  }


  // ─────────────────────────────────────────────
  // Todo helpers
  // ─────────────────────────────────────────────

  private initTodoItems(): TodoItem[] {
    if (!this.node.todoItems) {
      try {
        this.node.todoItems = this.node.content ? JSON.parse(this.node.content) : [];
      } catch {
        this.node.todoItems = [];
      }
    }
    if (this.node.todoItems.length === 0) {
      this.node.todoItems.push({ id: crypto.randomUUID(), text: '', isCompleted: false });
    }
    return this.node.todoItems as TodoItem[];
  }

  private rebuildTodoItems(group: Konva.Group): void {
    const ITEM_HEIGHT = 44;
    const PADDING = 10;

    const toRemove = group.find('.todo-checkbox, .todo-label, Line');
    toRemove.forEach(n => n.destroy());

    const items = this.initTodoItems();
    const width = this.node.width || 320;
    const height = PADDING * 2 + items.length * ITEM_HEIGHT;
    this.node.height = height;

    const bg = group.findOne('.node-bg') as Konva.Rect;
    bg?.height(height);

    items.forEach((item, index) => {
      const y = PADDING + index * ITEM_HEIGHT;
      this.buildTodoItem(group, item, index, y, width);
    });
  }

  private buildTodoItem(
    group: Konva.Group,
    item: TodoItem,
    index: number,
    y: number,
    width: number,
  ): void {
    if (index > 0) {
      group.add(new Konva.Line({
        points: [16, y, width - 16, y],
        stroke: '#f1f5f9', strokeWidth: 1,
        listening: false,
      }));
    }

    const accentColor = this.node.color || '#6366f1';

    const checkbox = new Konva.Rect({
      name: 'todo-checkbox',
      x: 16, y: y + 13,
      width: 18, height: 18,
      cornerRadius: 5, strokeWidth: 1.5,
      stroke: item.isCompleted ? accentColor : '#cbd5e1',
      fill: item.isCompleted ? accentColor : '#ffffff',
      itemIndex: index,
    });

    const label = new Konva.Text({
      name: 'todo-label',
      x: 48, y: y + 11,
      width: width - 64,
      text: item.text || 'Add a task...',
      fontSize: 15,
      fontFamily: 'Inter',
      fill: item.text ? (item.isCompleted ? '#94a3b8' : '#111827') : '#cbd5e1',
      itemIndex: index,
    });

    group.add(checkbox, label);
  }

  private toggleTodoItem(
    item: TodoItem,
    checkbox: Konva.Rect,
    group: Konva.Group,
    index: number,
  ): void {
    item.isCompleted = !item.isCompleted;

    const accentColor = this.node.color || '#6366f1';
    checkbox.fill(item.isCompleted ? accentColor : '#ffffff');
    checkbox.stroke(item.isCompleted ? accentColor : '#cbd5e1');

    const label = group.find<Konva.Text>('.todo-label')
      .find(l => l.getAttr('itemIndex') === index);
    label?.fill(item.isCompleted ? '#94a3b8' : '#111827');

    this.persistTodoItemsDebounced();
    this.layer.batchDraw();
  }

  private startTodoEditing(
    item: TodoItem,
    textNode: Konva.Text,
    index: number,
    group: Konva.Group,
  ): void {
    const stage = group.getStage();
    if (!stage) return;

    const textarea = document.createElement('textarea');
    textarea.value = item.text;

    const textPos = textNode.getAbsolutePosition();
    const stageBox = stage.container().getBoundingClientRect();
    const scale = stage.scaleX();

    Object.assign(textarea.style, {
      position: 'absolute',
      left: `${stageBox.left + stage.x() + textPos.x * scale}px`,
      top: `${stageBox.top + stage.y() + textPos.y * scale}px`,
      width: `${textNode.width() * scale}px`,
      height: '24px',
      background: 'transparent',
      border: 'none',
      outline: 'none',
      resize: 'none',
      color: '#000000',
      fontSize: `${textNode.fontSize() * scale}px`,
      fontFamily: 'Inter',
      lineHeight: '1.4',
      padding: '0',
      margin: '0',
      overflow: 'hidden',
      zIndex: '9999',
    });

    document.body.appendChild(textarea);
    textarea.focus();

    let destroyed = false;
    const cleanup = () => {
      if (destroyed) return;
      destroyed = true;
      textarea.remove();
    };

    textarea.addEventListener('input', () => {
      item.text = textarea.value;
      textNode.text(item.text);
      this.persistTodoItemsDebounced();
      this.layer.batchDraw();
    });

    textarea.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();

      const newItem: TodoItem = { id: crypto.randomUUID(), text: '', isCompleted: false };
      this.node.todoItems.splice(index + 1, 0, newItem);
      this.persistTodoItemsDebounced();
      cleanup();

      this.rebuildTodoItems(group);
      this.node._group = group;

      if (this.node.parentId) {
        const parent = this.nodes.find(n => n.id === this.node.parentId);
        if (parent) this.reflowColumn(parent);
      }

      this.layer.batchDraw();

      requestAnimationFrame(() => {
        const labels = group.find<Konva.Text>('.todo-label');
        const nextLabel = labels.find(l => l.getAttr('itemIndex') === index + 1);
        if (nextLabel) this.startTodoEditing(newItem, nextLabel, index + 1, group);
      });
    });

    textarea.addEventListener('blur', () => {
      item.text = textarea.value;
      textNode.text(item.text);
      cleanup();
      this.layer.batchDraw();
    });
  }

  private persistTodoItemsDebounced(): void {
    const key = this.node.id;
    const existing = NodeRenderer._persistTimers.get(key);
    if (existing) clearTimeout(existing);

    const timer = setTimeout(() => {
      this.node.content = JSON.stringify(this.node.todoItems);
      this.nodeService.updateContent({ id: this.node.id, content: this.node.content }).subscribe();
      NodeRenderer._persistTimers.delete(key);
    }, 400);

    NodeRenderer._persistTimers.set(key, timer);
  }


  // ─────────────────────────────────────────────
  // Column helpers
  // ─────────────────────────────────────────────

  private reflowColumn(columnNode: any): void {
    const colGroup = columnNode._group as Konva.Group;
    if (!colGroup) return;

    const children = this.nodes
      .filter(n => n.parentId === columnNode.id)
      .sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0));

    let y = 60;
    children.forEach(child => {
      const g = child._group as Konva.Group;
      if (!g) return;
      this.syncNodeWidthToColumn(child);
      g.moveToTop();
      g.position({ x: colGroup.x() + 10, y: colGroup.y() + y });
      y += (child.height || 80) + 10;
    });

    const newHeight = Math.max(120, y + 10);
    (colGroup.findOne('.node-bg') as Konva.Rect)?.height(newHeight);
    (colGroup.findOne('.column-content') as Konva.Rect)?.height(newHeight - 60);
    columnNode.height = newHeight;

    this.updateColumnCount(columnNode);
    this.layer.batchDraw();
  }

  private updateColumnCount(columnNode: any): void {
    const colGroup = columnNode._group as Konva.Group;
    if (!colGroup) return;
    const countText = colGroup.findOne('.column-count') as Konva.Text;
    if (!countText) return;

    const children = this.nodes.filter(n => n.parentId === columnNode.id);
    const cardCount = children.filter(n => n.type === NodeType.Note || n.type === NodeType.Todo).length;
    const docCount = children.filter(n => n.type === NodeType.Document).length;

    const parts: string[] = [];
    if (cardCount > 0) parts.push(`${cardCount} cards`);
    if (docCount > 0) parts.push(`${docCount} documents`);

    if (parts.length === 0) {
      countText.hide();
    } else {
      countText.show();
      countText.text(parts.join(', '));
    }

    this.layer.batchDraw();
  }

  private syncNodeWidthToColumn(node: any): void {
    if (!node.parentId) return;
    const parent = this.nodes.find(n => n.id === node.parentId);
    if (!parent) return;
    const g = node._group as Konva.Group;
    if (!g) return;

    const newWidth = parent.width - 20;
    (g.findOne('.node-bg') as Konva.Rect)?.width(newWidth);
    g.find('Text').forEach((t: any) => (t as Konva.Text).width?.(newWidth - 20));
    node.width = newWidth;
  }


  // ─────────────────────────────────────────────
  // Document helpers
  // ─────────────────────────────────────────────

  private updateDocumentMode(group: Konva.Group, previewParentId?: string | null): void {
    const effectiveParentId = previewParentId !== undefined ? previewParentId : this.node.parentId;
    if (this.node._lastPreviewParentId === effectiveParentId) return;
    this.node._lastPreviewParentId = effectiveParentId;

    const bg = group.findOne<Konva.Rect>('.node-bg');
    const icon = group.findOne<Konva.Text>('.doc-icon');
    const title = group.findOne<Konva.Text>('.doc-title');
    if (!bg || !icon || !title) return;

    if (effectiveParentId) {
      const parent = this.nodes.find(n => n.id === effectiveParentId);
      const width = parent ? parent.width - 20 : 180;
      bg.setAttrs({
        width, height: 80, fill: '#f1f1f1', cornerRadius: 10,
        shadowColor: '#000', shadowBlur: 6, shadowOpacity: 0.08, shadowOffset: { x: 0, y: 2 }
      });
      icon.setAttrs({ fontSize: 50, position: { x: 14, y: 18 } });
      title.setAttrs({ fontSize: 15, position: { x: 80, y: 35 }, width: width - 70, align: 'left' });
      this.node.height = 75;
    } else {
      bg.setAttrs({ width: 110, height: 110, fill: 'transparent', shadowBlur: 0 });
      icon.setAttrs({ fontSize: 70, position: { x: 5, y: 0 } });
      title.setAttrs({ fontSize: 14, position: { x: 0, y: 78 }, width: 110, align: 'center' });
      this.node.height = 110;
    }

    this.layer.batchDraw();
  }


  // ─────────────────────────────────────────────
  // Column drop / reorder
  // ─────────────────────────────────────────────

  private handleColumnDrop(group: Konva.Group): void {
    const column = this.callbacks?.findColumn?.(group);
    const oldParentId = this.node.parentId;

    if (column && this.node.type !== NodeType.Column) {
      const colNode = this.nodes.find(n => n._group === column);
      if (!colNode) return;

      const siblings = this.nodes
        .filter(n => n.parentId === colNode.id && n.id !== this.node.id)
        .sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0));

      const newIndex = Math.max(0, Math.min(this.previewIndex ?? siblings.length, siblings.length));

      const reordered = [...siblings];
      const existing = reordered.findIndex(n => n.id === this.node.id);
      if (existing !== -1) reordered.splice(existing, 1);
      reordered.splice(newIndex, 0, this.node);
      reordered.forEach((n, i) => { n.orderIndex = i; });

      this.node.parentId = colNode.id;
      this.node.orderIndex = newIndex;
      this.node.positionX = group.x() - column.x();
      this.node.positionY = group.y() - column.y();

      this.syncNodeWidthToColumn(this.node);
      this.reflowColumn(colNode);
      this.nodeService.moveNode({
        nodeId: this.node.id, newParentId: colNode.id, newOrderIndex: newIndex,
        positionX: this.node.positionX, positionY: this.node.positionY,
      }).subscribe();

    } else if (!column && this.node.parentId) {
      this.node.parentId = null;
      this.node.orderIndex = 0;
      this.node.positionX = group.x();
      this.node.positionY = group.y();
      this.nodeService.moveNode({
        nodeId: this.node.id, newParentId: null, newOrderIndex: 0,
        positionX: this.node.positionX, positionY: this.node.positionY,
      }).subscribe();
    }

    if (oldParentId) {
      const oldCol = this.nodes.find(n => n.id === oldParentId);
      if (oldCol) this.reflowColumn(oldCol);
    }
    if (this.node.parentId) {
      const newCol = this.nodes.find(n => n.id === this.node.parentId);
      if (newCol) this.reflowColumn(newCol);
    }
    if (this.node.type === NodeType.Document) {
      this.updateDocumentMode(this.node._group);
    }
    requestAnimationFrame(() => {
      this.callbacks?.layout?.();
    });
  }


  // ─────────────────────────────────────────────
  // Events / interactions
  // ─────────────────────────────────────────────

  private attachNodeInteractions(group: Konva.Group): void {

    // ── Click / edit ──────────────────────────────
    group.on('click', (e) => {
      if ((e as any).cancelBubble) return;

      // FIX #3 — proper double-click detection using timing
      const now = Date.now();
      const elapsed = now - this._lastClickTime;
      this._lastClickTime = now;

      if (elapsed < this.DOUBLE_CLICK_MS) {
        // Double-click: open edit mode
        this._clickCount = 0;
        if (this._clickTimer) { clearTimeout(this._clickTimer); this._clickTimer = null; }

        const textNode = this.node._titleNode as Konva.Text;
        if (!textNode) return;
        const pointer = group.getStage()?.getPointerPosition() ?? null;
        this.callbacks?.onStartEdit?.(this.node, textNode, pointer);
        e.cancelBubble = true;
        return;
      }

      // Single-click: select
      this.callbacks?.onSelect?.(this.node, group, e);
    });

    // ── Hover shadow ──────────────────────────────
    group.on('mouseenter', () => {
      if (this.node.parentId) return;
      // FIX #3 — don't overwrite selection shadow
      if (group.getAttr('selected')) return;

      const bg = group.findOne<Konva.Rect>('.node-bg');
      if (!bg) return;
      bg.shadowBlur(30);
      bg.shadowOpacity(0.25);
      this.layer.batchDraw();
    });

    group.on('mouseleave', () => {
      if (this.node.parentId) return;
      // FIX #3 — don't clear selection shadow on mouseleave
      if (group.getAttr('selected')) return;

      const bg = group.findOne<Konva.Rect>('.node-bg');
      if (!bg) return;
      bg.shadowBlur(10);
      bg.shadowOpacity(0.12);
      this.layer.batchDraw();
    });

    // ── Drag start ────────────────────────────────
    group.on('dragstart', () => {
      this._dragStarted = true;

      this.nodes.forEach(n => n._group?.setAttr('isPrimaryDrag', false));
      group.setAttr('isPrimaryDrag', true);

      const selected = this.nodes.filter(n => n._group?.getAttr('selected'));
      selected.forEach(n => {
        n._lastPreviewParentId = null;
        n._group?.moveToTop();
        if (n.type === NodeType.Column) {
          this.nodes.filter(c => c.parentId === n.id).forEach(child => child._group?.moveToTop());
        }
      });

      group.moveToTop();
      if (this.node.type === NodeType.Column) {
        this.nodes.filter(c => c.parentId === this.node.id).forEach(child => child._group?.moveToTop());
      }

      (group as any)._lastX = group.x();
      (group as any)._lastY = group.y();

      this.callbacks?.onDragStart?.();
      (window as any).showTrash?.();
    });

    // ── Drag move ─────────────────────────────────
    group.on('dragmove', () => {

      if (!group.getAttr('isPrimaryDrag')) return;

      const dx = group.x() - (group as any)._lastX;
      const dy = group.y() - (group as any)._lastY;

      (group as any)._lastX = group.x();
      (group as any)._lastY = group.y();

      const selected = this.nodes.filter(n =>
        n._group?.getAttr('selected')
      );

      // sadece selected top-level node move et
      selected.forEach(n => {

        if (n._group === group) return;

        // child ise skip
        if (n.parentId) return;

        const g = n._group as Konva.Group;
        if (!g) return;

        g.x(g.x() + dx);
        g.y(g.y() + dy);
      });

      // column taşıyorsak childları 1 kez taşı
      if (this.node.type === NodeType.Column) {

        this.nodes
          .filter(c => c.parentId === this.node.id)
          .forEach(child => {

            const g = child._group as Konva.Group;
            if (!g) return;

            g.x(g.x() + dx);
            g.y(g.y() + dy);
          });
      }

      const trashZone = (window as any).__trashZone;

      if (trashZone) {

        const r = group.getClientRect();

        const hit =
          r.x < trashZone.x + trashZone.w &&
          r.x + r.width > trashZone.x &&
          r.y < trashZone.y + trashZone.h &&
          r.y + r.height > trashZone.y;

        (window as any).__isOverTrash = hit;
        (window as any).setTrashHover?.(hit);
      }

      const pointer = this.callbacks?.getPointer?.();
      if (!pointer) return;

      const column = this.callbacks?.findColumn?.(group);

      if (!column) {
        this.previewIndex = null;
        this.previewColumnId = null;
        this.callbacks?.showInsertLine?.(0, 0, 0);
        return;
      }

      const colNode = this.nodes.find(n => n._group === column);
      if (!colNode) return;

      const children = this.nodes
        .filter(n => n.parentId === colNode.id && n.id !== this.node.id)
        .sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0));

      let insertIndex = children.length;

      for (let i = 0; i < children.length; i++) {

        const g = children[i]._group as Konva.Group;
        if (!g) continue;

        if (pointer.y < g.y() + ((children[i].height || 60) / 2)) {
          insertIndex = i;
          break;
        }
      }

      this.previewIndex = insertIndex;
      this.previewColumnId = colNode.id;

      let lineY = column.y() + 60;

      if (children.length > 0) {

        if (insertIndex === children.length) {

          const last = children[children.length - 1];

          if (last._group) {
            lineY = last._group.y() + (last.height || 60) + 5;
          }

        } else if (children[insertIndex]._group) {

          lineY = children[insertIndex]._group.y() - 5;
        }
      }

      this.callbacks?.showInsertLine?.(
        lineY,
        colNode.width - 20,
        column.x() + 10,
      );

      this.layer.batchDraw();
    });

    // ── Drag end ──────────────────────────────────
    group.on('dragend', () => {
      // FIX #2 — guard against phantom dragend if mouse was released outside
      if (!this._dragStarted) return;
      this._dragStarted = false;

      this.callbacks?.onDragEnd?.();
      (window as any).setTrashHover?.(false);
      (window as any).hideTrash?.();

      // FIX #2 — ensure the group is no longer in "dragging" state
      // by snapping position to integer coords (avoids sub-pixel float drift)
      group.x(Math.round(group.x()));
      group.y(Math.round(group.y()));

      if ((window as any).__isOverTrash) {
        (window as any).__isOverTrash = false;
        const selected = this.nodes.filter(n => n._group?.getAttr('selected'));
        const toDelete = selected.length > 0 ? selected : [this.node];
        this.callbacks?.onDeleteNodes?.(toDelete);
        this.callbacks?.showInsertLine?.(0, 0, 0);
        this.previewIndex = null;
        this.previewColumnId = null;
        return;
      }

      const selected = this.nodes.filter(n => n._group?.getAttr('selected'));

      selected.forEach(n => {
        const g = n._group as Konva.Group;
        if (!g) return;
        n.positionX = g.x();
        n.positionY = g.y();
        this.nodeService.updateLayout({ id: n.id, positionX: n.positionX, positionY: n.positionY }).subscribe();
      });

      if (!group.getAttr('selected')) {
        this.node.positionX = group.x();
        this.node.positionY = group.y();
        this.nodeService.updateLayout({
          id: this.node.id,
          positionX: this.node.positionX,
          positionY: this.node.positionY,
        }).subscribe();
      }

      const persistColumnChildren = (col: any) => {
        this.nodes.filter(c => c.parentId === col.id).forEach(child => {
          const g = child._group as Konva.Group;
          if (!g) return;
          child.positionX = g.x();
          child.positionY = g.y();
          this.nodeService.updateLayout({ id: child.id, positionX: child.positionX, positionY: child.positionY }).subscribe();
        });
        this.reflowColumn(col);
      };

      if (this.node.type === NodeType.Column) persistColumnChildren(this.node);
      selected.filter(n => n.type === NodeType.Column).forEach(persistColumnChildren);

      this.handleColumnDrop(group);
      this.callbacks?.showInsertLine?.(0, 0, 0);
      this.previewIndex = null;
      this.previewColumnId = null;
    });
  }


  // ─────────────────────────────────────────────
  // Utility
  // ─────────────────────────────────────────────

  private applyParentWidth(group: Konva.Group, bg: Konva.Rect, text: Konva.Text): void {
    if (!this.node.parentId) return;
    const parent = this.nodes.find(n => n.id === this.node.parentId);
    if (!parent) return;
    const newWidth = parent.width - 20;
    bg.width(newWidth);
    text.width(newWidth - 28);
    this.node.width = newWidth;
  }

  private createBaseGroup(node: any): Konva.Group {
    const group = new Konva.Group({
      x: node.positionX,
      y: node.positionY,
      draggable: true,
      id: node.id,
    });
    group.setAttr('selected', false);
    group.setAttr('isPrimaryDrag', false);
    return group;
  }

  private getNodeColors(node: any) {
    return { primary: node.color || '#3b82f6' };
  }
}