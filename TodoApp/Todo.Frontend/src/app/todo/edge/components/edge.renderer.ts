import Konva from "konva";
import { AnchorSide, Edge, EdgeStyle } from "../model/edge";
import { EdgeService } from "../services/edge.service";

export interface EdgeRendererCallbacks {
  getNodeMap: () => Map<string, any>;
  getLayer: () => Konva.Layer;
  scheduleDraw: () => void;
  getBoardId: () => string | null;
}

interface DraftEdge {
  sourceNodeId: string;
  sourceAnchor: AnchorSide;
  line: Konva.Arrow;
}

const DOT_RADIUS = 5;
const DOT_HIT_RADIUS = 14;
const SNAP_DIST = 60;
const EDGE_COLOR = '#6366f1';
const EDGE_SEL_COLOR = '#3b82f6';
const EDGE_HOVER_COLOR = '#818cf8';
const STROKE_W = 2;

export class EdgeRenderer {

  private edgeGroups = new Map<string, Konva.Group>();
  private triggerDots = new Map<string, Konva.Circle>();
  private snapDots = new Map<string, Konva.Circle>();

  private draft: DraftEdge | null = null;
  private selectedEdgeId: string | null = null;
  private stageWired = false;

  // EdgeRenderer owns its own authoritative edges array.
  // board.component should NOT replace this array — use addEdge/removeEdge.
  private edges: Edge[];

  constructor(
    edges: Edge[],
    private edgeService: EdgeService,
    private cb: EdgeRendererCallbacks
  ) {
    this.edges = edges.map(e => ({
      ...e,
      style: (e.style as any) === 0 ? 'bezier' :
             (e.style as any) === 1 ? 'straight' :
             (e.style ?? 'bezier'),
    })) as Edge[];
  }

  // ─── Public API ───────────────────────────────

  initialize(): void {
    this.renderAll();
    this.wireAllNodes();
    this.wireStageEvents();
  }

  wireNode(node: any): void {
    this.attachTriggerDot(node);
    this.attachSnapDot(node);
  }

  refreshEdgesForNode(nodeId: string): void {
    this.edges
      .filter(e => e.sourceNodeId === nodeId || e.targetNodeId === nodeId)
      .forEach(e => this.refreshEdge(e.id));
  }

  /**
   * Called when a new edge is created via the UI.
   * Immediately mounts it — nodes are guaranteed to exist at this point.
   */
  addEdge(edge: Edge | string | null | undefined): void {

    // 🚨 invalid payload guard
    if (!edge || typeof edge === 'string') {
      console.error('Invalid edge payload:', edge);
      return;
    }

    // normalize style
    edge.style =
      (edge.style as any) === 0 ? 'bezier' :
        (edge.style as any) === 1 ? 'straight' :
          (edge.style ?? 'bezier');

    // upsert
    const idx = this.edges.findIndex(e => e.id === edge.id);

    if (idx >= 0) {
      this.edges[idx] = {
        ...this.edges[idx],
        ...edge
      };
    } else {
      this.edges.push(edge);
    }

    // remove stale group
    this.removeEdgeGroup(edge.id);

    // wire nodes
    const nodeMap = this.cb.getNodeMap();

    const srcNode = nodeMap.get(edge.sourceNodeId);
    const tgtNode = nodeMap.get(edge.targetNodeId);

    if (srcNode) this.wireNode(srcNode);
    if (tgtNode) this.wireNode(tgtNode);

    // mount
    const mounted = this.mountEdge(edge);

    if (!mounted) {
      requestAnimationFrame(() => {

        // edge silinmiş olabilir
        const latest = this.edges.find(e => e.id === edge.id);

        if (!latest) return;

        this.mountEdge(latest);
        this.cb.getLayer().batchDraw();
      });

      return;
    }

    this.cb.getLayer().batchDraw();
  }

  removeEdge(edgeId: string): void {
    this.edges = this.edges.filter(e => e.id !== edgeId);
    this.removeEdgeGroup(edgeId);
    if (this.selectedEdgeId === edgeId) this.selectedEdgeId = null;
    this.cb.scheduleDraw();
  }

  refreshEdge(edgeId: string): void {
    const edge = this.edges.find(e => e.id === edgeId);
    if (!edge) return;
    this.removeEdgeGroup(edgeId);
    this.mountEdge(edge);
    this.cb.scheduleDraw();
  }

  deselectAll(): void {
    if (this.selectedEdgeId) {
      this.styleEdge(this.selectedEdgeId, false);
      this.hideEdgeUI(this.selectedEdgeId);
      this.selectedEdgeId = null;
    }
    this.cancelDraft();
  }

  destroy(): void {
    this.edgeGroups.forEach(g => g.destroy());
    this.triggerDots.forEach(d => d.destroy());
    this.snapDots.forEach(d => d.destroy());
    this.edgeGroups.clear();
    this.triggerDots.clear();
    this.snapDots.clear();
    this.draft = null;
    this.selectedEdgeId = null;
    this.stageWired = false;
    const stage = this.cb.getLayer().getStage();
    if (stage) {
      stage.off('mousemove.edgedraft');
      stage.off('mouseup.edgedraft');
    }
  }

  // ─── Render all ───────────────────────────────

  private renderAll(): void {
    this.edges.forEach(e => this.mountEdge(e));
  }

  private wireAllNodes(): void {
    this.cb.getNodeMap().forEach(node => this.wireNode(node));
  }

  // ─── TRIGGER DOT ─────────────────────────────

  private attachTriggerDot(node: any): void {
    if (this.triggerDots.has(node.id)) return;
    const group = node._group as Konva.Group;
    if (!group) return;
    const layer = this.cb.getLayer();

    const dot = new Konva.Circle({
      x: (node.width || 180), y: (node.height || 100) / 2,
      radius: DOT_RADIUS, fill: EDGE_COLOR, stroke: '#fff', strokeWidth: 1.5,
      listening: true, visible: false, name: 'edge-trigger',
      hitFunc: (ctx, shape) => {
        ctx.beginPath(); ctx.arc(0, 0, DOT_HIT_RADIUS, 0, Math.PI * 2); ctx.closePath();
        ctx.fillStrokeShape(shape);
      },
    });

    group.on('mouseenter.trigger', () => {
      dot.x(node.width || 180); dot.y((node.height || 100) / 2);
      dot.visible(true); layer.batchDraw();
    });
    group.on('mouseleave.trigger', () => {
      if (!this.draft) { dot.visible(false); layer.batchDraw(); }
    });
    dot.on('mouseenter', () => {
      dot.fill(EDGE_SEL_COLOR); dot.radius(DOT_RADIUS + 2);
      this.cb.getLayer().getStage()!.container().style.cursor = 'crosshair';
      layer.batchDraw();
    });
    dot.on('mouseleave', () => {
      dot.fill(EDGE_COLOR); dot.radius(DOT_RADIUS);
      this.cb.getLayer().getStage()!.container().style.cursor = '';
      layer.batchDraw();
    });
    dot.on('mousedown', (e) => {
      e.cancelBubble = true; e.evt.stopPropagation();
      group.draggable(false); this.startDraft(node, dot);
    });

    group.add(dot); dot.moveToTop();
    this.triggerDots.set(node.id, dot);
  }

  // ─── SNAP DOT ────────────────────────────────

  private attachSnapDot(node: any): void {
    if (this.snapDots.has(node.id)) return;
    const group = node._group as Konva.Group;
    if (!group) return;

    const dot = new Konva.Circle({
      x: 0, y: (node.height || 100) / 2,
      radius: DOT_RADIUS + 1, fill: '#fff', stroke: EDGE_COLOR, strokeWidth: 2,
      name: 'snap-dot', listening: false, visible: false,
    });
    group.add(dot); dot.moveToTop();
    this.snapDots.set(node.id, dot);
  }

  private showAllSnapDots(excludeNodeId: string): void {
    this.cb.getNodeMap().forEach((node, nodeId) => {
      if (nodeId === excludeNodeId) return;
      const dot = this.snapDots.get(nodeId);
      if (!dot) return;
      dot.y((node.height || 100) / 2); dot.visible(true);
    });
    this.cb.scheduleDraw();
  }

  private hideAllSnapDots(): void {
    this.snapDots.forEach(d => {
      d.visible(false); d.fill('#fff'); d.stroke(EDGE_COLOR); d.radius(DOT_RADIUS + 1);
    });
    this.cb.scheduleDraw();
  }

  // ─── DRAFT ────────────────────────────────────

  private startDraft(srcNode: any, triggerDot: Konva.Circle): void {
    const layer = this.cb.getLayer();
    const start = this.anchorWorldPos(srcNode, 'right');

    const draftArrow = new Konva.Arrow({
      points: [start.x, start.y, start.x, start.y],
      stroke: EDGE_COLOR, strokeWidth: STROKE_W, fill: EDGE_COLOR,
      dash: [6, 4], pointerLength: 10, pointerWidth: 8,
      lineCap: 'round', tension: 0, listening: false, name: 'draft-edge',
    });

    layer.add(draftArrow); draftArrow.moveToBottom();
    this.draft = { sourceNodeId: srcNode.id, sourceAnchor: 'right', line: draftArrow };
    this.showAllSnapDots(srcNode.id);
    triggerDot.visible(true);
    this.cb.scheduleDraw();
  }

  private cancelDraft(): void {
    if (!this.draft) return;
    this.draft.line.destroy(); this.draft = null;
    this.hideAllSnapDots();
    this.triggerDots.forEach(d => d.visible(false));
    this.cb.getNodeMap().forEach(n => n._group?.draggable(true));
    this.cb.scheduleDraw();
  }

  private commitDraft(targetNodeId: string): void {
    if (!this.draft) return;
    const boardId = this.cb.getBoardId();
    if (!boardId) { this.cancelDraft(); return; }

    const payload: Partial<Edge> = {
      boardId,
      sourceNodeId: this.draft.sourceNodeId,
      sourceAnchor: 'right',
      targetNodeId,
      targetAnchor: 'left',
      style: 'bezier',
      color: EDGE_COLOR,
      thickness: 2,
      arrowStart: false,
      arrowEnd: true,
    };

    this.draft.line.destroy(); this.draft = null;
    this.hideAllSnapDots();
    this.triggerDots.forEach(d => d.visible(false));
    this.cb.getNodeMap().forEach(n => n._group?.draggable(true));

    this.edgeService.create(payload).subscribe({
      next: (res: any) => {
        console.log('EDGE CREATE RESPONSE', res);
        if (!res || typeof res === 'string') {
          console.error('Backend returned invalid edge object:', res);
          return;
        }
        const edge: Edge = res.data ?? res;
        if (!edge || typeof edge !== 'object') {
          console.error('Edge parse failed:',  edge);
          return;
        }
        this.addEdge(edge);
      },
      error: (err: any) => console.error('Edge create failed', err),
    });

    this.cb.scheduleDraw();
  }

  // ─── STAGE EVENTS ────────────────────────────

  private wireStageEvents(): void {
    if (this.stageWired) return;
    const stage = this.cb.getLayer().getStage();
    if (!stage) return;
    this.stageWired = true;

    let snapNodeId: string | null = null;

    stage.on('mousemove.edgedraft', () => {
      if (!this.draft) return;
      const layer = this.cb.getLayer();
      const pos = stage.getPointerPosition(); if (!pos) return;
      const scale = stage.scaleX();
      const wx = (pos.x - stage.x()) / scale;
      const wy = (pos.y - stage.y()) / scale;
      const srcNode = this.cb.getNodeMap().get(this.draft.sourceNodeId); if (!srcNode) return;

      let snapped = false, snapX = wx, snapY = wy;
      snapNodeId = null;

      this.cb.getNodeMap().forEach((n, nid) => {
        if (nid === this.draft!.sourceNodeId) return;
        const ap = this.anchorWorldPos(n, 'left');
        const dist = Math.hypot(ap.x - wx, ap.y - wy);
        if (dist < SNAP_DIST) { snapX = ap.x; snapY = ap.y; snapNodeId = nid; snapped = true; }
      });

      this.snapDots.forEach((dot, nid) => {
        const isSnap = snapped && nid === snapNodeId;
        dot.fill(isSnap ? EDGE_SEL_COLOR : '#fff');
        dot.stroke(isSnap ? EDGE_SEL_COLOR : EDGE_COLOR);
        dot.radius(isSnap ? DOT_RADIUS + 4 : DOT_RADIUS + 1);
      });

      const start = this.anchorWorldPos(srcNode, 'right');
      const end = { x: snapX, y: snapY };
      const pts = this.buildBezierPoints(start, 'right', end, snapped ? 'left' : this.guessTargetSide(start, end));
      this.draft.line.points(pts);
      this.draft.line.stroke(snapped ? EDGE_SEL_COLOR : EDGE_COLOR);
      this.draft.line.fill(snapped ? EDGE_SEL_COLOR : EDGE_COLOR);
      layer.batchDraw();
    });

    stage.on('mouseup.edgedraft', () => {
      if (!this.draft) return;
      const pos = stage.getPointerPosition();
      if (!pos) { this.cancelDraft(); return; }
      const scale = stage.scaleX();
      const wx = (pos.x - stage.x()) / scale;
      const wy = (pos.y - stage.y()) / scale;

      let targetNodeId: string | null = null;
      this.cb.getNodeMap().forEach((n, nid) => {
        if (nid === this.draft!.sourceNodeId) return;
        const ap = this.anchorWorldPos(n, 'left');
        if (Math.hypot(ap.x - wx, ap.y - wy) < SNAP_DIST) targetNodeId = nid;
      });

      if (targetNodeId) this.commitDraft(targetNodeId);
      else this.cancelDraft();
      this.cb.getNodeMap().forEach(n => n._group?.draggable(true));
    });
  }

  // ─── EDGE MOUNTING ────────────────────────────
  // Returns true if successfully mounted, false if nodes not ready.

  private mountEdge(edge: Edge): boolean {
    const layer = this.cb.getLayer();
    const nodeMap = this.cb.getNodeMap();
    const srcNode = nodeMap.get(edge.sourceNodeId);
    const tgtNode = nodeMap.get(edge.targetNodeId);

    if (!srcNode?._group || !tgtNode?._group) return false;

    const group = new Konva.Group({ listening: true, name: 'edge-group' });
    const arrow = this.buildArrow(edge, srcNode, tgtNode);
    group.add(arrow);

    if (edge.label) group.add(this.buildLabel(edge, arrow));
    group.add(this.buildDeleteBtn(edge));
    group.add(this.buildStylePill(edge, arrow));

    arrow.on('click', (e) => { e.cancelBubble = true; this.selectEdge(edge.id, arrow); });
    arrow.on('mouseenter', () => {
      if (this.selectedEdgeId !== edge.id) arrow.stroke(EDGE_HOVER_COLOR);
      layer.batchDraw();
    });
    arrow.on('mouseleave', () => {
      if (this.selectedEdgeId !== edge.id) arrow.stroke(edge.color || EDGE_COLOR);
      layer.batchDraw();
    });

    layer.add(group);
    // Move to bottom so edges render under nodes
    group.moveToBottom();
    this.edgeGroups.set(edge.id, group);
    return true;
  }

  // ─── ARROW ───────────────────────────────────

  private buildArrow(edge: Edge, srcNode: any, tgtNode: any): Konva.Arrow {
    const pts = this.computePoints(edge, srcNode, tgtNode);
    const color = edge.color || EDGE_COLOR;
    return new Konva.Arrow({
      points: pts, stroke: color, strokeWidth: edge.thickness || STROKE_W, fill: color,
      tension: 0, pointerLength: 10, pointerWidth: 8,
      lineCap: 'round', lineJoin: 'round', hitStrokeWidth: 14, name: 'edge-arrow',
    });
  }

  private computePoints(edge: Edge, srcNode: any, tgtNode: any): number[] {
    const src = this.anchorWorldPos(srcNode, edge.sourceAnchor || 'right');
    const tgt = this.anchorWorldPos(tgtNode, edge.targetAnchor || 'left');
    if ((edge.style ?? 'bezier') === 'straight') return [src.x, src.y, tgt.x, tgt.y];
    return this.buildBezierPoints(src, edge.sourceAnchor || 'right', tgt, edge.targetAnchor || 'left');
  }

  private buildBezierPoints(
    start: { x: number; y: number }, srcSide: AnchorSide,
    end: { x: number; y: number }, tgtSide: AnchorSide
  ): number[] {
    const dist = Math.hypot(end.x - start.x, end.y - start.y);
    const offset = Math.max(50, dist * 0.35);
    const cp1 = this.ctrlPt(start, srcSide, offset);
    const cp2 = this.ctrlPt(end, tgtSide, offset);
    return [start.x, start.y, cp1.x, cp1.y, cp2.x, cp2.y, end.x, end.y];
  }

  private ctrlPt(pt: { x: number; y: number }, side: AnchorSide, off: number) {
    const d: Record<AnchorSide, [number, number]> = { right: [1, 0], left: [-1, 0], bottom: [0, 1], top: [0, -1] };
    const [dx, dy] = d[side];
    return { x: pt.x + dx * off, y: pt.y + dy * off };
  }

  private anchorWorldPos(node: any, side: AnchorSide): { x: number; y: number } {
    const g = node._group as Konva.Group;
    const x = g.x(), y = g.y(), w = node.width || 180, h = node.height || 100;
    const map: Record<AnchorSide, { x: number; y: number }> = {
      top: { x: x + w / 2, y }, bottom: { x: x + w / 2, y: y + h },
      left: { x, y: y + h / 2 }, right: { x: x + w, y: y + h / 2 },
    };
    return map[side];
  }

  private guessTargetSide(start: { x: number; y: number }, end: { x: number; y: number }): AnchorSide {
    const dx = end.x - start.x, dy = end.y - start.y;
    if (Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? 'left' : 'right';
    return dy > 0 ? 'top' : 'bottom';
  }

  // ─── LABEL ───────────────────────────────────

  private buildLabel(edge: Edge, arrow: Konva.Arrow): Konva.Group {
    const pts = arrow.points();
    const mx = (pts[0] + pts[pts.length - 2]) / 2, my = (pts[1] + pts[pts.length - 1]) / 2;
    const txt = new Konva.Text({ text: edge.label || '', fontSize: 12, fontFamily: 'Inter, sans-serif', fill: '#1f2937', padding: 4 });
    const bg = new Konva.Rect({ width: txt.width() + 12, height: txt.height() + 4, fill: '#fff', stroke: '#e5e7eb', strokeWidth: 1, cornerRadius: 6, shadowColor: '#000', shadowBlur: 4, shadowOpacity: 0.08 });
    txt.position({ x: 6, y: 2 });
    const grp = new Konva.Group({ x: mx - bg.width() / 2, y: my - bg.height() / 2, name: 'edge-label' });
    grp.add(bg, txt);
    return grp;
  }

  // ─── DELETE BUTTON ───────────────────────────

  private buildDeleteBtn(edge: Edge): Konva.Group {
    const grp = new Konva.Group({ name: 'edge-del-btn', visible: false });
    const circle = new Konva.Circle({ radius: 9, fill: '#ef4444', stroke: '#fff', strokeWidth: 1.5 });
    const icon = new Konva.Text({ text: '×', fontSize: 13, fontFamily: 'Inter', fill: '#fff', fontStyle: 'bold', x: -4.5, y: -7 });
    grp.add(circle, icon);
    grp.on('click', (e) => { e.cancelBubble = true; this.deleteEdge(edge.id); });
    grp.on('mouseenter', () => { circle.fill('#dc2626'); this.cb.scheduleDraw(); });
    grp.on('mouseleave', () => { circle.fill('#ef4444'); this.cb.scheduleDraw(); });
    return grp;
  }

  private positionDeleteBtn(edgeId: string): void {
    const group = this.edgeGroups.get(edgeId); if (!group) return;
    const arrow = group.findOne<Konva.Arrow>('.edge-arrow');
    const delBtn = group.findOne<Konva.Group>('.edge-del-btn');
    if (!arrow || !delBtn) return;
    const pts = arrow.points();
    delBtn.position({ x: (pts[0] + pts[pts.length - 2]) / 2, y: (pts[1] + pts[pts.length - 1]) / 2 - 20 });
  }

  // ─── STYLE PILL ──────────────────────────────

  private buildStylePill(edge: Edge, arrow: Konva.Arrow): Konva.Group {
    const grp = new Konva.Group({ name: 'edge-style-pill', visible: false });
    grp.add(new Konva.Rect({ width: 122, height: 30, fill: '#1e293b', cornerRadius: 15, shadowColor: '#000', shadowBlur: 10, shadowOpacity: 0.3 }));

    const options: { label: string; val: EdgeStyle }[] = [
      { label: '⌒ Curve', val: 'bezier' },
      { label: '⟋ Straight', val: 'straight' },
    ];

    const renderButtons = () => {
      grp.find('.style-btn').forEach(n => n.destroy());
      grp.find('.style-lbl').forEach(n => n.destroy());

      const currentStyle = (edge.style ?? 'bezier') as EdgeStyle;
      options.forEach((opt, i) => {
        const active = currentStyle === opt.val;
        const btn = new Konva.Rect({
          x: 4 + i * 59, y: 5, width: 57, height: 20,
          fill: active ? '#6366f1' : 'transparent', cornerRadius: 10, name: 'style-btn',
        });
        const lbl = new Konva.Text({
          x: 4 + i * 59, y: 10, width: 57, align: 'center',
          text: opt.label, fontSize: 10, fontFamily: 'Inter',
          fill: active ? '#fff' : '#94a3b8', name: 'style-lbl',
        });

        btn.on('click', (e) => {
          e.cancelBubble = true;
          edge.style = opt.val;
          renderButtons();

          const srcNode = this.cb.getNodeMap().get(edge.sourceNodeId);
          const tgtNode = this.cb.getNodeMap().get(edge.targetNodeId);
          if (srcNode && tgtNode) arrow.points(this.computePoints(edge, srcNode, tgtNode));

          this.edgeService.update({ id: edge.id, style: opt.val }).subscribe();
          this.cb.scheduleDraw();
        });

        grp.add(btn, lbl);
      });
    };

    renderButtons();
    return grp;
  }

  private positionStylePill(edgeId: string): void {
    const group = this.edgeGroups.get(edgeId); if (!group) return;
    const arrow = group.findOne<Konva.Arrow>('.edge-arrow');
    const pill = group.findOne<Konva.Group>('.edge-style-pill');
    if (!arrow || !pill) return;
    const pts = arrow.points();
    pill.position({ x: (pts[0] + pts[pts.length - 2]) / 2 - 61, y: (pts[1] + pts[pts.length - 1]) / 2 + 8 });
  }

  // ─── SELECTION ───────────────────────────────

  private selectEdge(edgeId: string, arrow: Konva.Arrow): void {
    if (this.selectedEdgeId && this.selectedEdgeId !== edgeId) {
      this.styleEdge(this.selectedEdgeId, false);
      this.hideEdgeUI(this.selectedEdgeId);
    }
    this.selectedEdgeId = edgeId;
    arrow.stroke(EDGE_SEL_COLOR); arrow.strokeWidth(2.5); arrow.fill(EDGE_SEL_COLOR);

    const group = this.edgeGroups.get(edgeId);
    if (group) {
      this.positionDeleteBtn(edgeId);

      // Rebuild pill fresh so active state is correct
      const edge = this.edges.find(e => e.id === edgeId);
      const oldPill = group.findOne<Konva.Group>('.edge-style-pill');
      if (oldPill && edge) {
        oldPill.destroy();
        group.add(this.buildStylePill(edge, arrow));
      }
      this.positionStylePill(edgeId);

      group.findOne<Konva.Group>('.edge-del-btn')?.show();
      group.findOne<Konva.Group>('.edge-style-pill')?.show();
    }
    this.cb.scheduleDraw();
  }

  private styleEdge(edgeId: string, selected: boolean): void {
    const edge = this.edges.find(e => e.id === edgeId);
    const group = this.edgeGroups.get(edgeId);
    if (!edge || !group) return;
    const arrow = group.findOne<Konva.Arrow>('.edge-arrow'); if (!arrow) return;
    const color = edge.color || EDGE_COLOR;
    arrow.stroke(selected ? EDGE_SEL_COLOR : color);
    arrow.fill(selected ? EDGE_SEL_COLOR : color);
    arrow.strokeWidth(selected ? 2.5 : (edge.thickness || STROKE_W));
  }

  private hideEdgeUI(edgeId: string): void {
    const group = this.edgeGroups.get(edgeId); if (!group) return;
    group.findOne<Konva.Group>('.edge-del-btn')?.hide();
    group.findOne<Konva.Group>('.edge-style-pill')?.hide();
  }

  private deleteEdge(edgeId: string): void {
    this.edgeService.delete(edgeId).subscribe();
    this.removeEdge(edgeId);
    this.selectedEdgeId = null;
  }

  private removeEdgeGroup(edgeId: string): void {
    this.edgeGroups.get(edgeId)?.destroy();
    this.edgeGroups.delete(edgeId);
  }
}