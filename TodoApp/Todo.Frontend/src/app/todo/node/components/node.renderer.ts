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
  setCursor?: (cursor: string) => void;
  isSelected?: (nodeId: string) => boolean;
}

export class NodeRenderer {

  private group!: Konva.Group;
  private previewIndex: number | null = null;
  private previewColumnId: string | null = null;

  private _dragStarted = false;
  private _lastDragX = 0;
  private _lastDragY = 0;
  private _dragRaf: number | null = null;

  // Column child co-drag
  private _childGhosts: Map<string, { group: Konva.Group; offsetX: number; offsetY: number }> = new Map();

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

  patch(updated: Partial<any>): void {
    const group = this.node._group as Konva.Group;
    if (!group) return;
    let dirty = false;

    if (updated['title'] !== undefined && updated['title'] !== this.node.title) {
      this.node.title = updated['title'];
      (this.node._titleNode as Konva.Text)?.text(updated['title']);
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
      x: container.width() - 4, y: container.height() / 2 - 20,
      width: 8, height: 40, fill: '#3b82f6', cornerRadius: 4,
      draggable: true, name: 'resize-handle-x',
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
      this.nodes.filter(n => n.parentId === node.id).forEach(child => {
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
      if (!group.getAttr('selected')) {
        background.stroke('#3b82f6'); background.strokeWidth(2); background.strokeEnabled(true);
      }
      handle.show(); this.layer.batchDraw();
    });
    group.on('mouseleave', () => {
      if (!isResizing) {
        if (!group.getAttr('selected')) { background.strokeEnabled(false); background.strokeWidth(0); }
        handle.hide(); this.layer.batchDraw();
      }
    });

    handle.on('dragstart', () => { isResizing = true; });
    handle.on('dragmove', () => {
      const nw = Math.max(120, handle.x());
      const nh = Math.max(60, handle.y());
      background.width(nw); background.height(nh);
      handle.position({ x: nw, y: nh });
      this.node.width = nw; this.node.height = nh;
      this.layer.batchDraw();
    });
    handle.on('dragend', () => {
      isResizing = false;
      handle.x(this.node.width); handle.y(this.node.height);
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
    const w = this.node.width || 240;
    const h = this.node.height || 120;

    const bg = new Konva.Rect({
      width: w, height: h,
      fill: this.node.color || '#facc15', cornerRadius: 12, name: 'node-bg',
      shadowColor: '#000', shadowBlur: 10, shadowOpacity: 0.12, shadowOffset: { x: 0, y: 2 },
    });
    const text = new Konva.Text({
      x: 14, y: 14, width: w - 28,
      text: this.node.title || 'New Node',
      fontSize: 15, fontFamily: 'Inter, sans-serif', fill: '#1f2937', wrap: 'word',
    });
    this.node._titleNode = text;
    group.add(bg, text);
    this.applyParentWidth(group, bg, text);
    this.addResizeHandle(group, bg);
    this.attachNodeInteractions(group);
    return group;
  }

  // ── Todo node ────────────────────────────────
  // Click model:
  //   Checkbox → toggle, no bubble
  //   Label    → 1st click: select; 2nd click: inline edit at click position
  //   BG       → 1st click: select; 2nd click: inline edit first label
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
      stroke: this.node.color || '#e5e7eb', strokeWidth: 1,
      cornerRadius: 12,
      shadowColor: '#000', shadowBlur: 10, shadowOpacity: 0.08, shadowOffset: { x: 0, y: 2 },
      name: 'node-bg',
    });
    group.add(bg);

    items.forEach((item, index) => {
      const y = PADDING + index * ITEM_HEIGHT;

      if (index > 0) {
        group.add(new Konva.Line({
          points: [16, y, width - 16, y],
          stroke: '#f1f5f9', strokeWidth: 1, listening: false,
        }));
      }

      const accentColor = this.node.color || '#6366f1';

      const checkbox = new Konva.Rect({
        name: 'todo-checkbox',
        x: 16, y: y + 13, width: 18, height: 18,
        cornerRadius: 5, strokeWidth: 1.5,
        stroke: item.isCompleted ? accentColor : '#cbd5e1',
        fill: item.isCompleted ? accentColor : '#ffffff',
        itemIndex: index,
      });

      const label = new Konva.Text({
        name: 'todo-label',
        x: 48, y: y + 11, width: width - 64,
        text: item.text || 'Add a task...',
        fontSize: 15, fontFamily: 'Inter',
        fill: item.text
          ? (item.isCompleted ? '#94a3b8' : '#111827')
          : '#cbd5e1',
        itemIndex: index,
      });

      // Checkbox: toggle only, no bubble
      checkbox.on('click', (e) => {
        e.cancelBubble = true;
        this.toggleTodoItem(item, checkbox, group, index);
      });

      // Label click: select or edit
      label.on('click', (e) => {
        e.cancelBubble = true;

        const alreadySelected = this.callbacks?.isSelected?.(this.node.id);
        if (!alreadySelected) {
          this.callbacks?.onSelect?.(this.node, group, e);
        } else {
          // Pass the raw pointer so edit can place cursor at click position
          const stage = group.getStage();
          const pointer = stage?.getPointerPosition() ?? null;
          this.startTodoEditing(item, label, index, group, pointer);
        }
      });

      group.add(checkbox, label);
    });

    // Adjust width to parent column
    const parent = this.nodes.find(n => n.id === this.node.parentId);
    if (parent) {
      const pw = parent.width - 20;
      bg.width(pw);
      this.node.width = pw;
    }

    this.addResizeHandle(group, bg);
    this.attachNodeInteractions(group);
    return group;
  }

  private createColumnNode(): Konva.Group {
    const group = this.createBaseGroup(this.node);
    const width = this.node.width || 280;
    const height = this.node.height || 200;

    const container = new Konva.Rect({
      width, height, fill: '#ffffff', cornerRadius: 14,
      shadowColor: '#000', shadowBlur: 10, shadowOpacity: 0.08, shadowOffset: { x: 0, y: 4 },
      name: 'node-bg',
    });
    const topLine = new Konva.Rect({
      width, height: 4,
      fill: this.node.color || '#ef4444',
      cornerRadius: [14, 14, 0, 0], name: 'column-top-line',
    });
    const title = new Konva.Text({
      y: 12, width,
      text: this.node.title || 'Column',
      fontSize: 16, fontStyle: 'bold', fill: '#1f2937', align: 'center', name: 'column-title',
    });
    const countText = new Konva.Text({
      y: 32, width, fontSize: 13, fill: '#6b7280', align: 'center', name: 'column-count',
    });
    const contentArea = new Konva.Rect({
      x: 8, y: 60, width: width - 16, height: height - 68,
      fill: '#f3f4f6', cornerRadius: 10, name: 'column-content',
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

  // Document: 1st click → select, 2nd click → open
  private createDocumentNode(): Konva.Group {
    const group = this.createBaseGroup(this.node);
    const colors = this.getNodeColors(this.node);

    const bg = new Konva.Rect({ name: 'node-bg', fill: 'transparent' });
    const icon = new Konva.Text({ text: '📄', name: 'doc-icon' });
    const title = new Konva.Text({
      text: this.node.title || 'Document',
      name: 'doc-title', fill: colors.primary,
    });

    this.node._titleNode = title;
    group.add(bg, icon, title);
    this.updateDocumentMode(group);
    this.attachNodeInteractions(group);
    return group;
  }


  // ─────────────────────────────────────────────
  // Todo helpers
  // ─────────────────────────────────────────────

  private initTodoItems(): TodoItem[] {
    if (!this.node.todoItems) {
      try { this.node.todoItems = this.node.content ? JSON.parse(this.node.content) : []; }
      catch { this.node.todoItems = []; }
    }
    if (this.node.todoItems.length === 0) {
      this.node.todoItems.push({ id: crypto.randomUUID(), text: '', isCompleted: false });
    }
    return this.node.todoItems as TodoItem[];
  }

  private rebuildTodoItems(group: Konva.Group): void {
    const ITEM_HEIGHT = 44;
    const PADDING = 10;
    group.find('.todo-checkbox, .todo-label, Line').forEach(n => n.destroy());
    const items = this.initTodoItems();
    const width = this.node.width || 320;
    const height = PADDING * 2 + items.length * ITEM_HEIGHT;
    this.node.height = height;
    (group.findOne('.node-bg') as Konva.Rect)?.height(height);
    items.forEach((item, index) =>
      this.buildTodoItem(group, item, index, PADDING + index * ITEM_HEIGHT, width)
    );
  }

  private buildTodoItem(
    group: Konva.Group,
    item: TodoItem,
    index: number,
    y: number,
    width: number
  ): void {
    if (index > 0) {
      group.add(new Konva.Line({
        points: [16, y, width - 16, y],
        stroke: '#f1f5f9', strokeWidth: 1, listening: false,
      }));
    }

    const accentColor = this.node.color || '#6366f1';

    const checkbox = new Konva.Rect({
      name: 'todo-checkbox',
      x: 16, y: y + 13, width: 18, height: 18,
      cornerRadius: 5, strokeWidth: 1.5,
      stroke: item.isCompleted ? accentColor : '#cbd5e1',
      fill: item.isCompleted ? accentColor : '#ffffff',
      itemIndex: index,
    });

    const label = new Konva.Text({
      name: 'todo-label',
      x: 48, y: y + 11, width: width - 64,
      text: item.text || 'Add a task...',
      fontSize: 15, fontFamily: 'Inter',
      fill: item.text ? (item.isCompleted ? '#94a3b8' : '#111827') : '#cbd5e1',
      itemIndex: index,
    });

    checkbox.on('click', (e) => {
      e.cancelBubble = true;
      this.toggleTodoItem(item, checkbox, group, index);
    });

    label.on('click', (e) => {
      e.cancelBubble = true;
      const alreadySelected = this.callbacks?.isSelected?.(this.node.id);
      if (!alreadySelected) {
        this.callbacks?.onSelect?.(this.node, group, e);
      } else {
        const stage = group.getStage();
        const pointer = stage?.getPointerPosition() ?? null;
        this.startTodoEditing(item, label, index, group, pointer);
      }
    });

    group.add(checkbox, label);
  }

  private toggleTodoItem(
    item: TodoItem,
    checkbox: Konva.Rect,
    group: Konva.Group,
    index: number
  ): void {
    item.isCompleted = !item.isCompleted;
    const accentColor = this.node.color || '#6366f1';
    checkbox.fill(item.isCompleted ? accentColor : '#ffffff');
    checkbox.stroke(item.isCompleted ? accentColor : '#cbd5e1');
    group.find<Konva.Text>('.todo-label')
      .find(l => l.getAttr('itemIndex') === index)
      ?.fill(item.isCompleted ? '#94a3b8' : '#111827');
    this.persistTodoItemsDebounced();
    this.layer.batchDraw();
  }

  // ─────────────────────────────────────────────
  // Todo inline edit — cursor placed at click point
  // ─────────────────────────────────────────────

  private startTodoEditing(
    item: TodoItem,
    textNode: Konva.Text,
    index: number,
    group: Konva.Group,
    // raw stage pointer (screen px); null → place cursor at end
    stagePointer: { x: number; y: number } | null
  ): void {
    const stage = group.getStage();
    if (!stage) return;

    // ── 1. Compute the character index at the click point ──────────────
    let charIndex = item.text.length; // default: end of text

    if (stagePointer) {
      // Convert screen pointer → local coords inside the Konva.Text node
      const transform = textNode.getAbsoluteTransform().copy();
      transform.invert();
      const local = transform.point(stagePointer);
      charIndex = this.getCharIndexInText(textNode, local, item.text);
    }

    // ── 2. Build the textarea ──────────────────────────────────────────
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
      minHeight: `${textNode.fontSize() * 1.4 * scale}px`,
      height: 'auto',
      background: 'transparent',
      border: 'none',
      outline: 'none',
      resize: 'none',
      color: '#111827',
      fontSize: `${textNode.fontSize() * scale}px`,
      fontFamily: 'Inter, sans-serif',
      lineHeight: '1.4',
      padding: '0',
      margin: '0',
      overflow: 'hidden',
      zIndex: '9999',
      whiteSpace: 'pre-wrap',
      wordBreak: 'break-word',
    });

    document.body.appendChild(textarea);
    textarea.focus();

    // ── 3. Place cursor at the computed character index ────────────────
    textarea.setSelectionRange(charIndex, charIndex);

    // ── 4. Wire up events ──────────────────────────────────────────────
    let destroyed = false;
    const cleanup = () => {
      if (destroyed) return;
      destroyed = true;
      textarea.remove();
    };

    textarea.addEventListener('input', () => {
      item.text = textarea.value;
      textNode.text(item.text || 'Add a task...');
      this.persistTodoItemsDebounced();
      this.layer.batchDraw();
    });

    textarea.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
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
          const nextLabel = group.find<Konva.Text>('.todo-label')
            .find(l => l.getAttr('itemIndex') === index + 1);
          if (nextLabel) this.startTodoEditing(newItem, nextLabel, index + 1, group, null);
        });
        return;
      }
      if (e.key === 'Escape') {
        cleanup();
        this.layer.batchDraw();
      }
    });

    textarea.addEventListener('blur', () => {
      item.text = textarea.value;
      textNode.text(item.text || 'Add a task...');
      cleanup();
      this.layer.batchDraw();
    });
  }

  // ─────────────────────────────────────────────
  // Character-index helper for Konva.Text
  // (same algorithm used by the board's inline edit)
  // ─────────────────────────────────────────────

  private getCharIndexInText(
    textNode: Konva.Text,
    localPos: { x: number; y: number },
    text: string
  ): number {
    const fontSize = textNode.fontSize();
    const lineHeight = fontSize * (textNode.lineHeight?.() ?? 1.2);
    const maxWidth = textNode.width();
    const fontFamily = textNode.fontFamily?.() ?? 'Inter';

    // Build a temporary canvas for measuring
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d')!;
    ctx.font = `${fontSize}px ${fontFamily}`;

    // Word-wrap the text into lines (simple greedy wrap)
    const words = text.split('');
    const lines: { text: string; startIndex: number }[] = [];
    let currentLine = '';
    let lineStart = 0;

    for (let i = 0; i < words.length; i++) {
      const ch = words[i];
      if (ch === '\n') {
        lines.push({ text: currentLine, startIndex: lineStart });
        lineStart = i + 1;
        currentLine = '';
        continue;
      }
      const test = currentLine + ch;
      if (ctx.measureText(test).width > maxWidth && currentLine.length > 0) {
        lines.push({ text: currentLine, startIndex: lineStart });
        lineStart = i;
        currentLine = ch;
      } else {
        currentLine = test;
      }
    }
    lines.push({ text: currentLine, startIndex: lineStart });

    // Find which line was clicked
    const lineIndex = Math.min(
      Math.max(0, Math.floor(localPos.y / lineHeight)),
      lines.length - 1
    );
    const line = lines[lineIndex];

    // Binary-search the character within that line
    let lo = 0, hi = line.text.length;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      const measured = ctx.measureText(line.text.slice(0, mid)).width;
      if (measured < localPos.x) lo = mid + 1;
      else hi = mid;
    }

    // Snap to nearest boundary (left or right of the char)
    const wLeft = lo > 0
      ? ctx.measureText(line.text.slice(0, lo - 1)).width
      : 0;
    const wRight = ctx.measureText(line.text.slice(0, lo)).width;
    const snapped = (Math.abs(localPos.x - wLeft) < Math.abs(localPos.x - wRight))
      ? Math.max(0, lo - 1)
      : lo;

    return line.startIndex + snapped;
  }

  private persistTodoItemsDebounced(): void {
    const key = this.node.id;
    const existing = NodeRenderer._persistTimers.get(key);
    if (existing) clearTimeout(existing);
    NodeRenderer._persistTimers.set(key, setTimeout(() => {
      this.node.content = JSON.stringify(this.node.todoItems);
      this.nodeService.updateContent({ id: this.node.id, content: this.node.content }).subscribe();
      NodeRenderer._persistTimers.delete(key);
    }, 400));
  }


  // ─────────────────────────────────────────────
  // Column helpers
  // ─────────────────────────────────────────────

  private reflowColumn(columnNode: any, animate = false): void {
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

      const targetX = colGroup.x() + 10;
      const targetY = colGroup.y() + y;

      if (animate) {
        new Konva.Tween({
          node: g, duration: 0.22,
          easing: Konva.Easings.EaseInOut,
          x: targetX, y: targetY,
        }).play();
      } else {
        g.position({ x: targetX, y: targetY });
      }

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

    if (parts.length === 0) countText.hide();
    else { countText.show(); countText.text(parts.join(', ')); }
    this.layer.batchDraw();
  }

  private syncNodeWidthToColumn(node: any): void {
    if (!node.parentId) return;
    const parent = this.nodes.find(n => n.id === node.parentId);
    if (!parent) return;
    const g = node._group as Konva.Group;
    if (!g) return;

    const newWidth = parent.width - 20;
    const bg = g.findOne('.node-bg') as Konva.Rect;
    if (bg) bg.width(newWidth);

    g.find('Text').forEach((t: any) => {
      const txt = t as Konva.Text;
      if (txt.name() === 'column-title' || txt.name() === 'column-count') return;
      txt.width?.(newWidth - 20);
    });

    if (node.type === NodeType.Document) {
      const title = g.findOne('.doc-title') as Konva.Text;
      if (title) title.width(newWidth - 90);
      node.height = 75;
    }
    if (node.type === NodeType.Todo) {

      g.find('.todo-label').forEach((t: any) => {
        t.width(newWidth - 64);
      });

      g.find('Line').forEach((line: any) => {
        line.points([16, line.points()[1], newWidth - 16, line.points()[3]]);
      });

      const items = node.todoItems ?? [];
      node.height = 20 + items.length * 44;
    }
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
        shadowColor: '#000', shadowBlur: 6, shadowOpacity: 0.08, shadowOffset: { x: 0, y: 2 },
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
      siblings.splice(newIndex, 0, this.node);
      siblings.forEach((n, i) => { n.orderIndex = i; });

      this.node.parentId = colNode.id;
      this.node.orderIndex = newIndex;
      this.syncNodeWidthToColumn(this.node);

      this.nodeService.moveNode({
        nodeId: this.node.id,
        newParentId: colNode.id, newOrderIndex: newIndex,
        positionX: 0, positionY: 0,
      }).subscribe();

    } else if (!column && this.node.parentId) {
      this.node.parentId = null;
      this.node.orderIndex = 0;
      this.node.positionX = group.x();
      this.node.positionY = group.y();

      this.nodeService.moveNode({
        nodeId: this.node.id,
        newParentId: null, newOrderIndex: 0,
        positionX: this.node.positionX, positionY: this.node.positionY,
      }).subscribe();
    }

    requestAnimationFrame(() => {
      if (oldParentId) {
        const oldCol = this.nodes.find(n => n.id === oldParentId);
        if (oldCol) this.reflowColumn(oldCol, true);
      }
      if (this.node.parentId) {
        const newCol = this.nodes.find(n => n.id === this.node.parentId);
        if (newCol) this.reflowColumn(newCol, true);
      }
      if (this.node.type === NodeType.Document) this.updateDocumentMode(this.node._group);
      this.layer.batchDraw();
    });
  }


  // ─────────────────────────────────────────────
  // Column child co-drag
  // ─────────────────────────────────────────────

  private lockChildrenToColumn(group: Konva.Group): void {
    if (this.node.type !== NodeType.Column) return;
    this._childGhosts.clear();
    this.nodes.filter(c => c.parentId === this.node.id).forEach(child => {
      const cg = child._group as Konva.Group;
      if (!cg) return;
      this._childGhosts.set(child.id, {
        group: cg,
        offsetX: cg.x() - group.x(),
        offsetY: cg.y() - group.y(),
      });
    });
  }

  private moveChildrenWithColumn(group: Konva.Group): void {
    if (this.node.type !== NodeType.Column) return;
    this._childGhosts.forEach(({ group: cg, offsetX, offsetY }) => {
      cg.x(group.x() + offsetX);
      cg.y(group.y() + offsetY);
    });
  }

  private releaseChildrenFromColumn(): void {
    this._childGhosts.clear();
  }


  // ─────────────────────────────────────────────
  // Core interaction wiring
  //
  // Click model (Note / Column / Document / Todo-bg):
  //   1st click  → select + sidebar
  //   2nd click  → Note/Column: inline edit title
  //             → Document: open document
  //             → Todo bg: edit first label (rare, labels handle their own clicks)
  // ─────────────────────────────────────────────

  private attachNodeInteractions(group: Konva.Group): void {

    // Hover
    group.on('mouseenter', () => {
      this.callbacks?.setCursor?.('grab');
      if (!this.node.parentId && !group.getAttr('selected')) {
        const bg = group.findOne<Konva.Rect>('.node-bg');
        if (bg) { bg.shadowBlur(30); bg.shadowOpacity(0.25); this.layer.batchDraw(); }
      }
    });

    group.on('mouseleave', () => {
      this.callbacks?.setCursor?.('default');
      if (!this.node.parentId && !group.getAttr('selected')) {
        const bg = group.findOne<Konva.Rect>('.node-bg');
        if (bg) { bg.shadowBlur(10); bg.shadowOpacity(0.12); this.layer.batchDraw(); }
      }
    });

    // Click
    group.on('click', (e) => {
      if ((e as any).cancelBubble) return; // handled by child (checkbox / label)

      const alreadySelected = this.callbacks?.isSelected?.(this.node.id);

      if (!alreadySelected) {
        this.callbacks?.onSelect?.(this.node, group, e);
        return;
      }

      // Second click
      if (this.node.type === NodeType.Document) {
        this.callbacks?.onOpenDocument?.(this.node);
        return;
      }

      // Note / Column → inline edit title
      const textNode = this.node._titleNode as Konva.Text;
      if (textNode) {
        this.callbacks?.onStartEdit?.(
          this.node,
          textNode,
          group.getStage()?.getPointerPosition() ?? null
        );
      }
    });

    // Drag
    group.on('dragstart', () => {
      this._dragStarted = true;
      this._lastDragX = group.x();
      this._lastDragY = group.y();

      this.callbacks?.setCursor?.('grabbing');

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
        this.lockChildrenToColumn(group);
        this.nodes.filter(c => c.parentId === this.node.id).forEach(child => child._group?.moveToTop());
      }

      this.callbacks?.onDragStart?.();
      (window as any).showTrash?.();
    });

    group.on('dragmove', () => {
      if (!group.getAttr('isPrimaryDrag')) return;

      if (this.node.type === NodeType.Column) this.moveChildrenWithColumn(group);

      if (this._dragRaf !== null) return;
      this._dragRaf = requestAnimationFrame(() => {
        this._dragRaf = null;
        this._processDragMove(group);
      });
    });

    group.on('dragend', () => {
      if (!this._dragStarted) return;
      this._dragStarted = false;

      if (this._dragRaf !== null) { cancelAnimationFrame(this._dragRaf); this._dragRaf = null; }
      if (this.node.type === NodeType.Column) this.releaseChildrenFromColumn();

      this.callbacks?.setCursor?.('default');
      this.callbacks?.onDragEnd?.();
      (window as any).setTrashHover?.(false);
      (window as any).hideTrash?.();

      group.x(Math.round(group.x()));
      group.y(Math.round(group.y()));

      // Trash
      if ((window as any).__isOverTrash) {
        (window as any).__isOverTrash = false;
        const selected = this.nodes.filter(n => n._group?.getAttr('selected'));
        const toDelete = selected.length > 0 ? selected : [this.node];

        toDelete.forEach(n => {
          const g = n._group as Konva.Group;
          if (!g) return;
          new Konva.Tween({
            node: g, duration: 0.25,
            easing: Konva.Easings.EaseIn,
            scaleX: 0, scaleY: 0, opacity: 0,
            onFinish: () => this.callbacks?.onDeleteNodes?.(toDelete),
          }).play();
        });

        this.callbacks?.showInsertLine?.(0, 0, 0);
        this.previewIndex = null;
        this.previewColumnId = null;
        return;
      }

      // Persist position
      const movedNodes = new Set<any>();
      const selected = this.nodes.filter(n => n._group?.getAttr('selected'));
      const goingToCol = !!this.callbacks?.findColumn?.(group) && this.node.type !== NodeType.Column;
      if (!goingToCol) movedNodes.add(this.node);
      selected.forEach(n => {
        if (n === this.node || !n._group || n.parentId) return;
        movedNodes.add(n);
      });
      movedNodes.forEach(n => {
        const g = n._group as Konva.Group;
        if (!g) return;
        n.positionX = g.x(); n.positionY = g.y();
        this.nodeService.updateLayout({ id: n.id, positionX: n.positionX, positionY: n.positionY }).subscribe();
      });

      this.handleColumnDrop(group);

      this.callbacks?.showInsertLine?.(0, 0, 0);
      this.previewIndex = null;
      this.previewColumnId = null;
    });
  }


  // ─────────────────────────────────────────────
  // Drag-move
  // ─────────────────────────────────────────────

  private _processDragMove(group: Konva.Group): void {
    const dx = group.x() - this._lastDragX;
    const dy = group.y() - this._lastDragY;
    this._lastDragX = group.x();
    this._lastDragY = group.y();

    this.nodes.filter(n => n._group?.getAttr('selected')).forEach(n => {
      if (n._group === group || n.parentId) return;
      const g = n._group as Konva.Group;
      if (!g) return;
      g.x(g.x() + dx); g.y(g.y() + dy);
      if (n.type === NodeType.Column) {
        this.nodes.filter(c => c.parentId === n.id).forEach(child => {
          const cg = child._group as Konva.Group;
          if (cg) { cg.x(cg.x() + dx); cg.y(cg.y() + dy); }
        });
      }
    });

    const trashZone = (window as any).__trashZone;
    if (trashZone) {
      const r = group.getClientRect();
      const hit =
        r.x < trashZone.x + trashZone.w && r.x + r.width > trashZone.x &&
        r.y < trashZone.y + trashZone.h && r.y + r.height > trashZone.y;
      (window as any).__isOverTrash = hit;
      (window as any).setTrashHover?.(hit);
    }

    const pointer = this.callbacks?.getPointer?.();
    if (!pointer) { this.layer.batchDraw(); return; }

    const column = this.callbacks?.findColumn?.(group);
    if (!column) {
      this.previewIndex = null; this.previewColumnId = null;
      this.callbacks?.showInsertLine?.(0, 0, 0);
      this.layer.batchDraw(); return;
    }

    const colNode = this.nodes.find(n => n._group === column);
    if (!colNode) { this.layer.batchDraw(); return; }

    const children = this.nodes
      .filter(n => n.parentId === colNode.id && n.id !== this.node.id)
      .sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0));

    let insertIndex = children.length;
    for (let i = 0; i < children.length; i++) {
      const g = children[i]._group as Konva.Group;
      if (!g) continue;
      if (pointer.y < g.y() + (children[i].height || 60) / 2) { insertIndex = i; break; }
    }
    this.previewIndex = insertIndex;
    this.previewColumnId = colNode.id;

    let lineY = column.y() + 60;
    if (children.length > 0) {
      if (insertIndex === children.length) {
        const last = children[children.length - 1];
        if (last._group) lineY = last._group.y() + (last.height || 60) + 5;
      } else if (children[insertIndex]?._group) {
        lineY = children[insertIndex]._group.y() - 5;
      }
    }
    this.callbacks?.showInsertLine?.(lineY, colNode.width - 20, column.x() + 10);
    this.layer.batchDraw();
  }


  // ─────────────────────────────────────────────
  // Utility
  // ─────────────────────────────────────────────

  private applyParentWidth(group: Konva.Group, bg: Konva.Rect, text: Konva.Text): void {
    if (!this.node.parentId) return;
    const parent = this.nodes.find(n => n.id === this.node.parentId);
    if (!parent) return;
    const nw = parent.width - 20;
    bg.width(nw); text.width(nw - 28); this.node.width = nw;
  }

  private createBaseGroup(node: any): Konva.Group {
    const group = new Konva.Group({
      x: node.positionX, y: node.positionY,
      draggable: true, id: node.id,
    });
    group.setAttr('selected', false);
    group.setAttr('isPrimaryDrag', false);
    return group;
  }

  private getNodeColors(node: any) {
    return { primary: node.color || '#3b82f6' };
  }
}