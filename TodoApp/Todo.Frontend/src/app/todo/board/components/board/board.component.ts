import {
  Component,
  ElementRef,
  ViewChild,
  AfterViewInit,
  NgZone,
  OnDestroy,
} from '@angular/core';
import { Subject, Subscription } from 'rxjs';
import { debounceTime } from 'rxjs/operators';
import { BoardService } from '../../service/board.service';
import { NodeService } from '../../../node/service/node.service';
import { NodeType } from '../../../node/model/nodeType';
import { MenuItemService } from '../../../layout/service/app.menuitem.service';
import { SelectionService } from '../../../node/service/selection.service';
import { SidebarService } from '../../../layout/service/app.sidebar.service';
import { LayoutService } from '../../../layout/service/app.layout.service';
import { ProjectService } from '../../service/project.service';
import { EdgeService } from '../../../edge/services/edge.service';
import { EdgeSelectionService } from '../../../edge/services/edge-selection.service';
import { ThemeService } from '../../../service/theme.service';
import { ProjectMemberService } from '../../../member/service/project-member.service';
import { ProjectRole } from '../../../member/model/project-member.model';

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
  private edgesLoaded = false;   // load edges only once per board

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

  // ── Viewport fetch guards ─────────────────────
  private lastViewportFetch = 0;
  private loadPending = false;

  // ── Zoom guards ───────────────────────────────
  private _isZooming = false;
  private _zoomSettleTimer: any = null;

  // ── Viewport-change debounce ──────────────────
  private viewportChange$ = new Subject<void>();

  private subs = new Subscription();

  private _globalMouseUpHandler: (() => void) | null = null;
  private _globalMouseMoveHandler: ((e: MouseEvent) => void) | null = null;

  // ── Minimap ───────────────────────────────────
  private minimapCanvas: HTMLCanvasElement | null = null;
  private minimapRaf: number | null = null;
  private _minimapScale = 1;
  private _minimapOffX = 0;
  private _minimapOffY = 0;
  private _minimapHideTimer: any = null;

  // ── Board state ───────────────────────────────
  private _boardInitialized = false;
  private _fitAfterLoad = false;
  private _fitAnimRaf: number | null = null;
  private _bulkSelectMode = false;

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
    private ngZone: NgZone,
    public themeService: ThemeService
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

    // Sync initial state
    NodeRenderer.isDark   = this.themeService.isDark;
    NodeRenderer.isViewer = this.memberService.isViewer;

    this.subs.add(
      this.memberService.myRole$.subscribe(role => {
        const isViewer = role === ProjectRole.Viewer;
        NodeRenderer.isViewer = isViewer;
        this.ngZone.runOutsideAngular(() => this.applyViewerMode(isViewer));
      })
    );

    this.projectService.loadProjects().subscribe();
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
    if (this.rafHandle) cancelAnimationFrame(this.rafHandle);
    if (this._gridRaf) cancelAnimationFrame(this._gridRaf);
    if (this._fitAnimRaf) cancelAnimationFrame(this._fitAnimRaf);
    if (this.minimapRaf) cancelAnimationFrame(this.minimapRaf);
    clearTimeout(this._minimapHideTimer);
    this.minimapCanvas?.remove();
    this.edgeRenderer?.destroy();
    this.stage?.destroy();
    if (this._globalMouseUpHandler) window.removeEventListener('mouseup', this._globalMouseUpHandler);
    if (this._globalMouseMoveHandler) window.removeEventListener('mousemove', this._globalMouseMoveHandler);
  }


  // ─────────────────────────────────────────────
  // Board reset
  // ─────────────────────────────────────────────

  private resetBoard(): void {
    clearTimeout(this.viewportRequestTimeout);
    this.loadPending = false;
    this.lastViewportFetch = 0;
    this._fitAfterLoad = false;

    // Destroy edge renderer so it re-wires cleanly for new board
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

  /**
   * Toggles Konva listening/draggable flags for ALL nodes at once.
   * Called O(n) on mode change → O(0) per subsequent event (no handler guard needed).
   */
  private applyViewerMode(isViewer: boolean): void {
    this.nodes.forEach(n => {
      const g = n._group as Konva.Group | null;
      if (!g) return;
      isViewer
        ? NodeRenderer.applyViewerGroup(g)
        : NodeRenderer.restoreEditorGroup(g);
    });
    this.edgeRenderer?.setViewerMode(isViewer);
    this.layer?.batchDraw();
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

  /**
   * Called after each loadVisibleNodes() success.
   * First call: fetch edges from server, create EdgeRenderer, initialize.
   * Subsequent calls: just wire any newly mounted nodes.
   */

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
                if (edge) this.sidebarService.open('edges');
                else this.sidebarService.close();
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
      // Sadece yeni mount edilen node'ları wire et.
      // refreshEdge ÇAĞIRMA — EdgeRenderer kendi edges array'ini yönetiyor,
      // board.component'in edges array'i ile senkron olmayabilir.
      this.nodeMap.forEach(node => {
        this.edgeRenderer!.wireNode(node);
        this.edgeRenderer!.remountEdgesForNode(node.id);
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
    this.selectedGroups = [];
    this.selectedNodeId = null;
    this.selectionService.clear();

    // Remove edges connected to deleted nodes
    ids.forEach(id => {
      const connected = this.edges.filter(e => e.sourceNodeId === id || e.targetNodeId === id);
      connected.forEach(e => this.edgeRenderer?.removeEdge(e.id));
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
            this.layer.batchDraw();
          }
        },
      }).play();

      this.nodeService.delete(id).subscribe({ error: err => console.error(err) });
    });
  }

  createNodeFromDrag(x: number, y: number): void {
    if (!this.boardId) return;

    // Upload node: open file picker first, then create node with file content
    if (this.draggingTool === NodeType.Upload) {
      this.pendingDropX = x; this.pendingDropY = y;
      this.ngZone.run(() => this.fileInput?.nativeElement.click());
      return;
    }

    // Link node: prompt for URL then create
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

    this.nodeService.create(payload).subscribe(res => {
      this.loadVisibleNodes();
      // Drawing: open canvas immediately after creation
      if (this.draggingTool === NodeType.Drawing) {
        const newNode = (res as any)?.data ?? res;
        if (newNode?.id) {
          this.ngZone.run(() => { this.drawingNode = { id: newNode.id, content: '' }; });
        } else {
          // node ID not available in response — drawing will open on next dblclick
        }
      }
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

  onDrawingSave(evt: { id: string; content: string; width: number; height: number }): void {
    this.ngZone.run(() => { this.drawingNode = null; });

    const n = this.nodeMap.get(evt.id);
    if (n) {
      n.content = evt.content;
      n.width   = evt.width;
      n.height  = evt.height;

      // Update Konva group in-place — no full reload
      this.ngZone.runOutsideAngular(() => {
        const g = n._group as Konva.Group | null;
        if (g) {
          // Resize background + resize handle
          const bg = g.findOne('.node-bg') as Konva.Rect;
          bg?.width(evt.width); bg?.height(evt.height);
          g.find('.resize-handle').forEach((h: any) => { h.x(evt.width); h.y(evt.height); });
          // Remove old image, push new one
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

      // Persist to backend
      this.nodeService.updateContent({ id: evt.id, content: evt.content }).subscribe();
      this.nodeService.updateLayout({ id: evt.id, width: evt.width, height: evt.height, positionX: n.positionX, positionY: n.positionY }).subscribe();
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
    this.nodeService.create(payload).subscribe(() => this.loadVisibleNodes());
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
    this.nodeService.create(payload).subscribe(() => this.loadVisibleNodes());
    this.ngZone.run(() => { this.showLinkInput = false; this.linkInputValue = ''; });
  }

  cancelLinkInput(): void {
    this.ngZone.run(() => { this.showLinkInput = false; });
  }

  // ── File upload ───────────────────────────────
  // Flow:
  //  ① Create node (metadata-only) → loadVisibleNodes → node shows with loading bar
  //  ② Upload binary to NodeFiles table → get fileId
  //  ③ updateContent with fileId → loadVisibleNodes
  //  ④ loadVisibleNodes mounts node with content='' (GetVisibleCanvas strips Upload)
  //  ⑤ heavyNodes picks it up → getNodeContent returns FULL content with fileId
  //  ⑥ patch() sees fileId → calls downloadFile → image shows
  //
  // No direct patch() calls here — the loadVisibleNodes/heavyNodes chain handles display.
  onFileSelected(e: Event): void {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file || !this.boardId) return;
    (e.target as HTMLInputElement).value = '';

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
        this.loadVisibleNodes(); // ① node appears with loading bar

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

              // ③ Persist fileId in the node's Content field, then re-fetch
              this.nodeService.updateContent({ id: nodeId, content: finalContent }).subscribe({
                next:  () => this.loadVisibleNodes(), // ④→⑤→⑥ heavyNodes shows image
                error: () => this.loadVisibleNodes(),
              });
            },
            error: () => {
              // Upload failed — re-fetch so heavyNodes can show the fallback icon
              this.loadVisibleNodes();
            },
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
          // First time this user opens this board — fit to content after nodes load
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
  // loadVisibleNodes  (uses GetVisibleCanvas → returns nodes + edges)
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

    clearTimeout(this.viewportRequestTimeout);
    this.viewportRequestTimeout = setTimeout(() => {
      const stagePos = this.stage.position();
      const stageScale = this.stage.scaleX();
      const selectedIds = new Set<string>(this.selectedGroups.map(g => g.id()).filter(Boolean));

      // ── Use GetVisibleCanvas which returns { nodes, edges } ──
      this.boardService.getVisibleCanvas({
        boardId: requestedBoardId,
        offsetX: this.stage.x(), offsetY: this.stage.y(),
        zoom: this.stage.scaleX(),
        width: this.stage.width(), height: this.stage.height(),
      }).subscribe({
        next: (res: any) => {
          this.loadPending = false;
          if (this.boardId !== requestedBoardId) return;
          if (this.isDragging || this._isZooming) return;

          const payload = res.data ?? res;
          const incoming: any[] = payload.nodes ?? payload ?? [];
          const incomingEdges: Edge[] = payload.edges ?? [];
          const incomingIds = new Set<string>(incoming.map((n: any) => n.id));

          // ── Merge nodes ──────────────────────────────────────
          incoming.forEach((serverNode: any) => {
            if (this.nodeMap.has(serverNode.id)) {
              const ex = this.nodeMap.get(serverNode.id)!;
              ex.title = serverNode.title;
              // CRITICAL: do NOT pre-assign ex.content here for Upload nodes.
              // patch() checks updated['content'] !== this.node.content.
              // Pre-assigning makes them equal → patch skipped → animation never stops, image never loads.
              // patch() assigns this.node.content internally.
              if (ex.type !== NodeType.Upload) ex.content = serverNode.content;
              ex.color = serverNode.color;
              ex.width = serverNode.width;
              ex.height = serverNode.height;
              ex.parentId = serverNode.parentId;
              ex.orderIndex = serverNode.orderIndex;
              ex._renderer?.patch({
                title: serverNode.title,
                content: serverNode.content,
                color: serverNode.color,
              });
            } else {
              this.mountNode(serverNode);
            }
          });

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
          // In-place mutation keeps NodeRenderer references pointing at the same array
          this.nodes.length = 0;
          this.nodeMap.forEach(n => this.nodes.push(n));

          // ── Merge edges ──────────────────────────────────────

          this.stage.position(stagePos);
          this.stage.scale({ x: stageScale, y: stageScale });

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

          // ── Lazy-fetch for Upload nodes with empty content ──
          // Uploads store binary in NodeFiles table; Content = metadata-only JSON.
          // If content is empty (old backend still stripping), heavyNodes handles it.
          // Drawing nodes now keep content in the initial response — no fetch needed.
          const heavyNodes = this.nodes.filter(
            n => n.type === NodeType.Upload && !n.content
          );
          if (heavyNodes.length > 0) {
            requestAnimationFrame(() => {
              heavyNodes.forEach(n => {
                this.nodeService.getNodeContent(n.id).subscribe(res => {
                  const content: string = res?.data ?? '';
                  // CRITICAL: do NOT set n.content before patch().
                  // patch() does: if (updated['content'] !== this.node.content)
                  // Pre-assigning makes this.node.content === patchContent → check fails → patch skipped.
                  // Let patch() assign this.node.content internally.
                  const patchContent = content || '__empty__';
                  n._renderer?.patch({ content: patchContent });
                });
              });
            });
          }

          // Fit to content on first open (member with no saved viewport)
          if (this._fitAfterLoad && this.nodes.length > 0) {
            this._fitAfterLoad = false;
            this.fitToContent();
          }

          // ── Bootstrap edge renderer after nodes are mounted ──
          this.bootstrapEdgeRenderer();
        },
        error: () => { this.loadPending = false; },
      });
    }, 180);
  }


  // ─────────────────────────────────────────────
  // mountNode
  // ─────────────────────────────────────────────

  private mountNode(node: any): void {
    if (this.nodeMap.has(node.id)) return;

    this.nodeMap.set(node.id, node);
    this.nodeCache.set(node.id, node);
    this.loadedNodeIds.add(node.id);
    this.nodes.push(node);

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
        },

        onDragStart: () => {
          this.isDragging = true;
          this.selectedGroups.forEach(g => this.draggedGroups.add(g));
          this.layer.listening(false);
          this.setShadowsEnabled(false);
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
          const draggedNodeIds = this.nodes
            .filter(n => n._group?.getAttr('selected'))
            .map(n => n.id);
          draggedNodeIds.forEach(id => this.edgeRenderer?.refreshEdgesForNode(id));
          this.edgeRenderer?.refreshEdgesForNode(node.id);

          this.scheduleMinimapDraw();
          this.scheduleDraw();
          this.viewportChange$.next();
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

        setCursor: (cursor: string) => {
          this.stage.container().style.cursor = cursor;
        },
      }
    );

    const group = renderer.render();
    group.id(node.id);
    group.setAttr('selected', false);
    group.setAttr('isPrimaryDrag', false);
    node._group = group;
    node._renderer = renderer;
    NodeRenderer.recolorGroup(node);

    // Entrance animation for newly created nodes (not on initial load)
    if (this._boardInitialized) {
      group.scale({ x: 0.82, y: 0.82 });
      group.opacity(0);
      new this.K.Tween({
        node: group, duration: 0.22,
        easing: (this.K as any).Easings.EaseOut,
        scaleX: 1, scaleY: 1, opacity: 1,
      }).play();
    }

    // Wire edge anchor dot for this node immediately if renderer is ready
    this.edgeRenderer?.wireNode(node);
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
    this.stage.on('mouseup', (e: any) => this.onMouseUp(e));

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
        e.clientY < rect.top || e.clientY > rect.bottom) {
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
      this.selectedGroups = [];
      this.selectedNodeId = null;
      this.selectionService.clear();
      this.sidebarService.close();
      // Deselect edges too
      this.edgeRenderer?.deselectAll();
    }

    if (e.evt.button === 1) {
      this.isPanning = true;
      this.panStart = { x: e.evt.clientX, y: e.evt.clientY };
      this.stage.container().style.cursor = 'grabbing';
      return;
    }

    if (!clickedEmpty) return;

    const pos = this.getWorldPointer();
    if (!pos) return;

    this.isSelecting = true;
    this.startPos = pos;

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
        // Only render the rectangle after 5px of movement — prevents 0-height "blue line" artifact
        visible: w > 5 || h > 5,
      });
      needsDraw = true;
    }

    const target = e.target;
    if (target?.name() === 'resize-handle' || target?.name() === 'resize-handle-x') {
      this.stage.container().style.cursor = 'nwse-resize';
    } else if (target?.name() === 'edge-trigger') {
      // cursor is set by the dot's own handler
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
          [NodeType.Note]: '#facc15',
          [NodeType.Todo]: '#1f2937',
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
      const pos = this.getWorldPointer();
      if (pos && this.edgeDragStart && this.boardId) {
        const start = this.edgeDragStart;
        const payload: Partial<Edge> = {
          boardId: this.boardId,
          sourceX: start.x,
          sourceY: start.y,
          targetX: pos.x,
          targetY: pos.y,
          style: 'bezier',
          color: EDGE_COLOR,
          thickness: 2,
          arrowStart: false,
          arrowEnd: true,
        };
        this.edgeService.create(payload).subscribe({
          next: (res: any) => {
            const edge: Edge = res.data ?? res;
            if (edge && typeof edge === 'object') this.edgeRenderer?.addEdge(edge);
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

    // const selRect = this.selectionBox.getClientRect();
    // const newly: Konva.Group[] = [];

    // this.nodes.forEach(n => {
    //   const g = n._group as Konva.Group;
    //   if (!g) return;
    //   const nr = g.getClientRect();
    //   const hit =
    //     nr.x < selRect.x + selRect.width && nr.x + nr.width > selRect.x &&
    //     nr.y < selRect.y + selRect.height && nr.y + nr.height > selRect.y;
    //   if (hit) { g.setAttr('selected', true); newly.push(g); }
    // });
    const selRect = this.selectionBox.getClientRect();
    const newly: Konva.Group[] = [];

    // Önce column içindeki child node ID'lerini topla
    const columnChildIds = new Set<string>();
    this.nodes.forEach(n => {
      if (n.type === NodeType.Column) {
        this.nodes.filter(c => c.parentId === n.id).forEach(c => columnChildIds.add(c.id));
      }
    });

    this.nodes.forEach(n => {
      // Column'un içindeki child'ları multi-select'e EKLEME
      if (columnChildIds.has(n.id)) return;

      const g = n._group as Konva.Group;
      if (!g) return;
      const nr = g.getClientRect();
      const hit =
        nr.x < selRect.x + selRect.width && nr.x + nr.width > selRect.x &&
        nr.y < selRect.y + selRect.height && nr.y + nr.height > selRect.y;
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
      const rawTarget = e.evt.deltaY > 0 ? currentScale - STEP : currentScale + STEP;
      const newTarget = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, rawTarget));

      const atMin = currentScale <= MIN_ZOOM && e.evt.deltaY > 0;
      const atMax = currentScale >= MAX_ZOOM && e.evt.deltaY < 0;
      if (atMin || atMax) return;

      if (Math.abs(newTarget - this.targetScale) < 0.0001 &&
        Math.abs(newTarget - currentScale) < 0.0001) return;

      this.targetScale = newTarget;
      if (!this._isZooming) { this.layer.listening(false); this.setShadowsEnabled(false); }
      this._isZooming = true;
      this.showMinimap();
      clearTimeout(this._zoomSettleTimer);

      const anchorX = (pointer.x - this.stage.x()) / currentScale;
      const anchorY = (pointer.y - this.stage.y()) / currentScale;

      if (this.zoomAnimationFrame) cancelAnimationFrame(this.zoomAnimationFrame);

      const animate = () => {
        const old = this.stage.scaleX();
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
      this.panStart = { x: e.evt.clientX, y: e.evt.clientY };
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
  }


  // ─────────────────────────────────────────────
  // Keyboard
  // ─────────────────────────────────────────────

  private initKeyboard(): void {
    window.addEventListener('keydown', (e) => {
      const tag = document.activeElement?.tagName?.toLowerCase();
      const el = document.activeElement as HTMLElement | null;
      const inInput = tag === 'input' || tag === 'textarea' || !!el?.isContentEditable;
      const modalOpen = !!this.layoutService.editorDoc;

      if (modalOpen) return;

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

      if ((e.key === 'f' || e.key === 'F') && !inInput && !e.ctrlKey && !e.metaKey) {
        this.zoomToFit();
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && !inInput) {
        e.preventDefault();
        this.selectAll();
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault(); this.saveViewport();
      }

      if (e.key === 'Escape' && !inInput) {
        this.clearSelectionVisuals();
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
    this.isSelecting = false;
    this.startPos = null;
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
  // ─────────────────────────────────────────────

  findIntersectingColumn(group: Konva.Group): Konva.Group | null {
    if (!group) return null;
    const rect = group.getClientRect();
    for (const n of this.nodes) {
      if (n.type !== NodeType.Column || !n._group) continue;
      const cr = n._group.getClientRect();
      if (rect.x < cr.x + cr.width && rect.x + rect.width > cr.x &&
        rect.y < cr.y + cr.height && rect.y + rect.height > cr.y) return n._group;
    }
    return null;
  }

  layoutColumns(): void {
    const GAP = 10, PADDING_X = 10, HEADER_HEIGHT = 70;

    this.nodes.filter(n => n.type === NodeType.Column).forEach(col => {
      const colGroup = col._group as Konva.Group;
      if (!colGroup || colGroup.isDragging()) return;

      const children = this.nodes
        .filter(n => n.parentId === col.id)
        .sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0));

      let currentY = col.positionY + HEADER_HEIGHT;

      children.forEach(child => {
        const g = child._group as Konva.Group;
        if (!g || g.isDragging()) { currentY += (child.height || 60) + GAP; return; }

        const tx = col.positionX + PADDING_X, ty = currentY;
        if (Math.abs(g.x() - tx) > 0.5 || Math.abs(g.y() - ty) > 0.5) g.position({ x: tx, y: ty });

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

        currentY += (child.height || 60) + GAP;
      });

      const newH = Math.max(140, currentY - col.positionY + GAP);
      if (Math.abs(col.height - newH) > 1) {
        col.height = newH;
        (colGroup.findOne('.node-bg') as Konva.Rect)?.height(newH);
        (colGroup.findOne('.column-content') as Konva.Rect)?.height(newH - 68);
      }
    });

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

    this.editingNodeId = node.id;
    this.editingTextNode = textNode;

    const scale = this.stage.scaleX();

    const computeRect = () => {
      const stageBox = this.stage.container().getBoundingClientRect();
      const pos = textNode.getAbsolutePosition();
      return {
        left:   stageBox.left + pos.x,
        top:    stageBox.top  + pos.y,
        width:  textNode.width() * this.stage.scaleX(),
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
    const scale = this.stage.scaleX();
    const pos = this.editingTextNode.getAbsolutePosition();
    Object.assign(this.activeInput.style, {
      left:     `${stageBox.left + pos.x}px`,
      top:      `${stageBox.top  + pos.y}px`,
      width:    `${this.editingTextNode.width() * scale}px`,
      fontSize: `${this.editingTextNode.fontSize() * scale}px`,
    });
  }

  finishEditing(node: any, textNode: Konva.Text | null | undefined): void {
    if (!node || !textNode) {
      this.editingNodeId = null;
      this.editingTextNode = null;
      return;
    }
    if (!this.activeInput) return;
    this._editFinishedAt = Date.now();
    node.title = textNode.text();
    const input = this.activeInput;
    this.activeInput = null;
    this.editingTextNode = null;
    this.editingNodeId = null;
    input.remove();
    textNode.show();
    this.nodeService.updateContent({ id: node.id, title: node.title }).subscribe();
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

  updateGrid(): void {
    const scale = this.stage.scaleX();
    const size  = 20 * scale;
    const size2 = 60 * scale;
    const ox  = this.stage.x() % size;
    const oy  = this.stage.y() % size;
    const ox2 = (this.stage.x() + 30 * scale) % size2;
    const oy2 = (this.stage.y() + 30 * scale) % size2;

    // Fade dots smoothly as user zooms out (fully gone below scale 0.15)
    const fade = Math.min(1, Math.max(0, (scale - 0.15) / 0.45));
    const f = (v: number) => (v * fade).toFixed(3);

    const img = this.themeService.isDark
      ? `radial-gradient(circle, rgba(255,255,255,${f(0.20)}) 1px, transparent 1px),` +
        `radial-gradient(circle, rgba(99,102,241,${f(0.09)}) 1.5px, transparent 1.5px)`
      : `radial-gradient(circle, rgba(0,0,0,${f(0.10)}) 1px, transparent 1px),` +
        `radial-gradient(circle, rgba(99,102,241,${f(0.06)}) 1.5px, transparent 1.5px)`;

    const el = this.container.nativeElement as HTMLElement;
    el.style.backgroundImage    = img;
    el.style.backgroundSize     = `${size}px ${size}px, ${size2}px ${size2}px`;
    el.style.backgroundPosition = `${ox}px ${oy}px, ${ox2}px ${oy2}px`;
  }

  /** Clamps the stage position so the node bounding box never scrolls entirely off-screen. */
  clampViewport(): void {
    if (!this.stage) return;
    const scale = this.stage.scaleX();
    const sw = this.stage.width();
    const sh = this.stage.height();

    // Minimum world extent: ~140% of the current viewport (feels bounded, not cramped)
    let wMinX = -(sw / scale) * 0.7, wMinY = -(sh / scale) * 0.7;
    let wMaxX =  (sw / scale) * 1.4, wMaxY =  (sh / scale) * 1.4;

    for (const n of this.nodes) {
      const g = n._group as Konva.Group | null;
      const x = g ? g.x() : (n.positionX ?? 0);
      const y = g ? g.y() : (n.positionY ?? 0);
      const w = n.width ?? 200, h = n.height ?? 120;
      const PAD = 350;
      if (x - PAD < wMinX) wMinX = x - PAD;
      if (y - PAD < wMinY) wMinY = y - PAD;
      if (x + w + PAD > wMaxX) wMaxX = x + w + PAD;
      if (y + h + PAD > wMaxY) wMaxY = y + h + PAD;
    }

    // Screen-space margins: 8% of viewport
    const M = 0.08;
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

  zoomToFit(): void {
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
      const t = Math.min((now - t0) / dur, 1);
      const ease = 1 - Math.pow(1 - t, 3);
      const sc = startS + (targetScale - startS) * ease;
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
      const r = c.getBoundingClientRect();
      const mx = ((ev.clientX - r.left) / r.width) * c.width;
      const my = ((ev.clientY - r.top) / r.height) * c.height;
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

    const PAD = 14;
    const worldW = maxX - minX + PAD * 2, worldH = maxY - minY + PAD * 2;
    const sc = Math.min((W - 4) / worldW, (H - 4) / worldH);
    const offX = (W - worldW * sc) / 2 - (minX - PAD) * sc;
    const offY = (H - worldH * sc) / 2 - (minY - PAD) * sc;
    this._minimapScale = sc;
    this._minimapOffX = offX;
    this._minimapOffY = offY;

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
    const vw = (this.stage.width() / this.stage.scaleX()) * sc;
    const vh = (this.stage.height() / this.stage.scaleY()) * sc;

    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(99,102,241,0.1)';
    ctx.strokeStyle = '#6366f1';
    ctx.lineWidth = 1.5;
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