import Konva from 'konva';
import { NodeService } from '../service/node.service';
import { NodeType } from '../model/nodeType';
import { SelectionService } from '../service/selection.service';

interface TodoItem {
  id: string;
  text: string;
  isCompleted: boolean;
}

export interface NodeRendererCallbacks {
  onOpenDocument?:   (node: any) => void;
  onOpenDrawing?:    (node: any) => void;
  onOpenUpload?:     (node: any) => void;
  fetchLinkPreview?: (url: string) => Promise<any>;
  findColumn?:       (group: Konva.Group) => Konva.Group | null;
  showInsertLine?:   (y: number, w: number, x: number) => void;
  getPointer?:       () => { x: number; y: number } | null;
  layout?:           () => void;
  onSelect?:         (node: any, group: Konva.Group, e: any) => void;
  onDragStart?:      () => void;
  onDragMove?:       (nodeId: string, x: number, y: number) => void;  // throttled collab broadcast
  onDragEnd?:        () => void;
  /** Called when a node's column parent changes.
   *  colNode  = the column affected (for layout + child-position broadcast)
   *  movedNode = the node that was dropped (for parentId/orderIndex broadcast) */
  onColumnChanged?:  (colNode: any, movedNode?: any) => void;
  onMoveStart?:      () => void;
  onMoveComplete?:   () => void;
  onStartEdit?:      (node: any, textNode: Konva.Text, pointer: { x: number; y: number } | null) => void;
  onDeleteNodes?:    (nodes: any[]) => void;
  onContentUpdated?: (nodeId: string, content: string) => void;
  setCursor?:        (cursor: string) => void;
  isSelected?:       (nodeId: string) => boolean;
  getSelectedNodes?: () => any[];
}

// ── Theme color tables ────────────────────────────────────────
const DARK_C = {
  todoBg: '#252526',       todoBorder: '#3f3f46',  todoDivider: '#3a3a3a',
  checkFill: '#333333',    checkStroke: '#4b5563',
  textNormal: '#e5e7eb',   textDone: '#6b7280',    textEmpty: '#4b5563',
  columnBg: '#1e1e1e',     colContent: '#2a2a2a',  colTitle: '#e5e7eb',
  docInCol: '#2a2a2a',
  shadowBlur: 14,          shadowOp: 0.38,
};
const LIGHT_C = {
  todoBg: '#ffffff',       todoBorder: '#e5e7eb',  todoDivider: '#f1f5f9',
  checkFill: '#ffffff',    checkStroke: '#cbd5e1',
  textNormal: '#111827',   textDone: '#94a3b8',    textEmpty: '#cbd5e1',
  columnBg: '#ffffff',     colContent: '#f3f4f6',  colTitle: '#1f2937',
  docInCol: '#f1f1f1',
  shadowBlur: 10,          shadowOp: 0.12,
};

export class NodeRenderer {

  static isDark   = true;
  static isViewer = false;

  /** Re-apply theme colors to an already-rendered node group. */
  static recolorGroup(node: any, _layer?: any): void {
    const group = node._group as Konva.Group;
    if (!group) return;
    const C = NodeRenderer.isDark ? DARK_C : LIGHT_C;

    if (node.type === NodeType.Todo) {
      const items: Array<{ text: string; isCompleted: boolean }> = node.todoItems || [];
      const bg = group.findOne('.node-bg') as Konva.Rect;
      if (bg) { bg.fill(C.todoBg); bg.stroke(node.color || C.todoBorder); }
      group.find('Line').forEach((l: any) => l.stroke(C.todoDivider));
      group.find('.todo-checkbox').forEach((cb: any) => {
        const item = items[cb.getAttr('itemIndex')];
        const accent = node.color || '#6366f1';
        cb.fill(item?.isCompleted ? accent : C.checkFill);
        cb.stroke(item?.isCompleted ? accent : C.checkStroke);
      });
      group.find('.todo-label').forEach((lbl: any) => {
        const item = items[lbl.getAttr('itemIndex')];
        lbl.fill(item?.text
          ? (item.isCompleted ? C.textDone : C.textNormal)
          : C.textEmpty);
      });
    }

    if (node.type === NodeType.Column) {
      (group.findOne('.node-bg')        as Konva.Rect)?.fill(C.columnBg);
      (group.findOne('.column-content') as Konva.Rect)?.fill(C.colContent);
      (group.findOne('.column-title')   as Konva.Text)?.fill(C.colTitle);
      (group.findOne('.node-bg')        as Konva.Rect)?.shadowOpacity(C.shadowOp);
      (group.findOne('.node-bg')        as Konva.Rect)?.shadowBlur(C.shadowBlur);
    }

    if (node.type === NodeType.Note) {
      (group.findOne('.node-bg') as Konva.Rect)?.shadowOpacity(C.shadowOp);
      (group.findOne('.node-bg') as Konva.Rect)?.shadowBlur(C.shadowBlur);
    }
  }

  private group!: Konva.Group;
  private previewIndex: number | null = null;
  private previewColumnId: string | null = null;

  private _dragStarted = false;
  private _lastDragX = 0;
  private _lastDragY = 0;
  private _dragRaf: number | null = null;

  // ── Multi-drag delta system ────────────────────────────────
  private static _multiDragActive  = false;
  private static _pendingDx        = 0;
  private static _pendingDy        = 0;
  private static _lastAppliedX     = 0;
  private static _lastAppliedY     = 0;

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

  // ─── Public API ──────────────────────────────

  render(): Konva.Group {
    const creators: Record<string, () => Konva.Group> = {
      [NodeType.Note]:     () => this.createNoteNode(),
      [NodeType.Todo]:     () => this.createTodoNode(),
      [NodeType.Column]:   () => this.createColumnNode(),
      [NodeType.Document]: () => this.createDocumentNode(),
      [NodeType.Drawing]:  () => this.createDrawingNode(),
      [NodeType.Link]:     () => this.createLinkNode(),
      [NodeType.Upload]:   () => this.createUploadNode(),
    };
    this.group = (creators[this.node.type] ?? creators[NodeType.Note])();
    if (NodeRenderer.isViewer) NodeRenderer.applyViewerGroup(this.group);
    this.layer.add(this.group);
    return this.group;
  }

  static applyViewerGroup(group: Konva.Group): void {
    group.draggable(false);
    group.find('.resize-handle, .resize-handle-x').forEach((s: any) => s.listening(false));
    group.find('.todo-checkbox, .todo-label').forEach((s: any) => s.listening(false));
  }

  static restoreEditorGroup(group: Konva.Group): void {
    group.draggable(true);
    group.find('.resize-handle, .resize-handle-x').forEach((s: any) => s.listening(true));
    group.find('.todo-checkbox, .todo-label').forEach((s: any) => s.listening(true));
  }

  patch(updated: Partial<any>): void {
    const group = this.node._group as Konva.Group;
    if (!group) return;
    let dirty = false;

    if (updated['title'] !== undefined && updated['title'] !== null && updated['title'] !== this.node.title) {
      this.node.title = updated['title'];
      (this.node._titleNode as Konva.Text)?.text(updated['title']);
      dirty = true;
    }
    if (updated['color'] !== undefined && updated['color'] !== null && updated['color'] !== this.node.color) {
      this.node.color = updated['color'];
      this.applyColor();
      dirty = true;
    }
    if (updated['content'] !== undefined && updated['content'] !== null && updated['content'] !== this.node.content) {
      this.node.content = updated['content'];
      if (this.node.type === NodeType.Upload) {
        const isEmpty = updated['content'] === '__empty__';
        if (isEmpty) this.node.content = '';
        this.stopUploadLoadingAnim(group);
        group.find('.img-placeholder, .node-icon, .ext-label').forEach((n: any) => n.destroy());

        const w  = group.findOne<Konva.Rect>('.node-bg')?.width()  ?? this.node.width  ?? 220;
        const h  = group.findOne<Konva.Rect>('.node-bg')?.height() ?? this.node.height ?? 180;
        const bg = group.findOne<Konva.Rect>('.node-bg');
        const fnNode = group.findOne<Konva.Text>('.fn-text');

        if (!this.node.content || isEmpty) {
          if (fnNode) fnNode.text('File');
          group.add(new Konva.Text({
            x: 0, y: h / 2 - 24, width: w, text: '📎',
            fontSize: 32, align: 'center', listening: false, name: 'node-icon',
          }));
          dirty = true;
        } else {
          try {
            const meta: any = JSON.parse(this.node.content);
            if (fnNode) fnNode.text(meta.filename ?? 'File');

            const isImgType = meta.mimeType?.startsWith('image/');

            const showImg = (dataUrl: string) => {
              const img = new Image();
              img.onload = () => {
                group.find('.img-placeholder').forEach((n: any) => n.destroy());
                const ki = new Konva.Image({
                  image: img, width: w, height: h - 36,
                  cornerRadius: [9, 9, 0, 0], name: 'upload-img', listening: false,
                });
                group.add(ki); ki.moveToBottom(); bg?.moveToBottom();
                if (meta.mimeType === 'image/gif') this.startGifLoop(ki);
                this.layer.batchDraw();
              };
              img.src = dataUrl;
            };

            if (isImgType && meta.dataUrl) {
              setTimeout(() => showImg(meta.dataUrl), 0);
            } else if (isImgType && meta.fileId) {
              setTimeout(() => {
                this.nodeService.downloadFile(meta.fileId).subscribe({
                  next: (res: any) => {
                    const b64 = res?.data?.fileDataBase64 ?? res?.data?.FileDataBase64 ?? '';
                    if (b64) showImg(`data:${meta.mimeType};base64,${b64}`);
                    else this.layer.batchDraw();
                  },
                  error: () => this.layer.batchDraw(),
                });
              }, 0);
            } else {
              const ext = (meta.filename ?? 'file').split('.').pop()?.toUpperCase() ?? 'FILE';
              group.add(
                new Konva.Text({ x: 0, y: h / 2 - 50, width: w, text: this.fileIcon(meta.mimeType),
                  fontSize: 38, align: 'center', listening: false, name: 'node-icon' }),
                new Konva.Text({ x: 0, y: h / 2 - 4, width: w, text: ext, fontSize: 11,
                  fontStyle: 'bold', fill: '#6366f1',
                  align: 'center', listening: false, name: 'ext-label' }),
              );
            }
          } catch {}
          dirty = true;
        }
      } else if (this.node.type === NodeType.Todo) {
        this.node.todoItems = undefined;
        this.rebuildTodoItems(group);
        dirty = true;
      } else if (this.node.type === NodeType.Drawing) {
        if (updated['content'] !== '__empty__') {
          group.find('.drawing-img').forEach((n: any) => n.destroy());
          if (this.node.content?.startsWith('data:image')) {
            const img = new Image();
            img.onload = () => {
              const bg = group.findOne('.node-bg') as Konva.Rect;
              const w  = bg?.width()  ?? this.node.width  ?? 400;
              const h  = bg?.height() ?? this.node.height ?? 280;
              const ki = new Konva.Image({ image: img, width: w, height: h, cornerRadius: 10, name: 'drawing-img', listening: false });
              group.add(ki); ki.moveToBottom(); bg?.moveToBottom();
              this.layer.batchDraw();
            };
            img.src = this.node.content;
          }
          dirty = true;
        }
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
        const C = NodeRenderer.isDark ? DARK_C : LIGHT_C;
        const bg        = group.findOne('.node-bg') as Konva.Rect;
        const checkboxes = group.find('.todo-checkbox') as Konva.Rect[];
        bg?.stroke(this.node.color);
        checkboxes.forEach(cb => {
          cb.stroke(this.node.color);
          if (cb.fill() !== C.checkFill) cb.fill(this.node.color);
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
      const colTrigger = group.findOne('.edge-trigger') as Konva.Circle;
      if (colTrigger) { colTrigger.x(newWidth); colTrigger.y(container.height() / 2); }
      this.nodes.filter(n => n.parentId === node.id).forEach(child => {
        const g = child._group as Konva.Group;
        if (!g) return;
        const bg = g.findOne('.node-bg') as Konva.Rect;
        if (bg) { bg.width(newWidth - 20); child.width = newWidth - 20; this.repositionResizeHandle(g, bg); }
        g.find('Text').forEach((t: any) => t.width?.(newWidth - 40));
        const trig = g.findOne('.edge-trigger') as Konva.Circle;
        if (trig) trig.x(newWidth - 20);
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
      handle.show();
      this.layer.batchDraw();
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
      const uploadImg  = group.findOne<Konva.Image>('.upload-img');
      const drawingImg = group.findOne<Konva.Image>('.drawing-img');
      if (uploadImg)  { uploadImg.width(nw);  uploadImg.height(Math.max(30, nh - 36)); }
      if (drawingImg) { drawingImg.width(nw);  drawingImg.height(nh); }
      const trig = group.findOne('.edge-trigger') as Konva.Circle;
      if (trig) { trig.x(nw); trig.y(nh / 2); }
      this.layer.batchDraw();
    });
    handle.on('dragend', () => {
      isResizing = false;
      handle.x(this.node.width); handle.y(this.node.height);
      const trig = group.findOne('.edge-trigger') as Konva.Circle;
      if (trig) { trig.x(this.node.width); trig.y(this.node.height / 2); }
      this.nodeService.updateLayout({
        id: this.node.id,
        width: this.node.width, height: this.node.height,
        positionX: group.x(), positionY: group.y(),
      }).subscribe();
    });
    group.add(handle);
  }

  /**
   * Re-anchors a node's resize handle to the bottom-right corner of its background.
   * Needed whenever something OTHER than the handle's own drag changes the node's
   * size (column resize reflowing child widths, todo items changing the card height,
   * column reflow changing its own height) — otherwise the handle is left at its old
   * x/y and visually "drifts" away from the corner.
   */
  private repositionResizeHandle(group: Konva.Group, bg: Konva.Rect): void {
    const handle = group.findOne<Konva.Circle>('.resize-handle');
    if (handle) handle.position({ x: bg.width(), y: bg.height() });

    const handleX = group.findOne<Konva.Rect>('.resize-handle-x');
    if (handleX) handleX.position({ x: bg.width() - 4, y: bg.height() / 2 - 20 });
  }

  /**
   * Chrome only advances an animated GIF's frames while its <img> element is attached
   * to the document — a detached `new Image()` stays frozen on frame 0 no matter how
   * often it's drawn. Append it off-screen so the browser's GIF decoder keeps ticking,
   * then keep redrawing the layer (via Konva.Animation) so the canvas picks up each
   * new frame via drawImage.
   */
  private startGifLoop(image: Konva.Image): void {
    const img = image.image() as HTMLImageElement | undefined;
    if (img && !img.isConnected) {
      Object.assign(img.style, {
        position: 'fixed', left: '-9999px', top: '-9999px',
        width: '1px', height: '1px', pointerEvents: 'none',
      });
      document.body.appendChild(img);
    }

    const anim = new Konva.Animation(() => {
      if (!image.getStage()) {
        anim.stop();
        img?.remove();
      }
    }, this.layer);
    anim.start();
  }

  // ─── Node creators ───────────────────────────

  private createNoteNode(): Konva.Group {
    const group = this.createBaseGroup(this.node);
    const w = this.node.width  || 240;
    const h = this.node.height || 120;
    this.node.width = w; this.node.height = h;

    const bg = new Konva.Rect({
      width: w, height: h,
      fill: this.node.color || '#facc15', cornerRadius: 12, name: 'node-bg',
      shadowColor: '#000', shadowBlur: 14, shadowOpacity: 0.35, shadowOffset: { x: 0, y: 4 },
      perfectDrawEnabled: false,
    });
    const text = new Konva.Text({
      x: 14, y: 14, width: w - 28,
      text: this.node.title || 'New Node',
      fontSize: 15, fontFamily: 'Inter, sans-serif', fill: '#111', wrap: 'word',
      perfectDrawEnabled: false,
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
    const PADDING     = 10;
    const items  = this.initTodoItems();
    const width  = this.node.width || 320;
    // FIX: correct height formula (was missing top+bottom padding)
    const height = PADDING * 2 + items.length * ITEM_HEIGHT;
    this.node.height = height;
    const C = NodeRenderer.isDark ? DARK_C : LIGHT_C;

    const group = this.createBaseGroup(this.node);
    const bg = new Konva.Rect({
      width, height, fill: C.todoBg,
      stroke: this.node.color || C.todoBorder, strokeWidth: 1, cornerRadius: 12,
      shadowColor: '#000', shadowBlur: C.shadowBlur, shadowOpacity: C.shadowOp, shadowOffset: { x: 0, y: 4 },
      name: 'node-bg', perfectDrawEnabled: false,
    });
    group.add(bg);

    items.forEach((item, index) => {
      const y = PADDING + index * ITEM_HEIGHT;
      if (index > 0) {
        group.add(new Konva.Line({ points: [16, y, width - 16, y], stroke: C.todoDivider, strokeWidth: 1, listening: false }));
      }
      const accentColor = this.node.color || '#6366f1';
      const checkbox = new Konva.Rect({
        name: 'todo-checkbox', x: 16, y: y + 13, width: 18, height: 18,
        cornerRadius: 5, strokeWidth: 1.5,
        stroke: item.isCompleted ? accentColor : C.checkStroke,
        fill:   item.isCompleted ? accentColor : C.checkFill,
        itemIndex: index,
      });
      const label = new Konva.Text({
        name: 'todo-label', x: 48, y: y + 11, width: width - 64,
        text: item.text || 'Add a task...', fontSize: 15, fontFamily: 'Inter',
        fill: item.text ? (item.isCompleted ? C.textDone : C.textNormal) : C.textEmpty,
        itemIndex: index,
      });
      checkbox.on('click', (e) => { e.cancelBubble = true; this.toggleTodoItem(item, checkbox, group, index); });
      label.on('click', (e) => {
        e.cancelBubble = true;
        if (!this.callbacks?.isSelected?.(this.node.id)) {
          this.callbacks?.onSelect?.(this.node, group, e);
        } else {
          this.startTodoEditing(item, label, index, group, group.getStage()?.getPointerPosition() ?? null);
        }
      });
      group.add(checkbox, label);
    });

    const parent = this.nodes.find(n => n.id === this.node.parentId);
    if (parent) { const pw = parent.width - 20; bg.width(pw); this.node.width = pw; }

    this.addResizeHandle(group, bg);
    this.attachNodeInteractions(group);
    return group;
  }

  private createColumnNode(): Konva.Group {
    const group  = this.createBaseGroup(this.node);
    const width  = this.node.width  || 280;
    const height = this.node.height || 200;
    this.node.width = width; this.node.height = height;
    const C = NodeRenderer.isDark ? DARK_C : LIGHT_C;

    const container = new Konva.Rect({
      width, height, fill: C.columnBg, cornerRadius: 14,
      shadowColor: '#000', shadowBlur: C.shadowBlur, shadowOpacity: C.shadowOp,
      shadowOffset: { x: 0, y: 6 }, name: 'node-bg', perfectDrawEnabled: false,
    });
    const topLine = new Konva.Rect({
      width, height: 4, fill: this.node.color || '#6366f1',
      cornerRadius: [14, 14, 0, 0], name: 'column-top-line', perfectDrawEnabled: false,
    });
    const title = new Konva.Text({
      y: 12, width, text: this.node.title || 'Column',
      fontSize: 16, fontStyle: 'bold', fill: C.colTitle,
      align: 'center', name: 'column-title', perfectDrawEnabled: false,
    });
    const countText = new Konva.Text({
      y: 32, width, fontSize: 13, fill: '#6b7280',
      align: 'center', name: 'column-count', perfectDrawEnabled: false,
    });
    const contentArea = new Konva.Rect({
      x: 8, y: 60, width: width - 16, height: height - 68,
      fill: C.colContent, cornerRadius: 10,
      name: 'column-content', perfectDrawEnabled: false,
    });

    this.node._titleNode = title;
    group.add(container, topLine, title, countText, contentArea);
    this.addHorizontalResize(group, container, contentArea, this.node);
    this.attachNodeInteractions(group);
    Promise.resolve().then(() => { this.reflowColumn(this.node); this.updateColumnCount(this.node); });
    return group;
  }

  private createDocumentNode(): Konva.Group {
    const group = this.createBaseGroup(this.node);
    const bg    = new Konva.Rect({ name: 'node-bg', fill: 'transparent' });
    const icon  = new Konva.Text({ text: '📄', name: 'doc-icon' });
    const title = new Konva.Text({ text: this.node.title || 'Document', name: 'doc-title', fill: this.node.color || '#3b82f6' });
    this.node._titleNode = title;
    group.add(bg, icon, title);
    this.updateDocumentMode(group);
    this.attachNodeInteractions(group);
    return group;
  }

  private createDrawingNode(): Konva.Group {
    const group         = this.createBaseGroup(this.node);
    const w             = this.node.width  || 400;
    const h             = this.node.height || 280;
    const isTransparent = this.node.color === 'transparent' || this.node.content?.startsWith('data:image/png');

    const bg = new Konva.Rect({
      width: w, height: h,
      fill:        isTransparent ? 'transparent' : '#ffffff',
      stroke:      isTransparent ? 'transparent' : (NodeRenderer.isDark ? '#3f3f46' : '#e5e7eb'),
      strokeWidth: isTransparent ? 0 : 1,
      cornerRadius: 10, name: 'node-bg',
      shadowColor:   '#000', shadowBlur:    isTransparent ? 0 : 10,
      shadowOpacity: isTransparent ? 0 : 0.18, shadowOffset: { x: 0, y: 3 },
      perfectDrawEnabled: false,
    });
    group.add(bg);

    if (this.node.content?.startsWith('data:image')) {
      const img = new Image();
      img.onload = () => {
        const ki = new Konva.Image({ image: img, width: w, height: h, cornerRadius: isTransparent ? 0 : 10, name: 'drawing-img', listening: false });
        group.add(ki);
        this.layer.batchDraw();
      };
      img.src = this.node.content;
    } else {
      const ph = new Konva.Text({ x: 0, y: h / 2 - 22, width: w, text: '✏️', fontSize: 28, align: 'center', listening: false });
      const pt = new Konva.Text({ x: 0, y: h / 2 + 12, width: w, text: 'Double-click to draw', fontSize: 13, fontFamily: 'Inter', fill: '#9ca3af', align: 'center', listening: false });
      group.add(ph, pt);
    }

    group.on('dblclick', () => this.callbacks?.onOpenDrawing?.(this.node));
    if (!isTransparent) this.addResizeHandle(group, bg);
    this.attachNodeInteractions(group);
    return group;
  }

  private createLinkNode(): Konva.Group {
    const group = this.createBaseGroup(this.node);
    const w = this.node.width  || 300;
    const h = this.node.height || 80;
    this.node.width = w; this.node.height = h;

    const bg = new Konva.Rect({
      width: w, height: h, fill: NodeRenderer.isDark ? '#1e1e1e' : '#ffffff',
      stroke: NodeRenderer.isDark ? '#3f3f46' : '#e5e7eb', strokeWidth: 1,
      cornerRadius: 10, name: 'node-bg',
      shadowColor: '#000', shadowBlur: 8, shadowOpacity: 0.15, shadowOffset: { x: 0, y: 2 },
      perfectDrawEnabled: false,
    });
    const urlText  = new Konva.Text({
      x: 12, y: 12, width: w - 24,
      text: this.node.content || 'Enter URL…',
      fontSize: 12, fontFamily: 'Inter', fill: '#6b7280',
      ellipsis: true, wrap: 'none', name: 'link-url', listening: false,
    });
    const loadText = new Konva.Text({
      x: 12, y: 32, width: w - 24,
      text: this.node.content ? '⏳ Loading preview…' : 'Drop a link here',
      fontSize: 13, fontFamily: 'Inter',
      fill: NodeRenderer.isDark ? '#e5e7eb' : '#111827', name: 'link-title', listening: false,
    });

    group.add(bg, urlText, loadText);

    group.on('click', (e) => {
      if ((e as any).cancelBubble) return;
      const url = this.node.content;
      if (url?.startsWith('http')) window.open(url, '_blank', 'noopener');
    });

    this.attachNodeInteractions(group);

    if (this.node.content?.startsWith('http') && this.callbacks?.fetchLinkPreview) {
      this.callbacks.fetchLinkPreview(this.node.content).then(preview => {
        if (!preview) return;
        this.buildLinkPreview(group, bg, urlText, loadText, preview, w);
        this.layer.batchDraw();
      }).catch(() => {});
    }

    return group;
  }

  private buildLinkPreview(
    group: Konva.Group, bg: Konva.Rect,
    urlText: Konva.Text, loadText: Konva.Text,
    p: any, w: number,
  ): void {
    const ytId   = this.extractYouTubeId(p.url || this.node.content || '');
    const hasImg = !!p.image || !!ytId;
    const imgH    = hasImg ? 170 : 0;
    const footerH = 70;
    const totalH  = imgH + footerH;

    bg.height(totalH);
    bg.cornerRadius(10);

    const domainY = imgH + 10;
    const titleY  = imgH + 30;
    const domain  = (() => { try { return new URL(p.url).hostname; } catch { return p.url; } })();

    urlText.y(domainY + 2);
    urlText.text(ytId ? 'youtube.com' : domain);
    urlText.fontSize(11);
    urlText.fill('#9ca3af');
    urlText.x(10);
    urlText.width(w - 20);

    loadText.text(p.title || domain);
    loadText.y(titleY);
    loadText.fill(NodeRenderer.isDark ? '#f3f4f6' : '#111827');
    loadText.fontSize(13);
    loadText.fontStyle('bold');
    loadText.x(12);

    if (hasImg) {
      const img = new Image();
      img.onload = () => {
        const ki = new Konva.Image({
          image: img, x: 1, y: 1,
          width: w - 2, height: imgH - 2,
          cornerRadius: [9, 9, 0, 0],
          name: 'og-image', listening: false,
        });
        group.add(ki);
        ki.moveToBottom(); bg.moveToBottom();
        if (ytId) this.attachYouTubePlayer(group, ki, ytId);
        this.layer.batchDraw();
      };
      img.src = ytId ? `https://img.youtube.com/vi/${ytId}/hqdefault.jpg` : p.image;
    }

    this.node.height = totalH;
    this.layer.batchDraw();
  }

  /** Extracts the video id from a youtube.com / youtu.be / shorts / embed URL, or null. */
  private extractYouTubeId(url: string): string | null {
    if (!url) return null;
    try {
      const u = new URL(url);
      const host = u.hostname.replace(/^(www\.|m\.|music\.)/, '');
      if (host === 'youtu.be') return u.pathname.slice(1).split('/')[0] || null;
      if (host === 'youtube.com') {
        if (u.pathname === '/watch') return u.searchParams.get('v');
        const m = u.pathname.match(/^\/(shorts|embed|live)\/([^/]+)/);
        if (m) return m[2];
      }
      return null;
    } catch { return null; }
  }

  /** Draws a play button over the YouTube thumbnail; clicking it swaps in a mini iframe player. */
  private attachYouTubePlayer(group: Konva.Group, thumbImg: Konva.Image, ytId: string): void {
    const cx = thumbImg.x() + thumbImg.width() / 2;
    const cy = thumbImg.y() + thumbImg.height() / 2;

    const playBtn = new Konva.Group({ x: cx, y: cy, name: 'yt-play-btn' });
    playBtn.add(new Konva.Circle({
      radius: 26, fill: 'rgba(0,0,0,0.55)', stroke: '#fff', strokeWidth: 2,
    }));
    playBtn.add(new Konva.Shape({
      sceneFunc: (ctx, shape) => {
        ctx.beginPath();
        ctx.moveTo(-8, -13);
        ctx.lineTo(-8, 13);
        ctx.lineTo(14, 0);
        ctx.closePath();
        ctx.fillStrokeShape(shape);
      },
      fill: '#fff', listening: false,
    }));

    playBtn.on('mouseenter', () => {
      const stage = group.getStage();
      if (stage) stage.container().style.cursor = 'pointer';
    });
    playBtn.on('mouseleave', () => {
      const stage = group.getStage();
      if (stage) stage.container().style.cursor = '';
    });
    playBtn.on('click', (e) => {
      e.cancelBubble = true;
      this.openYouTubeEmbed(group, thumbImg, playBtn, ytId);
    });

    group.add(playBtn);
    playBtn.moveToTop();
  }

  /** Replaces the thumbnail with a small autoplaying YouTube iframe + stop button (DOM overlay). */
  private openYouTubeEmbed(group: Konva.Group, thumbImg: Konva.Image, playBtn: Konva.Group, ytId: string): void {
    const stage = group.getStage();
    if (!stage) return;

    thumbImg.hide(); playBtn.hide(); this.layer.batchDraw();

    const ns = `.ytplayer-${this.node.id}`;

    const container = document.createElement('div');
    Object.assign(container.style, {
      position: 'fixed', zIndex: '500', overflow: 'hidden',
      borderRadius: '9px 9px 0 0', background: '#000',
    });

    const iframe = document.createElement('iframe');
    iframe.src = `https://www.youtube.com/embed/${ytId}?autoplay=1&rel=0&modestbranding=1`;
    iframe.allow = 'autoplay; encrypted-media; picture-in-picture';
    iframe.setAttribute('frameborder', '0');
    iframe.setAttribute('allowfullscreen', 'true');
    Object.assign(iframe.style, { width: '100%', height: '100%', border: 'none' });
    container.appendChild(iframe);

    const stopBtn = document.createElement('button');
    stopBtn.textContent = '⏹';
    stopBtn.title = 'Stop';
    Object.assign(stopBtn.style, {
      position: 'absolute', top: '6px', right: '6px', zIndex: '501',
      width: '26px', height: '26px', borderRadius: '50%', border: 'none',
      background: 'rgba(0,0,0,0.6)', color: '#fff', cursor: 'pointer',
      fontSize: '12px', lineHeight: '26px', textAlign: 'center', padding: '0',
    });
    container.appendChild(stopBtn);

    document.body.appendChild(container);

    const close = () => {
      stage.off(ns);
      group.off(ns);
      container.remove();
      thumbImg.show(); playBtn.show();
      this.layer.batchDraw();
    };

    const reposition = () => {
      if (!group.getStage()) { close(); return; }
      const box = stage.container().getBoundingClientRect();
      const sc  = stage.scaleX();
      const pos = thumbImg.getAbsolutePosition();
      container.style.left   = `${box.left + pos.x}px`;
      container.style.top    = `${box.top  + pos.y}px`;
      container.style.width  = `${thumbImg.width()  * sc}px`;
      container.style.height = `${thumbImg.height() * sc}px`;
    };
    reposition();

    stage.on(`xChange${ns} yChange${ns} scaleXChange${ns} scaleYChange${ns}`, reposition);
    group.on(`dragmove${ns} xChange${ns} yChange${ns}`, reposition);

    stopBtn.addEventListener('click', close);
  }

  private createUploadNode(): Konva.Group {
    const group = this.createBaseGroup(this.node);
    const w = this.node.width  || 220;
    const h = this.node.height || 180;
    this.node.width = w; this.node.height = h;

    type UploadMeta = { filename?: string; mimeType?: string; fileId?: string; dataUrl?: string; size?: number };
    let meta: UploadMeta = {};
    try { meta = this.node.content ? JSON.parse(this.node.content) : {}; } catch {}

    const hasFileId  = !!meta.fileId;
    const hasDataUrl = !!meta.dataUrl;
    const hasContent = hasFileId || hasDataUrl || !!meta.mimeType;
    const isImg      = meta.mimeType?.startsWith('image/');

    const bg = new Konva.Rect({
      width: w, height: h,
      fill:   NodeRenderer.isDark ? '#1e1e1e' : '#ffffff',
      stroke: NodeRenderer.isDark ? '#3f3f46' : '#e5e7eb', strokeWidth: 1,
      cornerRadius: 10, name: 'node-bg',
      shadowColor: '#000', shadowBlur: 8, shadowOpacity: 0.15, shadowOffset: { x: 0, y: 2 },
      perfectDrawEnabled: false,
    });
    group.add(bg);

    if (!hasContent) {
      this.buildUploadLoadingState(group, w, h);
    } else if (isImg) {
      const ph = new Konva.Text({
        x: 0, y: (h - 36) / 2 - 18, width: w,
        text: '🖼️', fontSize: 36, align: 'center',
        listening: false, name: 'img-placeholder',
      });
      group.add(ph);

      const showImage = (dataUrl: string) => {
        const img = new Image();
        img.onload = () => {
          ph.destroy();
          const ki = new Konva.Image({
            image: img, width: w, height: h - 36, cornerRadius: [9, 9, 0, 0],
            name: 'upload-img', listening: false,
          });
          group.add(ki); ki.moveToBottom(); bg.moveToBottom();
          if (meta.mimeType === 'image/gif') this.startGifLoop(ki);
          this.layer.batchDraw();
        };
        img.src = dataUrl;
      };

      if (hasDataUrl) {
        setTimeout(() => showImage(meta.dataUrl!), 0);
      } else if (hasFileId) {
        setTimeout(() => {
          this.nodeService.downloadFile(meta.fileId!).subscribe({
            next: (res: any) => {
              const b64 = res?.data?.fileDataBase64 ?? res?.data?.FileDataBase64 ?? '';
              if (b64) showImage(`data:${meta.mimeType};base64,${b64}`);
            },
            error: () => {},
          });
        }, 0);
      }
    } else {
      const ext = (meta.filename ?? 'file').split('.').pop()?.toUpperCase() ?? 'FILE';
      group.add(
        new Konva.Text({ x: 0, y: h / 2 - 50, width: w, text: this.fileIcon(meta.mimeType),
          fontSize: 38, align: 'center', listening: false, name: 'node-icon' }),
        new Konva.Text({ x: 0, y: h / 2 - 4, width: w, text: ext, fontSize: 11,
          fontStyle: 'bold', fill: '#6366f1',
          align: 'center', listening: false, name: 'ext-label' }),
      );
    }

    group.add(new Konva.Text({
      x: 8, y: h - 30, width: w - 16,
      text: meta.filename ?? (hasContent ? 'File' : 'Uploading…'),
      fontSize: 12, fontFamily: 'Inter',
      fill: NodeRenderer.isDark ? '#9ca3af' : '#6b7280',
      ellipsis: true, wrap: 'none', listening: false, name: 'fn-text',
    }));

    group.on('dblclick', () => {
      const triggerDownload = (dataUrl: string, filename: string) => {
        const a = document.createElement('a');
        a.href = dataUrl; a.download = filename; a.click();
      };

      if (meta.dataUrl) {
        triggerDownload(meta.dataUrl, meta.filename ?? 'download');
      } else if (meta.fileId) {
        this.nodeService.downloadFile(meta.fileId).subscribe({
          next: (res: any) => {
            const b64 = res?.data?.fileDataBase64 ?? res?.data?.FileDataBase64 ?? '';
            if (b64) triggerDownload(`data:${meta.mimeType ?? 'application/octet-stream'};base64,${b64}`, meta.filename ?? 'download');
          },
        });
      }
    });

    this.addResizeHandle(group, bg);
    this.attachNodeInteractions(group);
    return group;
  }

  private fileIcon(mimeType?: string): string {
    if (!mimeType) return '📎';
    if (mimeType.startsWith('image/')) return '🖼️';
    if (mimeType.startsWith('video/')) return '🎬';
    if (mimeType.startsWith('audio/')) return '🎵';
    if (mimeType.includes('pdf'))      return '📕';
    if (mimeType.includes('word'))     return '📝';
    if (mimeType.includes('sheet') || mimeType.includes('excel')) return '📊';
    return '📎';
  }

  private buildUploadLoadingState(group: Konva.Group, w: number, h: number): void {
    const isDark = NodeRenderer.isDark;
    const imgH   = h - 36;
    const barY   = imgH / 2 - 2;
    const barW   = w - 32;
    const dotW   = Math.max(40, barW * 0.25);

    const skeleton = new Konva.Rect({
      x: 0, y: 0, width: w, height: imgH,
      fill: isDark ? '#252525' : '#f1f5f9',
      cornerRadius: [9, 9, 0, 0], name: 'upload-skeleton', listening: false,
    });
    const track = new Konva.Rect({
      x: 16, y: barY, width: barW, height: 4,
      fill: isDark ? '#2a2a2a' : '#e2e8f0',
      cornerRadius: 2, name: 'upload-track', listening: false,
    });
    const dot = new Konva.Rect({
      x: 16, y: barY, width: dotW, height: 4,
      fill: '#6366f1', cornerRadius: 2,
      name: 'upload-dot', listening: false,
    });
    group.add(skeleton, track, dot);

    const maxX = 16 + barW - dotW;
    const anim = new Konva.Animation((frame) => {
      if (!frame || !dot.getStage()) { anim.stop(); return; }
      const t     = (frame.time % 1400) / 1400;
      const eased = t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;
      dot.x(16 + maxX * eased);
    }, this.layer);
    anim.start();
    (group as any).__uploadAnim = anim;
  }

  private stopUploadLoadingAnim(group: Konva.Group): void {
    const anim = (group as any).__uploadAnim as Konva.Animation | undefined;
    if (anim) { anim.stop(); delete (group as any).__uploadAnim; }
    group.find('.upload-skeleton, .upload-track, .upload-dot').forEach((n: any) => n.destroy());
  }

  // ─── Todo helpers ────────────────────────────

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
    const ITEM_HEIGHT = 44, PADDING = 10;
    group.find('.todo-checkbox, .todo-label, Line').forEach(n => n.destroy());
    const items  = this.initTodoItems();
    const width  = this.node.width || 320;
    // FIX: correct height formula
    const height = PADDING * 2 + items.length * ITEM_HEIGHT;
    this.node.height = height;
    const bg = group.findOne<Konva.Rect>('.node-bg');
    bg?.height(height);
    if (bg) this.repositionResizeHandle(group, bg);
    items.forEach((item, index) => this.buildTodoItem(group, item, index, PADDING + index * ITEM_HEIGHT, width));
  }

  private buildTodoItem(group: Konva.Group, item: TodoItem, index: number, y: number, width: number): void {
    const C = NodeRenderer.isDark ? DARK_C : LIGHT_C;
    if (index > 0) {
      group.add(new Konva.Line({ points: [16, y, width - 16, y], stroke: C.todoDivider, strokeWidth: 1, listening: false }));
    }
    const accentColor = this.node.color || '#6366f1';
    const checkbox = new Konva.Rect({
      name: 'todo-checkbox', x: 16, y: y + 13, width: 18, height: 18, cornerRadius: 5, strokeWidth: 1.5,
      stroke: item.isCompleted ? accentColor : C.checkStroke,
      fill:   item.isCompleted ? accentColor : C.checkFill,
      itemIndex: index,
    });
    const label = new Konva.Text({
      name: 'todo-label', x: 48, y: y + 11, width: width - 64,
      text: item.text || 'Add a task...', fontSize: 15, fontFamily: 'Inter',
      fill: item.text ? (item.isCompleted ? C.textDone : C.textNormal) : C.textEmpty,
      itemIndex: index,
    });
    checkbox.on('click', (e) => { e.cancelBubble = true; this.toggleTodoItem(item, checkbox, group, index); });
    label.on('click', (e) => {
      e.cancelBubble = true;
      if (!this.callbacks?.isSelected?.(this.node.id)) this.callbacks?.onSelect?.(this.node, group, e);
      else this.startTodoEditing(item, label, index, group, group.getStage()?.getPointerPosition() ?? null);
    });
    group.add(checkbox, label);
  }

  private toggleTodoItem(item: TodoItem, checkbox: Konva.Rect, group: Konva.Group, index: number): void {
    item.isCompleted = !item.isCompleted;
    const C           = NodeRenderer.isDark ? DARK_C : LIGHT_C;
    const accentColor = this.node.color || '#6366f1';
    checkbox.fill(item.isCompleted ? accentColor : C.checkFill);
    checkbox.stroke(item.isCompleted ? accentColor : C.checkStroke);
    group.find<Konva.Text>('.todo-label').find(l => l.getAttr('itemIndex') === index)
      ?.fill(item.isCompleted ? C.textDone : C.textNormal);
    this.persistTodoItemsDebounced();
    this.layer.batchDraw();
  }

  private startTodoEditing(item: TodoItem, textNode: Konva.Text, index: number, group: Konva.Group, stagePointer: { x: number; y: number } | null): void {
    if (NodeRenderer.isViewer) return;
    const stage = group.getStage();
    if (!stage) return;
    let charIndex = item.text.length;
    if (stagePointer) {
      const transform = textNode.getAbsoluteTransform().copy(); transform.invert();
      charIndex = this.getCharIndexInText(textNode, transform.point(stagePointer), item.text);
    }
    const textPos  = textNode.getAbsolutePosition();
    const stageBox = stage.container().getBoundingClientRect();
    const scale    = stage.scaleX();
    const left     = stageBox.left + textPos.x;
    const top      = stageBox.top  + textPos.y;

    const originalText = item.text;
    textNode.hide();
    this.layer.batchDraw();

    const textarea = document.createElement('textarea');
    textarea.value = item.text;
    Object.assign(textarea.style, {
      position: 'fixed', left: `${left}px`, top: `${top}px`,
      width: `${textNode.width() * scale}px`,
      height: `${Math.max(textNode.fontSize() * 1.5 * scale, textNode.height() * scale)}px`,
      fontSize: `${textNode.fontSize() * scale}px`, fontFamily: 'Inter, sans-serif', lineHeight: '1.4',
      color: '#e5e7eb', caretColor: '#e5e7eb',
      background: 'transparent', border: 'none', outline: 'none', resize: 'none',
      padding: '0', margin: '0', overflow: 'hidden', zIndex: '9999',
      whiteSpace: 'pre-wrap', wordBreak: 'break-word',
    });
    document.body.appendChild(textarea);
    textarea.focus(); textarea.setSelectionRange(charIndex, charIndex);

    const reposition = () => {
      const b  = stage.container().getBoundingClientRect();
      const sc = stage.scaleX();
      const p  = textNode.getAbsolutePosition();
      textarea.style.left     = `${b.left + p.x}px`;
      textarea.style.top      = `${b.top  + p.y}px`;
      textarea.style.width    = `${textNode.width() * sc}px`;
      textarea.style.fontSize = `${textNode.fontSize() * sc}px`;
    };
    stage.on('scaleXChange.todoEdit xChange.todoEdit yChange.todoEdit', reposition);

    let destroyed = false;
    const cleanup = () => {
      if (destroyed) return;
      destroyed = true;
      stage.off('scaleXChange.todoEdit xChange.todoEdit yChange.todoEdit');
      textarea.remove();
      textNode.show();
      this.layer.batchDraw();
    };

    textarea.addEventListener('input', () => {
      item.text = textarea.value;
      textNode.text(item.text || 'Add a task...');
      textarea.style.height = 'auto';
      textarea.style.height = `${textarea.scrollHeight}px`;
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
          const nextLabel = group.find<Konva.Text>('.todo-label').find(l => l.getAttr('itemIndex') === index + 1);
          if (nextLabel) this.startTodoEditing(newItem, nextLabel, index + 1, group, null);
        });
        return;
      }
      if (e.key === 'Escape') { textarea.value = originalText; item.text = originalText; cleanup(); }
    });
    textarea.addEventListener('blur', () => {
      item.text = textarea.value;
      textNode.text(item.text || 'Add a task...');
      this.persistTodoItemsDebounced();
      cleanup();
    });
  }

  private getCharIndexInText(textNode: Konva.Text, localPos: { x: number; y: number }, text: string): number {
    const fontSize  = textNode.fontSize();
    const lineHeight = fontSize * (textNode.lineHeight?.() ?? 1.2);
    const maxWidth  = textNode.width();
    const fontFamily = textNode.fontFamily?.() ?? 'Inter';
    const canvas = document.createElement('canvas');
    const ctx    = canvas.getContext('2d')!;
    ctx.font     = `${fontSize}px ${fontFamily}`;
    const lines: { text: string; startIndex: number }[] = [];
    let currentLine = '', lineStart = 0;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (ch === '\n') { lines.push({ text: currentLine, startIndex: lineStart }); lineStart = i + 1; currentLine = ''; continue; }
      const test = currentLine + ch;
      if (ctx.measureText(test).width > maxWidth && currentLine.length > 0) {
        lines.push({ text: currentLine, startIndex: lineStart }); lineStart = i; currentLine = ch;
      } else currentLine = test;
    }
    lines.push({ text: currentLine, startIndex: lineStart });
    const lineIndex = Math.min(Math.max(0, Math.floor(localPos.y / lineHeight)), lines.length - 1);
    const line = lines[lineIndex];
    let lo = 0, hi = line.text.length;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (ctx.measureText(line.text.slice(0, mid)).width < localPos.x) lo = mid + 1; else hi = mid;
    }
    const wLeft  = lo > 0 ? ctx.measureText(line.text.slice(0, lo - 1)).width : 0;
    const wRight = ctx.measureText(line.text.slice(0, lo)).width;
    return line.startIndex + ((Math.abs(localPos.x - wLeft) < Math.abs(localPos.x - wRight)) ? Math.max(0, lo - 1) : lo);
  }

  private persistTodoItemsDebounced(): void {
    const key      = this.node.id;
    const existing = NodeRenderer._persistTimers.get(key);
    if (existing) clearTimeout(existing);
    NodeRenderer._persistTimers.set(key, setTimeout(() => {
      this.node.content = JSON.stringify(this.node.todoItems);
      this.nodeService.updateContent({ id: this.node.id, content: this.node.content }).subscribe(() => {
        this.callbacks?.onContentUpdated?.(this.node.id, this.node.content);
      });
      NodeRenderer._persistTimers.delete(key);
    }, 400));
  }

  // ─── Column helpers ──────────────────────────

  /**
   * reflowColumn — lays out children of a column in-renderer.
   * Used only during drag/Todo-enter events inside the renderer itself.
   * The board-level layoutColumns() is the authoritative pass after drop.
   */
  private reflowColumn(columnNode: any, animate = false): void {
    const colGroup = columnNode._group as Konva.Group;
    if (!colGroup) return;

    // Z-ORDER: column background must be below its children
    colGroup.moveToBottom();

    const children = this.nodes
      .filter(n => n.parentId === columnNode.id)
      .sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0));
    let y = 60;
    children.forEach(child => {
      const g = child._group as Konva.Group; if (!g) return;
      this.syncNodeWidthToColumn(child);
      // Z-ORDER: each child above the column
      g.moveToTop();
      const targetX = colGroup.x() + 10, targetY = colGroup.y() + y;
      if (animate) new Konva.Tween({ node: g, duration: 0.22, easing: Konva.Easings.EaseInOut, x: targetX, y: targetY }).play();
      else g.position({ x: targetX, y: targetY });
      child.positionX = targetX;
      child.positionY = targetY;
      const ch = (g.findOne('.node-bg') as Konva.Rect)?.height() || child.height || 100;
      child.height = ch;
      y += ch + 10;
    });
    const newHeight = Math.max(140, y + 10);
    const colBg = colGroup.findOne<Konva.Rect>('.node-bg');
    colBg?.height(newHeight);
    (colGroup.findOne('.column-content') as Konva.Rect)?.height(newHeight - 60);
    columnNode.height = newHeight;
    if (colBg) this.repositionResizeHandle(colGroup, colBg);
    this.updateColumnCount(columnNode);
    this.layer.batchDraw();
  }

  private updateColumnCount(columnNode: any): void {
    const colGroup  = columnNode._group as Konva.Group; if (!colGroup) return;
    const countText = colGroup.findOne('.column-count') as Konva.Text; if (!countText) return;
    const children  = this.nodes.filter(n => n.parentId === columnNode.id);
    const cardCount = children.filter(n => n.type === NodeType.Note || n.type === NodeType.Todo).length;
    const docCount  = children.filter(n => n.type === NodeType.Document).length;
    const parts: string[] = [];
    if (cardCount > 0) parts.push(`${cardCount} cards`);
    if (docCount  > 0) parts.push(`${docCount} documents`);
    if (parts.length === 0) countText.hide();
    else { countText.show(); countText.text(parts.join(', ')); }
    this.layer.batchDraw();
  }

  private syncNodeWidthToColumn(node: any): void {
    if (!node.parentId) return;
    const parent = this.nodes.find(n => n.id === node.parentId); if (!parent) return;
    const g = node._group as Konva.Group; if (!g) return;
    const newWidth = parent.width - 20;
    const bg = g.findOne('.node-bg') as Konva.Rect; if (bg) bg.width(newWidth);
    g.find('Text').forEach((t: any) => {
      const txt = t as Konva.Text;
      if (txt.name() === 'column-title' || txt.name() === 'column-count') return;
      txt.width?.(newWidth - 20);
    });
    if (node.type === NodeType.Document) {
      (g.findOne('.doc-title') as Konva.Text)?.width(newWidth - 90);
      node.height = 75;
    }
    if (node.type === NodeType.Todo) {
      g.find('.todo-label').forEach((t: any) => t.width(newWidth - 64));
      g.find('Line').forEach((line: any) => line.points([16, line.points()[1], newWidth - 16, line.points()[3]]));
      // FIX: correct height formula
      const itemCount = (node.todoItems ?? []).length || 1;
      node.height = 10 * 2 + itemCount * 44;
    }
    node.width = newWidth;
  }

  // ─── Document helpers ────────────────────────

  private updateDocumentMode(group: Konva.Group, previewParentId?: string | null): void {
    const effectiveParentId = previewParentId !== undefined ? previewParentId : this.node.parentId;
    if (this.node._lastPreviewParentId === effectiveParentId) return;
    this.node._lastPreviewParentId = effectiveParentId;
    const bg    = group.findOne<Konva.Rect>('.node-bg');
    const icon  = group.findOne<Konva.Text>('.doc-icon');
    const title = group.findOne<Konva.Text>('.doc-title');
    if (!bg || !icon || !title) return;
    if (effectiveParentId) {
      const parent = this.nodes.find(n => n.id === effectiveParentId);
      const width  = parent ? parent.width - 20 : 180;
      const C = NodeRenderer.isDark ? DARK_C : LIGHT_C;
      const docBg   = C.docInCol;
      const docText = NodeRenderer.isDark ? '#e5e7eb' : '#1f2937';
      bg.setAttrs({ width, height: 80, fill: docBg, cornerRadius: 10, shadowColor: '#000', shadowBlur: 8, shadowOpacity: C.shadowOp, shadowOffset: { x: 0, y: 3 } });
      icon.setAttrs({ fontSize: 50, position: { x: 14, y: 18 } });
      title.setAttrs({ fontSize: 15, fill: docText, position: { x: 80, y: 35 }, width: width - 70, align: 'left' });
      this.node.height = 75;
    } else {
      bg.setAttrs({
        width: 110, height: 110, fill: 'rgba(255,255,255,0.01)', shadowBlur: 0,
        hitFunc: (ctx: any, shape: any) => { ctx.beginPath(); ctx.rect(0, 0, 110, 110); ctx.closePath(); ctx.fillStrokeShape(shape); },
      });
      icon.setAttrs({ fontSize: 70, position: { x: 5, y: 0 } });
      title.setAttrs({ fontSize: 14, position: { x: 0, y: 78 }, width: 110, align: 'center' });
      this.node.height = 110;
    }
    this.layer.batchDraw();
  }

  // ─── Column drop / reorder ───────────────────
  // FIX: full rework — correctly handles entering, exiting, and re-ordering
  // without corrupting model state.

  private handleColumnDrop(group: Konva.Group): void {
    const column      = this.callbacks?.findColumn?.(group);
    const oldParentId = this.node.parentId;
    const colNode     = column ? this.nodes.find(n => n._group === column) : null;
    // Signal board to block loadVisibleNodes while moveNode HTTP is in flight
    if (colNode || oldParentId) this.callbacks?.onMoveStart?.();

    // ── Case 1: dropped INTO a column ───────────────────
    if (colNode && this.node.type !== NodeType.Column) {
      // Re-order siblings (exclude self)
      const siblings = this.nodes
        .filter(n => n.parentId === colNode.id && n.id !== this.node.id)
        .sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0));

      // FIX: recalculate insert index at drop time using the dropped node's
      // actual Y position, NOT previewIndex which can be stale.
      // Compare center-Y of the dropped node against center-Y of each sibling.
      const droppedCY = group.y() + (this.node.height || 60) / 2;
      let newIndex = siblings.length; // default: append at end
      for (let i = 0; i < siblings.length; i++) {
        const sg = siblings[i]._group as Konva.Group;
        if (!sg) continue;
        const sibCY = sg.y() + (siblings[i].height || 60) / 2;
        if (droppedCY < sibCY) { newIndex = i; break; }
      }

      siblings.splice(newIndex, 0, this.node);
      siblings.forEach((n, i) => { n.orderIndex = i; });

      this.node.parentId   = colNode.id;
      this.node.orderIndex = newIndex;
      this.syncNodeWidthToColumn(this.node);

      // Persist to server; onMoveComplete triggers a fresh loadVisibleNodes so the
      // server-confirmed parentId is not overwritten by a stale viewport reload.
      this.nodeService.moveNode({
        nodeId: this.node.id,
        newParentId:   colNode.id,
        newOrderIndex: newIndex,
        positionX: 0,
        positionY: 0,
      }).subscribe({
        next: () => this.callbacks?.onMoveComplete?.(),
        error: () => this.callbacks?.onMoveComplete?.(),  // on error, still release the lock
      });

      // Notify board: colNode + movedNode for parentId/orderIndex broadcast
      requestAnimationFrame(() => {
        // Old column lost a child
        if (oldParentId && oldParentId !== colNode.id) {
          const oldCol = this.nodes.find(n => n.id === oldParentId);
          if (oldCol) {
            this.reflowColumn(oldCol, false);
            this.callbacks?.onColumnChanged?.(oldCol);
          }
        }
        // New column gained a child
        this.reflowColumn(colNode, false);
        this.callbacks?.onColumnChanged?.(colNode, this.node);

        if (this.node.type === NodeType.Document) this.updateDocumentMode(this.node._group);
        this.layer.batchDraw();
      });
    }

    // ── Case 2: dropped OUT of a column ─────────────────
    else if (!colNode && oldParentId) {
      // Remove from old column's sibling list and fix orderIndex of remaining siblings
      const oldCol = this.nodes.find(n => n.id === oldParentId);
      const siblings = this.nodes
        .filter(n => n.parentId === oldParentId && n.id !== this.node.id)
        .sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0));
      siblings.forEach((n, i) => { n.orderIndex = i; });

      this.node.parentId   = null;
      this.node.orderIndex = 0;
      this.node.positionX  = group.x();
      this.node.positionY  = group.y();

      this.nodeService.moveNode({
        nodeId: this.node.id,
        newParentId:   null,
        newOrderIndex: 0,
        positionX:     this.node.positionX,
        positionY:     this.node.positionY,
      }).subscribe({
        next: () => this.callbacks?.onMoveComplete?.(),
        error: () => this.callbacks?.onMoveComplete?.(),
      });

      requestAnimationFrame(() => {
        if (oldCol) {
          this.reflowColumn(oldCol, false);
          // Pass null as movedNode's new parent to signal "left column"
          this.callbacks?.onColumnChanged?.(oldCol, this.node);
        }
        if (this.node.type === NodeType.Document) this.updateDocumentMode(this.node._group);
        this.layer.batchDraw();
      });
    }

    // ── Case 3: already outside, moved to different position ──
    else if (!colNode && !oldParentId) {
      // Nothing to do for column membership; position already saved in onDragEnd
    }
  }

  // ─── Column child co-drag ────────────────────

  private lockChildrenToColumn(group: Konva.Group): void {
    if (this.node.type !== NodeType.Column) return;
    this._childGhosts.clear();
    this.nodes.filter(c => c.parentId === this.node.id).forEach(child => {
      const cg = child._group as Konva.Group; if (!cg) return;
      this._childGhosts.set(child.id, { group: cg, offsetX: cg.x() - group.x(), offsetY: cg.y() - group.y() });
    });
  }

  private moveChildrenWithColumn(group: Konva.Group): void {
    if (this.node.type !== NodeType.Column) return;
    this._childGhosts.forEach(({ group: cg, offsetX, offsetY }) => {
      cg.x(group.x() + offsetX);
      cg.y(group.y() + offsetY);
    });
  }

  private releaseChildrenFromColumn(): void { this._childGhosts.clear(); }

  // ─── Shadow perf toggle ──────────────────────

  private disableShadowsForDrag(selected: any[]): void {
    selected.forEach(n => {
      (n._group?.findOne('.node-bg') as Konva.Rect)?.shadowEnabled(false);
    });
  }

  private restoreShadowsAfterDrag(selected: any[]): void {
    selected.forEach(n => {
      (n._group?.findOne('.node-bg') as Konva.Rect)?.shadowEnabled(true);
    });
  }

  // ─── Core interaction wiring ─────────────────

  private attachNodeInteractions(group: Konva.Group): void {

    group.on('mouseenter', () => {
      this.callbacks?.setCursor?.('grab');
      if (!this.node.parentId && !group.getAttr('selected')) {
        const bg = group.findOne<Konva.Rect>('.node-bg');
        if (bg) { bg.shadowBlur(30); bg.shadowOpacity(0.55); this.layer.batchDraw(); }
      }
    });

    group.on('mouseleave', () => {
      this.callbacks?.setCursor?.('default');
      if (!this.node.parentId && !group.getAttr('selected')) {
        const bg = group.findOne<Konva.Rect>('.node-bg');
        if (bg) { bg.shadowBlur(14); bg.shadowOpacity(0.35); this.layer.batchDraw(); }
      }
    });

    group.on('click', (e) => {
      if ((e as any).cancelBubble) return;
      if (this.node.type === NodeType.Document) {
        this.callbacks?.onSelect?.(this.node, group, e);
        this.callbacks?.onOpenDocument?.(this.node);
        return;
      }
      const alreadySelected = this.callbacks?.isSelected?.(this.node.id);
      if (!alreadySelected) { this.callbacks?.onSelect?.(this.node, group, e); return; }
      const textNode = this.node._titleNode as Konva.Text;
      if (textNode) this.callbacks?.onStartEdit?.(this.node, textNode, group.getStage()?.getPointerPosition() ?? null);
    });

    group.on('dblclick', (e) => {
      if ((e as any).cancelBubble) return;
      if (this.node.type === NodeType.Document) this.callbacks?.onOpenDocument?.(this.node);
    });

    group.on('dragstart', () => {
      this._dragStarted   = true;
      this._lastDragX     = group.x();
      this._lastDragY     = group.y();

      this.callbacks?.setCursor?.('grabbing');
      this.nodes.forEach(n => n._group?.setAttr('isPrimaryDrag', false));
      group.setAttr('isPrimaryDrag', true);

      // Z-ORDER: if this node belongs to a column, push column to bottom
      // so the dragged node is always visually on top during drag.
      if (this.node.parentId) {
        const parentCol = this.nodes.find(n => n.id === this.node.parentId);
        if (parentCol?._group) (parentCol._group as Konva.Group).moveToBottom();
      }

      // Collect selected nodes — exclude column children whose parent column is also selected
      const selected = this.nodes.filter(n => {
        if (!n._group?.getAttr('selected')) return false;
        if (n.parentId) {
          const parentSel = this.nodes.find(p => p.id === n.parentId && p._group?.getAttr('selected'));
          if (parentSel) return false;
        }
        return true;
      });

      selected.forEach(n => {
        n._lastPreviewParentId = null;
        n._group?.moveToTop();
        if (n.type === NodeType.Column) {
          // Lock children before any movement so offsets are correct
          const nr = n._group as Konva.Group;
          this.nodes.filter(c => c.parentId === n.id).forEach(child => {
            const cg = child._group as Konva.Group; if (!cg) return;
            // Store offset relative to THIS column group
            if (!(n as any)._childGhosts) (n as any)._childGhosts = new Map();
            (n as any)._childGhosts.set(child.id, { group: cg, offsetX: cg.x() - nr.x(), offsetY: cg.y() - nr.y() });
            cg.moveToTop();
          });
        }
      });
      group.moveToTop();

      if (this.node.type === NodeType.Column) {
        this.lockChildrenToColumn(group);
        this.nodes.filter(c => c.parentId === this.node.id).forEach(child => child._group?.moveToTop());
      }

      NodeRenderer._multiDragActive = selected.length > 1;
      NodeRenderer._pendingDx       = 0;
      NodeRenderer._pendingDy       = 0;
      NodeRenderer._lastAppliedX    = group.x();
      NodeRenderer._lastAppliedY    = group.y();

      this.disableShadowsForDrag(selected);

      this.callbacks?.onDragStart?.();
      (window as any).showTrash?.();
    });

    group.on('dragmove', () => {
      if (!group.getAttr('isPrimaryDrag')) return;

      if (this.node.type === NodeType.Column) this.moveChildrenWithColumn(group);

      const dx = group.x() - NodeRenderer._lastAppliedX;
      const dy = group.y() - NodeRenderer._lastAppliedY;
      NodeRenderer._lastAppliedX = group.x();
      NodeRenderer._lastAppliedY = group.y();
      NodeRenderer._pendingDx   += dx;
      NodeRenderer._pendingDy   += dy;

      // Throttled collab broadcast for the primary node
      this.callbacks?.onDragMove?.(this.node.id, group.x(), group.y());

      if (this._dragRaf !== null) return;
      this._dragRaf = requestAnimationFrame(() => {
        this._dragRaf = null;

        const applyDx = NodeRenderer._pendingDx;
        const applyDy = NodeRenderer._pendingDy;
        NodeRenderer._pendingDx = 0;
        NodeRenderer._pendingDy = 0;

        if (NodeRenderer._multiDragActive && (applyDx !== 0 || applyDy !== 0)) {
          this.nodes.forEach(n => {
            if (n._group === group) return;
            if (!n._group?.getAttr('selected')) return;
            if (n.parentId) {
              const parentSel = this.nodes.find(p => p.id === n.parentId && p._group?.getAttr('selected'));
              if (parentSel) return;
            }
            const g = n._group as Konva.Group;
            if (!g) return;
            g.x(g.x() + applyDx);
            g.y(g.y() + applyDy);
            // Throttled broadcast for secondary nodes
            this.callbacks?.onDragMove?.(n.id, g.x(), g.y());
            // Move column children of secondary columns
            if (n.type === NodeType.Column) {
              this.nodes.filter(c => c.parentId === n.id).forEach(child => {
                const cg = child._group as Konva.Group;
                if (cg) { cg.x(cg.x() + applyDx); cg.y(cg.y() + applyDy); }
              });
            }
          });
        }

        this._processTrashDetection(group);

        if (!NodeRenderer._multiDragActive) {
          this._processColumnPreview(group);
        }

        this.layer.batchDraw();
      });
    });

    group.on('dragend', () => {
      if (!this._dragStarted) return;
      this._dragStarted = false;

      // Flush any remaining pending delta synchronously
      if (this._dragRaf !== null) { cancelAnimationFrame(this._dragRaf); this._dragRaf = null; }
      const finalDx = NodeRenderer._pendingDx;
      const finalDy = NodeRenderer._pendingDy;
      NodeRenderer._pendingDx = 0;
      NodeRenderer._pendingDy = 0;
      if (NodeRenderer._multiDragActive && (finalDx !== 0 || finalDy !== 0)) {
        this.nodes.forEach(n => {
          if (n._group === group || !n._group?.getAttr('selected')) return;
          if (n.parentId) {
            const parentSel = this.nodes.find(p => p.id === n.parentId && p._group?.getAttr('selected'));
            if (parentSel) return;
          }
          const g = n._group as Konva.Group;
          if (!g) return;
          g.x(g.x() + finalDx);
          g.y(g.y() + finalDy);
          if (n.type === NodeType.Column) {
            this.nodes.filter(c => c.parentId === n.id).forEach(child => {
              const cg = child._group as Konva.Group;
              if (cg) { cg.x(cg.x() + finalDx); cg.y(cg.y() + finalDy); }
            });
          }
        });
      }

      if (this.node.type === NodeType.Column) this.releaseChildrenFromColumn();

      this.callbacks?.setCursor?.('default');

      const selected = this.nodes.filter(n => n._group?.getAttr('selected'));
      this.restoreShadowsAfterDrag(selected);
      NodeRenderer._multiDragActive = false;

      this.callbacks?.onDragEnd?.();

      group.x(Math.round(group.x()));
      group.y(Math.round(group.y()));

      const isOverTrash = (window as any).__isOverTrash === true;
      (window as any).__isOverTrash = false;
      (window as any).setTrashHover?.(false);
      (window as any).hideTrash?.();

      if (isOverTrash) {
        const toDelete = selected.length > 0 ? selected : [this.node];
        this.callbacks?.onDeleteNodes?.(toDelete);
        this.callbacks?.showInsertLine?.(0, 0, 0);
        this.previewIndex = null; this.previewColumnId = null;
        return;
      }

      // Save positions for all directly moved nodes (not column children — they're layoutColumns'd)
      const movedNodes = new Set<any>();
      const goingToCol = !!this.callbacks?.findColumn?.(group) && this.node.type !== NodeType.Column;
      if (!goingToCol) movedNodes.add(this.node);
      selected.forEach(n => {
        if (n === this.node || !n._group || n.parentId) return;
        movedNodes.add(n);
      });

      movedNodes.forEach(n => {
        const g = n._group as Konva.Group; if (!g) return;
        n.positionX = g.x(); n.positionY = g.y();
        this.nodeService.updateLayout({ id: n.id, positionX: n.positionX, positionY: n.positionY }).subscribe();
      });

      this.handleColumnDrop(group);
      this.callbacks?.showInsertLine?.(0, 0, 0);
      this.previewIndex = null; this.previewColumnId = null;
    });
  }

  // ─── Trash detection ─────────────────────────

  private _processTrashDetection(group: Konva.Group): void {
    const trashZone = (window as any).__trashZone;
    if (!trashZone) return;
    const r       = group.getClientRect({ skipShadow: true });
    const nodeCX  = r.x + r.width  / 2, nodeCY  = r.y + r.height / 2;
    const trashCX = trashZone.x + trashZone.w / 2, trashCY = trashZone.y + trashZone.h / 2;
    const hit     = Math.hypot(nodeCX - trashCX, nodeCY - trashCY) < 90;
    (window as any).__isOverTrash = hit;
    (window as any).setTrashHover?.(hit);
  }

  // ─── Column insert preview ───────────────────

  private _processColumnPreview(group: Konva.Group): void {
    const pointer = this.callbacks?.getPointer?.();
    if (!pointer) { this.callbacks?.showInsertLine?.(0, 0, 0); return; }

    const column = this.callbacks?.findColumn?.(group);
    if (!column) {
      this.previewIndex    = null;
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
      const g = children[i]._group as Konva.Group; if (!g) continue;
      if (pointer.y < g.y() + (children[i].height || 60) / 2) { insertIndex = i; break; }
    }
    this.previewIndex    = insertIndex;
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
  }

  // ─── Utility ─────────────────────────────────

  private applyParentWidth(group: Konva.Group, bg: Konva.Rect, text: Konva.Text): void {
    if (!this.node.parentId) return;
    const parent = this.nodes.find(n => n.id === this.node.parentId); if (!parent) return;
    const nw = parent.width - 20;
    bg.width(nw); text.width(nw - 28); this.node.width = nw;
  }

  private createBaseGroup(node: any): Konva.Group {
    const group = new Konva.Group({ x: node.positionX, y: node.positionY, draggable: true, id: node.id });
    group.setAttr('selected', false);
    group.setAttr('isPrimaryDrag', false);
    return group;
  }
}