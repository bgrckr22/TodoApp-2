import Konva from 'konva';
import { NodeService } from '../../board/service/node.service';
import { NodeType } from '../../board/model/nodeType';
import { SelectionService } from '../../board/service/selection.service';


export class NodeRenderer {

    private group!: Konva.Group;
    private insertLine?: Konva.Rect;
    private previewIndex: number | null = null;
    private previewColumnId: string | null = null;

    constructor(
        private node: any,
        private layer: Konva.Layer,
        private nodeService: NodeService,
        private selectionService: SelectionService,
        private nodes: any[],
        private callbacks?: {
            onOpenDocument?: (node: any) => void;
            findColumn?: (group: Konva.Group) => Konva.Group | null;
            showInsertLine?: (y: number, w: number, x: number) => void;
            getPointer?: () => { x: number; y: number } | null;
            layout?: () => void;

            onSelect?: (node: any, group: Konva.Group, e: any) => void;
            onDragStart?: () => void;
            onDragEnd?: () => void;
        }
    ) { }


    render(): Konva.Group {

        switch (this.node.type) {
            case NodeType.Note:
                this.group = this.createNoteNode();
                break;

            case NodeType.Todo:
                this.group = this.createTodoNode();
                break;

            case NodeType.Column:
                this.group = this.createColumnNode();
                break;

            case NodeType.Document:
                this.group = this.createDocumentNode();
                break;

            default:
                this.group = this.createNoteNode();
        }

        this.layer.add(this.group);
        return this.group;
    }

    private createNoteNode(): Konva.Group {
        const group = this.createBaseGroup(this.node);
        const bg = new Konva.Rect({
            width: this.node.width || 240,
            height: this.node.height || 120,
            fill: this.node.color || '#facc15',
            cornerRadius: 12,
            name: 'node-bg'
        });
        const text = new Konva.Text({
            x: 14,
            y: 14,
            width: (this.node.width || 240) - 28,
            text: this.node.title || 'New Node',
            wrap: 'word'
        });

        this.node._titleNode = text;

        group.add(bg, text);

        if (this.node.parentId) {
            const parent = this.nodes.find(n => n.id === this.node.parentId);
            if (parent) {
                bg.width(parent.width - 20);
                text.width(parent.width - 40);
                this.node.width = parent.width - 20;
            }
        }

        this.addResizeHandle(group, bg);
        this.attachNodeInteractions(group);

        return group;
    }
    private createTodoNode(): Konva.Group {

        const group = this.createBaseGroup(this.node);
        const colors = this.getNodeColors(this.node);
        const width = this.node.width || 260;

        const bg = new Konva.Rect({
            width,
            height: this.node.height || 60,
            fill: '#1f2937',
            stroke: this.node.color || '#3b82f6',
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
            fill: this.node.isCompleted ? colors.primary : '#1f2937',
            cornerRadius: 4
        });

        checkbox.on('click', (e) => {
            e.cancelBubble = true;
            this.toggleTodo();
        });

        const label = new Konva.Text({
            x: 40,
            y: 20,
            width: width - 50,
            text: this.node.title || 'New Node',
            fontSize: 14,
            fill: this.node.isCompleted ? '#9ca3af' : '#ffffff'
        });

        this.node._titleNode = label;

        group.add(bg, checkbox, label);

        this.addResizeHandle(group, bg);
        this.attachNodeInteractions(group);

        return group;
    }
    private createColumnNode(): Konva.Group {

        const group = this.createBaseGroup(this.node);
        const width = this.node.width || 280;

        const container = new Konva.Rect({
            width,
            height: this.node.height || 200,
            fill: '#ffffff',
            cornerRadius: 14,
            name: 'node-bg'
        });

        const header = new Konva.Rect({
            width,
            height: 50,
            fill: this.node.color || '#3b82f6',
            cornerRadius: [14, 14, 0, 0],
            name: 'column-header'
        });

        const title = new Konva.Text({
            x: 14,
            y: 14,
            text: this.node.title || 'Column',
            fontSize: 15,
            fill: '#fff'
        });

        const contentArea = new Konva.Rect({
            x: 8,
            y: 60,
            width: width - 16,
            height: (this.node.height || 200) - 68,
            fill: '#f1f1f1',
            name: 'column-content'
        });

        this.node._titleNode = title;

        group.add(container, header, title, contentArea);

        this.addHorizontalResize(group, container, contentArea, this.node);
        this.attachNodeInteractions(group);

        setTimeout(() => this.reflowColumn(this.node));

        return group;
    }
    private createDocumentNode(): Konva.Group {

        const group = this.createBaseGroup(this.node);
        const colors = this.getNodeColors(this.node);

        const bg = new Konva.Rect({
            name: 'node-bg',
            fill: 'transparent'
        });

        const icon = new Konva.Text({
            text: '📄',
            name: 'doc-icon'
        });

        const title = new Konva.Text({
            text: this.node.title || 'Document',
            name: 'doc-title',
            fill: colors.primary
        });

        this.node._titleNode = title;

        group.add(bg, icon, title);

        this.updateDocumentMode(group);
        this.attachNodeInteractions(group);
        group.on('dblclick', () => {
            this.callbacks?.onOpenDocument?.(this.node);
        });
        return group;
    }
    private updateDocumentMode(group: Konva.Group, previewParentId?: string | null) {

        const effectiveParentId =
            previewParentId !== undefined
                ? previewParentId
                : this.node.parentId;

        const isInside = !!effectiveParentId;

        const bg = group.findOne('.node-bg') as Konva.Rect;
        const icon = group.findOne('.doc-icon') as Konva.Text;
        const title = group.findOne('.doc-title') as Konva.Text;

        if (!bg || !icon || !title) return;

        // =========================
        // 🟩 COLUMN İÇİ (LIST ITEM - DAHA DOLGUN)
        // =========================
        if (isInside) {

            const parent = this.nodes.find(n => n.id === effectiveParentId);
            const width = parent ? parent.width - 20 : 180;

            // 🔥 BG (artık görünür)
            bg.width(width);
            bg.height(80);
            bg.fill('#f1f1f1'); // hafif gri
            bg.cornerRadius(10);


            // 🔥 hafif shadow
            bg.shadowColor('#000');
            bg.shadowBlur(6);
            bg.shadowOpacity(0.08);
            bg.shadowOffset({ x: 0, y: 2 });

            // 🔥 ICON (küçülmedi)
            icon.fontSize(50);
            icon.position({ x: 14, y: 18 });

            // 🔥 TEXT
            title.fontSize(15);
            title.position({ x: 80, y: 35 });
            title.width(width - 70);
            title.align('left');

            this.node.height = 75;
        }

        // =========================
        // 🟦 DIŞARDA (UZAY MODE - TRANSPARENT)
        // =========================
        else {

            bg.width(110);
            bg.height(110);

            // 🔥 tamamen transparent
            bg.fill('transparent');
            bg.shadowBlur(0);

            // 🔥 ICON (büyük)
            icon.fontSize(70);
            icon.position({ x: 5, y: 0 });

            // 🔥 TEXT
            title.fontSize(14);
            title.position({ x: 0, y: 78 });
            title.width(110);
            title.align('center');

            this.node.height = 110;
        }

        this.layer.batchDraw();
    }

    private reflowColumn(columnNode: any) {

        const colGroup = columnNode._group;
        if (!colGroup) return;

        const children = this.nodes
            .filter(n => n.parentId === columnNode.id)
            .sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0));

        let y = 60;

        children.forEach(child => {

            const g = child._group;
            if (!g) return;

            this.syncNodeWidthToColumn(child);
            g.moveToTop();
            const height = child.height || 80;

            g.position({
                x: colGroup.x() + 10,
                y: colGroup.y() + y
            });

            y += height + 10;
        });

        const newHeight = Math.max(120, y + 10);

        const bg = colGroup.findOne('.node-bg') as Konva.Rect;
        const content = colGroup.findOne('.column-content') as Konva.Rect;

        if (bg) bg.height(newHeight);
        if (content) content.height(newHeight - 60);

        columnNode.height = newHeight;

        this.layer.batchDraw();
    }
    private attachNodeInteractions(group: Konva.Group) {

        group.on('dragstart', () => {

            group.moveToTop();

            (group as any)._lastX = group.x();
            (group as any)._lastY = group.y();

            this.callbacks?.onDragStart?.();

            if (this.node.type === NodeType.Column) {

                const children = this.nodes.filter(n => n.parentId === this.node.id);

                children.forEach(child => {
                    const g = child._group;
                    if (!g) return;

                    g.moveToTop();
                    (g as any)._lastX = g.x();
                    (g as any)._lastY = g.y();
                });
            }
        });

        group.on('dragmove', () => {

            const dx = group.x() - (group as any)._lastX;
            const dy = group.y() - (group as any)._lastY;

            (group as any)._lastX = group.x();
            (group as any)._lastY = group.y();

            // sadece preview
            if (this.node.type === NodeType.Document) {

                const column = this.callbacks?.findColumn?.(group);

                const previewParentId = column
                    ? this.nodes.find(n => n._group === column)?.id
                    : null;

                this.updateDocumentMode(group, previewParentId);
            }
            const selected = this.nodes
                .filter(n => n._group?.getAttr('selected'))
                .map(n => n._group)
                .filter(g => g !== group);

            selected.forEach(g => {
                g.moveToTop();
                g.x(g.x() + dx);
                g.y(g.y() + dy);
            });

            const column = this.callbacks?.findColumn?.(group);

            if (column && this.node.type !== NodeType.Column) {

                const colNode = this.nodes.find(n => n._group === column);
                if (!colNode) return;

                const pointer = this.callbacks?.getPointer?.();
                if (!pointer) return;

                const siblings = this.nodes
                    .filter(n => n.parentId === colNode.id && n.id !== this.node.id)
                    .sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0));

                let index = siblings.length;
                let lineY = column.y() + 60; // fallback

                for (let i = 0; i < siblings.length; i++) {

                    const g = siblings[i]._group;

                    // 🔥 ABSOLUTE Y yerine LOCAL Y kullan
                    const top = g.y();
                    const height = siblings[i].height || g.height();

                    const mid = top + height / 2;

                    if (pointer.y < mid) {
                        index = i;
                        lineY = top;
                        break;
                    } else {
                        lineY = top + height;
                    }
                }

                this.ensureInsertLine();

                this.insertLine!.width(colNode.width - 20);
                this.insertLine!.position({
                    x: column.x() + 10,
                    y: lineY - 2
                });

                this.insertLine!.show();
                this.insertLine!.moveToTop();

                this.previewIndex = index;
                this.previewColumnId = colNode.id;

            } else {
                if (this.insertLine) this.insertLine.hide();
                this.previewIndex = null;
                this.previewColumnId = null;
            }




            if (this.node.type === NodeType.Column) {

                const children = this.nodes.filter(n => n.parentId === this.node.id);

                children.forEach(child => {
                    const g = child._group;
                    if (!g) return;

                    g.moveToTop();
                    g.x(g.x() + dx);
                    g.y(g.y() + dy);
                });
            }

            this.layer.batchDraw();
        });
        group.on('mouseenter', () => {

            const bg = group.findOne('.node-bg') as Konva.Rect;

            if (!bg) return;

            // sadece dışarıda hover glow
            if (!this.node.parentId) {
                bg.shadowBlur(30);
                bg.shadowOpacity(0.25);
            }

            this.layer.batchDraw();
        });

        group.on('mouseleave', () => {

            const bg = group.findOne('.node-bg') as Konva.Rect;

            if (!bg) return;

            if (!this.node.parentId) {
                bg.shadowBlur(20);
                bg.shadowOpacity(0.15);
            }

            this.layer.batchDraw();
        });
        group.on('dragend', () => {

            this.callbacks?.onDragEnd?.();

            const selected = this.nodes.filter(n => n._group?.getAttr('selected'));

            selected.forEach(n => {

                const g = n._group;

                n.positionX = g.x();
                n.positionY = g.y();

                this.nodeService.updateLayout({
                    id: n.id,
                    positionX: n.positionX,
                    positionY: n.positionY
                }).subscribe();
            });

            this.handleColumnDrop(group);
            if (this.insertLine) this.insertLine.hide();
            this.previewIndex = null;
            this.previewColumnId = null;
        });
    }
    private handleColumnDrop(group: Konva.Group) {

        const column = this.callbacks?.findColumn?.(group);
        const oldParentId = this.node.parentId;

        // =========================
        // 🟦 COLUMN İÇİNE DROP
        // =========================
        if (column && this.node.type !== NodeType.Column) {

            const colNode = this.nodes.find(n => n._group === column);
            if (!colNode) return;

            // 🔥 siblings (doğru liste)
            const siblings = this.nodes
                .filter(n => n.parentId === colNode.id && n.id !== this.node.id)
                .sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0));

            // 🔥 preview index (TEK SOURCE OF TRUTH)
            let newIndex = this.previewIndex ?? siblings.length;

            // 🔥 SAFETY (index taşması)
            if (newIndex < 0) newIndex = 0;
            if (newIndex > siblings.length) newIndex = siblings.length;

            // 🔥 TÜM LİSTEYİ YENİDEN KUR
            const updated = [...siblings];

            // (node zaten siblings'ta yok ama garanti olsun)
            const existingIndex = updated.findIndex(n => n.id === this.node.id);
            if (existingIndex !== -1) {
                updated.splice(existingIndex, 1);
            }

            // 🔥 YENİ YERE EKLE
            updated.splice(newIndex, 0, this.node);

            // 🔥 ORDER INDEX RESET (EN KRİTİK FIX)
            updated.forEach((n, i) => {
                n.orderIndex = i;
            });

            // 🔥 STATE
            this.node.parentId = colNode.id;
            this.node.orderIndex = newIndex;

            this.node.positionX = group.x() - column.x();
            this.node.positionY = group.y() - column.y();

            // 🔥 WIDTH SYNC
            this.syncNodeWidthToColumn(this.node);

            // 🔥 UI REFLOW
            this.reflowColumn(colNode);

            // 🔥 BACKEND
            this.nodeService.moveNode({
                nodeId: this.node.id,
                newParentId: colNode.id,
                newOrderIndex: newIndex,
                positionX: this.node.positionX,
                positionY: this.node.positionY
            }).subscribe();
        }

        // =========================
        // 🔴 COLUMN DIŞINA DROP
        // =========================
        else if (!column && this.node.parentId) {

            this.node.parentId = null;
            this.node.orderIndex = 0;

            this.node.positionX = group.x();
            this.node.positionY = group.y();

            this.nodeService.moveNode({
                nodeId: this.node.id,
                newParentId: null,
                newOrderIndex: 0,
                positionX: this.node.positionX,
                positionY: this.node.positionY
            }).subscribe();
        }

        // 🔥 HER İKİ COLUMN'U GÜNCELLE
        if (oldParentId) {
            const oldCol = this.nodes.find(n => n.id === oldParentId);
            if (oldCol) this.reflowColumn(oldCol);
        }

        if (this.node.parentId) {
            const newCol = this.nodes.find(n => n.id === this.node.parentId);
            if (newCol) this.reflowColumn(newCol);
        }
    }

    private syncNodeWidthToColumn(node: any) {

        if (!node.parentId) return;

        const parent = this.nodes.find(n => n.id === node.parentId);
        if (!parent) return;

        const g = node._group;
        if (!g) return;

        const bg = g.findOne('.node-bg') as Konva.Rect;
        const texts = g.find('Text');

        const newWidth = parent.width - 20;

        if (bg) bg.width(newWidth);

        texts.forEach((t: any) => {
            if (t.width) t.width(newWidth - 20);
        });

        node.width = newWidth;
    }

    private createBaseGroup(node: any): Konva.Group {
        return new Konva.Group({
            x: node.positionX,
            y: node.positionY,
            draggable: true,
            id: node.id
        });
    }
    private getNodeColors(node: any) {
        return {
            primary: node.color || '#3b82f6'
        };
    }

    addHorizontalResize(
        group: Konva.Group,
        container: Konva.Rect,
        content: Konva.Rect,
        node: any
    ) {

        let isResizing = false;

        const handle = new Konva.Rect({
            x: container.width() - 4,
            y: container.height() / 2 - 20,
            width: 8,
            height: 40,
            fill: '#3b82f6',
            cornerRadius: 4,
            draggable: true,
            name: 'resize-handle-x'
        });

        handle.hide();

        // hover show
        group.on('mouseenter', () => {
            handle.show();
            this.layer.batchDraw();
        });

        group.on('mouseleave', () => {
            if (!isResizing) {
                handle.hide();
                this.layer.batchDraw();
            }
        });

        // resize start
        handle.on('dragstart', () => {
            isResizing = true;
        });

        // resizing
        handle.on('dragmove', () => {

            let newWidth = handle.x();

            if (newWidth < 200) newWidth = 200;

            // main container
            container.width(newWidth);

            // content alanı
            content.width(newWidth - 16);

            // header varsa güncelle
            const header = group.findOne('.column-header') as Konva.Rect;
            if (header) header.width(newWidth);

            // handle pozisyon fix
            handle.x(newWidth - 4);

            node.width = newWidth;

            // 🔥 CHILDREN REALTIME RESIZE
            const children = this.nodes.filter(n => n.parentId === node.id);

            children.forEach(child => {

                const g = child._group;
                if (!g) return;

                const bg = g.findOne('.node-bg') as Konva.Rect;

                if (bg) {
                    bg.width(newWidth - 20);
                    child.width = newWidth - 20;
                }

                const texts = g.find('Text');

                texts.forEach((t: any) => {
                    if (t.width && typeof t.width === 'function') {
                        t.width(newWidth - 40);
                    }
                });
            });

            this.layer.batchDraw();
        });

        // resize end
        handle.on('dragend', () => {

            isResizing = false;

            this.nodeService.updateLayout({
                id: node.id,
                width: node.width,
                positionX: group.x(),
                positionY: group.y()
            }).subscribe();
        });

        group.add(handle);
    }
    addResizeHandle(group: Konva.Group, background: Konva.Rect) {

        let isResizing = false;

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
            resizeHandle.show();
            this.layer.batchDraw();
        });

        group.on('mouseleave', () => {
            if (!isResizing) {
                background.strokeWidth(0);
                resizeHandle.hide();
                this.layer.batchDraw();
            }
        });

        resizeHandle.on('dragstart', () => {
            isResizing = true;
        });

        resizeHandle.on('dragmove', () => {
            let newWidth = resizeHandle.x();
            let newHeight = resizeHandle.y();
            if (newWidth < 120) newWidth = 120;
            if (newHeight < 60) newHeight = 60;
            background.width(newWidth);
            background.height(newHeight);
            resizeHandle.position({
                x: newWidth,
                y: newHeight
            });

            this.node.width = newWidth;
            this.node.height = newHeight;
            this.layer.batchDraw();
        });

        resizeHandle.on('dragend', () => {
            isResizing = false;
            this.nodeService.updateLayout({
                id: this.node.id,
                width: this.node.width,
                height: this.node.height,
                positionX: group.x(),
                positionY: group.y()
            }).subscribe();
        });

        group.add(resizeHandle);
    }
    private ensureInsertLine() {

        if (this.insertLine) return;

        this.insertLine = new Konva.Rect({
            height: 4,
            fill: '#3b82f6',
            cornerRadius: 4,
            listening: false,
            opacity: 0.9,
            shadowColor: '#3b82f6',
            shadowBlur: 10
        });

        this.layer.add(this.insertLine);
    }
    private toggleTodo() {

        this.node.isCompleted = !this.node.isCompleted;

        const group = this.node._group;

        const checkbox = group.findOne('.todo-checkbox') as Konva.Rect;
        const label = this.node._titleNode as Konva.Text;

        if (checkbox) {
            checkbox.fill(this.node.isCompleted ? this.node.color : '#1f2937');
        }

        if (label) {
            label.fill(this.node.isCompleted ? '#9ca3af' : '#ffffff');
        }

        this.layer.batchDraw();

        this.nodeService.updateContent({
            id: this.node.id,
            isCompleted: this.node.isCompleted
        }).subscribe();
    }
    applyColor() {

        const group = this.node._group;

        if (!group) return;

        switch (this.node.type) {

            case NodeType.Note: {
                const bg = group.findOne('.node-bg') as Konva.Rect;
                if (bg) bg.fill(this.node.color);
                break;
            }

            case NodeType.Todo: {
                const bg = group.findOne('.node-bg') as Konva.Rect;
                const checkbox = group.findOne('.todo-checkbox') as Konva.Rect;

                if (bg) bg.stroke(this.node.color);

                if (checkbox) {
                    checkbox.stroke(this.node.color);
                    checkbox.fill(this.node.isCompleted ? this.node.color : '#1f2937');
                }

                break;
            }

            case NodeType.Column: {
                const header = group.findOne('.column-header') as Konva.Rect;
                if (header) header.fill(this.node.color);
                break;
            }

            case NodeType.Document: {
                this.node._titleNode?.fill(this.node.color);
                break;
            }
        }

        this.layer.batchDraw();
    }
}