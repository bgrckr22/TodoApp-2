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
import { NodeType } from '../../model/nodeType';
import { ToolService } from '../../../layout/app.nodesidebar/tool.service';
import { SelectionService } from '../../service/selection.service';
import { SidebarService } from '../../service/sidebar.service';
import { LayoutService } from '../../../layout/service/app.layout.service';

import type Konva from 'konva';
import { NodeRenderer } from '../../../node/components/node.renderer';

@Component({
  selector: 'app-board',
  templateUrl: './board.component.html',
  styleUrl: './board.component.scss'
})
export class BoardComponent implements AfterViewInit, OnDestroy {

  @ViewChild('container', { static: true }) container!: ElementRef;
  @ViewChild('trashEl') trashEl!: ElementRef;

  // ── UI state ─────────────────────────────────
  showTrash = false;
  isOverTrash = false;
  isLoading = true;
  zoomToastEl: HTMLDivElement | null = null;
  zoomToastTimeout: any = null;
  private zoomAnimationFrame: number | null = null;
  private targetScale = 1;

  // ── Board config ─────────────────────────────
  readonly boardId = '44b8a5e7-dd29-4755-9520-79b167da08ed';
  private readonly CACHE_KEY = `board_cache_${this.boardId}`;
  private readonly CACHE_TTL_MS = 5 * 60 * 1000;

  // ── Lazy-loaded modules ───────────────────────
  private K!: typeof import('konva').default;
  private NodeRendererClass!: typeof NodeRenderer;

  // ── Konva objects ─────────────────────────────
  stage!: Konva.Stage;
  layer!: Konva.Layer;
  trashLayer!: Konva.Layer;

  // ── Data ─────────────────────────────────────
  nodes: any[] = [];
  edges: any[] = [];
  private nodeMap = new Map<string, any>();

  // ── Selection ────────────────────────────────
  selectedNodeId: string | null = null;
  selectedGroups: Konva.Group[] = [];

  // ── Interaction state ────────────────────────
  private isDragging = false;
  private isResizing = false;
  private isPanning = false;
  private panStart: { x: number; y: number } | null = null;
  private isSelecting = false;
  private startPos: { x: number; y: number } | null = null;
  private selectionBox: Konva.Rect | null = null;
  viewportRequestTimeout: any;

  // ── Node cache (id → node data) ──────────────
  loadedNodeIds = new Set<string>();
  nodeCache = new Map<string, any>();

  // ── Editing ──────────────────────────────────
  editingNodeId: string | null = null;
  activeInput: HTMLTextAreaElement | null = null;
  private caretIndex = 0;
  private caretNode: Konva.Line | null = null;

  // ── Canvas objects ───────────────────────────
  private insertionLine: Konva.Line | null = null;
  private ghost: Konva.Rect | null = null;
  draggingTool: NodeType | null = null;

  // ── Performance ──────────────────────────────
  private rafHandle: number | null = null;
  private viewportSave$ = new Subject<void>();

  /**
   * FIX #1 — viewport change triggers a re-fetch after zoom/pan.
   * Debounced so rapid wheel events don't flood the server.
   */
  private viewportChange$ = new Subject<void>();

  private subs = new Subscription();


  constructor(
    private boardService: BoardService,
    private nodeService: NodeService,
    private toolService: ToolService,
    private selectionService: SelectionService,
    private sidebarService: SidebarService,
    private layoutService: LayoutService,
    private ngZone: NgZone
  ) { }


  // ─────────────────────────────────────────────
  // Lifecycle
  // ─────────────────────────────────────────────

  async ngAfterViewInit(): Promise<void> {
    this.tryLoadFromCache();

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

    this.loadViewport();
    this.initWindowHelpers();

    // Viewport save — max 1 per 600 ms
    this.subs.add(
      this.viewportSave$.pipe(debounceTime(600)).subscribe(() => this.saveViewport())
    );

    // FIX #1 — reload visible nodes after zoom / pan settles (400 ms debounce)


    // Patch-based updates
    this.subs.add(
      this.nodeService.update$.subscribe(updated =>
        this.ngZone.runOutsideAngular(() => this.patchNode(updated))
      )
    );

    this.subs.add(
      this.toolService.draggingTool$.subscribe(tool => { this.draggingTool = tool; })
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

    this.loadVisibleNodes();
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
    if (this.rafHandle) cancelAnimationFrame(this.rafHandle);
    this.stage?.destroy();
  }


  // ─────────────────────────────────────────────
  // Cache helpers
  // ─────────────────────────────────────────────

  private tryLoadFromCache(): void {
    try {
      const raw = localStorage.getItem(this.CACHE_KEY);
      if (!raw) return;
      const { ts, data } = JSON.parse(raw);
      if (Date.now() - ts > this.CACHE_TTL_MS) {
        localStorage.removeItem(this.CACHE_KEY);
        return;
      }
      this.nodes = [...new Map(
        (data.nodes ?? []).map((n: any) => [n.id, n])
      ).values()];
      this.edges = data.edges ?? [];
      this.isLoading = false;
    } catch {
      localStorage.removeItem(this.CACHE_KEY);
    }
  }

  private saveToCache(data: any): void {
    try {
      localStorage.setItem(this.CACHE_KEY, JSON.stringify({ ts: Date.now(), data }));
    } catch { /* QuotaExceededError */ }
  }


  // ─────────────────────────────────────────────
  // Rendering
  // ─────────────────────────────────────────────

  private scheduleDraw(): void {
    if (this.rafHandle) return;
    this.rafHandle = requestAnimationFrame(() => {
      this.layer?.batchDraw();
      this.rafHandle = null;
    });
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
      setTimeout(() => this.registerTrashZone(), 50);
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
    const el = this.trashEl?.nativeElement;
    if (!el) return;
    const r = el.getBoundingClientRect();
    (window as any).__trashZone = { x: r.left, y: r.top, w: r.width, h: r.height };
  }


  // ─────────────────────────────────────────────
  // Node CRUD
  // ─────────────────────────────────────────────

  deleteNodes(toDelete: any[]): void {
    toDelete.forEach(n => n._group?.destroy());
    this.nodes = this.nodes.filter(n => !toDelete.includes(n));
    toDelete.forEach(n => {
      this.nodeMap.delete(n.id);
      this.nodeCache.delete(n.id);
    });
    this.layer?.batchDraw();
    toDelete.forEach(n => this.nodeService.delete(n).subscribe());
    this.selectedGroups = [];
    this.selectedNodeId = null;
    this.selectionService.clear();
  }

  createNodeFromDrag(x: number, y: number): void {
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
  // Data
  // ─────────────────────────────────────────────

  loadViewport(): void {
    this.boardService.getViewport(this.boardId).subscribe(res => {
      const v = res.data;
      this.stage?.position({ x: v.offsetX, y: v.offsetY });
      this.stage?.scale({ x: v.zoomLevel, y: v.zoomLevel });
      this.targetScale = v.zoomLevel;
    });
  }

  saveViewport(): void {
    this.boardService.updateViewport({
      boardId: this.boardId,
      offsetX: this.stage.x(),
      offsetY: this.stage.y(),
      zoomLevel: this.stage.scaleX(),
      screenWidth: this.stage.width(),
      screenHeight: this.stage.height()
    }).subscribe();
  }

  loadVisibleNodes(): void {
    clearTimeout(this.viewportRequestTimeout);

    this.viewportRequestTimeout = setTimeout(() => {

      const stagePos = this.stage.position();
      const stageScale = this.stage.scaleX();

      this.boardService
        .getVisibleNodes(this.boardId)
        .subscribe((res: any) => {

          const incoming: any[] = res.data || [];
          const incomingIds = new Set<string>(incoming.map(n => n.id));

          const selectedIds = new Set<string>(
            this.selectedGroups
              .map(g => g.id())
              .filter(Boolean)
          );

          incoming.forEach((node: any) => {

            // EXISTING NODE
            if (this.nodeCache.has(node.id)) {

              const existing = this.nodeCache.get(node.id);

              // position overwrite etme
              existing.title = node.title;
              existing.content = node.content;
              existing.color = node.color;
              existing.width = node.width;
              existing.height = node.height;
              existing.parentId = node.parentId;
              existing.orderIndex = node.orderIndex;

              existing._renderer?.patch({
                title: node.title,
                content: node.content,
                color: node.color,
              });

              this.nodeMap.set(node.id, existing);
              return;
            }

            // NEW NODE
            this.nodes.push(node);
            this.nodeCache.set(node.id, node);
            this.nodeMap.set(node.id, node);

            const renderer = new NodeRenderer(
              node,
              this.layer,
              this.nodeService,
              this.selectionService,
              this.nodes,
              {
                onOpenDocument: (n: any) => this.openDocument(n),
                findColumn: (g: Konva.Group) => this.findIntersectingColumn(g),
                showInsertLine: (y: number, w: number, x: number) => {
                  w === 0
                    ? this.hideInsertLine()
                    : this.showInsertLine(y, w, x);
                },
                getPointer: () => this.getWorldPointer(),
                layout: () => {
                  requestAnimationFrame(() => {
                    this.layoutColumns();
                  });
                },
                onSelect: (node, group, e) => {

                  const multi = e.evt.ctrlKey || e.evt.metaKey;

                  if (!multi) {
                    this.clearSelectionVisuals();
                    this.selectedGroups = [];
                  }

                  if (!group.getAttr('selected')) {
                    group.setAttr('selected', true);
                    this.selectedGroups.push(group);
                  }

                  this.selectedNodeId = node.id;
                  this.selectionService.select(node);
                  this.sidebarService.close();
                  this.updateSelectionStyles();
                },
                onDragStart: () => {
                  this.isDragging = true;
                },
                onDragEnd: () => {
                  this.isDragging = false;
                },
                onStartEdit: (node, textNode, pointer) => {
                  if (!pointer) return;
                  this.startEditAtPointer(node, textNode, pointer);
                },
                onDeleteNodes: (toDelete: any[]) =>
                  this.ngZone.run(() => this.deleteNodes(toDelete)),
              }
            );

            const group = renderer.render();

            group.id(node.id);
            group.setAttr('selected', false);
            group.setAttr('isPrimaryDrag', false);

            node._group = group;
            node._renderer = renderer;
          });

          // REMOVE OLD
          this.nodes = this.nodes.filter(n => {
            if (incomingIds.has(n.id)) return true;

            n._group?.destroy();
            this.nodeCache.delete(n.id);
            this.nodeMap.delete(n.id);

            return false;
          });

          // restore viewport
          this.stage.position(stagePos);
          this.stage.scale({
            x: stageScale,
            y: stageScale,
          });

          // restore selection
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
          this.ngZone.run(() => {
            this.isLoading = false;
          });
        });

    }, 180);
  }


  // ─────────────────────────────────────────────
  // Konva init
  // ─────────────────────────────────────────────

  private initKonva(): void {
    const el = this.container.nativeElement;

    this.stage = new this.K.Stage({
      container: el,
      width: el.clientWidth,
      height: el.clientHeight,
      draggable: false,
    });

    this.layer = new this.K.Layer();
    this.trashLayer = new this.K.Layer();
    this.stage.add(this.layer, this.trashLayer);

    this.stage.on('mousedown', (e: any) => this.onMouseDown(e));
    this.stage.on('mousemove', (e: any) => this.onMouseMove(e));
    this.stage.on('mouseup', (e: any) => this.onMouseUp(e));

    // FIX #2 — always release drag state on global mouseup
    // This prevents nodes from staying "grabbed" after releasing outside canvas
    window.addEventListener('mouseup', () => {
      if (this.isDragging) {
        this.isDragging = false;
        // Force-release any Konva group that is still dragging
        this.nodes.forEach(n => {
          if (n._group?.isDragging?.()) {
            n._group.stopDrag();
          }
        });
      }
      this.isSelecting = false;
      this.isPanning = false;
      this.panStart = null;
      this.stage.container().style.cursor = 'default';
    });

    if (this.nodes.length > 0) this.draw();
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
    } else if (target?.getParent()?.className === 'Group') {
      this.stage.container().style.cursor = 'grab';
    } else {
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
      this.toolService.stopDrag();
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

    // Handle rubber-band multi-select
    if (this.selectionBox) {
      const selRect = this.selectionBox.getClientRect();
      const newly: Konva.Group[] = [];

      this.nodes.forEach(n => {
        const g = n._group as Konva.Group;
        if (!g) return;
        const nr = g.getClientRect();
        const hit =
          nr.x < selRect.x + selRect.width &&
          nr.x + nr.width > selRect.x &&
          nr.y < selRect.y + selRect.height &&
          nr.y + nr.height > selRect.y;
        if (hit) {
          g.setAttr('selected', true);
          newly.push(g);
        }
      });

      if (newly.length > 0) {
        this.selectedGroups = newly;
        const firstNode = this.nodes.find(n => n._group === newly[0]);
        if (firstNode) {
          this.selectedNodeId = firstNode.id;
          this.selectionService.select(firstNode);
        }
        this.updateSelectionStyles();
      }
    }

    this.resetSelectionBox();
  }


  // ─────────────────────────────────────────────
  // Zoom & Pan
  // ─────────────────────────────────────────────

  private initZoom(): void {
    this.stage.on('wheel', (e) => {
      e.evt.preventDefault();
      const pointer = this.stage.getPointerPosition();
      if (!pointer) return;

      const currentScale = this.targetScale || this.stage.scaleX();
      const MIN_ZOOM = 0.2;
      const MAX_ZOOM = 3;
      const STEP = 0.18;

      this.targetScale = e.evt.deltaY > 0
        ? currentScale - STEP
        : currentScale + STEP;
      this.targetScale = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, this.targetScale));

      const mousePointTo = {
        x: (pointer.x - this.stage.x()) / this.stage.scaleX(),
        y: (pointer.y - this.stage.y()) / this.stage.scaleY(),
      };

      if (this.zoomAnimationFrame) cancelAnimationFrame(this.zoomAnimationFrame);

      const animate = () => {
        const oldScale = this.stage.scaleX();
        const newScale = oldScale + (this.targetScale - oldScale) * 0.22;

        if (Math.abs(this.targetScale - newScale) < 0.001) {
          this.stage.scale({ x: this.targetScale, y: this.targetScale });
          this.stage.position({
            x: pointer.x - mousePointTo.x * this.targetScale,
            y: pointer.y - mousePointTo.y * this.targetScale,
          });
          this.stage.batchDraw();
          this.layer.getChildren().forEach(n => {
            if (n instanceof this.K.Group) {
              n.getLayer()?.batchDraw();
            }
          });
          this.saveViewport();
          this.updateGrid();

          // FIX #1 — emit viewport change so nodes reload after zoom settles
          return;
        }

        this.stage.scale({ x: newScale, y: newScale });
        this.stage.position({
          x: pointer.x - mousePointTo.x * newScale,
          y: pointer.y - mousePointTo.y * newScale,
        });
        this.stage.batchDraw();
        this.layer.getChildren().forEach(n => {
          if (n instanceof this.K.Group) {
            n.getLayer()?.batchDraw();
          }
        });
        this.zoomAnimationFrame = requestAnimationFrame(animate);
      };

      animate();
      this.showZoomToast(Math.round(this.targetScale * 100));
    });
  }

  private initPan(): void {

    this.stage.on('mousedown', (e) => {

      // middle mouse
      if (e.evt.button !== 1) return;

      this.isPanning = true;

      this.panStart = {
        x: e.evt.clientX,
        y: e.evt.clientY,
      };

      this.stage.container().style.cursor = 'grabbing';
    });

    this.stage.on('mousemove', (e) => {

      if (!this.isPanning || !this.panStart) return;

      const dx = e.evt.clientX - this.panStart.x;
      const dy = e.evt.clientY - this.panStart.y;

      this.stage.position({
        x: this.stage.x() + dx,
        y: this.stage.y() + dy,
      });

      this.panStart = {
        x: e.evt.clientX,
        y: e.evt.clientY,
      };

      this.scheduleDraw();
    });

    this.stage.on('mouseup', () => {

      if (!this.isPanning) return;

      this.isPanning = false;

      this.panStart = null;

      this.stage.container().style.cursor = 'default';

      this.viewportSave$.next();
    });
  }

  // ─────────────────────────────────────────────
  // Keyboard
  // ─────────────────────────────────────────────

  private initKeyboard(): void {
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Delete') {
        // Don't delete while editing text
        if (this.editingNodeId) return;
        const selected = this.nodes.filter(n => n._group?.getAttr('selected'));
        if (selected.length > 0) this.ngZone.run(() => this.deleteNodes(selected));
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        this.saveViewport();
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

      bg.strokeEnabled(false);
      bg.strokeWidth(0);
      bg.shadowColor('#000');
      bg.shadowBlur(10);
      bg.shadowOpacity(0.12);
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
          icon.shadowColor('#3b82f6');
          icon.shadowBlur(50);
          icon.shadowOpacity(0.9);
        } else {
          icon.shadowBlur(0);
          icon.shadowOpacity(0);
        }
        return;
      }

      const bg = group.findOne('.node-bg') as Konva.Rect;
      if (!bg) return;

      if (group.getAttr('selected')) {
        bg.stroke('#3b82f6');
        bg.strokeWidth(2);
        bg.strokeEnabled(true);
        bg.shadowColor('#3b82f6');
        bg.shadowBlur(15);
        bg.shadowOpacity(0.6);
      } else {
        bg.strokeEnabled(false);
        bg.strokeWidth(0);
        bg.shadowColor('#000');
        bg.shadowBlur(10);
        bg.shadowOpacity(0.12);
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

  hideInsertLine(): void {
    this.insertionLine?.visible(false);
    this.layer.batchDraw();
  }


  // ─────────────────────────────────────────────
  // Column helpers
  // ─────────────────────────────────────────────

  findIntersectingColumn(group: Konva.Group): Konva.Group | null {
    if (!group) return null;
    const rect = group.getClientRect();
    for (const n of this.nodes) {
      if (n.type !== NodeType.Column || !n._group) continue;
      const colRect = n._group.getClientRect();
      const hit =
        rect.x < colRect.x + colRect.width && rect.x + rect.width > colRect.x &&
        rect.y < colRect.y + colRect.height && rect.y + rect.height > colRect.y;
      if (hit) return n._group;
    }
    return null;
  }

  layoutColumns(): void {

    const columns = this.nodes.filter(
      n => n.type === NodeType.Column
    );

    const HEADER_HEIGHT = 70;
    const GAP = 10;
    const PADDING_X = 10;

    columns.forEach(col => {

      const colGroup = col._group as Konva.Group;

      if (!colGroup) return;

      const children = this.nodes
        .filter(n => n.parentId === col.id)
        .sort((a, b) =>
          (a.orderIndex ?? 0) - (b.orderIndex ?? 0)
        );

      let currentY = col.positionY + HEADER_HEIGHT;

      children.forEach(child => {

        const group = child._group as Konva.Group;

        if (!group) return;

        // drag sırasında override etme
        if (group.isDragging()) {
          currentY += (child.height || 60) + GAP;
          return;
        }

        const targetX = col.positionX + PADDING_X;
        const targetY = currentY;

        const dx = Math.abs(group.x() - targetX);
        const dy = Math.abs(group.y() - targetY);

        // sadece ciddi fark varsa update et
        if (dx > 0.5 || dy > 0.5) {

          group.position({
            x: targetX,
            y: targetY,
          });

          // MODEL SYNC
          child.positionX = targetX;
          child.positionY = targetY;
        }

        const childWidth =
          col.width - (PADDING_X * 2);

        const bg =
          group.findOne('.node-bg') as Konva.Rect;

        if (bg) {

          if (Math.abs(bg.width() - childWidth) > 1) {
            bg.width(childWidth);
          }

          child.width = childWidth;
        }

        group.find('Text').forEach((t: any) => {

          const txt = t as Konva.Text;

          const name = txt.name();

          if (
            name === 'column-title' ||
            name === 'column-count' ||
            name === 'todo-label'
          ) {
            return;
          }

          const targetWidth = childWidth - 28;

          if (
            Math.abs(txt.width() - targetWidth) > 1
          ) {
            txt.width(targetWidth);
          }
        });

        currentY +=
          (child.height || 60) + GAP;
      });

      const newHeight = Math.max(
        140,
        currentY - col.positionY + GAP
      );

      if (Math.abs(col.height - newHeight) > 1) {

        col.height = newHeight;

        const bg =
          colGroup.findOne('.node-bg') as Konva.Rect;

        const content =
          colGroup.findOne('.column-content') as Konva.Rect;

        bg?.height(newHeight);

        content?.height(newHeight - 68);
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
      resize: 'none', overflow: 'hidden',
      zIndex: '9999',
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
      setTimeout(() => {
        this.caretIndex = textarea.selectionStart || 0;
        this.drawCaret(textNode);
      }, 0);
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
    let currentX = textNode.align() === 'center'
      ? (textNode.width() - textNode.measureSize(text).width) / 2 : 0;
    let currentY = 0;

    for (let i = 0; i < this.caretIndex; i++) {
      const char = text[i];
      if (char === '\n') { currentY += lineHeight; currentX = 0; continue; }
      const w = textNode.measureSize(char).width;
      if (currentX + w > textNode.width()) { currentY += lineHeight; currentX = 0; }
      currentX += w;
    }

    const cx = textNode.x() + currentX + 1.5;
    const cy = textNode.y() + currentY;

    this.caretNode = new this.K.Line({
      points: [cx, cy, cx, cy + textNode.fontSize()],
      stroke: 'black', strokeWidth: 1,
    });
    (textNode.getParent() as Konva.Group).add(this.caretNode);
  }

  private clearCaret(): void {
    this.caretNode?.destroy();
    this.caretNode = null;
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
        let left = 0, right = lineText.length;
        while (left < right) {
          const mid = Math.floor((left + right) / 2);
          if (startX + textNode.measureSize(lineText.slice(0, mid)).width < pos.x) left = mid + 1;
          else right = mid;
        }
        const p = Math.abs(pos.x - (startX + textNode.measureSize(lineText.slice(0, left - 1)).width));
        const c = Math.abs(pos.x - (startX + textNode.measureSize(lineText.slice(0, left)).width));
        return index + Math.max(0, p < c ? left - 1 : left);
      }

      index += lineText.length;
      if (lines.length > 1) index += 1;
      currentY += lineHeight;
    }
    return textNode.text().length;
  }


  // ─────────────────────────────────────────────
  // draw() — full reset (used after cache load)
  // ─────────────────────────────────────────────

  draw(): void {
    if (!this.stage || !this.NodeRendererClass) return;

    this.layer.destroyChildren();
    this.nodeMap.clear();
    this.nodeCache.clear();
    this.selectedGroups = [];
    this.selectedNodeId = null;
    this.insertionLine = null;
    this.selectionService.clear();

    const uniqueNodes = new Map<string, any>();
    this.nodes.forEach(node => {
      uniqueNodes.set(node.id, { ...node, _group: null, _renderer: null });
    });
    this.nodes = Array.from(uniqueNodes.values());
    this.nodes.sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0));

    this.nodes.forEach(node => {
      if (node._group) {
        try { node._group.destroy(); } catch { }
      }

      const renderer = new this.NodeRendererClass(
        node, this.layer, this.nodeService, this.selectionService, this.nodes,
        {
          onOpenDocument: (n: any) => this.ngZone.run(() => this.openDocument(n)),
          findColumn: (g: Konva.Group) => this.findIntersectingColumn(g),
          showInsertLine: (y: number, w: number, x: number) => {
            if (w === 0 && x === 0 && y === 0) this.hideInsertLine();
            else this.showInsertLine(y, w, x);
          },
          getPointer: () => this.getWorldPointer(),
          layout: () => this.layoutColumns(),
          onSelect: (n: any, g: Konva.Group, e: any) => this.handleSelect(n, g, e),
          onDragStart: () => { this.isDragging = true; },
          onDragEnd: () => { this.isDragging = false; },
          onStartEdit: (n: any, textNode: Konva.Text, pointer: any) => {
            if (!pointer) return;
            this.startEditAtPointer(n, textNode, pointer);
          },
          onDeleteNodes: (toDelete: any[]) =>
            this.ngZone.run(() => this.deleteNodes(toDelete)),
        }
      );

      const group = renderer.render();
      group.setAttr('selected', false);
      group.setAttr('isPrimaryDrag', false);
      node._group = group;
      node._renderer = renderer;
      this.nodeMap.set(node.id, node);
      this.nodeCache.set(node.id, node);
    });

    this.clearSelectionVisuals();
    this.layer.batchDraw();

    requestAnimationFrame(() => {
      this.layoutColumns();
      this.layer.batchDraw();
    });
  }


  // ─────────────────────────────────────────────
  // Misc
  // ─────────────────────────────────────────────

  private handleSelect(node: any, group: Konva.Group, e: any): void {
    if (this.isDragging || this.isResizing) return;
    const multi = e.evt.ctrlKey || e.evt.metaKey;
    const selected = group.getAttr('selected') as boolean;

    if (!multi) {
      this.nodes.forEach(n => n._group?.setAttr('selected', false));
      this.clearSelectionVisuals();
      this.selectedGroups = [];
    }
    if (multi && selected) {
      group.setAttr('selected', false);
      this.selectedGroups = this.selectedGroups.filter(g => g !== group);
    } else if (!selected) {
      group.setAttr('selected', true);
      this.selectedGroups.push(group);
    }

    this.selectedNodeId = node.id;
    this.selectionService.select(node);
    this.sidebarService.close();
    this.updateSelectionStyles();
  }

  getWorldPointer(): { x: number; y: number } | null {
    const pos = this.stage?.getPointerPosition();
    if (!pos) return null;
    const scale = this.stage.scaleX();
    return {
      x: (pos.x - this.stage.x()) / scale,
      y: (pos.y - this.stage.y()) / scale,
    };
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
        position: 'fixed',
        left: '50%',
        bottom: '24px',
        transform: 'translateX(-50%)',
        background: 'rgba(0,0,0,0.82)',
        color: '#ffffff',
        padding: '8px 14px',
        borderRadius: '12px',
        fontSize: '13px',
        fontWeight: '500',
        fontFamily: 'Inter, sans-serif',
        zIndex: '999999',
        pointerEvents: 'none',
        opacity: '0',
        transition: 'opacity .18s ease',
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