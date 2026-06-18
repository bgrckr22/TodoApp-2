import {
  Component,
  ElementRef,
  HostListener,
  Inject,
  ViewChild,
  AfterViewInit,
  NgZone,
  OnDestroy,
} from '@angular/core';
import { forkJoin, Subject, Subscription } from 'rxjs';
import { debounceTime } from 'rxjs/operators';
import { BoardService } from '../../service/board.service';
import { NodeService } from '../../../node/service/node.service';
import { NodeType } from '../../../node/model/nodeType';
import { MenuItemService } from '../../../layout/service/app.menuitem.service';
import { SelectionService } from '../../../node/service/selection.service';
import { SidebarService } from '../../../layout/service/app.sidebar.service';
import { LayoutService } from '../../../layout/service/app.layout.service';
import { ProjectService, Project } from '../../service/project.service';
import { EdgeService } from '../../../edge/services/edge.service';
import { EdgeSelectionService } from '../../../edge/services/edge-selection.service';
import { ThemeService } from '../../../service/theme.service';
import { ProjectMemberService } from '../../../member/service/project-member.service';
import { ProjectRole } from '../../../member/model/project-member.model';
import { CollaborationService, NodeFocusInfo } from '../../service/collaboration.service';
import { HistoryService } from '../../service/history.service';
import { CoachTourService } from '../../../shared/coach/coach-tour.service';

import type Konva from 'konva';
import { NodeRenderer } from '../../../node/components/node.renderer';
import { EdgeRenderer, EDGE_COLOR } from '../../../edge/components/edge.renderer';
import { Edge } from '../../../edge/model/edge';

@Component({
  selector: 'app-board',
  templateUrl: './board.component.html',
  styleUrl: './board.component.scss'
})
export class BoardComponent implements AfterViewInit, OnDestroy {

  @ViewChild('container', { static: true }) container!: ElementRef;
  @ViewChild('trashEl')   trashEl!: ElementRef;
  @ViewChild('fileInput') fileInput!: ElementRef<HTMLInputElement>;

  // ── UI state ──────────────────────────────────
  showTrash = false;
  isOverTrash = false;
  isLoading = true;

  // ── Comments panel ────────────────────────────
  showComments = false;

  /** The project this board belongs to (own or a guest-opened external one). */
  get currentProject(): Project | null {
    return this.projectService.projectForBoard(this.collab.currentBoardId ?? this.boardId);
  }

  toggleComments(): void { this.showComments = !this.showComments; }

  /** Close the slide-in discussion panel when clicking the canvas / anywhere outside it. */
  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.showComments) return;
    const target = event.target as HTMLElement;
    if (target.closest('app-comment-panel') || target.closest('.comments-fab')) return;
    this.showComments = false;
  }

  zoomToastEl: HTMLDivElement | null = null;
  zoomToastTimeout: any = null;
  private zoomAnimationFrame: number | null = null;
  private targetScale = 1;

  // ── Board config ──────────────────────────────
  private boardId: string | null = null;

  private get CACHE_KEY(): string {
    return `board_cache_${this.boardId ?? 'none'}`;
  }
  private readonly CACHE_TTL_MS = 5 * 60 * 1000;

  // ── Lazy-loaded modules ───────────────────────
  private K!: typeof import('konva').default;
  private NodeRendererClass!: typeof NodeRenderer;

  // ── Konva objects ─────────────────────────────
  stage!: Konva.Stage;
  layer!: Konva.Layer;
  trashLayer!: Konva.Layer;

  // ── Data ──────────────────────────────────────
  nodes: any[] = [];
  edges: Edge[] = [];
  private nodeMap = new Map<string, any>();

  // ── Edge renderer ─────────────────────────────
  private edgeRenderer: EdgeRenderer | null = null;
  private edgesLoaded = false;

  // ── Edge drag (from sidebar) ──────────────────
  private isDraggingEdge = false;
  private edgeDragStart: { x: number; y: number } | null = null;
  private edgeGhost: Konva.Arrow | null = null;

  // ── Selection ─────────────────────────────────
  selectedNodeId: string | null = null;
  selectedGroups: Konva.Group[] = [];

  // ── Interaction state ─────────────────────────
  private isDragging = false;
  private isResizing = false;
  private isPanning = false;
  private panStart: { x: number; y: number } | null = null;
  private isSelecting = false;
  private startPos: { x: number; y: number } | null = null;
  private selectionBox: Konva.Rect | null = null;
  viewportRequestTimeout: any;

  loadedNodeIds = new Set<string>();
  nodeCache = new Map<string, any>();

  // ── Editing ───────────────────────────────────
  editingNodeId: string | null = null;
  activeInput: HTMLTextAreaElement | null = null;
  private editingTextNode: Konva.Text | null = null;
  private _editFinishedAt = 0;

  // ── Canvas objects ────────────────────────────
  private insertionLine: Konva.Line | null = null;
  private ghost: Konva.Rect | null = null;
  draggingTool: NodeType | null = null;

  // ── Performance ───────────────────────────────
  private rafHandle: number | null = null;
  private _gridRaf: number | null = null;
  private viewportSave$ = new Subject<void>();
  private draggedGroups = new Set<Konva.Group>();
  private _dragSnapshot: Konva.Group[] = [];

  // ── Viewport fetch guards ─────────────────────
  private lastViewportFetch = 0;
  private loadPending = false;
  private _loadSeq = 0;          // incremented on every forced reload; stale responses are dropped
  // nodeId → parentId set locally during column drop; blocks stale server data from overwriting it
  private _pendingParentIds = new Map<string, string | null>();

  // ── Zoom guards ───────────────────────────────
  private _isZooming = false;
  private _zoomSettleTimer: any = null;

  // ── Viewport-change debounce ──────────────────
  private viewportChange$ = new Subject<void>();

  private subs = new Subscription();

  private _globalMouseUpHandler: (() => void) | null = null;
  private _globalMouseMoveHandler: ((e: MouseEvent) => void) | null = null;

  // ── Touch / mobile ────────────────────────────
  private _touchPanStart: { x: number; y: number; stageX: number; stageY: number } | null = null;
  private _lastPinchDistance: number | null = null;
  private _touchStartHandler: ((e: TouchEvent) => void) | null = null;
  private _touchMoveHandler: ((e: TouchEvent) => void) | null = null;
  private _touchEndHandler: ((e: TouchEvent) => void) | null = null;

  // ── Minimap ───────────────────────────────────
  private minimapCanvas: HTMLCanvasElement | null = null;
  private minimapRaf: number | null = null;
  private _minimapScale = 1;
  private _minimapOffX = 0;
  private _minimapOffY = 0;
  private _minimapHideTimer: any = null;

  // ── Collaboration ─────────────────────────────
  private _collabIndicatorRaf: number | null = null;
  private _updateFocusTimer: ReturnType<typeof setTimeout> | null = null;

  // ── Board state ───────────────────────────────
  private _boardInitialized = false;
  private _fitAfterLoad = false;
  private _fitAnimRaf: number | null = null;
  private _bulkSelectMode = false;

  // ── Collab drag throttle ──────────────────────
  // Broadcast node-moved at most every 80 ms per node during drag (not every frame)
  private _collabMoveThrottle = new Map<string, number>(); // nodeId → last broadcast ts
  private readonly COLLAB_MOVE_INTERVAL_MS = 80;

  // ── Undo / Redo ───────────────────────────────
  private _dragStartPositions = new Map<string, { x: number; y: number }>();
  private _suppressHistory = false;
  private _nudgeTimer: any = null;
  private _nudgeStart = new Map<string, { x: number; y: number }>();

  constructor(
    private boardService: BoardService,
    private nodeService: NodeService,
    private edgeService: EdgeService,
    private edgeSelectionService: EdgeSelectionService,
    private menuItemService: MenuItemService,
    private selectionService: SelectionService,
    private sidebarService: SidebarService,
    private layoutService: LayoutService,
    private projectService: ProjectService,
    private memberService: ProjectMemberService,
    public  collab: CollaborationService,
    private history: HistoryService,
    @Inject('apiUrl') private apiUrl: string,
    private ngZone: NgZone,
    public themeService: ThemeService,
    private coachTour: CoachTourService,
  ) { }


  // ─────────────────────────────────────────────
  // Lifecycle
  // ─────────────────────────────────────────────

  async ngAfterViewInit(): Promise<void> {
    const [KonvaModule, RendererModule] = await Promise.all([
      import('konva'),
      import('../../../node/components/node.renderer'),
    ]);
    this.K = KonvaModule.default;
    this.NodeRendererClass = RendererModule.NodeRenderer as any;

    this.ngZone.runOutsideAngular(() => {
      this.initKonva();
      this.initZoom();
      this.initPan();
      this.initKeyboard();
      this.initMinimap();
    });

    this.initWindowHelpers();

    this.coachTour.registerCanvasRect(() => this.getFirstColumnScreenRect());

    this.subs.add(
      this.viewportSave$.pipe(debounceTime(100)).subscribe(() => this.saveViewport())
    );
    this.subs.add(
      this.viewportChange$.pipe(debounceTime(600)).subscribe(() => {
        if (this._isZooming || this.isDragging) return;
        this.loadVisibleNodes();
      })
    );
    this.subs.add(
      this.nodeService.update$.subscribe(updated =>
        this.ngZone.runOutsideAngular(() => this.patchNode(updated))
      )
    );
    this.subs.add(
      this.menuItemService.draggingTool$.subscribe(tool => { this.draggingTool = tool; })
    );
    this.subs.add(
      this.menuItemService.drawing$.subscribe(() => this.ngZone.run(() => {
        const rect = (this.container.nativeElement as HTMLElement).getBoundingClientRect();
        this.drawingBoardArea = { x: rect.left, y: rect.top, w: rect.width, h: rect.height };
        this.isCreatingDrawing = true;
      }))
    );
    this.subs.add(
      this.menuItemService.draggingEdge$.subscribe(dragging => {
        this.isDraggingEdge = dragging;
        if (!dragging) this.cancelEdgeDrag();
      })
    );
    this.subs.add(
      this.selectionService.selectedNode$.subscribe(node => {
        if (!node) return;
        const found = this.nodeMap.get(node.id);
        if (!found) return;
        found.color = node.color;
        this.ngZone.runOutsideAngular(() => {
          found._renderer?.applyColor();
          this.scheduleDraw();
        });
      })
    );
    this.subs.add(
      this.projectService.activeBoard$.subscribe(active => {
        if (!active?.boardId) return;
        const changed = this.boardId !== active.boardId;
        this.boardId = active.boardId;
        if (changed) {
          this.resetBoard();
          this.tryLoadFromCache();
          this.loadViewport();
          this.loadVisibleNodes();
        }
      })
    );

    this.subs.add(
      this.layoutService.editorDoc$.subscribe(doc => {
        this.ngZone.runOutsideAngular(() => {
          if (doc) {
            this.layer?.listening(false);
            this.setShadowsEnabled(false);
          } else {
            this.layer?.listening(true);
            this.setShadowsEnabled(true);
            this.scheduleDraw();
          }
        });
      })
    );

    this.subs.add(
      this.themeService.changed$.subscribe(isDark => {
        this.ngZone.runOutsideAngular(() => {
          NodeRenderer.isDark = isDark;
          this.nodes.forEach(n => NodeRenderer.recolorGroup(n));
          this.updateGrid();
          this.layer?.batchDraw();
        });
      })
    );

    NodeRenderer.isDark   = this.themeService.effectiveDark;
    NodeRenderer.isViewer = this.memberService.isViewer;

    let _prevViewer: boolean | null = null;
    this.subs.add(
      this.memberService.myRole$.subscribe(role => {
        const isViewer = role === ProjectRole.Viewer;
        NodeRenderer.isViewer = isViewer;
        if (isViewer === _prevViewer) return;
        _prevViewer = isViewer;
        this.ngZone.runOutsideAngular(() => this.applyViewerMode(isViewer));
      })
    );

    // ── SignalR ──────────────────────────────────────────────────────────────
    const hubUrl = this.apiUrl.replace('/api/', '') + '/hub/board';
    this.collab.connect(hubUrl).then(() => {
      if (this.boardId) {
        this.collab.joinBoard(this.boardId);
      }
    });

    this.subs.add(
      this.projectService.activeBoard$.subscribe(active => {
        if (!active?.boardId) return;
        const changed = active.boardId !== this.collab.currentBoardId;
        if (changed) {
          this.collab.joinBoard(active.boardId);
        }
      })
    );

    // ── Incoming remote focus → draw indicators ──────────────────────────────
    this.subs.add(this.collab.focusedNodes$.subscribe(() => {
      this.ngZone.runOutsideAngular(() => this.scheduleCollabIndicators());
    }));

    // ── Remote node moved ────────────────────────────────────────────────────
    // FIX: also move column children when a column is moved remotely
    this.subs.add(this.collab.nodeMoved$.subscribe(({ nodeId, x, y }) => {
      this.ngZone.runOutsideAngular(() => {
        const n = this.nodeMap.get(nodeId);
        if (!n?._group) return;
        const dx = x - n._group.x();
        const dy = y - n._group.y();
        n._group.position({ x, y });
        n.positionX = x;
        n.positionY = y;
        // Move column children with the column
        if (n.type === NodeType.Column && (dx !== 0 || dy !== 0)) {
          this.nodes.filter(c => c.parentId === n.id && c._group).forEach(child => {
            child._group.x(child._group.x() + dx);
            child._group.y(child._group.y() + dy);
          });
        }
        this.edgeRenderer?.refreshEdgesForNode(nodeId);
        this.scheduleCollabIndicators();
        this.layer?.batchDraw();
      });
    }));

    // ── Remote node created ──────────────────────────────────────────────────
    this.subs.add(this.collab.nodeCreated$.subscribe((data: any) => {
      if (data?._type === 'edge' && data?.id) {
        this.ngZone.runOutsideAngular(() => this.edgeRenderer?.addEdge(data as Edge));
        return;
      }
      if (data?.id) {
        this.ngZone.runOutsideAngular(() => {
          if (this.nodeMap.has(data.id)) return;
          this.mountNode(data);
          // If the new node has a parent column, re-layout that column
          if (data.parentId) {
            const col = this.nodeMap.get(data.parentId);
            if (col) {
              requestAnimationFrame(() => { this.layoutColumns(); this.layer?.batchDraw(); });
            }
          }
          this.layer?.batchDraw();
        });
      }
    }));

    // ── Remote node deleted ──────────────────────────────────────────────────
    this.subs.add(this.collab.nodeDeleted$.subscribe(nodeId => {
      this.ngZone.runOutsideAngular(() => {
        const n = this.nodeMap.get(nodeId);
        if (!n) return;
        // Remove connected edges first
        this.edges
          .filter(e => e.sourceNodeId === nodeId || e.targetNodeId === nodeId)
          .forEach(e => this.edgeRenderer?.removeEdge(e.id));
        n._group?.destroy();
        this.nodeMap.delete(nodeId);
        this.loadedNodeIds.delete(nodeId);
        this.nodes = this.nodes.filter(nd => nd.id !== nodeId);
        // Re-layout parent column if applicable
        if (n.parentId) {
          const col = this.nodeMap.get(n.parentId);
          if (col) requestAnimationFrame(() => { this.layoutColumns(); this.layer?.batchDraw(); });
        }
        this.layer?.batchDraw();
      });
    }));

    // ── Remote node updated ──────────────────────────────────────────────────
    this.subs.add(this.collab.nodeUpdated$.subscribe(({ nodeId, title, content, color }) => {
      if (content?.startsWith('__col__')) return; // column reparent — handled below
      // Edge color update encoded as __edge_color__<hex>
      if (content?.startsWith('__edge_color__')) {
        const edgeColor = content.slice(14);
        this.ngZone.runOutsideAngular(() => this.edgeRenderer?.updateEdgeColor(nodeId, edgeColor));
        return;
      }
      const n = this.nodeMap.get(nodeId);
      n?._renderer?.patch({ title, content, color });
    }));

    // ── Remote column reparent — encoded in nodeUpdated content field ────────
    // Format: __col__{"parentId":"...","orderIndex":0}
    // Sent by onColumnChanged when a node is dropped into/out of a column.
    this.subs.add(this.collab.nodeUpdated$.subscribe(({ nodeId, content }) => {
      if (!content?.startsWith('__col__')) return;
      try {
        const { parentId, orderIndex } = JSON.parse(content.slice(7));
        this.ngZone.runOutsideAngular(() => {
          const n = this.nodeMap.get(nodeId);
          if (!n) return;
          const oldParentId = n.parentId;
          n.parentId   = parentId   ?? null;
          n.orderIndex = orderIndex ?? 0;
          requestAnimationFrame(() => {
            this.layoutColumns();
            this.layer?.batchDraw();
            this.edgeRenderer?.refreshEdgesForNode(nodeId);
            if (oldParentId) this.edgeRenderer?.refreshEdgesForNode(oldParentId);
            if (n.parentId)  this.edgeRenderer?.refreshEdgesForNode(n.parentId);
          });
        });
      } catch { /* malformed payload */ }
    }));

    this.projectService.loadProjects().subscribe();
  }

  ngOnDestroy(): void {
    if (this._collabIndicatorRaf) cancelAnimationFrame(this._collabIndicatorRaf);
    if (this._updateFocusTimer)   clearTimeout(this._updateFocusTimer);
    this.collab.disconnect();
    this.subs.unsubscribe();
    if (this.rafHandle)    cancelAnimationFrame(this.rafHandle);
    if (this._gridRaf)     cancelAnimationFrame(this._gridRaf);
    if (this._fitAnimRaf)  cancelAnimationFrame(this._fitAnimRaf);
    if (this.minimapRaf)   cancelAnimationFrame(this.minimapRaf);
    clearTimeout(this._minimapHideTimer);
    this.minimapCanvas?.remove();
    this.edgeRenderer?.destroy();
    this.coachTour.unregisterCanvasRect();
    this.stage?.destroy();
    if (this._globalMouseUpHandler)   window.removeEventListener('mouseup',   this._globalMouseUpHandler);
    if (this._globalMouseMoveHandler) window.removeEventListener('mousemove', this._globalMouseMoveHandler);
    const el = this.stage?.container();
    if (el) {
      if (this._touchStartHandler) el.removeEventListener('touchstart', this._touchStartHandler);
      if (this._touchMoveHandler)  el.removeEventListener('touchmove',  this._touchMoveHandler);
      if (this._touchEndHandler)   el.removeEventListener('touchend',   this._touchEndHandler);
    }
  }


  // ─────────────────────────────────────────────
  // Board reset
  // ─────────────────────────────────────────────

  private resetBoard(): void {
    clearTimeout(this.viewportRequestTimeout);
    this.loadPending = false;
    this.lastViewportFetch = 0;
    this._fitAfterLoad = false;
    this._collabMoveThrottle.clear();
    this.history.reset();

    this.edgeRenderer?.destroy();
    this.edgeRenderer = null;
    this.edgesLoaded = false;

    this.layer?.destroyChildren();

    this.nodeMap.clear();
    this.nodeCache.clear();
    this.loadedNodeIds.clear();
    this.nodes = [];
    this.edges = [];
    this.selectedGroups = [];
    this.selectedNodeId = null;
    this.insertionLine = null;

    this.selectionService.clear();
    this.layer?.batchDraw();

    this.ngZone.run(() => { this.isLoading = true; });
  }


  // ─────────────────────────────────────────────
  // Cache helpers
  // ─────────────────────────────────────────────

  private tryLoadFromCache(): void {
    if (!this.boardId) return;
    try {
      const raw = localStorage.getItem(this.CACHE_KEY);
      if (!raw) return;
      const { ts, data } = JSON.parse(raw);
      if (Date.now() - ts > this.CACHE_TTL_MS) { localStorage.removeItem(this.CACHE_KEY); return; }
      this.nodes = [...new Map((data.nodes ?? []).map((n: any) => [n.id, n])).values()];
      this.edges = data.edges ?? [];
      this.ngZone.run(() => { this.isLoading = false; });
    } catch { localStorage.removeItem(this.CACHE_KEY); }
  }

  private saveToCache(data: any): void {
    if (!this.boardId) return;
    try { localStorage.setItem(this.CACHE_KEY, JSON.stringify({ ts: Date.now(), data })); } catch { }
  }


  // ─────────────────────────────────────────────
  // Rendering helpers
  // ─────────────────────────────────────────────

  private applyViewerMode(isViewer: boolean): void {
    this.nodes.forEach(n => {
      const g = n._group as Konva.Group | null;
      if (!g) return;
      isViewer ? NodeRenderer.applyViewerGroup(g) : NodeRenderer.restoreEditorGroup(g);
    });
    this.edgeRenderer?.setViewerMode(isViewer);
    this.scheduleDraw();
  }

  private scheduleDraw(): void {
    if (this.rafHandle) return;
    this.rafHandle = requestAnimationFrame(() => { this.layer?.batchDraw(); this.rafHandle = null; });
  }

  private scheduleGridUpdate(): void {
    if (this._gridRaf) return;
    this._gridRaf = requestAnimationFrame(() => { this._gridRaf = null; this.updateGrid(); });
  }

  private setShadowsEnabled(enabled: boolean): void {
    this.layer?.find('.node-bg').forEach((s: any) => s.shadowEnabled(enabled));
    this.layer?.find('.edge-label-bg').forEach((s: any) => s.shadowEnabled(enabled));
  }

  private patchNode(updated: Partial<any>): void {
    const node = this.nodeMap.get(updated['id']);
    node?._renderer?.patch(updated);
  }


  // ─────────────────────────────────────────────
  // Window helpers (trash zone)
  // ─────────────────────────────────────────────

  private initWindowHelpers(): void {
    (window as any).showTrash = () => {
      this.ngZone.run(() => { this.showTrash = true; });
      requestAnimationFrame(() => requestAnimationFrame(() => this.registerTrashZone()));
    };
    (window as any).hideTrash = () => {
      this.ngZone.run(() => { this.showTrash = false; });
      (window as any).__trashZone = null;
      (window as any).__isOverTrash = false;
    };
    (window as any).setTrashHover = (v: boolean) => {
      this.ngZone.run(() => { this.isOverTrash = v; });
    };
  }

  private registerTrashZone(): void {
    const trashEl = this.trashEl?.nativeElement;
    const canvasEl = this.container?.nativeElement;
    if (!trashEl || !canvasEl) return;
    const tr = trashEl.getBoundingClientRect();
    const cr = canvasEl.getBoundingClientRect();
    (window as any).__trashZone = {
      x: tr.left - cr.left, y: tr.top - cr.top,
      w: tr.width, h: tr.height,
    };
  }


  // ─────────────────────────────────────────────
  // Edge renderer bootstrap
  // ─────────────────────────────────────────────

  private bootstrapEdgeRenderer(): void {
    if (!this.boardId) return;

    if (!this.edgesLoaded) {
      this.edgesLoaded = true;

      this.edgeService.getList(this.boardId).subscribe({
        next: (res: any) => {
          this.edges = res.data ?? res ?? [];

          this.edgeRenderer = new EdgeRenderer(
            this.edges,
            this.edgeService,
            this.edgeSelectionService,
            {
              getNodeMap: () => this.nodeMap,
              getLayer: () => this.layer,
              scheduleDraw: () => this.scheduleDraw(),
              getBoardId: () => this.boardId,
              onEdgeSelect: (edge) => {
                this.edgeSelectionService.select(edge);
                if (!edge) this.sidebarService.close();
              },
            }
          );
          this.edgeRenderer.initialize();
          this._boardInitialized = true;
          this.scheduleMinimapDraw();
          this.scheduleDraw();
        },
        error: (err: any) => {
          console.error('Edge list failed', err);
          this.edgesLoaded = false;
        }
      });

    } else if (this.edgeRenderer) {
      // FIX: only wire nodes that have not been wired yet (avoid duplicates)
      this.nodeMap.forEach(node => {
        if (!node._edgeWired) {
          this.edgeRenderer!.wireNode(node);
          this.edgeRenderer!.remountEdgesForNode(node.id);
          node._edgeWired = true;
        }
      });
      this.scheduleDraw();
    }
  }


  // ─────────────────────────────────────────────
  // Node CRUD
  // ─────────────────────────────────────────────

  deleteNodes(toDelete: any[]): void {
    if (!toDelete?.length) return;

    const ids = [...new Set(toDelete.filter(n => !!n?.id).map(n => n.id))];

    // Snapshot before deletion for undo
    const suppressHistory = this._suppressHistory;
    if (!suppressHistory) {
      const snapshots = ids.map(id => {
        const n = this.nodeMap.get(id);
        return n ? { ...n, _group: undefined, _titleNode: undefined } : null;
      }).filter(Boolean);
      if (snapshots.length) this.history.push({ kind: 'delete', snapshots });
    }

    this.selectedGroups = [];
    this.selectedNodeId = null;
    this.selectionService.clear();

    // Remove edges connected to deleted nodes
    ids.forEach(id => {
      const connected = this.edges.filter(e => e.sourceNodeId === id || e.targetNodeId === id);
      connected.forEach(e => this.edgeRenderer?.removeEdge(e.id));
    });

    // Collect affected parent columns before deletion
    const affectedColumnIds = new Set<string>();
    ids.forEach(id => {
      const n = this.nodeMap.get(id);
      if (n?.parentId) affectedColumnIds.add(n.parentId);
    });

    let finished = 0;
    ids.forEach(id => {
      const node = this.nodeMap.get(id);
      if (!node) { finished++; return; }

      const g = node._group as Konva.Group;
      if (!g) { finished++; return; }

      g.draggable(false);
      g.listening(false);

      new this.K.Tween({
        node: g, duration: 0.22, easing: this.K.Easings.EaseIn,
        scaleX: 0, scaleY: 0, opacity: 0, y: g.y() + 20,
        onFinish: () => {
          g.destroy();
          this.nodeMap.delete(id);
          this.nodeCache.delete(id);
          this.loadedNodeIds.delete(id);
          finished++;
          if (finished >= ids.length) {
            this.nodes = this.nodes.filter(n => !ids.includes(n.id));
            // Re-layout any columns that lost children
            affectedColumnIds.forEach(colId => {
              if (!ids.includes(colId)) {
                // Column itself was not deleted, just re-layout
                requestAnimationFrame(() => { this.layoutColumns(); });
              }
            });
            this.layer.batchDraw();
          }
        },
      }).play();

      this.nodeService.delete(id).subscribe({ error: err => console.error(err) });
      if (this.boardId) this.collab.sendNodeDeleted(id);
    });
  }

  createNodeFromDrag(x: number, y: number): void {
    if (!this.boardId) return;

    if (this.draggingTool === NodeType.Upload) {
      this.pendingDropX = x; this.pendingDropY = y;
      this.ngZone.run(() => this.fileInput?.nativeElement.click());
      return;
    }

    if (this.draggingTool === NodeType.Link) {
      this.ngZone.run(() => {
        this.pendingDropX = x; this.pendingDropY = y;
        this.showLinkInput = true;
        this.linkInputValue = '';
      });
      return;
    }

    const defaults: Record<number, { title: string; color: string; width: number; height: number }> = {
      [NodeType.Drawing]: { width: 400, height: 280, color: '#ffffff', title: 'Drawing' },
      [NodeType.Note]:    { width: 240, height: 140, color: '#facc15', title: 'New Note' },
    };
    const extra = defaults[this.draggingTool as number];

    const payload = {
      boardId: this.boardId, type: this.draggingTool,
      title: extra?.['title'] ?? 'New Node', content: '',
      color: extra?.['color'] ?? '#ffffff',
      positionX: x, positionY: y,
      width: extra?.['width'] ?? 180, height: extra?.['height'] ?? 100,
      parentId: null, orderIndex: null, isCompleted: false,
      imageUrl: null, zIndex: 1, createdDate: new Date(), isActive: true,
    };

    this.nodeService.create(payload).subscribe((res: any) => {
      const nodeId: string = res?.data ?? '';
      this.loadVisibleNodes();
      if (this.boardId && nodeId)
        this.collab.sendNodeCreated(JSON.stringify({ ...payload, id: nodeId }));
      if (this.draggingTool === NodeType.Drawing && nodeId)
        this.ngZone.run(() => { this.drawingNode = { id: nodeId, content: '' }; });
      if (!this._suppressHistory && nodeId)
        this.history.push({ kind: 'create', nodeId, payload });
    });
  }

  // ── Drawing canvas ────────────────────────────
  isCreatingDrawing = false;
  drawingBoardArea  = { x: 0, y: 0, w: 800, h: 600 };

  drawingNode: any = null;
  drawingScreenPos = { x: 100, y: 100, w: 400, h: 280 };

  openDrawing(node: any): void {
    if (!this.stage) return;
    const g = node._group as Konva.Group | null;
    const scale = this.stage.scaleX();
    const worldX = g ? g.x() : (node.positionX ?? 0);
    const worldY = g ? g.y() : (node.positionY ?? 0);
    const screenX = worldX * scale + this.stage.x();
    const screenY = worldY * scale + this.stage.y();
    const containerRect = (this.container.nativeElement as HTMLElement).getBoundingClientRect();
    const pos = {
      x: containerRect.left + screenX,
      y: containerRect.top  + screenY,
      w: (node.width  || 400) * scale,
      h: (node.height || 280) * scale,
    };
    this.ngZone.run(() => { this.drawingNode = node; this.drawingScreenPos = pos; });
  }

  /** Screen-space bounding rect of the first Column node on this board, for the coach tour. */
  getFirstColumnScreenRect(): DOMRect | null {
    if (!this.stage) return null;
    const col = this.nodes.find(n => n.type === NodeType.Column && n._group);
    if (!col) return null;
    const g = col._group as Konva.Group;
    const scale = this.stage.scaleX();
    const screenX = g.x() * scale + this.stage.x();
    const screenY = g.y() * scale + this.stage.y();
    const containerRect = (this.container.nativeElement as HTMLElement).getBoundingClientRect();
    return new DOMRect(
      containerRect.left + screenX,
      containerRect.top + screenY,
      (col.width || 280) * scale,
      (col.height || 200) * scale,
    );
  }

  onDrawingSave(evt: { id: string; content: string; width: number; height: number }): void {
    this.ngZone.run(() => { this.drawingNode = null; });

    const n = this.nodeMap.get(evt.id);
    if (n) {
      n.content = evt.content;
      n.width   = evt.width;
      n.height  = evt.height;

      this.ngZone.runOutsideAngular(() => {
        const g = n._group as Konva.Group | null;
        if (g) {
          const bg = g.findOne('.node-bg') as Konva.Rect;
          bg?.width(evt.width); bg?.height(evt.height);
          g.find('.resize-handle').forEach((h: any) => { h.x(evt.width); h.y(evt.height); });
          g.find('.drawing-img').forEach((i: any) => i.destroy());
          const img = new Image();
          img.onload = () => {
            const ki = new this.K.Image({ image: img, width: evt.width, height: evt.height, cornerRadius: 10, name: 'drawing-img', listening: false });
            g.add(ki); ki.moveToBottom(); bg?.moveToTop();
            this.layer?.batchDraw();
          };
          img.src = evt.content;
        }
      });

      this.nodeService.updateContent({ id: evt.id, content: evt.content }).subscribe();
      this.nodeService.updateLayout({ id: evt.id, width: evt.width, height: evt.height, positionX: n.positionX, positionY: n.positionY }).subscribe();
      // Broadcast the new drawing to collaborators
      if (this.boardId) this.collab.sendNodeUpdated(evt.id, undefined, evt.content, undefined);
    }
  }

  onDrawingCancel(): void {
    this.ngZone.run(() => { this.drawingNode = null; this.isCreatingDrawing = false; });
  }

  onDrawingCreate(evt: { content: string; screenX: number; screenY: number; screenW: number; screenH: number }): void {
    this.ngZone.run(() => { this.isCreatingDrawing = false; });
    if (!this.boardId || !this.stage) return;
    const scale  = this.stage.scaleX();
    const worldX = (evt.screenX - this.stage.x()) / scale;
    const worldY = (evt.screenY - this.stage.y()) / scale;
    const worldW = Math.max(20, evt.screenW / scale);
    const worldH = Math.max(20, evt.screenH / scale);

    const payload = {
      boardId: this.boardId, type: NodeType.Drawing,
      title: 'Drawing', content: evt.content, color: 'transparent',
      positionX: worldX, positionY: worldY, width: worldW, height: worldH,
      parentId: null, orderIndex: null, isCompleted: false,
      imageUrl: null, zIndex: 1, createdDate: new Date(), isActive: true,
    };
    this.nodeService.create(payload).subscribe((res: any) => {
      this.loadVisibleNodes();
      if (this.boardId)
        this.collab.sendNodeCreated(JSON.stringify({ ...payload, id: res?.data }));
    });
  }

  // ── Link input overlay ────────────────────────
  showLinkInput  = false;
  linkInputValue = '';
  private pendingDropX = 0;
  private pendingDropY = 0;

  submitLinkUrl(): void {
    const url = this.linkInputValue.trim();
    if (!url) { this.showLinkInput = false; return; }
    const fullUrl = url.startsWith('http') ? url : 'https://' + url;
    const payload = {
      boardId: this.boardId, type: NodeType.Link,
      title: fullUrl, content: fullUrl, color: '#ffffff',
      positionX: this.pendingDropX, positionY: this.pendingDropY,
      width: 300, height: 80,
      parentId: null, orderIndex: null, isCompleted: false,
      imageUrl: null, zIndex: 1, createdDate: new Date(), isActive: true,
    };
    this.nodeService.create(payload).subscribe((res: any) => {
      const nodeId: string = res?.data ?? '';
      this.loadVisibleNodes();
      if (this.boardId && nodeId)
        this.collab.sendNodeCreated(JSON.stringify({ ...payload, id: nodeId }));
    });
    this.ngZone.run(() => { this.showLinkInput = false; this.linkInputValue = ''; });
  }

  cancelLinkInput(): void {
    this.ngZone.run(() => { this.showLinkInput = false; });
  }

  // ── File upload ───────────────────────────────
  onFileSelected(e: Event): void {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file || !this.boardId) return;
    (e.target as HTMLInputElement).value = '';
    const MAX_MB = 10;
    if (file.size > MAX_MB * 1024 * 1024) {
      this.ngZone.run(() => alert(`Dosya boyutu ${MAX_MB}MB limitini aşıyor (${(file.size / 1024 / 1024).toFixed(1)} MB)`));
      return;
    }

    const w = file.type.startsWith('image/') ? 280 : 220;
    const h = file.type.startsWith('image/') ? 200 : 160;
    const metaContent = JSON.stringify({ filename: file.name, mimeType: file.type, size: file.size });

    const payload = {
      boardId: this.boardId, type: NodeType.Upload,
      title: file.name, content: metaContent, color: '#ffffff',
      positionX: this.pendingDropX, positionY: this.pendingDropY,
      width: w, height: h,
      parentId: null, orderIndex: null, isCompleted: false,
      imageUrl: null, zIndex: 1, createdDate: new Date(), isActive: true,
    };

    this.nodeService.create(payload).subscribe({
      next: (res: any) => {
        const nodeId: string = res?.data ?? '';
        this.loadVisibleNodes();
        if (this.boardId && nodeId)
          this.collab.sendNodeCreated(JSON.stringify({ ...payload, id: nodeId }));

        if (!nodeId) return;

        const reader = new FileReader();
        reader.onload = (ev) => {
          const raw = ev.target?.result as string;
          const b64 = raw.includes(',') ? raw.split(',')[1] : raw;

          this.nodeService.uploadFile(nodeId, file.name, file.type, b64).subscribe({
            next: (uploadRes: any) => {
              const fileId: string = uploadRes?.data?.id ?? uploadRes?.data?.Id ?? '';
              if (!fileId) { this.loadVisibleNodes(); return; }

              const finalContent = JSON.stringify({
                filename: file.name, mimeType: file.type, size: file.size, fileId,
              });

              this.nodeService.updateContent({ id: nodeId, content: finalContent }).subscribe({
                next:  () => this.loadVisibleNodes(),
                error: () => this.loadVisibleNodes(),
              });
            },
            error: () => this.loadVisibleNodes(),
          });
        };
        reader.readAsDataURL(file);
      },
      error: () => this.loadVisibleNodes(),
    });
  }


  // ─────────────────────────────────────────────
  // Edge drag helpers
  // ─────────────────────────────────────────────

  private cancelEdgeDrag(): void {
    if (this.edgeGhost) { (this.edgeGhost as any).destroy(); this.edgeGhost = null; }
    this.edgeDragStart = null;
    this.isDraggingEdge = false;
  }


  // ─────────────────────────────────────────────
  // Viewport persistence
  // ─────────────────────────────────────────────

  loadViewport(): void {
    if (!this.boardId) return;
    this.boardService.getViewport(this.boardId).subscribe({
      next: res => {
        const v = res?.data;
        if (!v) { this._fitAfterLoad = true; return; }

        const isDefault = v.offsetX === 0 && v.offsetY === 0 && v.zoomLevel === 1;
        if (isDefault) {
          this._fitAfterLoad = true;
        } else {
          this.stage?.position({ x: v.offsetX, y: v.offsetY });
          this.stage?.scale({ x: v.zoomLevel, y: v.zoomLevel });
          this.targetScale = v.zoomLevel;
        }
        this.viewportChange$.next();
      },
      error: () => { this._fitAfterLoad = true; this.viewportChange$.next(); },
    });
  }

  private fitToContent(): void {
    if (!this.nodes.length || !this.stage) return;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    this.nodes.forEach(n => {
      const g = n._group as Konva.Group | null;
      const x = g ? g.x() : (n.positionX ?? 0);
      const y = g ? g.y() : (n.positionY ?? 0);
      const w = n.width ?? 200, h = n.height ?? 120;
      minX = Math.min(minX, x); minY = Math.min(minY, y);
      maxX = Math.max(maxX, x + w); maxY = Math.max(maxY, y + h);
    });
    const PAD = 80;
    const contentW = maxX - minX + PAD * 2;
    const contentH = maxY - minY + PAD * 2;
    const scale = Math.min(1, this.stage.width() / contentW, this.stage.height() / contentH);
    const stageX = (this.stage.width()  - contentW * scale) / 2 - (minX - PAD) * scale;
    const stageY = (this.stage.height() - contentH * scale) / 2 - (minY - PAD) * scale;
    this.stage.position({ x: stageX, y: stageY });
    this.stage.scale({ x: scale, y: scale });
    this.targetScale = scale;
    this.updateGrid();
    this.stage.batchDraw();
  }

  saveViewport(): void {
    if (!this.boardId) return;
    this.boardService.updateViewport({
      boardId: this.boardId,
      offsetX: this.stage.x(), offsetY: this.stage.y(),
      zoomLevel: this.stage.scaleX(),
      screenWidth: this.stage.width(), screenHeight: this.stage.height(),
    }).subscribe();
  }


  // ─────────────────────────────────────────────
  // loadVisibleNodes
  // ─────────────────────────────────────────────

  loadVisibleNodes(): void {
    if (!this.boardId) return;
    if (this.isDragging || this._isZooming) return;

    const now = performance.now();
    if (now - this.lastViewportFetch < 250) return;
    this.lastViewportFetch = now;

    if (this.loadPending) return;
    this.loadPending = true;

    const requestedBoardId = this.boardId;
    const seq = this._loadSeq;  // capture sequence; stale responses will be discarded

    clearTimeout(this.viewportRequestTimeout);
    this.viewportRequestTimeout = setTimeout(() => {
      const stagePos   = this.stage.position();
      const stageScale = this.stage.scaleX();
      const selectedIds = new Set<string>(this.selectedGroups.map(g => g.id()).filter(Boolean));

      this.boardService.getVisibleCanvas({
        boardId: requestedBoardId,
        offsetX: this.stage.x(), offsetY: this.stage.y(),
        zoom: this.stage.scaleX(),
        width: this.stage.width(), height: this.stage.height(),
      }).subscribe({
        next: (res: any) => {
          this.loadPending = false;
          if (seq !== this._loadSeq) return;          // a newer forced reload is in flight — discard
          if (this.boardId !== requestedBoardId) return;
          if (this.isDragging || this._isZooming) return;

          const payload = res.data ?? res;
          const incoming: any[]   = payload.nodes ?? payload ?? [];
          const incomingIds = new Set<string>(incoming.map((n: any) => n.id));

          // ── Merge nodes ──────────────────────────────────────
          incoming.forEach((serverNode: any) => {
            if (this.nodeMap.has(serverNode.id)) {
              const ex = this.nodeMap.get(serverNode.id)!;
              ex.title      = serverNode.title;
              ex.color      = serverNode.color;
              ex.width      = serverNode.width;
              ex.height     = serverNode.height;
              if (ex.parentId !== serverNode.parentId)
              // If this node has a locally-set parentId pending server confirmation,
              // keep the local value — prevents snap-back while moveNode is in flight.
              if (this._pendingParentIds.has(serverNode.id)) {
                ex.parentId = this._pendingParentIds.get(serverNode.id) ?? null;
              } else {
                ex.parentId = serverNode.parentId;
              }
              ex.orderIndex = serverNode.orderIndex;
              if (ex.type !== NodeType.Upload) ex.content = serverNode.content;
              ex._renderer?.patch({
                title: serverNode.title,
                content: ex.type !== NodeType.Upload ? serverNode.content : undefined,
                color: serverNode.color,
              });
            } else {
              this.mountNode(serverNode);
            }
          });

          // Remove nodes no longer in viewport
          for (const [id, node] of this.nodeMap.entries()) {
            if (!incomingIds.has(id)) {
              this.edges
                .filter(e => e.sourceNodeId === id || e.targetNodeId === id)
                .forEach(e => this.edgeRenderer?.removeEdgeVisual(e.id));
              node._group?.destroy();
              this.nodeMap.delete(id);
              this.nodeCache.delete(id);
              this.loadedNodeIds.delete(id);
            }
          }

          // Rebuild nodes array from map (single source of truth)
          this.nodes.length = 0;
          this.nodeMap.forEach(n => this.nodes.push(n));

          this.stage.position(stagePos);
          this.stage.scale({ x: stageScale, y: stageScale });

          // Restore selection
          this.selectedGroups = [];
          this.nodes.forEach(n => {
            const g = n._group as Konva.Group;
            if (!g) return;
            if (selectedIds.has(n.id)) {
              g.setAttr('selected', true);
              this.selectedGroups.push(g);
            }
          });
          this.updateSelectionStyles();

          this.ngZone.run(() => { this.isLoading = false; });

          // Heavy nodes: Upload with empty content
          const heavyNodes = this.nodes.filter(n => n.type === NodeType.Upload && !n.content);
          if (heavyNodes.length > 0) {
            requestAnimationFrame(() => {
              heavyNodes.forEach(n => {
                this.nodeService.getNodeContent(n.id).subscribe(r => {
                  const content: string = r?.data ?? '';
                  const patchContent = content || '__empty__';
                  n._renderer?.patch({ content: patchContent });
                });
              });
            });
          }

          if (this._fitAfterLoad && this.nodes.length > 0) {
            this._fitAfterLoad = false;
            this.fitToContent();
          }

          requestAnimationFrame(() => { this.layoutColumns(); this.layer.batchDraw(); });

          this.bootstrapEdgeRenderer();
        },
        error: () => { this.loadPending = false; },
      });
    }, 180);
  }


  // ─────────────────────────────────────────────
  // mountNode
  // FIX: guard against duplicate mounts; reset _edgeWired flag per node
  // ─────────────────────────────────────────────

  private mountNode(node: any): void {
    if (this.nodeMap.has(node.id)) return;

    // Reset wiring flag so bootstrapEdgeRenderer wires this node
    node._edgeWired = false;

    this.nodeMap.set(node.id, node);
    this.nodeCache.set(node.id, node);
    this.loadedNodeIds.add(node.id);
    // NOTE: do NOT push to this.nodes here — loadVisibleNodes rebuilds nodes[] from nodeMap after all mounts

    const renderer = new this.NodeRendererClass(
      node, this.layer, this.nodeService, this.selectionService, this.nodes,
      {
        onOpenDocument:   (n: any) => this.openDocument(n),
        onOpenDrawing:    (n: any) => this.openDrawing(n),
        fetchLinkPreview: (url: string) => new Promise(res => this.nodeService.fetchLinkPreview(url).subscribe({ next: res, error: () => res(null) })),
        findColumn: (g: Konva.Group) => this.findIntersectingColumn(g),
        showInsertLine: (y: number, w: number, x: number) => {
          w === 0 ? this.hideInsertLine() : this.showInsertLine(y, w, x);
        },
        getPointer: () => this.getWorldPointer(),
        layout: () => this.scheduleDraw(),
        isSelected: (nodeId: string) => this.selectedNodeId === nodeId,
        getSelectedNodes: () => this.nodes.filter(n => n._group?.getAttr('selected')),

        onSelect: (n: any, group: Konva.Group, e: any) => {
          const multi = e.evt?.ctrlKey || e.evt?.metaKey;
          if (!multi) { this.clearSelectionVisuals(); this.selectedGroups = []; }
          if (!group.getAttr('selected')) {
            group.setAttr('selected', true);
            this.selectedGroups.push(group);
          }
          this.selectedNodeId = n.id;
          this.selectionService.select(n);
          this.updateSelectionStyles();
          this.edgeRenderer?.deselectAll();
          this.scheduleFocusUpdate();
        },

        onDragStart: () => {
          this.isDragging = true;
          this._dragSnapshot = [...this.selectedGroups];
          this.selectedGroups.forEach(g => this.draggedGroups.add(g));
          this.layer.listening(false);
          this.setShadowsEnabled(false);
          this.scheduleFocusUpdate();

          // Save start positions for undo
          this._dragStartPositions.clear();
          const primaryGrp = node._group as Konva.Group;
          if (primaryGrp?.id()) this._dragStartPositions.set(primaryGrp.id(), { x: primaryGrp.x(), y: primaryGrp.y() });
          this._dragSnapshot.forEach(g => {
            if (g.id() && !this._dragStartPositions.has(g.id()))
              this._dragStartPositions.set(g.id(), { x: g.x(), y: g.y() });
          });
        },

        onDragEnd: () => {
          this.isDragging = false;
          this.layer.listening(true);
          this.setShadowsEnabled(true);
          this.nodes.forEach(n => {
            const g = n._group as Konva.Group;
            if (!g) return;
            n.positionX = g.x(); n.positionY = g.y();
          });
          const snapshot = this._dragSnapshot;
          this._dragSnapshot = [];
          snapshot.forEach(g => this.edgeRenderer?.refreshEdgesForNode(g.id()));
          this.edgeRenderer?.refreshEdgesForNode(node.id);

          this.scheduleMinimapDraw();
          this.scheduleDraw();
          this.viewportChange$.next();

          // FIX: broadcast final positions (throttle cleared after drag ends)
          if (this.boardId && !this.memberService.isViewer) {
            const primaryGroup = node._group as Konva.Group;
            setTimeout(() => {
              const toReport = new Map<string, Konva.Group>();
              if (primaryGroup?.id()) toReport.set(primaryGroup.id(), primaryGroup);
              snapshot.forEach(g => { if (g.id()) toReport.set(g.id(), g); });
              toReport.forEach((g, id) => {
                this._collabMoveThrottle.delete(id); // clear throttle so final pos always sends
                this.collab.sendNodeMoved(id, g.x(), g.y());
              });
            }, 0);
          }
          this.scheduleCollabIndicators();

          // Push move to undo history (skip if inside an undo/redo operation)
          if (!this._suppressHistory) {
            const moveEntries: Array<{ id: string; fromX: number; fromY: number; toX: number; toY: number }> = [];
            this._dragStartPositions.forEach((from, nodeId) => {
              const n = this.nodeMap.get(nodeId);
              const g = n?._group as Konva.Group;
              if (!g) return;
              const toX = g.x(), toY = g.y();
              if (Math.abs(from.x - toX) > 1 || Math.abs(from.y - toY) > 1)
                moveEntries.push({ id: nodeId, fromX: from.x, fromY: from.y, toX, toY });
            });
            if (moveEntries.length) this.history.push({ kind: 'move', entries: moveEntries });
          }
          this._dragStartPositions.clear();
        },

        // FIX: throttled drag-move broadcast (not per-frame)
        onDragMove: (nodeId: string, x: number, y: number) => {
          if (!this.boardId || this.memberService.isViewer) return;
          const now = performance.now();
          const last = this._collabMoveThrottle.get(nodeId) ?? 0;
          if (now - last < this.COLLAB_MOVE_INTERVAL_MS) return;
          this._collabMoveThrottle.set(nodeId, now);
          this.collab.sendNodeMoved(nodeId, x, y);
        },

        onStartEdit: (n: any, textNode: Konva.Text, pointer: any) => {
          if (!pointer) return;
          if (this.memberService.isViewer) return;
          if (Date.now() - this._editFinishedAt < 200) return;
          this.startEditAtPointer(n, textNode, pointer);
        },

        onDeleteNodes: (toDelete: any[]) => {
          if (this.memberService.isViewer) return;
          this.ngZone.run(() => this.deleteNodes(toDelete));
        },

        onContentUpdated: (nodeId: string, content: string) => {
          if (this.memberService.isViewer) return;
          this.collab.sendNodeUpdated(nodeId, undefined, content, undefined);
        },

        // FIX: broadcast parentId + orderIndex on column change so remote users re-layout
        onColumnChanged: (colNode: any, movedNode?: any) => {
          if (this.memberService.isViewer) return;
          this.layoutColumns();
          this.layer?.batchDraw();
          // Broadcast new parentId/orderIndex for the moved node
          if (movedNode && this.boardId) {
            // Encode parentId+orderIndex into the content field as a __col__ payload
            // (CollaborationService.sendNodeUpdated only accepts 4 args)
            const colPayload = '__col__' + JSON.stringify({
              parentId:   movedNode.parentId   ?? null,
              orderIndex: movedNode.orderIndex ?? 0,
            });
            this.collab.sendNodeUpdated(movedNode.id, undefined, colPayload, undefined);
          }
          // Broadcast corrected child positions
          if (this.boardId) {
            this.nodes.filter(c => c.parentId === colNode.id && c._group).forEach(c => {
              this.collab.sendNodeMoved(c.id, (c._group as Konva.Group).x(), (c._group as Konva.Group).y());
            });
          }
        },

        onMoveStart: () => {
          // node.parentId was just set by handleColumnDrop — lock it in so that
          // loadVisibleNodes merge can't overwrite it with stale server data
          // while moveNode HTTP is still in flight (may take several seconds).
          this._pendingParentIds.set(node.id, node.parentId ?? null);
        },

        onMoveComplete: () => {
          // Server confirmed the change — release the lock and load fresh data.
          this._pendingParentIds.delete(node.id);
          this.lastViewportFetch = 0;
          this.loadVisibleNodes();
        },

        setCursor: (cursor: string) => {
          this.stage.container().style.cursor = cursor;
        },
      }
    );

    const group = renderer.render();
    group.id(node.id);
    group.setAttr('selected', false);
    group.setAttr('isPrimaryDrag', false);
    node._group    = group;
    node._renderer = renderer;
    NodeRenderer.recolorGroup(node);
    if (NodeRenderer.isViewer) NodeRenderer.applyViewerGroup(group);
    else                       NodeRenderer.restoreEditorGroup(group);

    // Z-ORDER: if this node belongs to a column, ensure the column group is
    // below this child group. Push column to bottom, child stays on top.
    if (node.parentId) {
      const colNode = this.nodeMap.get(node.parentId);
      if (colNode?._group) (colNode._group as Konva.Group).moveToBottom();
      group.moveToTop();
    }

    // Entrance animation for new nodes only (not initial load)
    if (this._boardInitialized) {
      group.scale({ x: 0.82, y: 0.82 });
      group.opacity(0);
      new this.K.Tween({
        node: group, duration: 0.22,
        easing: (this.K as any).Easings.EaseOut,
        scaleX: 1, scaleY: 1, opacity: 1,
      }).play();
    }

    // Wire edge anchor — mark as wired
    this.edgeRenderer?.wireNode(node);
    node._edgeWired = !!this.edgeRenderer;

    if (this._boardInitialized) this.scheduleMinimapDraw();
  }


  // ─────────────────────────────────────────────
  // Konva init
  // ─────────────────────────────────────────────

  private initKonva(): void {
    const el = this.container.nativeElement;

    this.stage = new this.K.Stage({
      container: el,
      width: el.clientWidth, height: el.clientHeight,
      draggable: false,
    });

    this.layer = new this.K.Layer();
    this.trashLayer = new this.K.Layer();
    this.stage.add(this.layer, this.trashLayer);

    this.stage.on('mousedown', (e: any) => this.onMouseDown(e));
    this.stage.on('mousemove', (e: any) => this.onMouseMove(e));
    this.stage.on('mouseup',   (e: any) => this.onMouseUp(e));

    this._globalMouseUpHandler = () => {
      if (this.isDragging) {
        this.isDragging = false;
        this.layer.listening(true);
        this.setShadowsEnabled(true);
        this.nodes.forEach(n => { if (n._group?.isDragging?.()) n._group.stopDrag(); });
      }
      if (this.isSelecting) this.resetSelectionBox();
      if (this.isPanning) {
        this.layer.listening(true);
        this.setShadowsEnabled(true);
      }
      this.isPanning = false; this.panStart = null;
      this.stage.container().style.cursor = 'default';
    };
    window.addEventListener('mouseup', this._globalMouseUpHandler);

    this._globalMouseMoveHandler = (e: MouseEvent) => {
      if (!this.isSelecting) return;
      const rect = (this.container.nativeElement as HTMLElement).getBoundingClientRect();
      if (e.clientX < rect.left || e.clientX > rect.right ||
          e.clientY < rect.top  || e.clientY > rect.bottom) {
        this.resetSelectionBox();
      }
    };
    window.addEventListener('mousemove', this._globalMouseMoveHandler);

    this.updateGrid();
  }


  // ── Mouse handlers ────────────────────────────

  private onMouseDown(e: any): void {
    if (this.editingNodeId && this.editingTextNode) {
      const node = this.nodeMap.get(this.editingNodeId);
      if (node) this.finishEditing(node, this.editingTextNode);
    }

    const clickedEmpty = e.target === this.stage || e.target instanceof this.K.Layer;

    if (clickedEmpty) {
      this.clearSelectionVisuals();
      this.collab.clearFocus();
      this.selectedGroups = [];
      this.selectedNodeId = null;
      this.selectionService.clear();
      this.sidebarService.close();
      this.edgeRenderer?.deselectAll();
    }

    if (e.evt.button === 1) {
      this.isPanning = true;
      this.panStart  = { x: e.evt.clientX, y: e.evt.clientY };
      this.stage.container().style.cursor = 'grabbing';
      return;
    }

    if (!clickedEmpty) return;

    const pos = this.getWorldPointer();
    if (!pos) return;

    this.isSelecting = true;
    this.startPos    = pos;

    this.selectionBox = new this.K.Rect({
      x: pos.x, y: pos.y, width: 0, height: 0,
      fill: 'rgba(59,130,246,0.15)', stroke: '#3b82f6', dash: [4, 4], listening: false,
    });
    this.layer.add(this.selectionBox);
  }

  private onMouseMove(e: any): void {
    let needsDraw = false;

    if (this.isSelecting && this.selectionBox && this.startPos) {
      const pos = this.getWorldPointer();
      if (!pos) return;
      const w = Math.abs(pos.x - this.startPos.x);
      const h = Math.abs(pos.y - this.startPos.y);
      this.selectionBox.setAttrs({
        x: Math.min(this.startPos.x, pos.x),
        y: Math.min(this.startPos.y, pos.y),
        width: w, height: h,
        visible: w > 5 || h > 5,
      });
      needsDraw = true;
    }

    const target = e.target;
    if (target?.name() === 'resize-handle' || target?.name() === 'resize-handle-x') {
      this.stage.container().style.cursor = 'nwse-resize';
    } else if (!this.isDragging && target?.getParent()?.className === 'Group') {
      this.stage.container().style.cursor = 'grab';
    } else if (!this.isDragging) {
      this.stage.container().style.cursor = 'default';
    }

    if (this.draggingTool !== null) {
      const pos = this.getWorldPointer();
      if (!pos) return;
      if (!this.ghost) {
        const colorMap: Record<any, string> = {
          [NodeType.Note]:   '#facc15',
          [NodeType.Todo]:   '#1f2937',
          [NodeType.Column]: '#111827',
        };
        this.ghost = new this.K.Rect({
          width: 180, height: 100,
          fill: (colorMap[this.draggingTool] || '#ffffff') + '55',
          stroke: '#3b82f6', dash: [6, 4], cornerRadius: 10, listening: false,
        });
        this.layer.add(this.ghost);
      }
      this.ghost.position({ x: pos.x, y: pos.y });
      needsDraw = true;
    }

    if (this.isDraggingEdge) {
      const pos = this.getWorldPointer();
      if (!pos) return;
      if (!this.edgeDragStart) this.edgeDragStart = { ...pos };
      if (!this.edgeGhost) {
        this.edgeGhost = new this.K.Arrow({
          points: [pos.x, pos.y, pos.x, pos.y],
          stroke: EDGE_COLOR, fill: EDGE_COLOR,
          strokeWidth: 2, pointerLength: 10, pointerWidth: 8,
          dash: [6, 4], listening: false,
        }) as any;
        this.layer.add(this.edgeGhost as any);
      }
      const s = this.edgeDragStart;
      (this.edgeGhost as any).points([s.x, s.y, pos.x, pos.y]);
      needsDraw = true;
    }

    if (needsDraw) this.scheduleDraw();
  }

  private onMouseUp(e: any): void {
    if (this.isDraggingEdge) {
      if (this.memberService.isViewer) { this.cancelEdgeDrag(); this.menuItemService.stopEdgeDrag(); return; }
      const pos = this.getWorldPointer();
      if (pos && this.edgeDragStart && this.boardId) {
        const start = this.edgeDragStart;
        const payload: Partial<Edge> = {
          boardId: this.boardId,
          sourceX: start.x, sourceY: start.y,
          targetX: pos.x,   targetY: pos.y,
          style: 'bezier', color: EDGE_COLOR, thickness: 2,
          arrowStart: false, arrowEnd: true,
        };
        this.edgeService.create(payload).subscribe({
          next: (res: any) => {
            const edge: Edge = res.data ?? res;
            if (edge && typeof edge === 'object') {
              this.edgeRenderer?.addEdge(edge);
              this.collab.sendNodeCreated(JSON.stringify({ _type: 'edge', ...edge }));
            }
          },
        });
      }
      this.cancelEdgeDrag();
      this.menuItemService.stopEdgeDrag();
      return;
    }

    if (this.draggingTool !== null) {
      if (!this.memberService.isViewer) {
        const pos = this.getWorldPointer();
        if (pos) this.createNodeFromDrag(pos.x, pos.y);
      }
      if (this.ghost) { this.ghost.destroy(); this.ghost = null; }
      this.menuItemService.stopDrag();
      this.draggingTool = null;
      return;
    }

    const clickedEmpty = e.target === this.stage || e.target instanceof this.K.Layer;

    if (!this.isSelecting || !this.selectionBox) {
      if (clickedEmpty) {
        this.selectedGroups = [];
        this.selectedNodeId = null;
        this.selectionService.clear();
        this.sidebarService.close();
        this.clearSelectionVisuals();
      }
      this.resetSelectionBox();
      return;
    }

    // FIX: selection box uses world-space rect — consistent across zoom levels
    const selBox  = this.selectionBox.getClientRect();
    const scale   = this.stage.scaleX();
    const stageX  = this.stage.x();
    const stageY  = this.stage.y();

    // Convert screen-space selBox back to world-space for hit testing
    const selWorld = {
      x: (selBox.x - stageX) / scale,
      y: (selBox.y - stageY) / scale,
      w: selBox.width  / scale,
      h: selBox.height / scale,
    };

    const newly: Konva.Group[] = [];

    // Collect column child IDs to exclude from independent multi-select
    const columnChildIds = new Set<string>();
    this.nodes.forEach(n => {
      if (n.type === NodeType.Column) {
        this.nodes.filter(c => c.parentId === n.id).forEach(c => columnChildIds.add(c.id));
      }
    });

    this.nodes.forEach(n => {
      if (columnChildIds.has(n.id)) return;
      const g = n._group as Konva.Group;
      if (!g) return;
      const gx = g.x(), gy = g.y();
      const gw = n.width ?? 180, gh = n.height ?? 100;
      const hit =
        gx < selWorld.x + selWorld.w && gx + gw > selWorld.x &&
        gy < selWorld.y + selWorld.h && gy + gh > selWorld.y;
      if (hit) { g.setAttr('selected', true); newly.push(g); }
    });

    if (newly.length > 0) {
      this.selectedGroups = newly;
      const first = this.nodes.find(n => n._group === newly[0]);
      if (first) { this.selectedNodeId = first.id; this.selectionService.select(first); }
      this.updateSelectionStyles();
    }

    this.resetSelectionBox();
  }


  // ─────────────────────────────────────────────
  // Zoom
  // ─────────────────────────────────────────────

  private initZoom(): void {
    const MIN_ZOOM = 0.2, MAX_ZOOM = 3, STEP = 0.15;

    this.stage.on('wheel', (e) => {
      e.evt.preventDefault();
      const pointer = this.stage.getPointerPosition();
      if (!pointer) return;

      const currentScale = this.stage.scaleX();
      const rawTarget    = e.evt.deltaY > 0 ? currentScale - STEP : currentScale + STEP;
      const newTarget    = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, rawTarget));

      const atMin = currentScale <= MIN_ZOOM && e.evt.deltaY > 0;
      const atMax = currentScale >= MAX_ZOOM && e.evt.deltaY < 0;
      if (atMin || atMax) return;

      if (Math.abs(newTarget - this.targetScale) < 0.0001 &&
          Math.abs(newTarget - currentScale)     < 0.0001) return;

      this.targetScale = newTarget;
      if (!this._isZooming) { this.layer.listening(false); this.setShadowsEnabled(false); }
      this._isZooming = true;
      this.showMinimap();
      clearTimeout(this._zoomSettleTimer);

      const anchorX = (pointer.x - this.stage.x()) / currentScale;
      const anchorY = (pointer.y - this.stage.y()) / currentScale;

      if (this.zoomAnimationFrame) cancelAnimationFrame(this.zoomAnimationFrame);

      const animate = () => {
        const old  = this.stage.scaleX();
        const diff = this.targetScale - old;
        const converged = Math.abs(diff) < 0.0008;
        const scale = converged ? this.targetScale : old + diff * 0.25;

        this.stage.scale({ x: scale, y: scale });
        this.stage.position({ x: pointer.x - anchorX * scale, y: pointer.y - anchorY * scale });
        this.clampViewport();
        this.stage.batchDraw();
        this.updateGrid();
        this.updateEditorPosition();

        if (converged) {
          this.zoomAnimationFrame = null;
          this.layer.listening(true);
          this.setShadowsEnabled(true);
          this.scheduleMinimapDraw();
          this.viewportSave$.next();
          this._zoomSettleTimer = setTimeout(() => {
            this._isZooming = false;
            this.viewportChange$.next();
          }, 800);
          return;
        }
        this.zoomAnimationFrame = requestAnimationFrame(animate);
      };

      animate();
      this.showZoomToast(Math.round(newTarget * 100));
    });
  }


  // ─────────────────────────────────────────────
  // Pan
  // ─────────────────────────────────────────────

  private initPan(): void {
    this.stage.on('mousedown', (e) => {
      if (e.evt.button !== 1) return;
      this.isPanning = true;
      this.panStart  = { x: e.evt.clientX, y: e.evt.clientY };
      this.stage.container().style.cursor = 'grabbing';
      this.layer.listening(false);
      this.setShadowsEnabled(false);
      this.showMinimap();
    });
    this.stage.on('mousemove', (e) => {
      if (!this.isPanning || !this.panStart) return;
      const dx = e.evt.clientX - this.panStart.x;
      const dy = e.evt.clientY - this.panStart.y;
      this.stage.position({ x: this.stage.x() + dx, y: this.stage.y() + dy });
      this.panStart = { x: e.evt.clientX, y: e.evt.clientY };
      this.clampViewport();
      this.scheduleGridUpdate();
      this.scheduleDraw();
    });
    this.stage.on('mouseup', () => {
      if (!this.isPanning) return;
      this.isPanning = false; this.panStart = null;
      this.layer.listening(true);
      this.setShadowsEnabled(true);
      this.stage.container().style.cursor = 'default';
      this.scheduleMinimapDraw();
      this.viewportSave$.next();
      this.viewportChange$.next();
    });

    // ── Touch support (mobile pan + pinch-zoom) ───────────────────────────
    const container = this.stage.container();
    container.style.touchAction = 'none'; // prevent browser scroll interference

    const MIN_ZOOM = 0.2, MAX_ZOOM = 3;

    this._touchStartHandler = (e: TouchEvent) => {
      e.preventDefault();
      if (e.touches.length === 1) {
        const t = e.touches[0];
        this._touchPanStart = { x: t.clientX, y: t.clientY, stageX: this.stage.x(), stageY: this.stage.y() };
        this._lastPinchDistance = null;
        this.layer.listening(false);
        this.setShadowsEnabled(false);
        this.showMinimap();
      } else if (e.touches.length === 2) {
        this._touchPanStart = null;
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        this._lastPinchDistance = Math.hypot(dx, dy);
        this.layer.listening(false);
        this.setShadowsEnabled(false);
        this.showMinimap();
      }
    };

    this._touchMoveHandler = (e: TouchEvent) => {
      e.preventDefault();
      if (e.touches.length === 1 && this._touchPanStart) {
        const t = e.touches[0];
        const dx = t.clientX - this._touchPanStart.x;
        const dy = t.clientY - this._touchPanStart.y;
        this.stage.position({ x: this._touchPanStart.stageX + dx, y: this._touchPanStart.stageY + dy });
        this.clampViewport();
        this.scheduleGridUpdate();
        this.scheduleDraw();
      } else if (e.touches.length === 2 && this._lastPinchDistance !== null) {
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        const newDist = Math.hypot(dx, dy);
        const ratio = newDist / this._lastPinchDistance;
        this._lastPinchDistance = newDist;

        const oldScale = this.stage.scaleX();
        const newScale = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, oldScale * ratio));

        const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
        const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
        const containerRect = container.getBoundingClientRect();
        const px = midX - containerRect.left;
        const py = midY - containerRect.top;

        const anchorX = (px - this.stage.x()) / oldScale;
        const anchorY = (py - this.stage.y()) / oldScale;

        this.stage.scale({ x: newScale, y: newScale });
        this.stage.position({ x: px - anchorX * newScale, y: py - anchorY * newScale });
        this.clampViewport();
        this.scheduleGridUpdate();
        this.scheduleDraw();
        this.showZoomToast(Math.round(newScale * 100));
      }
    };

    this._touchEndHandler = (e: TouchEvent) => {
      if (e.touches.length === 0) {
        this._touchPanStart = null;
        this._lastPinchDistance = null;
        this.layer.listening(true);
        this.setShadowsEnabled(true);
        this.scheduleMinimapDraw();
        this.viewportSave$.next();
        this.viewportChange$.next();
      } else if (e.touches.length === 1 && this._lastPinchDistance !== null) {
        // Went from 2 fingers to 1 — switch to pan
        const t = e.touches[0];
        this._touchPanStart = { x: t.clientX, y: t.clientY, stageX: this.stage.x(), stageY: this.stage.y() };
        this._lastPinchDistance = null;
      }
    };

    container.addEventListener('touchstart', this._touchStartHandler, { passive: false });
    container.addEventListener('touchmove',  this._touchMoveHandler,  { passive: false });
    container.addEventListener('touchend',   this._touchEndHandler,   { passive: false });
  }


  // ─────────────────────────────────────────────
  // Keyboard
  // ─────────────────────────────────────────────

  private initKeyboard(): void {
    window.addEventListener('keydown', (e) => {
      const tag = document.activeElement?.tagName?.toLowerCase();
      const el  = document.activeElement as HTMLElement | null;
      const inInput   = tag === 'input' || tag === 'textarea' || !!el?.isContentEditable;
      const modalOpen = !!this.layoutService.editorDoc;
      const ctrl = e.ctrlKey || e.metaKey;

      if (modalOpen) return;

      // ── Undo / Redo ───────────────────────────────────────────────────────
      if (ctrl && !e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        this.undo();
        return;
      }
      if (ctrl && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
        e.preventDefault();
        this.redo();
        return;
      }

      // ── Delete selected ───────────────────────────────────────────────────
      if ((e.key === 'Delete' || e.key === 'Backspace') && !inInput && !this.editingNodeId && !this.memberService.isViewer) {
        const selected = this.nodes.filter(n => n._group?.getAttr('selected'));
        if (selected.length === 0) return;
        const total = selected.length;
        let done = 0;
        const onAllDone = () => this.ngZone.run(() => this.deleteNodes(selected));
        selected.forEach(n => {
          const g = n._group as Konva.Group;
          if (!g) { done++; if (done >= total) onAllDone(); return; }
          new (this.K as any).Tween({
            node: g, duration: 0.2, easing: (this.K as any).Easings?.EaseIn,
            scaleX: 0, scaleY: 0, opacity: 0,
            onFinish: () => { done++; if (done >= total) onAllDone(); },
          }).play();
        });
      }

      // ── Arrow nudge ───────────────────────────────────────────────────────
      if (['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key) && !inInput && !this.editingNodeId && !this.memberService.isViewer) {
        const selected = this.nodes.filter(n => n._group?.getAttr('selected'));
        if (selected.length === 0) return;
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp'   ? -step : e.key === 'ArrowDown'  ? step : 0;

        // Save start positions on first key of this nudge batch
        if (!this._nudgeTimer) {
          this._nudgeStart.clear();
          selected.forEach(n => {
            const g = n._group as Konva.Group;
            if (g) this._nudgeStart.set(n.id, { x: g.x(), y: g.y() });
          });
        }

        // Move immediately on canvas
        selected.forEach(n => {
          const g = n._group as Konva.Group;
          if (!g) return;
          g.position({ x: g.x() + dx, y: g.y() + dy });
          n.positionX = g.x(); n.positionY = g.y();
          this.edgeRenderer?.refreshEdgesForNode(n.id);
        });
        this.scheduleDraw();

        // Debounce: save + collab + history after 350 ms of no arrow keys
        clearTimeout(this._nudgeTimer);
        this._nudgeTimer = setTimeout(() => {
          const moveEntries: Array<{ id: string; fromX: number; fromY: number; toX: number; toY: number }> = [];
          this._nudgeStart.forEach((from, id) => {
            const n = this.nodeMap.get(id);
            if (!n) return;
            const toX = n.positionX, toY = n.positionY;
            if (Math.abs(from.x - toX) > 0 || Math.abs(from.y - toY) > 0)
              moveEntries.push({ id, fromX: from.x, fromY: from.y, toX, toY });
          });
          moveEntries.forEach(entry => {
            const n = this.nodeMap.get(entry.id);
            if (!n) return;
            this.nodeService.updateLayout({ id: entry.id, positionX: entry.toX, positionY: entry.toY, width: n.width, height: n.height }).subscribe();
            this.collab.sendNodeMoved(entry.id, entry.toX, entry.toY);
          });
          if (moveEntries.length) this.history.push({ kind: 'move', entries: moveEntries });
          this._nudgeStart.clear();
          this._nudgeTimer = null;
          this.viewportSave$.next();
        }, 350);
      }

      // ── Zoom ──────────────────────────────────────────────────────────────
      if ((e.key === '+' || e.key === '=') && !inInput && !ctrl) {
        e.preventDefault(); this.zoomByKey(0.15);
      }
      if (e.key === '-' && !inInput && !ctrl) {
        e.preventDefault(); this.zoomByKey(-0.15);
      }
      if (e.key === '0' && !inInput && !ctrl) {
        e.preventDefault(); this.zoomToHundred();
      }

      // ── Fit ───────────────────────────────────────────────────────────────
      if ((e.key === 'f' || e.key === 'F') && !inInput && !ctrl) {
        this.zoomToFit();
      }

      // ── Select all ────────────────────────────────────────────────────────
      if (ctrl && e.key.toLowerCase() === 'a' && !inInput) {
        e.preventDefault();
        this.selectAll();
      }

      // ── Save viewport ─────────────────────────────────────────────────────
      if (ctrl && e.key.toLowerCase() === 's') {
        e.preventDefault(); this.saveViewport();
      }

      // ── Escape ────────────────────────────────────────────────────────────
      if (e.key === 'Escape' && !inInput) {
        this.clearSelectionVisuals();
        this.collab.clearFocus();
        this.selectedGroups = [];
        this.selectedNodeId = null;
        this.selectionService.clear();
        this.sidebarService.close();
        this.edgeRenderer?.deselectAll();
        this.scheduleDraw();
      }
    });
  }


  // ─────────────────────────────────────────────
  // Selection
  // ─────────────────────────────────────────────

  private clearSelectionVisuals(): void {
    this.nodes.forEach(n => {
      const g = n._group as Konva.Group;
      if (!g) return;
      g.setAttr('selected', false);
      g.setAttr('isPrimaryDrag', false);
      const bg = g.findOne('.node-bg') as Konva.Rect;
      if (!bg) return;
      bg.strokeEnabled(false); bg.strokeWidth(0);
      bg.shadowColor('#000'); bg.shadowBlur(10); bg.shadowOpacity(0.12);
    });
    this.selectedGroups = [];
  }

  updateSelectionStyles(): void {
    this.nodes.forEach(n => {
      const group = n._group as Konva.Group;
      if (!group) return;

      if (n.type === NodeType.Document) {
        const icon = group.findOne('Text') as Konva.Text;
        if (!icon) return;
        if (group.getAttr('selected')) {
          icon.shadowColor('#3b82f6'); icon.shadowBlur(50); icon.shadowOpacity(0.9);
        } else { icon.shadowBlur(0); icon.shadowOpacity(0); }
        return;
      }

      const bg = group.findOne('.node-bg') as Konva.Rect;
      if (!bg) return;

      if (group.getAttr('selected')) {
        bg.stroke('#3b82f6'); bg.strokeWidth(2); bg.strokeEnabled(true);
        if (!this._bulkSelectMode) { bg.shadowColor('#3b82f6'); bg.shadowBlur(15); bg.shadowOpacity(0.6); }
      } else {
        bg.strokeEnabled(false); bg.strokeWidth(0);
        if (!this._bulkSelectMode) { bg.shadowColor('#000'); bg.shadowBlur(10); bg.shadowOpacity(0.12); }
      }
    });
    this.scheduleDraw();
  }

  private resetSelectionBox(): void {
    this.selectionBox?.destroy();
    this.selectionBox = null;
    this.isSelecting  = false;
    this.startPos     = null;
  }


  // ─────────────────────────────────────────────
  // Insert line
  // ─────────────────────────────────────────────

  showInsertLine(y: number, width: number, x: number): void {
    if (!this.insertionLine) {
      this.insertionLine = new this.K.Line({
        points: [0, 0, 0, 0],
        stroke: '#3b82f6', strokeWidth: 3,
        shadowColor: '#3b82f6', shadowBlur: 8, shadowOpacity: 1, listening: false,
      });
      this.layer.add(this.insertionLine);
    }
    this.insertionLine.points([x, y, x + width, y]);
    this.insertionLine.moveToTop();
    this.insertionLine.visible(true);
    this.layer.batchDraw();
  }

  hideInsertLine(): void { this.insertionLine?.visible(false); this.layer.batchDraw(); }


  // ─────────────────────────────────────────────
  // Column helpers
  // FIX: use world-space center of dragged node; ignore viewport scale
  // ─────────────────────────────────────────────

  findIntersectingColumn(group: Konva.Group): Konva.Group | null {
    if (!group) return null;
    const dragged = this.nodeMap.get(group.id());
    const nw = dragged?.width  || 200;
    const nh = dragged?.height || 100;
    const cx0 = group.x() + nw / 2;
    const cy0 = group.y() + nh / 2;

    for (const n of this.nodes) {
      if (n.type !== NodeType.Column || !n._group || n._group === group) continue;
      // Skip if this column is a child we're currently dragging
      if (group.getAttr('selected') && n._group.getAttr('selected')) continue;
      const col = n._group as Konva.Group;
      const cx = col.x(), cy = col.y();
      const cw = n.width || 280, ch = n.height || 200;
      if (cx0 >= cx && cx0 <= cx + cw && cy0 >= cy && cy0 <= cy + ch) return col;
    }
    return null;
  }

  /**
   * layoutColumns — single authoritative layout pass.
   *
   * Z-ORDER CONTRACT (critical):
   *   Column groups must render BELOW their children on the Konva layer.
   *   Children are independent groups on the same layer, so we:
   *     1. Move every column group to the bottom of the layer first.
   *     2. Move every child group to the top AFTER positioning.
   *   This guarantees children are always visually above the column background.
   */
  layoutColumns(): void {
    const GAP = 10, PADDING_X = 10, HEADER_HEIGHT = 60;

    // ── Step 1: push all column groups to the bottom ──────────────────────
    // Do this before any child positioning so the z-order is deterministic.
    this.nodes.filter(n => n.type === NodeType.Column && n._group).forEach(col => {
      (col._group as Konva.Group).moveToBottom();
    });

    // ── Step 2: layout + z-lift children ─────────────────────────────────
    this.nodes.filter(n => n.type === NodeType.Column).forEach(col => {
      const colGroup = col._group as Konva.Group;
      if (!colGroup) return;

      const colX = colGroup.x();
      const colY = colGroup.y();

      const children = this.nodes
        .filter(n => n.parentId === col.id)
        .sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0));

      let currentY = colY + HEADER_HEIGHT;

      children.forEach(child => {
        const g = child._group as Konva.Group;
        if (!g) { currentY += (child.height || 60) + GAP; return; }

        // Position child
        const tx = colX + PADDING_X, ty = currentY;
        if (Math.abs(g.x() - tx) > 0.5 || Math.abs(g.y() - ty) > 0.5) {
          g.position({ x: tx, y: ty });
          child.positionX = tx;
          child.positionY = ty;
        }

        // ── Z-ORDER: child must be ABOVE its column ──────────────────────
        g.moveToTop();

        const cw = col.width - PADDING_X * 2;
        const bg = g.findOne('.node-bg') as Konva.Rect;
        if (bg && Math.abs(bg.width() - cw) > 1) bg.width(cw);

        g.find('Text').forEach((t: any) => {
          const txt = t as Konva.Text;
          const name = txt.name();
          if (name === 'column-title' || name === 'column-count' || name === 'todo-label') return;
          const tw = cw - 28;
          if (Math.abs(txt.width() - tw) > 1) txt.width(tw);
        });

        // Read actual rendered height from Konva (model can be stale)
        const renderedH = bg?.height() ?? child.height ?? 100;
        child.height = renderedH;
        currentY += renderedH + GAP;
      });

      const newH = Math.max(140, currentY - colY + GAP);
      if (Math.abs(col.height - newH) > 1) {
        col.height = newH;
        (colGroup.findOne('.node-bg') as Konva.Rect)?.height(newH);
        (colGroup.findOne('.column-content') as Konva.Rect)?.height(newH - HEADER_HEIGHT);
      }
    });

    // ── Step 3: insertion line always on top ─────────────────────────────
    this.insertionLine?.moveToTop();

    this.scheduleDraw();
  }


  // ─────────────────────────────────────────────
  // Inline text editing
  // ─────────────────────────────────────────────

  startEditAtPointer(node: any, textNode: Konva.Text, stagePtr: { x: number; y: number }): void {
    if (this.activeInput) return;
    const transform = textNode.getAbsoluteTransform().copy();
    transform.invert();
    const local = transform.point(stagePtr);
    const charIndex = Math.min(this.getCharIndex(textNode, local), textNode.text().length);
    this.openEditor(node, textNode, charIndex);
  }

  private openEditor(node: any, textNode: Konva.Text, charIndex = 0): void {
    if (this.activeInput) return;

    this.editingNodeId   = node.id;
    this.editingTextNode = textNode;

    const scale = this.stage.scaleX();

    const computeRect = () => {
      const stageBox = this.stage.container().getBoundingClientRect();
      const pos = textNode.getAbsolutePosition();
      return {
        left:     stageBox.left + pos.x,
        top:      stageBox.top  + pos.y,
        width:    textNode.width() * this.stage.scaleX(),
        fontSize: textNode.fontSize() * this.stage.scaleX(),
      };
    };

    const r = computeRect();
    const minHeight = textNode.fontSize() * scale * 1.5;

    const originalText = textNode.text();
    textNode.hide();
    this.layer.batchDraw();

    const ta = document.createElement('textarea');
    ta.value = originalText;

    Object.assign(ta.style, {
      position:   'fixed',
      left:       `${r.left}px`,
      top:        `${r.top}px`,
      width:      `${r.width}px`,
      height:     `${minHeight}px`,
      fontSize:   `${r.fontSize}px`,
      lineHeight: `${textNode.lineHeight()}`,
      fontFamily: textNode.fontFamily() || 'Inter, sans-serif',
      fontWeight: (textNode.fontStyle() || '').includes('bold') ? 'bold' : 'normal',
      textAlign:  textNode.align() || 'left',
      color:      (textNode.fill() as string) || '#1f2937',
      caretColor: (textNode.fill() as string) || '#1f2937',
      padding: '0', margin: '0', border: 'none', outline: 'none',
      background: 'transparent', resize: 'none', overflow: 'hidden',
      zIndex: '9999', whiteSpace: 'pre-wrap', wordBreak: 'break-word',
    });

    document.body.appendChild(ta);
    ta.focus();
    ta.setSelectionRange(charIndex, charIndex);
    this.activeInput = ta;

    const autoExpand = () => {
      ta.style.height = 'auto';
      const scrollH = ta.scrollHeight;
      ta.style.height = `${scrollH}px`;
      const worldH = scrollH / this.stage.scaleX();
      const bg = (node._group as Konva.Group | null)?.findOne('.node-bg') as Konva.Rect | undefined;
      if (bg && worldH > (node.height ?? 0)) {
        bg.height(worldH);
        node.height = worldH;
      }
    };

    autoExpand();

    ta.addEventListener('input', () => {
      textNode.text(ta.value);
      autoExpand();
      this.scheduleDraw();
    });

    ta.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key === 'Escape') { ta.value = originalText; textNode.text(originalText); ta.blur(); }
    });

    ta.addEventListener('blur', () => this.finishEditing(node, textNode));
  }

  private updateEditorPosition(): void {
    if (!this.activeInput || !this.editingTextNode) return;
    const stageBox = this.stage.container().getBoundingClientRect();
    const scale    = this.stage.scaleX();
    const pos      = this.editingTextNode.getAbsolutePosition();
    Object.assign(this.activeInput.style, {
      left:     `${stageBox.left + pos.x}px`,
      top:      `${stageBox.top  + pos.y}px`,
      width:    `${this.editingTextNode.width() * scale}px`,
      fontSize: `${this.editingTextNode.fontSize() * scale}px`,
    });
  }

  finishEditing(node: any, textNode: Konva.Text | null | undefined): void {
    if (!node || !textNode) {
      this.editingNodeId   = null;
      this.editingTextNode = null;
      return;
    }
    if (!this.activeInput) return;
    this._editFinishedAt = Date.now();
    node.title  = textNode.text();
    const input = this.activeInput;
    this.activeInput     = null;
    this.editingTextNode = null;
    this.editingNodeId   = null;
    input.remove();
    textNode.show();
    this.nodeService.updateContent({ id: node.id, title: node.title }).subscribe(() => {
      this.collab.sendNodeUpdated(node.id, node.title, undefined, undefined);
    });
    this.layer.batchDraw();
  }

  private getCharIndex(textNode: Konva.Text, pos: { x: number; y: number }): number {
    const lines = (textNode as any).textArr as { text: string }[] | undefined;
    if (!lines?.length) return textNode.text().length;
    const lineH = textNode.fontSize() * textNode.lineHeight();
    let index = 0, y = 0;
    for (const line of lines) {
      const t = line.text;
      let sx = 0;
      if (textNode.align() === 'center') sx = (textNode.width() - textNode.measureSize(t).width) / 2;
      if (textNode.align() === 'right')  sx = textNode.width()  - textNode.measureSize(t).width;
      if (pos.y >= y && pos.y < y + lineH) {
        let lo = 0, hi = t.length;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          sx + textNode.measureSize(t.slice(0, mid)).width < pos.x ? (lo = mid + 1) : (hi = mid);
        }
        const wL = lo > 0 ? textNode.measureSize(t.slice(0, lo - 1)).width : 0;
        const wR = textNode.measureSize(t.slice(0, lo)).width;
        return index + Math.max(0, Math.abs(pos.x - (sx + wL)) < Math.abs(pos.x - (sx + wR)) ? lo - 1 : lo);
      }
      index += t.length + (lines.length > 1 ? 1 : 0);
      y += lineH;
    }
    return textNode.text().length;
  }


  // ─────────────────────────────────────────────
  // draw() — full reset
  // ─────────────────────────────────────────────

  draw(): void {
    if (!this.stage || !this.NodeRendererClass) return;
    this.layer.destroyChildren();
    this.nodeMap.clear(); this.nodeCache.clear(); this.loadedNodeIds.clear();
    this.nodes = []; this.selectedGroups = []; this.selectedNodeId = null;
    this.insertionLine = null;
    this.selectionService.clear();

    const unique = new Map<string, any>();
    (this.nodes as any[]).forEach(n => unique.set(n.id, { ...n, _group: null, _renderer: null }));
    Array.from(unique.values())
      .sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0))
      .forEach(n => this.mountNode(n));
    // Rebuild nodes[] from map after all mounts
    this.nodes.length = 0;
    this.nodeMap.forEach(n => this.nodes.push(n));

    this.clearSelectionVisuals();
    requestAnimationFrame(() => { this.layoutColumns(); this.layer.batchDraw(); });
  }


  // ─────────────────────────────────────────────
  // Misc
  // ─────────────────────────────────────────────

  getWorldPointer(): { x: number; y: number } | null {
    const pos = this.stage?.getPointerPosition();
    if (!pos) return null;
    const scale = this.stage.scaleX();
    return { x: (pos.x - this.stage.x()) / scale, y: (pos.y - this.stage.y()) / scale };
  }

  private scheduleFocusUpdate(): void {
    if (this.memberService.isViewer) return;
    if (this._updateFocusTimer) clearTimeout(this._updateFocusTimer);
    this._updateFocusTimer = setTimeout(() => {
      this._updateFocusTimer = null;
      const ids = this.selectedGroups.map(g => g.id()).filter(Boolean);
      this.collab.updateFocus(ids);
    }, 80);
  }

  private scheduleCollabIndicators(): void {
    if (this._collabIndicatorRaf) return;
    this._collabIndicatorRaf = requestAnimationFrame(() => {
      this._collabIndicatorRaf = null;
      this.syncCollabIndicators(this.collab.focusedNodes$.value);
    });
  }

  private syncCollabIndicators(focused: Map<string, NodeFocusInfo>): void {
    if (!this.layer) return;
    this.layer.find('.collab-ring, .collab-tag').forEach((n: any) => n.destroy());
    focused.forEach(({ nodeId, userName, color }) => {
      const node = this.nodeMap.get(nodeId);
      if (!node?._group) return;
      const bg = (node._group as any).findOne('.node-bg') as any;
      const w  = bg?.width()  ?? node.width  ?? 200;
      const h  = bg?.height() ?? node.height ?? 120;
      const PAD = 4;
      const ring = new this.K.Rect({
        x: node._group.x() - PAD, y: node._group.y() - PAD,
        width: w + PAD * 2, height: h + PAD * 2,
        stroke: color, strokeWidth: 2,
        cornerRadius: 14, dash: [6, 3],
        listening: false, name: 'collab-ring',
      });
      const label = new this.K.Text({
        x: node._group.x(), y: node._group.y() - 22,
        text: ` ${userName} `,
        fontSize: 11, fontFamily: 'Inter', fontStyle: 'bold',
        fill: '#fff', padding: 3,
        listening: false, name: 'collab-tag',
      });
      const labelBg = new this.K.Rect({
        x: node._group.x(), y: node._group.y() - 22,
        width: label.width(), height: 20,
        fill: color, cornerRadius: 4,
        listening: false, name: 'collab-tag',
      });
      this.layer.add(ring, labelBg, label);
    });
    this.layer.batchDraw();
  }

  updateGrid(): void {
    const scale = this.stage.scaleX();
    const size  = 20 * scale;
    const size2 = 60 * scale;
    const ox  = this.stage.x() % size;
    const oy  = this.stage.y() % size;
    const ox2 = (this.stage.x() + 30 * scale) % size2;
    const oy2 = (this.stage.y() + 30 * scale) % size2;

    const fade = Math.min(1, Math.max(0, (scale - 0.15) / 0.45));
    const f    = (v: number) => (v * fade).toFixed(3);

    const img = this.themeService.effectiveDark
      ? `radial-gradient(circle, rgba(255,255,255,${f(0.20)}) 1px, transparent 1px),` +
        `radial-gradient(circle, rgba(99,102,241,${f(0.09)}) 1.5px, transparent 1.5px)`
      : `radial-gradient(circle, rgba(0,0,0,${f(0.10)}) 1px, transparent 1px),` +
        `radial-gradient(circle, rgba(99,102,241,${f(0.06)}) 1.5px, transparent 1.5px)`;

    const el = this.container.nativeElement as HTMLElement;
    el.style.backgroundImage    = img;
    el.style.backgroundSize     = `${size}px ${size}px, ${size2}px ${size2}px`;
    el.style.backgroundPosition = `${ox}px ${oy}px, ${ox2}px ${oy2}px`;

    this.scheduleCollabIndicators();
  }

  clampViewport(): void {
    if (!this.stage) return;
    const scale = this.stage.scaleX();
    const sw = this.stage.width();
    const sh = this.stage.height();

    let wMinX = -(sw / scale) * 0.7, wMinY = -(sh / scale) * 0.7;
    let wMaxX =  (sw / scale) * 1.4, wMaxY =  (sh / scale) * 1.4;

    for (const n of this.nodes) {
      const g   = n._group as Konva.Group | null;
      const x   = g ? g.x() : (n.positionX ?? 0);
      const y   = g ? g.y() : (n.positionY ?? 0);
      const w   = n.width ?? 200, h = n.height ?? 120;
      const PAD = 350;
      if (x - PAD < wMinX) wMinX = x - PAD;
      if (y - PAD < wMinY) wMinY = y - PAD;
      if (x + w + PAD > wMaxX) wMaxX = x + w + PAD;
      if (y + h + PAD > wMaxY) wMaxY = y + h + PAD;
    }

    const M    = 0.08;
    const maxX = sw * (1 - M) - wMinX * scale;
    const minX = sw * M       - wMaxX * scale;
    const maxY = sh * (1 - M) - wMinY * scale;
    const minY = sh * M       - wMaxY * scale;

    const nx = Math.max(minX, Math.min(maxX, this.stage.x()));
    const ny = Math.max(minY, Math.min(maxY, this.stage.y()));
    if (nx !== this.stage.x() || ny !== this.stage.y()) {
      this.stage.position({ x: nx, y: ny });
    }
  }

  openDocument(node: any): void { this.ngZone.run(() => this.layoutService.openEditor(node)); }

  handleEditorClose(updatedDoc: any): void {
    this.nodeService.updateContent({
      id: updatedDoc.id, title: updatedDoc.title, content: updatedDoc.content,
    }).subscribe(() => this.nodeService.notifyUpdate(updatedDoc));
    this.layoutService.closeEditor();
  }

  highlightNode(group: Konva.Group): void {
    this.nodes.forEach(n => {
      const bg = n._group?.findOne('.node-bg') as Konva.Rect;
      if (bg) { bg.strokeWidth(0); bg.shadowBlur(0); }
    });
    const bg = group.findOne('.node-bg') as Konva.Rect;
    if (bg) { bg.stroke('#3b82f6'); bg.strokeWidth(2); }
    this.scheduleDraw();
  }

  // ─────────────────────────────────────────────
  // Zoom-to-fit
  // ─────────────────────────────────────────────

  // ─────────────────────────────────────────────
  // Undo / Redo
  // ─────────────────────────────────────────────

  private undo(): void {
    const action = this.history.popUndo();
    if (!action) return;
    this._suppressHistory = true;

    switch (action.kind) {
      case 'move':
        this.applyMovePositions(action.entries.map(e => ({ id: e.id, x: e.fromX, y: e.fromY })));
        this.history.pushRedo(action);
        break;
      case 'create': {
        const n = this.nodeMap.get(action.nodeId);
        if (n) this.deleteNodes([n]);
        // no redo for create-undo (redo stack not updated)
        break;
      }
      case 'delete': {
        const creates = action.snapshots
          .filter((s: any) => s?.type != null)
          .map((s: any) => this.nodeService.create({
            boardId: s.boardId || this.boardId,
            type: s.type, title: s.title || '', content: s.content || '',
            color: s.color || '#ffffff',
            positionX: s.positionX ?? 0, positionY: s.positionY ?? 0,
            width: s.width || 180, height: s.height || 100,
            parentId: s.parentId || null, orderIndex: null,
            isCompleted: s.isCompleted || false, imageUrl: s.imageUrl || null,
            zIndex: s.zIndex || 1, createdDate: new Date(), isActive: true,
          }));
        if (creates.length === 0) { this.loadVisibleNodes(); break; }
        forkJoin(creates).subscribe(() => this.loadVisibleNodes());
        // no redo for delete-undo
        break;
      }
    }

    this._suppressHistory = false;
  }

  private redo(): void {
    const action = this.history.popRedo();
    if (!action) return;
    this._suppressHistory = true;

    if (action.kind === 'move') {
      this.applyMovePositions(action.entries.map(e => ({ id: e.id, x: e.toX, y: e.toY })));
      this.history.pushUndo(action);
    }

    this._suppressHistory = false;
  }

  private applyMovePositions(items: { id: string; x: number; y: number }[]): void {
    items.forEach(({ id, x, y }) => {
      const n = this.nodeMap.get(id);
      const g = n?._group as Konva.Group;
      if (!g || !n) return;
      g.position({ x, y });
      n.positionX = x; n.positionY = y;
      this.nodeService.updateLayout({ id, positionX: x, positionY: y, width: n.width, height: n.height }).subscribe();
      this.edgeRenderer?.refreshEdgesForNode(id);
      this.collab.sendNodeMoved(id, x, y);
    });
    this.scheduleDraw();
    this.scheduleMinimapDraw();
  }

  // ─────────────────────────────────────────────
  // Zoom helpers
  // ─────────────────────────────────────────────

  private zoomByKey(delta: number): void {
    const MIN_ZOOM = 0.2, MAX_ZOOM = 3;
    const current = this.stage.scaleX();
    const next = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, current + delta));
    if (next === current) return;
    const cx = this.stage.width() / 2, cy = this.stage.height() / 2;
    const wx = (cx - this.stage.x()) / current;
    const wy = (cy - this.stage.y()) / current;
    this.stage.scale({ x: next, y: next });
    this.stage.position({ x: cx - wx * next, y: cy - wy * next });
    this.clampViewport();
    this.scheduleDraw();
    this.updateGrid();
    this.showZoomToast(Math.round(next * 100));
    this.viewportSave$.next();
  }

  private zoomToHundred(): void {
    const current = this.stage.scaleX();
    const cx = this.stage.width() / 2, cy = this.stage.height() / 2;
    const wx = (cx - this.stage.x()) / current;
    const wy = (cy - this.stage.y()) / current;
    this.animateViewport(cx - wx, cy - wy, 1);
  }

  zoomToFit(): void {
    if (!this.stage) return;
    if (this.boardId) {
      this.nodeService.getBounds(this.boardId).subscribe({
        next: (res: any) => {
          const d = res?.data ?? res;
          const minX = d?.minX ?? d?.MinX;
          const minY = d?.minY ?? d?.MinY;
          const maxX = d?.maxX ?? d?.MaxX;
          const maxY = d?.maxY ?? d?.MaxY;
          if (minX != null && minY != null && maxX != null && maxY != null) {
            this._applyZoomToFitBbox(minX, minY, maxX, maxY);
          } else {
            this._zoomToFitLocal();
          }
        },
        error: () => this._zoomToFitLocal(),
      });
    } else {
      this._zoomToFitLocal();
    }
  }

  private _zoomToFitLocal(): void {
    if (!this.stage || this.nodes.length === 0) return;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    this.nodes.forEach(n => {
      const g = n._group as Konva.Group;
      if (!g) return;
      const x = g.x(), y = g.y(), w = n.width || 180, h = n.height || 100;
      minX = Math.min(minX, x); minY = Math.min(minY, y);
      maxX = Math.max(maxX, x + w); maxY = Math.max(maxY, y + h);
    });
    if (!isFinite(minX)) return;
    this._applyZoomToFitBbox(minX, minY, maxX, maxY);
  }

  private _applyZoomToFitBbox(minX: number, minY: number, maxX: number, maxY: number): void {
    if (!this.stage) return;
    const PAD = 80, cw = this.stage.width(), ch = this.stage.height();
    const scale = Math.max(0.2, Math.min(1.5, Math.min(cw / (maxX - minX + PAD * 2), ch / (maxY - minY + PAD * 2))));
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    this.animateViewport(cw / 2 - cx * scale, ch / 2 - cy * scale, scale);
  }

  private animateViewport(targetX: number, targetY: number, targetScale: number): void {
    if (this._fitAnimRaf) cancelAnimationFrame(this._fitAnimRaf);
    const startX = this.stage.x(), startY = this.stage.y(), startS = this.stage.scaleX();
    const t0 = performance.now(), dur = 380;
    this.layer.listening(false);
    this.setShadowsEnabled(false);
    const tick = (now: number) => {
      const t    = Math.min((now - t0) / dur, 1);
      const ease = 1 - Math.pow(1 - t, 3);
      const sc   = startS + (targetScale - startS) * ease;
      this.stage.scale({ x: sc, y: sc });
      this.stage.position({ x: startX + (targetX - startX) * ease, y: startY + (targetY - startY) * ease });
      this.stage.batchDraw();
      this.updateGrid();
      this.scheduleMinimapDraw();
      if (t < 1) { this._fitAnimRaf = requestAnimationFrame(tick); return; }
      this._fitAnimRaf = null;
      this.layer.listening(true);
      this.setShadowsEnabled(true);
      this.layer.batchDraw();
      this.viewportSave$.next();
      this.viewportChange$.next();
      this.showZoomToast(Math.round(targetScale * 100));
    };
    this._fitAnimRaf = requestAnimationFrame(tick);
  }

  // ─────────────────────────────────────────────
  // Select all
  // ─────────────────────────────────────────────

  private selectAll(): void {
    this.clearSelectionVisuals();
    this.selectedGroups = [];
    this._bulkSelectMode = true;
    this.layer.listening(false);
    this.nodes.forEach(n => {
      const g = n._group as Konva.Group;
      if (!g) return;
      g.setAttr('selected', true);
      this.selectedGroups.push(g);
    });
    if (this.nodes.length > 0) {
      this.selectedNodeId = this.nodes[0].id;
      this.selectionService.select(this.nodes[0]);
      this.sidebarService.open('nodes');
    }
    this.updateSelectionStyles();
    this._bulkSelectMode = false;
    this.layer.listening(true);
    this.edgeRenderer?.deselectAll();
    this.scheduleDraw();
  }

  // ─────────────────────────────────────────────
  // Minimap
  // ─────────────────────────────────────────────

  private initMinimap(): void {
    const c = document.createElement('canvas');
    c.width = 180; c.height = 130;
    Object.assign(c.style, {
      position: 'fixed', bottom: '20px', right: '20px',
      width: '180px', height: '130px',
      borderRadius: '10px',
      background: 'rgba(15,23,42,0.9)',
      border: '1px solid rgba(99,102,241,0.3)',
      boxShadow: '0 4px 24px rgba(0,0,0,0.5)',
      backdropFilter: 'blur(12px)',
      zIndex: '50',
      cursor: 'crosshair',
      opacity: '0',
      transition: 'opacity 0.4s ease',
      pointerEvents: 'none',
    });
    document.body.appendChild(c);
    this.minimapCanvas = c;

    c.addEventListener('mouseenter', () => { c.style.border = '1px solid rgba(99,102,241,0.7)'; this.showMinimap(); });
    c.addEventListener('mouseleave', () => { c.style.border = '1px solid rgba(99,102,241,0.3)'; });

    c.addEventListener('click', (ev) => {
      const r  = c.getBoundingClientRect();
      const mx = ((ev.clientX - r.left) / r.width)  * c.width;
      const my = ((ev.clientY - r.top)  / r.height) * c.height;
      const worldX = (mx - this._minimapOffX) / this._minimapScale;
      const worldY = (my - this._minimapOffY) / this._minimapScale;
      const sc = this.stage.scaleX();
      this.animateViewport(this.stage.width() / 2 - worldX * sc, this.stage.height() / 2 - worldY * sc, sc);
    });

    this.scheduleMinimapDraw();
  }

  scheduleMinimapDraw(): void {
    if (this.minimapRaf) return;
    this.minimapRaf = requestAnimationFrame(() => { this.minimapRaf = null; this.drawMinimap(); });
  }

  private showMinimap(): void {
    if (!this.minimapCanvas) return;
    this.minimapCanvas.style.opacity = '1';
    this.minimapCanvas.style.pointerEvents = 'auto';
    clearTimeout(this._minimapHideTimer);
    this._minimapHideTimer = setTimeout(() => {
      if (this.minimapCanvas) {
        this.minimapCanvas.style.opacity = '0';
        this.minimapCanvas.style.pointerEvents = 'none';
      }
    }, 3000);
  }

  private drawMinimap(): void {
    const canvas = this.minimapCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const W = canvas.width, H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    if (this.nodes.length === 0) return;

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    this.nodes.forEach(n => {
      const g = n._group as any;
      if (!g) return;
      const x = g.x(), y = g.y(), w = n.width || 180, h = n.height || 100;
      minX = Math.min(minX, x); minY = Math.min(minY, y);
      maxX = Math.max(maxX, x + w); maxY = Math.max(maxY, y + h);
    });
    if (!isFinite(minX)) return;

    const PAD   = 14;
    const worldW = maxX - minX + PAD * 2;
    const worldH = maxY - minY + PAD * 2;
    const sc     = Math.min((W - 4) / worldW, (H - 4) / worldH);
    const offX   = (W - worldW * sc) / 2 - (minX - PAD) * sc;
    const offY   = (H - worldH * sc) / 2 - (minY - PAD) * sc;
    this._minimapScale = sc;
    this._minimapOffX  = offX;
    this._minimapOffY  = offY;

    const typeColor: Record<string, string> = {
      note: '#fbbf24', todo: '#818cf8', column: '#64748b', document: '#60a5fa',
    };

    this.nodes.forEach(n => {
      const g = n._group as any;
      if (!g) return;
      const x = g.x() * sc + offX, y = g.y() * sc + offY;
      const w = Math.max((n.width || 180) * sc, 2), h = Math.max((n.height || 100) * sc, 2);
      ctx.globalAlpha = 0.8;
      ctx.fillStyle = n.color || typeColor[(n.type ?? '').toLowerCase()] || '#6366f1';
      ctx.beginPath();
      const rr = (ctx as any).roundRect?.bind(ctx);
      if (rr) rr(x, y, w, h, 2); else ctx.rect(x, y, w, h);
      ctx.fill();
    });

    const vx = (-this.stage.x() / this.stage.scaleX()) * sc + offX;
    const vy = (-this.stage.y() / this.stage.scaleY()) * sc + offY;
    const vw = (this.stage.width()  / this.stage.scaleX()) * sc;
    const vh = (this.stage.height() / this.stage.scaleY()) * sc;

    ctx.globalAlpha = 1;
    ctx.fillStyle   = 'rgba(99,102,241,0.1)';
    ctx.strokeStyle = '#6366f1';
    ctx.lineWidth   = 1.5;
    ctx.beginPath();
    const rr2 = (ctx as any).roundRect?.bind(ctx);
    if (rr2) rr2(vx, vy, vw, vh, 3); else ctx.rect(vx, vy, vw, vh);
    ctx.fill(); ctx.stroke();
  }

  showZoomToast(percent: number): void {
    if (!this.zoomToastEl) {
      this.zoomToastEl = document.createElement('div');
      Object.assign(this.zoomToastEl.style, {
        position: 'fixed', left: '50%', bottom: '24px',
        transform: 'translateX(-50%)',
        background: 'rgba(0,0,0,0.82)', color: '#fff',
        padding: '8px 14px', borderRadius: '12px',
        fontSize: '13px', fontWeight: '500', fontFamily: 'Inter, sans-serif',
        zIndex: '999999', pointerEvents: 'none',
        opacity: '0', transition: 'opacity .18s ease',
        backdropFilter: 'blur(8px)',
      });
      document.body.appendChild(this.zoomToastEl);
    }
    this.zoomToastEl.innerText = `${percent}%`;
    this.zoomToastEl.style.opacity = '1';
    clearTimeout(this.zoomToastTimeout);
    this.zoomToastTimeout = setTimeout(() => {
      if (this.zoomToastEl) this.zoomToastEl.style.opacity = '0';
    }, 700);
  }
}