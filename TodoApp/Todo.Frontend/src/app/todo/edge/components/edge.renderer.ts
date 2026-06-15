import Konva from "konva";
import { AnchorSide, Edge, EdgeStyle } from "../model/edge";
import { EdgeService } from "../services/edge.service";
import { EdgeSelectionService } from "../services/edge-selection.service";
import { NodeRenderer } from "../../node/components/node.renderer";

export interface EdgeRendererCallbacks {
  getNodeMap: () => Map<string, any>;
  getLayer: () => Konva.Layer;
  scheduleDraw: () => void;
  getBoardId: () => string | null;
  onEdgeSelect: (edge: Edge | null) => void;
}

interface DraftEdge {
  sourceNodeId: string;
  sourceAnchor: AnchorSide;
  line: Konva.Arrow;
}

const DOT_RADIUS = 5;
const DOT_HIT_RADIUS = 14;
const SNAP_DIST = 60;
export const EDGE_COLOR = '#6366f1';
const EDGE_SEL_COLOR = '#3b82f6';
const EDGE_HOVER_COLOR = '#818cf8';
const STROKE_W = 2;
const EP_HANDLE_RADIUS = 7;

export class EdgeRenderer {

  private edgeGroups = new Map<string, Konva.Group>();
  private triggerDots = new Map<string, Konva.Circle>();
  private snapDots = new Map<string, Konva.Circle>();

  private draft: DraftEdge | null = null;
  private selectedEdgeId: string | null = null;
  private stageWired = false;
  private _draftRaf: number | null = null;

  private edges: Edge[];
  private edgeUpdateSub: any;

  constructor(
    edges: Edge[],
    private edgeService: EdgeService,
    private edgeSelectionService: EdgeSelectionService,
    private cb: EdgeRendererCallbacks
  ) {
    this.edges = edges.map(e => this.normalizeEdge(e));
  }

  // ─── Public API ───────────────────────────────

  initialize(): void {
    this.renderAll();
    this.wireAllNodes();
    this.wireStageEvents();

    this.edgeUpdateSub = this.edgeSelectionService.edgeUpdate$.subscribe(({ id, props }) => {
      this.applyEdgeUpdate(id, props);
    });
  }

  wireNode(node: any): void {
    this.attachTriggerDot(node);
    this.attachSnapDot(node);
    // Apply viewer restriction if mode is already active when node is first wired
    if (NodeRenderer.isViewer) {
      this.triggerDots.get(node.id)?.listening(false);
    }
  }

  /** Toggles edge-creation and label-edit capability. O(n) once, O(0) per event. */
  setViewerMode(isViewer: boolean): void {
    this.triggerDots.forEach(d => d.listening(!isViewer));
    this.edgeGroups.forEach(g => {
      g.findOne<Konva.Group>('.edge-label')?.listening(!isViewer);
    });
    this.cb.scheduleDraw();
  }

  refreshEdgesForNode(nodeId: string): void {
    this.edges
      .filter(e => e.sourceNodeId === nodeId || e.targetNodeId === nodeId)
      .forEach(e => this.refreshEdge(e.id));
  }

  addEdge(edge: Edge | string | null | undefined): void {
    if (!edge || typeof edge === 'string') {
      console.error('Invalid edge payload:', edge);
      return;
    }

    const normalized = this.normalizeEdge(edge);

    const idx = this.edges.findIndex(e => e.id === normalized.id);
    if (idx >= 0) {
      this.edges[idx] = { ...this.edges[idx], ...normalized };
    } else {
      this.edges.push(normalized);
    }

    this.removeEdgeGroup(normalized.id);

    const nodeMap = this.cb.getNodeMap();
    const srcNode = nodeMap.get(normalized.sourceNodeId ?? '');
    const tgtNode = nodeMap.get(normalized.targetNodeId ?? '');
    if (srcNode) this.wireNode(srcNode);
    if (tgtNode) this.wireNode(tgtNode);

    const mounted = this.mountEdge(normalized);

    if (!mounted) {
      requestAnimationFrame(() => {
        const latest = this.edges.find(e => e.id === normalized.id);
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
    if (this.selectedEdgeId === edgeId) {
      this.selectedEdgeId = null;
      this.cb.onEdgeSelect(null);
    }
    this.cb.scheduleDraw();
  }

  // Removes only the visual group, keeps edge data — used when a node leaves viewport.
  removeEdgeVisual(edgeId: string): void {
    this.removeEdgeGroup(edgeId);
    if (this.selectedEdgeId === edgeId) {
      this.selectedEdgeId = null;
      this.cb.onEdgeSelect(null);
    }
    this.cb.scheduleDraw();
  }

  // Re-mounts edges connected to nodeId if both endpoints are now in the nodeMap.
  remountEdgesForNode(nodeId: string): void {
    this.edges
      .filter(e => (e.sourceNodeId === nodeId || e.targetNodeId === nodeId) && !this.edgeGroups.has(e.id))
      .forEach(e => this.mountEdge(e));
  }

  refreshEdge(edgeId: string): void {
    const edge = this.edges.find(e => e.id === edgeId);
    if (!edge) return;
    this.removeEdgeGroup(edgeId);
    this.mountEdge(edge);

    // Re-apply selection if this edge was selected
    if (this.selectedEdgeId === edgeId) {
      const group = this.edgeGroups.get(edgeId);
      const arrow = group?.findOne<Konva.Arrow>('.edge-arrow');
      const edge = this.edges.find(e => e.id === edgeId);
      if (group && arrow && edge) {
        arrow.stroke(EDGE_SEL_COLOR); arrow.fill(EDGE_SEL_COLOR); arrow.strokeWidth(2.5);
        if (!NodeRenderer.isViewer) {
          if (!group.findOne('.edge-del-btn')) group.add(this.buildDeleteBtn(edge));
          if (!group.findOne('.ep-handles')) group.add(this.buildEndpointHandles(edge, arrow));
          group.findOne<Konva.Group>('.edge-style-pill')?.destroy();
          group.add(this.buildStylePill(edge, arrow));
          this.positionDeleteBtn(edgeId);
          this.positionStylePill(edgeId);
          this.positionEndpointHandles(edgeId);
          group.findOne<Konva.Group>('.edge-del-btn')?.show();
          group.findOne<Konva.Group>('.edge-style-pill')?.show();
          group.findOne<Konva.Group>('.ep-handles')?.show();
        }
        this.positionLabel(edgeId);
        group.findOne<Konva.Group>('.edge-label')?.show();
      }
    }

    this.cb.scheduleDraw();
  }

  deselectAll(): void {
    if (this.selectedEdgeId) {
      this.styleEdge(this.selectedEdgeId, false);
      this.hideEdgeUI(this.selectedEdgeId);
      this.selectedEdgeId = null;
      this.cb.onEdgeSelect(null);
    }
    this.cancelDraft();
  }

  applyEdgeUpdate(edgeId: string, props: Partial<Edge>): void {
    if (NodeRenderer.isViewer) return;
    const edge = this.edges.find(e => e.id === edgeId);
    if (!edge) return;
    Object.assign(edge, props);

    const group = this.edgeGroups.get(edgeId);
    if (!group) return;

    const arrow = group.findOne<Konva.Arrow>('.edge-arrow');
    if (!arrow) return;

    if (props.color !== undefined) {
      const isSelected = this.selectedEdgeId === edgeId;
      arrow.stroke(isSelected ? EDGE_SEL_COLOR : edge.color);
      arrow.fill(isSelected ? EDGE_SEL_COLOR : edge.color);
    }
    if (props.thickness !== undefined) {
      arrow.strokeWidth(edge.thickness || STROKE_W);
    }
    if (props.arrowStart !== undefined) {
      (arrow as any).pointerAtBeginning(!!edge.arrowStart);
    }
    if (props.arrowEnd !== undefined) {
      (arrow as any).pointerAtEnding(edge.arrowEnd !== false);
    }
    if (props.style !== undefined) {
      const nodeMap = this.cb.getNodeMap();
      const srcNode = nodeMap.get(edge.sourceNodeId ?? '') ?? null;
      const tgtNode = nodeMap.get(edge.targetNodeId ?? '') ?? null;
      arrow.points(this.computePoints(edge, srcNode, tgtNode));
    }
    if (props.label !== undefined) {
      const labelGrp = group?.findOne<Konva.Group>('.edge-label');
      if (labelGrp) {
        this.renderLabelContent(labelGrp, edge);
        if (edge.label?.trim()) { labelGrp.show(); this.positionLabel(edgeId); }
        else if (this.selectedEdgeId !== edgeId) labelGrp.hide();
      }
    }

    this.cb.scheduleDraw();
  }

  destroy(): void {
    this.edgeUpdateSub?.unsubscribe();
    if (this._draftRaf) { cancelAnimationFrame(this._draftRaf); this._draftRaf = null; }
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

  // ─── Normalize ────────────────────────────────

  private normalizeEdge(edge: Edge): Edge {
    const style: EdgeStyle =
      (edge.style as any) === 0 ? 'bezier' :
      (edge.style as any) === 1 ? 'straight' :
      (edge.style ?? 'bezier');

    return {
      ...edge,
      style,
      sourceNodeId: edge.sourceNodeId || undefined,
      targetNodeId: edge.targetNodeId || undefined,
    };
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
        const edge: Edge = res.data ?? res;
        if (!edge || typeof edge !== 'object') return;
        this.addEdge(edge);
      },
      error: (err: any) => console.error('Edge create failed', err),
    });

    this.cb.scheduleDraw();
  }

  private commitDraftFloat(wx: number, wy: number): void {
    if (!this.draft) return;
    const boardId = this.cb.getBoardId();
    if (!boardId) { this.cancelDraft(); return; }

    const payload: Partial<Edge> = {
      boardId,
      sourceNodeId: this.draft.sourceNodeId,
      sourceAnchor: 'right',
      targetX: wx,
      targetY: wy,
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
        const edge: Edge = res.data ?? res;
        if (!edge || typeof edge !== 'object') return;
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
      if (this._draftRaf) return;
      this._draftRaf = requestAnimationFrame(() => {
        this._draftRaf = null;
        if (!this.draft) return;
        const layer = this.cb.getLayer();
        const pos = stage.getPointerPosition(); if (!pos) return;
        const scale = stage.scaleX();
        const wx = (pos.x - stage.x()) / scale;
        const wy = (pos.y - stage.y()) / scale;
        const srcNode = this.cb.getNodeMap().get(this.draft.sourceNodeId); if (!srcNode) return;

        let snapped = false, snapX = wx, snapY = wy;
        const prevSnapNodeId = snapNodeId;
        snapNodeId = null;

        // Iterate array snapshot — faster than Map.forEach with closure overhead
        for (const [nid, n] of this.cb.getNodeMap()) {
          if (nid === this.draft.sourceNodeId) continue;
          const ap = this.anchorWorldPos(n, 'left');
          if (Math.hypot(ap.x - wx, ap.y - wy) < SNAP_DIST) {
            snapX = ap.x; snapY = ap.y; snapNodeId = nid; snapped = true; break;
          }
        }

        // Only repaint dots that changed state
        if (snapNodeId !== prevSnapNodeId) {
          if (prevSnapNodeId) {
            const d = this.snapDots.get(prevSnapNodeId);
            if (d) { d.fill('#fff'); d.stroke(EDGE_COLOR); d.radius(DOT_RADIUS + 1); }
          }
          if (snapNodeId) {
            const d = this.snapDots.get(snapNodeId);
            if (d) { d.fill(EDGE_SEL_COLOR); d.stroke(EDGE_SEL_COLOR); d.radius(DOT_RADIUS + 4); }
          }
        }

        const start = this.anchorWorldPos(srcNode, 'right');
        const end = { x: snapX, y: snapY };
        const pts = this.buildBezierPoints(start, 'right', end, snapped ? 'left' : this.guessTargetSide(start, end));
        this.draft.line.points(pts);
        this.draft.line.stroke(snapped ? EDGE_SEL_COLOR : EDGE_COLOR);
        this.draft.line.fill(snapped ? EDGE_SEL_COLOR : EDGE_COLOR);
        layer.batchDraw();
      });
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
      else this.commitDraftFloat(wx, wy);
      this.cb.getNodeMap().forEach(n => n._group?.draggable(true));
    });
  }

  // ─── EDGE MOUNTING ────────────────────────────

  private mountEdge(edge: Edge): boolean {
    const layer = this.cb.getLayer();
    const nodeMap = this.cb.getNodeMap();
    const srcNode = nodeMap.get(edge.sourceNodeId ?? '') ?? null;
    const tgtNode = nodeMap.get(edge.targetNodeId ?? '') ?? null;

    const hasSource = srcNode?._group || (edge.sourceX != null && edge.sourceY != null);
    const hasTarget = tgtNode?._group || (edge.targetX != null && edge.targetY != null);
    if (!hasSource || !hasTarget) return false;

    const group = new Konva.Group({ listening: true, name: 'edge-group' });
    const arrow = this.buildArrow(edge, srcNode, tgtNode);
    group.add(arrow);

    group.add(this.buildLabel(edge));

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
    group.moveToBottom();
    this.edgeGroups.set(edge.id, group);

    // Show label immediately if edge already has content
    if (edge.label?.trim()) {
      const labelGrp = group.findOne<Konva.Group>('.edge-label');
      if (labelGrp) { labelGrp.show(); this.positionLabel(edge.id); }
    }

    return true;
  }

  // ─── ARROW ───────────────────────────────────

  private buildArrow(edge: Edge, srcNode: any, tgtNode: any): Konva.Arrow {
    const pts = this.computePoints(edge, srcNode, tgtNode);
    const color = edge.color || EDGE_COLOR;
    return new Konva.Arrow({
      points: pts,
      stroke: color,
      strokeWidth: edge.thickness || STROKE_W,
      fill: color,
      tension: 0,
      pointerLength: 10,
      pointerWidth: 8,
      pointerAtBeginning: !!edge.arrowStart,
      pointerAtEnding: edge.arrowEnd !== false,
      lineCap: 'round',
      lineJoin: 'round',
      hitStrokeWidth: 14,
      perfectDrawEnabled: false,
      name: 'edge-arrow',
    });
  }

  private computePoints(edge: Edge, srcNode: any | null, tgtNode: any | null): number[] {
    const src = srcNode?._group
      ? this.anchorWorldPos(srcNode, edge.sourceAnchor || 'right')
      : { x: edge.sourceX ?? 0, y: edge.sourceY ?? 0 };
    const tgt = tgtNode?._group
      ? this.anchorWorldPos(tgtNode, edge.targetAnchor || 'left')
      : { x: edge.targetX ?? 0, y: edge.targetY ?? 0 };

    const srcSide = edge.sourceAnchor || (srcNode?._group ? 'right' : 'right');
    const tgtSide = edge.targetAnchor || (tgtNode?._group ? 'left' : 'left');

    if ((edge.style ?? 'bezier') === 'straight') return [src.x, src.y, tgt.x, tgt.y];
    return this.buildBezierPoints(src, srcSide, tgt, tgtSide);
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

  private getEndpointWorldPos(edge: Edge, side: 'source' | 'target'): { x: number; y: number } | null {
    if (side === 'source') {
      const node = this.cb.getNodeMap().get(edge.sourceNodeId ?? '');
      if (node?._group) return this.anchorWorldPos(node, edge.sourceAnchor || 'right');
      if (edge.sourceX != null && edge.sourceY != null) return { x: edge.sourceX, y: edge.sourceY };
      return null;
    } else {
      const node = this.cb.getNodeMap().get(edge.targetNodeId ?? '');
      if (node?._group) return this.anchorWorldPos(node, edge.targetAnchor || 'left');
      if (edge.targetX != null && edge.targetY != null) return { x: edge.targetX, y: edge.targetY };
      return null;
    }
  }

  private guessTargetSide(start: { x: number; y: number }, end: { x: number; y: number }): AnchorSide {
    const dx = end.x - start.x, dy = end.y - start.y;
    if (Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? 'left' : 'right';
    return dy > 0 ? 'top' : 'bottom';
  }

  // ─── LABEL ───────────────────────────────────

  private buildLabel(edge: Edge): Konva.Group {
    const grp = new Konva.Group({ name: 'edge-label', visible: false, listening: !NodeRenderer.isViewer });
    this.renderLabelContent(grp, edge);

    grp.on('mouseenter', () => {
      const stage = this.cb.getLayer().getStage();
      if (stage) stage.container().style.cursor = 'text';
      this.cb.scheduleDraw();
    });
    grp.on('mouseleave', () => {
      const stage = this.cb.getLayer().getStage();
      if (stage) stage.container().style.cursor = '';
      this.cb.scheduleDraw();
    });
    grp.on('click', (e) => { e.cancelBubble = true; this.openLabelEditor(edge, grp); });

    return grp;
  }

  private renderLabelContent(grp: Konva.Group, edge: Edge): void {
    grp.destroyChildren();
    const hasLabel = !!(edge.label?.trim());
    const displayText = hasLabel ? edge.label! : '+ label';
    const txt = new Konva.Text({
      x: 6, y: 3, text: displayText, fontSize: 12,
      fontFamily: 'Inter, sans-serif',
      fill: hasLabel ? '#1f2937' : '#94a3b8',
      name: 'edge-label-text',
    });
    const w = Math.max(56, txt.width() + 12);
    const h = txt.height() + 6;
    const bg = new Konva.Rect({
      width: w, height: h, fill: '#fff',
      stroke: hasLabel ? '#e5e7eb' : '#d1d5db', strokeWidth: 1,
      cornerRadius: 6, shadowColor: '#000', shadowBlur: 4, shadowOpacity: 0.08,
      dash: hasLabel ? [] : [4, 3], name: 'edge-label-bg', perfectDrawEnabled: false,
    });
    grp.add(bg, txt);
  }

  private positionLabel(edgeId: string): void {
    const group = this.edgeGroups.get(edgeId);
    if (!group) return;
    const arrow = group.findOne<Konva.Arrow>('.edge-arrow');
    const labelGrp = group.findOne<Konva.Group>('.edge-label');
    if (!arrow || !labelGrp) return;
    const pts = arrow.points();
    const mx = (pts[0] + pts[pts.length - 2]) / 2;
    const my = (pts[1] + pts[pts.length - 1]) / 2;
    const bg = labelGrp.findOne<Konva.Rect>('.edge-label-bg');
    labelGrp.position({ x: mx - (bg?.width() ?? 56) / 2, y: my - (bg?.height() ?? 20) / 2 });
  }

  private openLabelEditor(edge: Edge, grp: Konva.Group): void {
    if (NodeRenderer.isViewer) return;
    const stage = this.cb.getLayer().getStage();
    if (!stage) return;
    const bg = grp.findOne<Konva.Rect>('.edge-label-bg');

    const ta = document.createElement('textarea');
    ta.value = edge.label || '';
    ta.rows = 1;
    Object.assign(ta.style, {
      position: 'fixed',
      fontFamily: 'Inter, sans-serif',
      lineHeight: '1.5',
      color: '#1f2937', caretColor: '#1f2937',
      background: '#fff',
      border: '2px solid #6366f1', borderRadius: '6px',
      outline: 'none', resize: 'none',
      padding: '2px 6px', margin: '0', overflow: 'hidden',
      zIndex: '9999', boxShadow: '0 2px 10px rgba(99,102,241,0.18)',
      minWidth: '80px', maxWidth: '200px',
    });

    const reposition = () => {
      const box = stage.container().getBoundingClientRect();
      const sc = stage.scaleX();
      const pos = grp.getAbsolutePosition();
      ta.style.left = `${box.left + pos.x}px`;
      ta.style.top = `${box.top + pos.y}px`;
      ta.style.width = `${Math.min(Math.max((bg?.width() ?? 56) * sc, 80), 200)}px`;
      ta.style.fontSize = `${12 * sc}px`;
    };
    reposition();

    const autoResize = () => {
      ta.style.height = 'auto';
      ta.style.height = `${ta.scrollHeight}px`;
    };

    document.body.appendChild(ta);
    autoResize();
    ta.focus(); ta.select();

    stage.on('xChange.labelEdit yChange.labelEdit scaleXChange.labelEdit', reposition);

    let done = false;
    const cleanup = () => {
      stage.off('xChange.labelEdit yChange.labelEdit scaleXChange.labelEdit');
      ta.remove();
    };
    const finish = () => {
      if (done) return;
      done = true;
      const newLabel = ta.value.trim();
      edge.label = newLabel || undefined;
      cleanup();
      this.renderLabelContent(grp, edge);
      this.positionLabel(edge.id);
      if (!newLabel && this.selectedEdgeId !== edge.id) grp.hide();
      this.cb.scheduleDraw();
      this.edgeService.update({ id: edge.id, label: newLabel }).subscribe();
    };
    ta.addEventListener('input', autoResize);
    ta.addEventListener('blur', finish);
    ta.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); ta.blur(); }
      if (ev.key === 'Escape') { done = true; cleanup(); }
    });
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
    grp.add(new Konva.Rect({ width: 130, height: 36, fill: '#1e293b', cornerRadius: 18, shadowColor: '#000', shadowBlur: 10, shadowOpacity: 0.3 }));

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
          x: 4 + i * 63, y: 5, width: 61, height: 26,
          fill: active ? '#6366f1' : 'rgba(255,255,255,0.06)',
          cornerRadius: 13, name: 'style-btn', hitStrokeWidth: 6,
        });
        const lbl = new Konva.Text({
          x: 4 + i * 63, y: 13, width: 61, align: 'center',
          text: opt.label, fontSize: 11, fontFamily: 'Inter',
          fill: active ? '#fff' : '#94a3b8', name: 'style-lbl', listening: true,
        });

        const applyStyle = (e: any) => {
          e.cancelBubble = true;
          edge.style = opt.val;
          renderButtons();
          const srcNode = this.cb.getNodeMap().get(edge.sourceNodeId ?? '') ?? null;
          const tgtNode = this.cb.getNodeMap().get(edge.targetNodeId ?? '') ?? null;
          arrow.points(this.computePoints(edge, srcNode, tgtNode));
          this.positionLabel(edge.id);
          this.edgeService.update({ id: edge.id, style: opt.val }).subscribe();
          this.cb.scheduleDraw();
        };
        btn.on('click', applyStyle);
        lbl.on('click', applyStyle);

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
    pill.position({ x: (pts[0] + pts[pts.length - 2]) / 2 - 65, y: (pts[1] + pts[pts.length - 1]) / 2 + 20 });
  }

  // ─── ENDPOINT HANDLES ────────────────────────

  private buildEndpointHandles(edge: Edge, arrow: Konva.Arrow): Konva.Group {
    const grp = new Konva.Group({ name: 'ep-handles', visible: false });

    const makeDot = (name: string, isSrc: boolean) => {
      const dot = new Konva.Circle({
        radius: EP_HANDLE_RADIUS,
        fill: '#fff',
        stroke: EDGE_SEL_COLOR,
        strokeWidth: 2,
        name,
        draggable: true,
        hitStrokeWidth: 14,
      });

      dot.on('dragstart', (e) => {
        e.cancelBubble = true;
        this.showAllSnapDots(isSrc ? (edge.targetNodeId ?? '') : (edge.sourceNodeId ?? ''));
      });

      dot.on('dragmove', () => {
        const pos = dot.position();
        this.liveUpdateEndpoint(edge, arrow, isSrc, pos);
        this.cb.scheduleDraw();
      });

      dot.on('dragend', () => {
        const pos = dot.position();
        this.finalizeEndpointDrag(edge, arrow, dot, isSrc, pos);
        this.hideAllSnapDots();
      });

      dot.on('mouseenter', () => {
        dot.radius(EP_HANDLE_RADIUS + 2);
        const stage = this.cb.getLayer().getStage();
        if (stage) stage.container().style.cursor = 'crosshair';
        this.cb.scheduleDraw();
      });
      dot.on('mouseleave', () => {
        dot.radius(EP_HANDLE_RADIUS);
        const stage = this.cb.getLayer().getStage();
        if (stage) stage.container().style.cursor = '';
        this.cb.scheduleDraw();
      });

      return dot;
    };

    grp.add(makeDot('ep-src', true));
    grp.add(makeDot('ep-tgt', false));
    return grp;
  }

  private positionEndpointHandles(edgeId: string): void {
    const edge = this.edges.find(e => e.id === edgeId);
    const group = this.edgeGroups.get(edgeId);
    if (!edge || !group) return;

    const handles = group.findOne<Konva.Group>('.ep-handles');
    if (!handles) return;

    const srcPos = this.getEndpointWorldPos(edge, 'source');
    const tgtPos = this.getEndpointWorldPos(edge, 'target');

    const srcDot = handles.findOne<Konva.Circle>('.ep-src');
    const tgtDot = handles.findOne<Konva.Circle>('.ep-tgt');

    if (srcPos && srcDot) srcDot.position(srcPos);
    if (tgtPos && tgtDot) tgtDot.position(tgtPos);
  }

  private liveUpdateEndpoint(
    edge: Edge, arrow: Konva.Arrow, isSrc: boolean,
    worldPos: { x: number; y: number }
  ): void {
    const tempEdge: Edge = { ...edge };
    if (isSrc) {
      (tempEdge as any).sourceNodeId = undefined;
      tempEdge.sourceX = worldPos.x;
      tempEdge.sourceY = worldPos.y;
    } else {
      (tempEdge as any).targetNodeId = undefined;
      tempEdge.targetX = worldPos.x;
      tempEdge.targetY = worldPos.y;
    }

    const nodeMap = this.cb.getNodeMap();
    const srcNode = tempEdge.sourceNodeId ? nodeMap.get(tempEdge.sourceNodeId) ?? null : null;
    const tgtNode = tempEdge.targetNodeId ? nodeMap.get(tempEdge.targetNodeId) ?? null : null;
    arrow.points(this.computePoints(tempEdge, srcNode, tgtNode));
  }

  private finalizeEndpointDrag(
    edge: Edge, arrow: Konva.Arrow, dot: Konva.Circle,
    isSrc: boolean, worldPos: { x: number; y: number }
  ): void {
    const nodeMap = this.cb.getNodeMap();
    let snappedNodeId: string | null = null;
    let snappedAnchor: AnchorSide = isSrc ? 'right' : 'left';

    nodeMap.forEach((node, nid) => {
      if (!node._group) return;
      const anchors: AnchorSide[] = ['top', 'right', 'bottom', 'left'];
      anchors.forEach(anchor => {
        const ap = this.anchorWorldPos(node, anchor);
        if (Math.hypot(ap.x - worldPos.x, ap.y - worldPos.y) < SNAP_DIST) {
          snappedNodeId = nid;
          snappedAnchor = anchor;
        }
      });
    });

    if (snappedNodeId) {
      if (isSrc) {
        edge.sourceNodeId = snappedNodeId;
        edge.sourceAnchor = snappedAnchor;
        edge.sourceX = undefined;
        edge.sourceY = undefined;
      } else {
        edge.targetNodeId = snappedNodeId;
        edge.targetAnchor = snappedAnchor;
        edge.targetX = undefined;
        edge.targetY = undefined;
      }
    } else {
      if (isSrc) {
        edge.sourceNodeId = undefined;
        edge.sourceAnchor = undefined;
        edge.sourceX = worldPos.x;
        edge.sourceY = worldPos.y;
      } else {
        edge.targetNodeId = undefined;
        edge.targetAnchor = undefined;
        edge.targetX = worldPos.x;
        edge.targetY = worldPos.y;
      }
    }

    // Recompute final arrow points
    const srcNode = edge.sourceNodeId ? nodeMap.get(edge.sourceNodeId) ?? null : null;
    const tgtNode = edge.targetNodeId ? nodeMap.get(edge.targetNodeId) ?? null : null;
    arrow.points(this.computePoints(edge, srcNode, tgtNode));

    // Snap handle dot to final position
    const finalPos = this.getEndpointWorldPos(edge, isSrc ? 'source' : 'target');
    if (finalPos) dot.position(finalPos);

    // Reposition all UI elements
    this.positionDeleteBtn(edge.id);
    this.positionStylePill(edge.id);

    this.edgeService.update({
      id: edge.id,
      updateEndpoints: true,
      sourceNodeId: edge.sourceNodeId ?? null,
      targetNodeId: edge.targetNodeId ?? null,
      sourceAnchor: edge.sourceAnchor,
      targetAnchor: edge.targetAnchor,
      sourceX: edge.sourceX ?? null,
      sourceY: edge.sourceY ?? null,
      targetX: edge.targetX ?? null,
      targetY: edge.targetY ?? null,
      style: edge.style,
    }).subscribe();

    this.cb.scheduleDraw();
  }

  // ─── SELECTION ───────────────────────────────

  private selectEdge(edgeId: string, arrow: Konva.Arrow): void {
    if (this.selectedEdgeId && this.selectedEdgeId !== edgeId) {
      this.styleEdge(this.selectedEdgeId, false);
      this.hideEdgeUI(this.selectedEdgeId);
    }
    this.selectedEdgeId = edgeId;
    arrow.stroke(EDGE_SEL_COLOR); arrow.strokeWidth(2.5); arrow.fill(EDGE_SEL_COLOR);

    const edge = this.edges.find(e => e.id === edgeId);
    const group = this.edgeGroups.get(edgeId);

    if (group && edge) {
      // Viewers see only the highlighted edge — no edit controls
      if (!NodeRenderer.isViewer) {
        if (!group.findOne('.edge-del-btn')) group.add(this.buildDeleteBtn(edge));
        if (!group.findOne('.ep-handles')) group.add(this.buildEndpointHandles(edge, arrow));
        group.findOne<Konva.Group>('.edge-style-pill')?.destroy();
        group.add(this.buildStylePill(edge, arrow));
        this.positionDeleteBtn(edgeId);
        this.positionStylePill(edgeId);
        this.positionEndpointHandles(edgeId);
        group.findOne<Konva.Group>('.edge-del-btn')?.show();
        group.findOne<Konva.Group>('.edge-style-pill')?.show();
        group.findOne<Konva.Group>('.ep-handles')?.show();
      }
      this.positionLabel(edgeId);
      group.findOne<Konva.Group>('.edge-label')?.show();
    }

    this.cb.onEdgeSelect(edge ?? null);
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
    group.findOne<Konva.Group>('.ep-handles')?.hide();
    const edge = this.edges.find(e => e.id === edgeId);
    if (!edge?.label?.trim()) group.findOne<Konva.Group>('.edge-label')?.hide();
  }

  private deleteEdge(edgeId: string): void {
    this.edgeService.delete(edgeId).subscribe();
    this.removeEdge(edgeId);
    this.selectedEdgeId = null;
    this.cb.onEdgeSelect(null);
  }

  /** Update edge color from a remote collaborator's color change. */
  updateEdgeColor(edgeId: string, color: string): void {
    const edge = this.edges.find(e => e.id === edgeId);
    if (!edge) return;
    edge.color = color;
    // Re-render the edge so the new color is applied visually
    this.removeEdgeGroup(edgeId);
    this.mountEdge(edge);
    this.cb.scheduleDraw();
  }

  private removeEdgeGroup(edgeId: string): void {
    this.edgeGroups.get(edgeId)?.destroy();
    this.edgeGroups.delete(edgeId);
  }
}
