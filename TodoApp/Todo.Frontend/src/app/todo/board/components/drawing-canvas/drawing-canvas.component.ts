import {
  AfterViewInit, ChangeDetectionStrategy, ChangeDetectorRef,
  Component, ElementRef, EventEmitter, HostListener,
  Input, OnChanges, OnDestroy, Output, SimpleChanges, ViewChild,
} from '@angular/core';

export interface DrawSaveEvent   { id: string; content: string; width: number; height: number; }
export interface DrawCreateEvent { content: string; screenX: number; screenY: number; screenW: number; screenH: number; }
export interface ScreenPos       { x: number; y: number; w: number; h: number; }

@Component({
  selector: 'app-drawing-canvas',
  templateUrl: './drawing-canvas.component.html',
  styleUrls: ['./drawing-canvas.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DrawingCanvasComponent implements AfterViewInit, OnChanges, OnDestroy {

  // ── Create mode (click Draw → full board canvas) ──
  @Input() boardArea?: ScreenPos;

  // ── Edit mode (dblclick existing node) ───────────
  @Input() node?: any;
  @Input() screenPos?: ScreenPos;

  @Output() create = new EventEmitter<DrawCreateEvent>();
  @Output() save   = new EventEmitter<DrawSaveEvent>();
  @Output() cancel = new EventEmitter<void>();

  @ViewChild('canvas') canvasRef!: ElementRef<HTMLCanvasElement>;

  get isCreateMode():      boolean { return !!this.boardArea; }
  get isTransparentNode(): boolean { return this.node?.color === 'transparent'; }

  tool: 'pen' | 'eraser' = 'pen';
  color     = '#1f2937';
  lineWidth = 4;

  private ctx!: CanvasRenderingContext2D;
  private isDrawing = false;
  private lx = 0;
  private ly = 0;
  private history: ImageData[] = [];
  private hi = -1; // history index

  constructor(private cdr: ChangeDetectorRef) {}

  ngAfterViewInit(): void { this.initCanvas(); }

  ngOnChanges(ch: SimpleChanges): void {
    if (!ch['boardArea']?.firstChange || !ch['node']?.firstChange) {
      setTimeout(() => this.initCanvas());
    }
  }

  ngOnDestroy(): void {}

  @HostListener('document:keydown', ['$event'])
  onKey(e: KeyboardEvent): void {
    if (e.key === 'Escape') { this.cancel.emit(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); this.undo(); }
    if ((e.ctrlKey || e.metaKey) && e.key === 'y') { e.preventDefault(); this.redo(); }
  }

  // ─── Init ────────────────────────────────────────

  private initCanvas(): void {
    if (!this.canvasRef?.nativeElement) return;
    const el  = this.canvasRef.nativeElement;
    this.ctx  = el.getContext('2d', { willReadFrequently: true })!;
    this.ctx.lineCap  = 'round';
    this.ctx.lineJoin = 'round';
    this.history = []; this.hi = -1;

    if (this.isCreateMode && this.boardArea) {
      // Full-board transparent canvas
      el.width  = Math.round(this.boardArea.w);
      el.height = Math.round(this.boardArea.h);
      // NO background fill → transparent
    } else if (this.node) {
      el.width  = Math.max(200, Math.round(this.node.width  || 400));
      el.height = Math.max(150, Math.round(this.node.height || 280));

      // Only fill white for opaque (legacy) nodes — transparent nodes stay transparent
      if (!this.isTransparentNode) {
        this.ctx.fillStyle = '#ffffff';
        this.ctx.fillRect(0, 0, el.width, el.height);
      }

      if (this.node.content?.startsWith('data:image')) {
        const img = new Image();
        img.onload = () => { this.ctx.drawImage(img, 0, 0, el.width, el.height); this.pushHistory(); };
        img.src = this.node.content;
        return;
      }
    }
    this.pushHistory();
  }

  // ─── Drawing ─────────────────────────────────────

  onDown(e: MouseEvent): void {
    this.isDrawing = true;
    const p = this.pos(e);
    this.lx = p.x; this.ly = p.y;
    this.ctx.globalCompositeOperation = this.tool === 'eraser' ? 'destination-out' : 'source-over';
    this.ctx.beginPath();
    this.ctx.arc(p.x, p.y, this.effectiveWidth() / 2, 0, Math.PI * 2);
    this.ctx.fillStyle = this.effectiveColor();
    this.ctx.fill();
  }

  onMove(e: MouseEvent): void {
    if (!this.isDrawing) return;
    const p = this.pos(e);
    this.ctx.beginPath();
    this.ctx.globalCompositeOperation = this.tool === 'eraser' ? 'destination-out' : 'source-over';
    this.ctx.strokeStyle = this.effectiveColor();
    this.ctx.lineWidth   = this.effectiveWidth();
    this.ctx.moveTo(this.lx, this.ly);
    this.ctx.lineTo(p.x, p.y);
    this.ctx.stroke();
    this.lx = p.x; this.ly = p.y;
  }

  onUp(): void {
    if (!this.isDrawing) return;
    this.isDrawing = false;
    this.ctx.globalCompositeOperation = 'source-over';
    this.pushHistory();
  }

  @HostListener('mouseleave') onLeave(): void { this.onUp(); }

  private pos(e: MouseEvent): { x: number; y: number } {
    const r  = this.canvasRef.nativeElement.getBoundingClientRect();
    const sx = this.canvasRef.nativeElement.width  / r.width;
    const sy = this.canvasRef.nativeElement.height / r.height;
    return { x: (e.clientX - r.left) * sx, y: (e.clientY - r.top) * sy };
  }

  private effectiveColor(): string { return this.tool === 'eraser' ? 'rgba(0,0,0,1)' : this.color; }
  private effectiveWidth(): number { return this.tool === 'eraser' ? this.lineWidth * 6 : this.lineWidth; }

  // ─── History ─────────────────────────────────────

  private pushHistory(): void {
    const el = this.canvasRef.nativeElement;
    this.history.splice(this.hi + 1);
    this.history.push(this.ctx.getImageData(0, 0, el.width, el.height));
    this.hi = this.history.length - 1;
  }

  undo(): void { if (this.hi > 0) this.ctx.putImageData(this.history[--this.hi], 0, 0); }
  redo(): void { if (this.hi < this.history.length - 1) this.ctx.putImageData(this.history[++this.hi], 0, 0); }

  clear(): void {
    const el = this.canvasRef.nativeElement;
    this.ctx.clearRect(0, 0, el.width, el.height);
    if (!this.isCreateMode) { this.ctx.fillStyle = '#ffffff'; this.ctx.fillRect(0, 0, el.width, el.height); }
    this.pushHistory();
  }

  // ─── Save ────────────────────────────────────────

  saveDrawing(): void {
    this.isCreateMode ? this.saveCreate() : this.saveEdit();
  }

  /** Create mode: transparent PNG, crop to non-transparent pixels */
  private saveCreate(): void {
    const el  = this.canvasRef.nativeElement;
    const pxl = this.ctx.getImageData(0, 0, el.width, el.height).data;
    let minX = el.width, minY = el.height, maxX = 0, maxY = 0, hasContent = false;

    for (let y = 0; y < el.height; y++) {
      for (let x = 0; x < el.width; x++) {
        if (pxl[(y * el.width + x) * 4 + 3] > 10) {
          minX = Math.min(minX, x); minY = Math.min(minY, y);
          maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
          hasContent = true;
        }
      }
    }

    if (!hasContent) { this.cancel.emit(); return; }

    const PAD = 16;
    const cx = Math.max(0, minX - PAD), cy = Math.max(0, minY - PAD);
    const cw = Math.min(el.width,  maxX + PAD) - cx;
    const ch = Math.min(el.height, maxY + PAD) - cy;

    const out = document.createElement('canvas');
    out.width = cw; out.height = ch;
    out.getContext('2d')!.drawImage(el, cx, cy, cw, ch, 0, 0, cw, ch);

    this.create.emit({ content: out.toDataURL('image/png', 0.9), screenX: cx, screenY: cy, screenW: cw, screenH: ch });
  }

  /** Edit mode: save — transparent nodes stay transparent, opaque get white bg */
  private saveEdit(): void {
    if (!this.node) return;
    const el      = this.canvasRef.nativeElement;
    const isAlpha = this.isTransparentNode;

    // For opaque nodes: composite white behind first (eraser becomes white, not hole)
    const src = isAlpha ? el : (() => {
      const flat = document.createElement('canvas');
      flat.width = el.width; flat.height = el.height;
      const fc = flat.getContext('2d')!;
      fc.fillStyle = '#ffffff'; fc.fillRect(0, 0, el.width, el.height);
      fc.drawImage(el, 0, 0);
      return flat;
    })();

    const pxl = (src as HTMLCanvasElement).getContext('2d')!
                    .getImageData(0, 0, src.width, src.height).data;
    let minX = src.width, minY = src.height, maxX = 0, maxY = 0, hasContent = false;

    for (let y = 0; y < src.height; y++) {
      for (let x = 0; x < src.width; x++) {
        const i = (y * src.width + x) * 4;
        const nonEmpty = isAlpha
          ? pxl[i + 3] > 10                                       // transparent: check alpha
          : pxl[i] < 248 || pxl[i+1] < 248 || pxl[i+2] < 248;  // opaque: check non-white
        if (nonEmpty) {
          minX = Math.min(minX, x); minY = Math.min(minY, y);
          maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
          hasContent = true;
        }
      }
    }

    if (!hasContent) { this.cancel.emit(); return; }

    const PAD = 18;
    const cx = Math.max(0, minX - PAD), cy = Math.max(0, minY - PAD);
    const cw = Math.min(src.width,  maxX + PAD) - cx;
    const ch = Math.min(src.height, maxY + PAD) - cy;

    const out = document.createElement('canvas');
    out.width = cw; out.height = ch;
    const oc  = out.getContext('2d')!;
    if (!isAlpha) { oc.fillStyle = '#ffffff'; oc.fillRect(0, 0, cw, ch); }
    oc.drawImage(src as HTMLCanvasElement, cx, cy, cw, ch, 0, 0, cw, ch);

    this.save.emit({ id: this.node!.id, content: out.toDataURL('image/png', 0.9), width: cw, height: ch });
  }

  readonly Math    = Math;
  readonly palette = ['#1f2937','#ef4444','#f59e0b','#10b981','#3b82f6','#8b5cf6','#ec4899','#6b7280','#ffffff'];
}
