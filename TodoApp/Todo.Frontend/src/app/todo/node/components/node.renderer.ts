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
            onStartEdit?: (
                node: any,
                textNode: Konva.Text,
                pointer: { x: number; y: number } | null
            ) => void;
            // 🔥 Trash
            onDeleteNodes?: (nodes: any[]) => void;
        }
    ) { }


    render(): Konva.Group {
        switch (this.node.type) {
            case NodeType.Note: this.group = this.createNoteNode(); break;
            case NodeType.Todo: this.group = this.createTodoNode(); break;
            case NodeType.Column: this.group = this.createColumnNode(); break;
            case NodeType.Document: this.group = this.createDocumentNode(); break;
            default: this.group = this.createNoteNode();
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
            x: 14, y: 14,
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
        this.bindCommonEvents(group);
        this.addResizeHandle(group, bg);
        this.attachNodeInteractions(group);
        return group;
    }

    private createTodoNode(): Konva.Group {
        const group = this.createBaseGroup(this.node);
        const colors = this.getNodeColors(this.node);
        const width = this.node.width || 260;
        const bg = new Konva.Rect({
            width, height: this.node.height || 60,
            fill: '#1f2937', stroke: this.node.color || '#3b82f6',
            name: 'node-bg', strokeWidth: 1.2, cornerRadius: 10
        });
        const checkbox = new Konva.Rect({
            x: 14, y: 22, width: 16, height: 16,
            stroke: colors.primary, name: 'todo-checkbox',
            fill: this.node.isCompleted ? colors.primary : '#1f2937',
            cornerRadius: 4
        });
        checkbox.on('click', (e) => { e.cancelBubble = true; this.toggleTodo(); });
        const label = new Konva.Text({
            x: 40, y: 20, width: width - 50,
            text: this.node.title || 'New Node',
            fontSize: 14,
            fill: this.node.isCompleted ? '#9ca3af' : '#ffffff'
        });
        this.node._titleNode = label;
        group.add(bg, checkbox, label);
        this.bindCommonEvents(group);
        this.addResizeHandle(group, bg);
        this.attachNodeInteractions(group);
        return group;
    }

    private createColumnNode(): Konva.Group {
        const group = this.createBaseGroup(this.node);
        const width = this.node.width || 280;
        const container = new Konva.Rect({
            width, height: this.node.height || 200,
            fill: '#ffffff', cornerRadius: 14,
            shadowColor: '#000', shadowBlur: 10, shadowOpacity: 0.08,
            shadowOffset: { x: 0, y: 4 }, name: 'node-bg'
        });
        const topLine = new Konva.Rect({
            width, height: 4,
            fill: this.node.color || '#ef4444',
            cornerRadius: [14, 14, 0, 0], name: 'column-top-line'
        });
        const title = new Konva.Text({
            y: 12, width, text: this.node.title || 'Column',
            fontSize: 16, fontStyle: 'bold', fill: '#1f2937',
            align: 'center', name: 'column-title'
        });
        const countText = new Konva.Text({
            y: 32, width, fontSize: 13, fill: '#6b7280',
            align: 'center', name: 'column-count'
        });
        const contentArea = new Konva.Rect({
            x: 8, y: 60, width: width - 16,
            height: (this.node.height || 200) - 68,
            fill: '#f3f4f6', cornerRadius: 10, name: 'column-content'
        });
        this.node._titleNode = title;
        group.add(container, topLine, title, countText, contentArea);
        this.bindCommonEvents(group);
        this.addHorizontalResize(group, container, contentArea, this.node);
        this.attachNodeInteractions(group);
        setTimeout(() => { this.reflowColumn(this.node); this.updateColumnCount(this.node); });
        return group;
    }

    private createDocumentNode(): Konva.Group {
        const group = this.createBaseGroup(this.node);
        const colors = this.getNodeColors(this.node);
        const bg = new Konva.Rect({ name: 'node-bg', fill: 'transparent' });
        const icon = new Konva.Text({ text: '📄', name: 'doc-icon' });
        const title = new Konva.Text({ text: this.node.title || 'Document', name: 'doc-title', fill: colors.primary });
        this.node._titleNode = title;
        group.add(bg, icon, title);
        this.updateDocumentMode(group);
        this.bindCommonEvents(group);
        this.attachNodeInteractions(group);
        group.on('dblclick', () => { this.callbacks?.onOpenDocument?.(this.node); });
        return group;
    }

    private attachNodeInteractions(group: Konva.Group) {

        group.on('click', (e) => {
            const alreadySelected = group.getAttr('selected');
            const multi = e.evt.ctrlKey || e.evt.metaKey;
            if (alreadySelected && !multi) {
                const textNode = this.node._titleNode;
                if (!textNode) return;
                const stage = group.getStage();
                const pointer = stage?.getPointerPosition() ?? null;
                this.callbacks?.onStartEdit?.(this.node, textNode, pointer);
                e.cancelBubble = true;
                return;
            }
            this.callbacks?.onSelect?.(this.node, group, e);
        });

        // =============================================
        // DRAGSTART
        // =============================================
        group.on('dragstart', () => {
            // 🔥 yarı opak
            group.opacity(0.85);

            this.nodes.forEach(n => n._group?.setAttr('isPrimaryDrag', false));
            group.setAttr('isPrimaryDrag', true);

            const selected = this.nodes.filter(n => n._group?.getAttr('selected'));

            // Seçili column'ların children'larını üste al
            selected.forEach(n => {
                n._group?.moveToTop();
                if (n.type === NodeType.Column) {
                    this.nodes.filter(c => c.parentId === n.id)
                        .forEach(child => child._group?.moveToTop());
                }
            });

            // Bu node column ise children'larını üste al
            if (this.node.type === NodeType.Column) {
                this.nodes.filter(c => c.parentId === this.node.id)
                    .forEach(child => child._group?.moveToTop());
            }

            // 🔥 Sürüklenen node'u HEPSİNİN üstüne al
            group.moveToTop();

            (group as any)._lastX = group.x();
            (group as any)._lastY = group.y();

            this.callbacks?.onDragStart?.();
            (window as any).showTrash?.();
        });

        // =============================================
        // DRAGMOVE
        // =============================================
        group.on('dragmove', () => {
            if (!group.getAttr('isPrimaryDrag')) return;

            const dx = group.x() - (group as any)._lastX;
            const dy = group.y() - (group as any)._lastY;
            (group as any)._lastX = group.x();
            (group as any)._lastY = group.y();

            const selected = this.nodes.filter(n => n._group?.getAttr('selected'));

            // Multi-select: diğerlerini de taşı
            selected.forEach(n => {
                if (n._group === group) return;
                const g = n._group; if (!g) return;
                g.x(g.x() + dx); g.y(g.y() + dy);
            });

            // Seçili column'ların children'larını taşı
            selected.forEach(n => {
                if (n.type !== NodeType.Column) return;
                this.nodes.filter(c => c.parentId === n.id).forEach(child => {
                    if (child._group?.getAttr('selected')) return;
                    const g = child._group; if (!g) return;
                    g.x(g.x() + dx); g.y(g.y() + dy);
                });
            });

            // 🔥 Tekli column sürükleme: children'ları taşı
            if (this.node.type === NodeType.Column && selected.length <= 1) {
                this.nodes.filter(c => c.parentId === this.node.id).forEach(child => {
                    if (child._group?.getAttr('selected')) return;
                    const g = child._group; if (!g) return;
                    g.x(g.x() + dx); g.y(g.y() + dy);
                });
            }

            // 🔥 TRASH HIT TEST
            const trashZone = (window as any).__trashZone;
            if (trashZone) {
                const gRect = group.getClientRect();
                const hit =
                    gRect.x < trashZone.x + trashZone.w &&
                    gRect.x + gRect.width > trashZone.x &&
                    gRect.y < trashZone.y + trashZone.h &&
                    gRect.y + gRect.height > trashZone.y;
                (window as any).__isOverTrash = hit;
                (window as any).setTrashHover?.(hit);
            }

            // Insert line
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

            let index = children.length;
            for (let i = 0; i < children.length; i++) {
                const g = children[i]._group; if (!g) continue;
                if (pointer.y < g.y() + (children[i].height || 60) / 2) { index = i; break; }
            }

            this.previewIndex = index;
            this.previewColumnId = colNode.id;

            let lineY = column.y() + 60;
            if (children.length > 0) {
                if (index === children.length) {
                    const last = children[children.length - 1];
                    if (last._group) lineY = last._group.y() + (last.height || 60) + 5;
                } else {
                    if (children[index]._group) lineY = children[index]._group.y() - 5;
                }
            }

            this.callbacks?.showInsertLine?.(lineY, colNode.width - 20, column.x() + 10);
            this.layer.batchDraw();
        });

        group.on('mouseenter', () => {
            const bg = group.findOne('.node-bg') as Konva.Rect;
            if (!bg || this.node.parentId) return;
            bg.shadowBlur(30); bg.shadowOpacity(0.25);
            this.layer.batchDraw();
        });

        group.on('mouseleave', () => {
            const bg = group.findOne('.node-bg') as Konva.Rect;
            if (!bg || this.node.parentId) return;
            bg.shadowBlur(20); bg.shadowOpacity(0.15);
            this.layer.batchDraw();
        });

        // =============================================
        // DRAGEND
        // =============================================
        group.on('dragend', () => {
            this.callbacks?.onDragEnd?.();
            group.opacity(1);

            (window as any).setTrashHover?.(false);
            (window as any).hideTrash?.();

            // 🔥 TRASH DROP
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
                const g = n._group;
                n.positionX = g.x(); n.positionY = g.y();
                this.nodeService.updateLayout({ id: n.id, positionX: n.positionX, positionY: n.positionY }).subscribe();
            });

            if (!group.getAttr('selected')) {
                this.node.positionX = group.x(); this.node.positionY = group.y();
                this.nodeService.updateLayout({ id: this.node.id, positionX: this.node.positionX, positionY: this.node.positionY }).subscribe();
            }

            if (this.node.type === NodeType.Column) {
                this.nodes.filter(c => c.parentId === this.node.id).forEach(child => {
                    const g = child._group; if (!g) return;
                    child.positionX = g.x(); child.positionY = g.y();
                    this.nodeService.updateLayout({ id: child.id, positionX: child.positionX, positionY: child.positionY }).subscribe();
                });
                this.reflowColumn(this.node);
            }

            selected.forEach(n => {
                if (n.type !== NodeType.Column) return;
                this.nodes.filter(c => c.parentId === n.id).forEach(child => {
                    const g = child._group; if (!g) return;
                    child.positionX = g.x(); child.positionY = g.y();
                    this.nodeService.updateLayout({ id: child.id, positionX: child.positionX, positionY: child.positionY }).subscribe();
                });
                this.reflowColumn(n);
            });

            this.handleColumnDrop(group);

            this.callbacks?.showInsertLine?.(0, 0, 0);
            this.previewIndex = null;
            this.previewColumnId = null;

            if (this.node.parentId) {
                const col = this.nodes.find(n => n.id === this.node.parentId);
                if (col) this.reflowColumn(col);
            }
        });
    }

    private handleColumnDrop(group: Konva.Group) {
        const column = this.callbacks?.findColumn?.(group);
        const oldParentId = this.node.parentId;

        if (column && this.node.type !== NodeType.Column) {
            const colNode = this.nodes.find(n => n._group === column);
            if (!colNode) return;
            const siblings = this.nodes
                .filter(n => n.parentId === colNode.id && n.id !== this.node.id)
                .sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0));
            let newIndex = this.previewIndex ?? siblings.length;
            if (newIndex < 0) newIndex = 0;
            if (newIndex > siblings.length) newIndex = siblings.length;
            const updated = [...siblings];
            const ei = updated.findIndex(n => n.id === this.node.id);
            if (ei !== -1) updated.splice(ei, 1);
            updated.splice(newIndex, 0, this.node);
            updated.forEach((n, i) => { n.orderIndex = i; });
            this.node.parentId = colNode.id;
            this.node.orderIndex = newIndex;
            this.node.positionX = group.x() - column.x();
            this.node.positionY = group.y() - column.y();
            this.syncNodeWidthToColumn(this.node);
            this.reflowColumn(colNode);
            this.nodeService.moveNode({ nodeId: this.node.id, newParentId: colNode.id, newOrderIndex: newIndex, positionX: this.node.positionX, positionY: this.node.positionY }).subscribe();
        } else if (!column && this.node.parentId) {
            this.node.parentId = null;
            this.node.orderIndex = 0;
            this.node.positionX = group.x();
            this.node.positionY = group.y();
            this.nodeService.moveNode({ nodeId: this.node.id, newParentId: null, newOrderIndex: 0, positionX: this.node.positionX, positionY: this.node.positionY }).subscribe();
        }

        if (oldParentId) {
            const oldCol = this.nodes.find(n => n.id === oldParentId);
            if (oldCol) this.reflowColumn(oldCol);
        }
        if (this.node.parentId) {
            const newCol = this.nodes.find(n => n.id === this.node.parentId);
            if (newCol) this.reflowColumn(newCol);
        }
    }

    private updateDocumentMode(group: Konva.Group, previewParentId?: string | null) {
        const effectiveParentId = previewParentId !== undefined ? previewParentId : this.node.parentId;
        const isInside = !!effectiveParentId;
        const bg = group.findOne('.node-bg') as Konva.Rect;
        const icon = group.findOne('.doc-icon') as Konva.Text;
        const title = group.findOne('.doc-title') as Konva.Text;
        if (!bg || !icon || !title) return;
        if (isInside) {
            const parent = this.nodes.find(n => n.id === effectiveParentId);
            const width = parent ? parent.width - 20 : 180;
            bg.width(width); bg.height(80); bg.fill('#f1f1f1'); bg.cornerRadius(10);
            bg.shadowColor('#000'); bg.shadowBlur(6); bg.shadowOpacity(0.08); bg.shadowOffset({ x: 0, y: 2 });
            icon.fontSize(50); icon.position({ x: 14, y: 18 });
            title.fontSize(15); title.position({ x: 80, y: 35 }); title.width(width - 70); title.align('left');
            this.node.height = 75;
        } else {
            bg.width(110); bg.height(110); bg.fill('transparent'); bg.shadowBlur(0);
            icon.fontSize(70); icon.position({ x: 5, y: 0 });
            title.fontSize(14); title.position({ x: 0, y: 78 }); title.width(110); title.align('center');
            this.node.height = 110;
        }
        this.layer.batchDraw();
    }

    private updateColumnCount(columnNode: any) {
        const colGroup = columnNode._group; if (!colGroup) return;
        const countText = colGroup.findOne('.column-count') as Konva.Text; if (!countText) return;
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

    private reflowColumn(columnNode: any) {
        const colGroup = columnNode._group; if (!colGroup) return;
        const children = this.nodes
            .filter(n => n.parentId === columnNode.id)
            .sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0));
        let y = 60;
        children.forEach(child => {
            const g = child._group; if (!g) return;
            this.syncNodeWidthToColumn(child);
            g.moveToTop();
            g.position({ x: colGroup.x() + 10, y: colGroup.y() + y });
            y += (child.height || 80) + 10;
        });
        const newHeight = Math.max(120, y + 10);
        const bg = colGroup.findOne('.node-bg') as Konva.Rect;
        const content = colGroup.findOne('.column-content') as Konva.Rect;
        if (bg) bg.height(newHeight);
        if (content) content.height(newHeight - 60);
        columnNode.height = newHeight;
        this.updateColumnCount(columnNode);
        this.layer.batchDraw();
    }

    private syncNodeWidthToColumn(node: any) {
        if (!node.parentId) return;
        const parent = this.nodes.find(n => n.id === node.parentId); if (!parent) return;
        const g = node._group; if (!g) return;
        const bg = g.findOne('.node-bg') as Konva.Rect;
        const newWidth = parent.width - 20;
        if (bg) bg.width(newWidth);
        g.find('Text').forEach((t: any) => { if (t.width) t.width(newWidth - 20); });
        node.width = newWidth;
    }

    private bindCommonEvents(group: Konva.Group) {
        // dragend handled entirely in attachNodeInteractions
    }

    private createBaseGroup(node: any): Konva.Group {
        return new Konva.Group({ x: node.positionX, y: node.positionY, draggable: true, id: node.id });
    }

    private getNodeColors(node: any) {
        return { primary: node.color || '#3b82f6' };
    }

    addHorizontalResize(group: Konva.Group, container: Konva.Rect, content: Konva.Rect, node: any) {
        let isResizing = false;
        const handle = new Konva.Rect({
            x: container.width() - 4, y: container.height() / 2 - 20,
            width: 8, height: 40, fill: '#3b82f6', cornerRadius: 4,
            draggable: true, name: 'resize-handle-x'
        });
        handle.hide();
        group.on('mouseenter', () => { handle.show(); this.layer.batchDraw(); });
        group.on('mouseleave', () => { if (!isResizing) { handle.hide(); this.layer.batchDraw(); } });
        handle.on('dragstart', () => { isResizing = true; });
        handle.on('dragmove', () => {
            let newWidth = handle.x(); if (newWidth < 200) newWidth = 200;
            container.width(newWidth); content.width(newWidth - 16);
            const topLine = group.findOne('.column-top-line') as Konva.Rect; if (topLine) topLine.width(newWidth);
            const title = group.findOne('.column-title') as Konva.Text; if (title) title.width(newWidth);
            const count = group.findOne('.column-count') as Konva.Text; if (count) count.width(newWidth);
            handle.x(newWidth - 4); node.width = newWidth;
            this.nodes.filter(n => n.parentId === node.id).forEach(child => {
                const g = child._group; if (!g) return;
                const bg = g.findOne('.node-bg') as Konva.Rect;
                if (bg) { bg.width(newWidth - 20); child.width = newWidth - 20; }
                g.find('Text').forEach((t: any) => { if (t.width && typeof t.width === 'function') t.width(newWidth - 40); });
            });
            this.layer.batchDraw();
        });
        handle.on('dragend', () => {
            isResizing = false;
            this.nodeService.updateLayout({ id: node.id, width: node.width, positionX: group.x(), positionY: group.y() }).subscribe();
        });
        group.add(handle);
    }

    addResizeHandle(group: Konva.Group, background: Konva.Rect) {
        let isResizing = false;
        const resizeHandle = new Konva.Circle({
            x: background.width(), y: background.height(),
            radius: 6, fill: '#3b82f6', stroke: '#fff', strokeWidth: 2,
            draggable: true, name: 'resize-handle'
        });
        resizeHandle.hide();
        group.on('mouseenter', () => { background.stroke('#3b82f6'); background.strokeWidth(2); resizeHandle.show(); this.layer.batchDraw(); });
        group.on('mouseleave', () => { if (!isResizing) { background.strokeWidth(0); resizeHandle.hide(); this.layer.batchDraw(); } });
        resizeHandle.on('dragstart', () => { isResizing = true; });
        resizeHandle.on('dragmove', () => {
            let nw = resizeHandle.x(); let nh = resizeHandle.y();
            if (nw < 120) nw = 120; if (nh < 60) nh = 60;
            background.width(nw); background.height(nh);
            resizeHandle.position({ x: nw, y: nh });
            this.node.width = nw; this.node.height = nh;
            this.layer.batchDraw();
        });
        resizeHandle.on('dragend', () => {
            isResizing = false;
            this.nodeService.updateLayout({ id: this.node.id, width: this.node.width, height: this.node.height, positionX: group.x(), positionY: group.y() }).subscribe();
        });
        group.add(resizeHandle);
    }

    private ensureInsertLine() {
        if (this.insertLine) return;
        this.insertLine = new Konva.Rect({ height: 4, fill: '#3b82f6', cornerRadius: 4, listening: false, opacity: 0.9, shadowColor: '#3b82f6', shadowBlur: 10 });
        this.layer.add(this.insertLine);
    }

    private toggleTodo() {
        this.node.isCompleted = !this.node.isCompleted;
        const group = this.node._group;
        const checkbox = group.findOne('.todo-checkbox') as Konva.Rect;
        const label = this.node._titleNode as Konva.Text;
        if (checkbox) checkbox.fill(this.node.isCompleted ? this.node.color : '#1f2937');
        if (label) label.fill(this.node.isCompleted ? '#9ca3af' : '#ffffff');
        this.layer.batchDraw();
        this.nodeService.updateContent({ id: this.node.id, isCompleted: this.node.isCompleted }).subscribe();
    }

    applyColor() {
        const group = this.node._group; if (!group) return;
        switch (this.node.type) {
            case NodeType.Note: { const bg = group.findOne('.node-bg') as Konva.Rect; if (bg) bg.fill(this.node.color); break; }
            case NodeType.Todo: {
                const bg = group.findOne('.node-bg') as Konva.Rect;
                const checkbox = group.findOne('.todo-checkbox') as Konva.Rect;
                if (bg) bg.stroke(this.node.color);
                if (checkbox) { checkbox.stroke(this.node.color); checkbox.fill(this.node.isCompleted ? this.node.color : '#1f2937'); }
                break;
            }
            case NodeType.Column: { const topLine = group.findOne('.column-top-line') as Konva.Rect; if (topLine) topLine.fill(this.node.color); break; }
            case NodeType.Document: { this.node._titleNode?.fill(this.node.color); break; }
        }
        this.layer.batchDraw();
    }
}