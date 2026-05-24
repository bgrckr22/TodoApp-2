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

import type Konva from 'konva';
import { NodeRenderer } from '../../../node/components/node.renderer';
import { EdgeRenderer } from '../../../edge/components/edge.renderer';
import { Edge } from '../../../edge/model/edge';

@Component({
  selector: 'app-board',
  templateUrl: './board.component.html',
  styleUrl: './board.component.scss'
})
export class BoardComponent implements AfterViewInit, OnDestroy {

  @ViewChild('container', { static: true }) container!: ElementRef;
  @ViewChild('trashEl') trashEl!: ElementRef;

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
  private caretIndex = 0;
  private caretNode: Konva.Line | null = null;

  // ── Canvas objects ────────────────────────────
  private insertionLine: Konva.Line | null = null;
  private ghost: Konva.Rect | null = null;
  draggingTool: NodeType | null = null;

  // ── Performance ───────────────────────────────
  private rafHandle: number | null = null;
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

  constructor(
    private boardService: BoardService,
    private nodeService: NodeService,
    private edgeService: EdgeService,
    private menuItemService: MenuItemService,
    private selectionService: SelectionService,
    private sidebarService: SidebarService,
    private layoutService: LayoutService,
    private projectService: ProjectService,
    private ngZone: NgZone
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

    this.projectService.loadProjects().subscribe();
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
    if (this.rafHandle) cancelAnimationFrame(this.rafHandle);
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

  private scheduleDraw(): void {
    if (this.rafHandle) return;
    this.rafHandle = requestAnimationFrame(() => { this.layer?.batchDraw(); this.rafHandle = null; });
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
            this.edges,  // EdgeRenderer bunu kopyalar, sonra kendi yönetir
            this.edgeService,
            {
              getNodeMap: () => this.nodeMap,
              getLayer: () => this.layer,
              scheduleDraw: () => this.scheduleDraw(),
              getBoardId: () => this.boardId,
            }
          );
          this.edgeRenderer.initialize();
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
      this.nodeMap.forEach(node => this.edgeRenderer!.wireNode(node));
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
    const payload = {
      boardId: this.boardId, type: this.draggingTool,
      title: 'New Node', content: '', color: '#ffffff',
      positionX: x, positionY: y, width: 180, height: 100,
      parentId: null, orderIndex: null, isCompleted: false,
      imageUrl: null, zIndex: 1, createdDate: new Date(), isActive: true,
    };
    this.nodeService.create(payload).subscribe(() => this.loadVisibleNodes());
  }


  // ─────────────────────────────────────────────
  // Viewport persistence
  // ─────────────────────────────────────────────

  loadViewport(): void {
    if (!this.boardId) return;
    this.boardService.getViewport(this.boardId).subscribe(res => {
      const v = res.data;
      this.stage?.position({ x: v.offsetX, y: v.offsetY });
      this.stage?.scale({ x: v.zoomLevel, y: v.zoomLevel });
      this.targetScale = v.zoomLevel;
      this.viewportChange$.next();
    });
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
              ex.content = serverNode.content;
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
              // Remove edges connected to departing node
              this.edges
                .filter(e => e.sourceNodeId === id || e.targetNodeId === id)
                .forEach(e => this.edgeRenderer?.removeEdge(e.id));

              node._group?.destroy();
              this.nodeMap.delete(id);
              this.nodeCache.delete(id);
              this.loadedNodeIds.delete(id);
            }
          }
          this.nodes = Array.from(this.nodeMap.values());

          // ── Merge edges ──────────────────────────────────────
          // Only update edges if server returned them (avoids overwrite on node-only calls)
          // if (incomingEdges.length > 0 || !this.edgesLoaded) {
          //   this.edges = incomingEdges;
          // }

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
        onOpenDocument: (n: any) => this.openDocument(n),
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
          this.sidebarService.close();
          this.updateSelectionStyles();
          // Deselect any selected edge
          this.edgeRenderer?.deselectAll();
        },

        onDragStart: () => {
          this.isDragging = true;
          this.selectedGroups.forEach(g => this.draggedGroups.add(g));
        },

        onDragEnd: () => {
          this.isDragging = false;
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

          this.scheduleDraw();
          this.viewportChange$.next();
        },

        onStartEdit: (n: any, textNode: Konva.Text, pointer: any) => {
          if (!pointer) return;
          this.startEditAtPointer(n, textNode, pointer);
        },

        onDeleteNodes: (toDelete: any[]) =>
          this.ngZone.run(() => this.deleteNodes(toDelete)),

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

    // Wire edge anchor dot for this node immediately if renderer is ready
    this.edgeRenderer?.wireNode(node);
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
        this.nodes.forEach(n => { if (n._group?.isDragging?.()) n._group.stopDrag(); });
      }
      if (this.isSelecting) this.resetSelectionBox();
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
  }


  // ── Mouse handlers ────────────────────────────

  private onMouseDown(e: any): void {
    if (this.editingNodeId) {
      const node = this.nodeMap.get(this.editingNodeId);
      if (node?._group) {
        const t = node._group.findOne('Text') as Konva.Text;
        if (t) this.finishEditing(node, t);
      }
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
    if (this.isSelecting && this.selectionBox && this.startPos) {
      const pos = this.getWorldPointer();
      if (!pos) return;
      this.selectionBox.setAttrs({
        x: Math.min(this.startPos.x, pos.x),
        y: Math.min(this.startPos.y, pos.y),
        width: Math.abs(pos.x - this.startPos.x),
        height: Math.abs(pos.y - this.startPos.y),
      });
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
    }
    this.scheduleDraw();
  }

  private onMouseUp(e: any): void {
    if (this.draggingTool !== null) {
      const pos = this.getWorldPointer();
      if (pos) this.createNodeFromDrag(pos.x, pos.y);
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
      this._isZooming = true;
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
        this.stage.batchDraw();
        this.updateGrid();

        if (converged) {
          this.zoomAnimationFrame = null;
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
    });
    this.stage.on('mousemove', (e) => {
      if (!this.isPanning || !this.panStart) return;
      const dx = e.evt.clientX - this.panStart.x;
      const dy = e.evt.clientY - this.panStart.y;
      this.stage.position({ x: this.stage.x() + dx, y: this.stage.y() + dy });
      this.panStart = { x: e.evt.clientX, y: e.evt.clientY };
      this.layer.batchDraw();
    });
    this.stage.on('mouseup', () => {
      if (!this.isPanning) return;
      this.isPanning = false; this.panStart = null;
      this.stage.container().style.cursor = 'default';
      this.viewportSave$.next();
      this.viewportChange$.next();
    });
  }


  // ─────────────────────────────────────────────
  // Keyboard
  // ─────────────────────────────────────────────

  private initKeyboard(): void {
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Delete' || e.key === 'Backspace') {
        const tag = document.activeElement?.tagName?.toLowerCase();
        if (tag === 'input' || tag === 'textarea') return;
        if (this.editingNodeId) return;

        const selected = this.nodes.filter(n => n._group?.getAttr('selected'));
        if (selected.length === 0) return;

        const total = selected.length;
        let done = 0;
        const onAllDone = () => this.ngZone.run(() => this.deleteNodes(selected));

        selected.forEach(n => {
          const g = n._group as Konva.Group;
          if (!g) { done++; if (done >= total) onAllDone(); return; }
          new (this.K as any).Tween({
            node: g, duration: 0.2,
            easing: (this.K as any).Easings?.EaseIn,
            scaleX: 0, scaleY: 0, opacity: 0,
            onFinish: () => { done++; if (done >= total) onAllDone(); },
          }).play();
        });
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault(); this.saveViewport();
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
        bg.shadowColor('#3b82f6'); bg.shadowBlur(15); bg.shadowOpacity(0.6);
      } else {
        bg.strokeEnabled(false); bg.strokeWidth(0);
        bg.shadowColor('#000'); bg.shadowBlur(10); bg.shadowOpacity(0.12);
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

  startEditAtPointer(node: any, textNode: Konva.Text, pointer: { x: number; y: number }): void {
    if (this.activeInput) return;
    const transform = textNode.getAbsoluteTransform().copy();
    transform.invert();
    const local = transform.point(pointer);
    this.caretIndex = Math.min(this.getCharIndex(textNode, local), textNode.text().length);
    this.startEditing(node, textNode);
  }

  private startEditing(node: any, textNode: Konva.Text): void {
    if (this.activeInput) return;
    this.editingNodeId = node.id;

    const textarea = document.createElement('textarea');
    textarea.value = textNode.text();

    const textPos = textNode.getAbsolutePosition();
    const stageBox = this.stage.container().getBoundingClientRect();
    const scale = this.stage.scaleX();

    Object.assign(textarea.style, {
      position: 'absolute',
      left: `${stageBox.left + this.stage.x() + textPos.x * scale}px`,
      top: `${stageBox.top + this.stage.y() + textPos.y * scale}px`,
      width: `${textNode.width() * scale}px`,
      height: `${textNode.height() * scale}px`,
      fontSize: `${textNode.fontSize() * scale}px`,
      lineHeight: textNode.lineHeight().toString(),
      fontFamily: textNode.fontFamily(),
      padding: '0', margin: '0', border: 'none', outline: 'none',
      background: 'transparent', color: 'transparent', caretColor: 'black',
      resize: 'none', overflow: 'hidden', zIndex: '9999',
    });

    document.body.appendChild(textarea);
    textarea.focus();
    textarea.setSelectionRange(this.caretIndex, this.caretIndex);
    this.activeInput = textarea;
    this.drawCaret(textNode);

    textarea.addEventListener('input', () => {
      textNode.text(textarea.value);
      this.caretIndex = textarea.selectionStart || 0;
      this.drawCaret(textNode);
      this.scheduleDraw();
    });
    textarea.addEventListener('keydown', () => {
      setTimeout(() => { this.caretIndex = textarea.selectionStart || 0; this.drawCaret(textNode); }, 0);
    });
    textarea.addEventListener('blur', () => this.finishEditing(node, textNode));
  }

  finishEditing(node: any, textNode: Konva.Text | null | undefined): void {
    if (!node || !textNode) { this.editingNodeId = null; return; }
    node.title = textNode.text();
    this.activeInput?.remove();
    this.activeInput = null;
    this.caretNode?.destroy();
    this.caretNode = null;
    textNode.show();
    this.editingNodeId = null;
    this.nodeService.updateContent({ id: node.id, title: node.title }).subscribe();
    this.clearCaret();
    this.layer.batchDraw();
  }

  private drawCaret(textNode: Konva.Text): void {
    this.caretNode?.destroy();
    const text = textNode.text();
    const lineHeight = textNode.fontSize() * textNode.lineHeight();
    let cx = textNode.align() === 'center'
      ? (textNode.width() - textNode.measureSize(text).width) / 2 : 0;
    let cy = 0;

    for (let i = 0; i < this.caretIndex; i++) {
      const char = text[i];
      if (char === '\n') { cy += lineHeight; cx = 0; continue; }
      const w = textNode.measureSize(char).width;
      if (cx + w > textNode.width()) { cy += lineHeight; cx = 0; }
      cx += w;
    }

    const x = textNode.x() + cx + 1.5;
    const y = textNode.y() + cy;
    this.caretNode = new this.K.Line({
      points: [x, y, x, y + textNode.fontSize()],
      stroke: 'black', strokeWidth: 1,
    });
    (textNode.getParent() as Konva.Group).add(this.caretNode);
  }

  private clearCaret(): void {
    this.caretNode?.destroy(); this.caretNode = null;
    this.layer.batchDraw();
  }

  private getCharIndex(textNode: Konva.Text, pos: { x: number; y: number }): number {
    const lines = (textNode as any).textArr;
    const lineHeight = textNode.fontSize() * textNode.lineHeight();
    let index = 0, currentY = 0;

    for (const line of lines) {
      const lineText = line.text;
      let startX = 0;
      if (textNode.align() === 'center') startX = (textNode.width() - textNode.measureSize(lineText).width) / 2;
      if (textNode.align() === 'right') startX = textNode.width() - textNode.measureSize(lineText).width;

      if (pos.y >= currentY && pos.y <= currentY + lineHeight) {
        let l = 0, r = lineText.length;
        while (l < r) {
          const m = Math.floor((l + r) / 2);
          if (startX + textNode.measureSize(lineText.slice(0, m)).width < pos.x) l = m + 1; else r = m;
        }
        const p = Math.abs(pos.x - (startX + textNode.measureSize(lineText.slice(0, l - 1)).width));
        const c = Math.abs(pos.x - (startX + textNode.measureSize(lineText.slice(0, l)).width));
        return index + Math.max(0, p < c ? l - 1 : l);
      }

      index += lineText.length;
      if (lines.length > 1) index += 1;
      currentY += lineHeight;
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
    const size = 20 * this.stage.scaleX();
    this.container.nativeElement.style.backgroundSize = `${size}px ${size}px`;
  }

  openDocument(node: any): void { this.layoutService.openEditor(node); }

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


  // ─── 2. loadVisibleNodes içindeki edges merge — BU SATIRI DEĞİŞTİR ───
  //
  // Şu anki kod (YANLIŞ):
  //   if (incomingEdges.length > 0 || !this.edgesLoaded) {
  //     this.edges = incomingEdges;   ← EdgeRenderer'ın haberdar olmadığı yeni array
  //   }
  //
  // Yeni kod: board.component.ts this.edges'i sadece referans amaçlı tutar.
  // EdgeRenderer'ı direkt GÜNCELLEME — o kendi array'ini yönetir.
  // Sadece board.component'in local edges'ini güncelle, renderer'ı tetikleme.

  // loadVisibleNodes içindeki şu bloğu:
  //
  //   if (incomingEdges.length > 0 || !this.edgesLoaded) {
  //     this.edges = incomingEdges;
  //   }
  //
  // Şununla değiştir:
  //
  //   // board.component local reference — EdgeRenderer bağımsız yönetir
  //   if (incomingEdges.length > 0) {
  //     this.edges = incomingEdges;
  //   }
  //
  // VEYA tamamen sil — board.component'in this.edges'i artık
  // sadece deleteNodes() içinde kullanılıyor (connected edge'leri bulmak için).
  // Onu da EdgeRenderer'dan alacak şekilde refactor edebilirsin ama
  // şimdilik yukarıdaki basit değişiklik yeterli.


  // ─── 3. onDragEnd callback — BUNU GÜNCELLE ───────────────────────
  //
  // Şu anki (sorunlu):
  //   const draggedNodeIds = this.nodes
  //     .filter(n => n._group?.getAttr('selected'))
  //     .map(n => n.id);
  //   draggedNodeIds.forEach(id => this.edgeRenderer?.refreshEdgesForNode(id));
  //   this.edgeRenderer?.refreshEdgesForNode(node.id);
  //
  // Bu doğru. Sadece emin ol ki viewportChange$.next() çağrısından ÖNCE
  // refreshEdgesForNode tamamlanıyor. Mevcut sıralama zaten doğru.

}