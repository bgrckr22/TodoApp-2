import {
  ChangeDetectionStrategy, ChangeDetectorRef, Component,
  ElementRef, EventEmitter, Input, OnChanges, Output, SimpleChanges, ViewChild,
} from '@angular/core';

export type CropShape = 'circle' | 'rect';

@Component({
  selector: 'app-photo-crop-modal',
  templateUrl: './photo-crop-modal.component.html',
  styleUrls: ['./photo-crop-modal.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PhotoCropModalComponent implements OnChanges {

  @Input() imageSrc = '';
  @Input() shape: CropShape = 'circle';
  @Input() aspectRatio = 1;
  @Input() outputWidth = 480;
  @Input() title = '';

  @Output() confirm = new EventEmitter<string>();
  @Output() cancel = new EventEmitter<void>();

  @ViewChild('img') imgRef?: ElementRef<HTMLImageElement>;
  @ViewChild('viewport') viewportRef?: ElementRef<HTMLDivElement>;

  zoom = 1;

  private naturalWidth = 0;
  private naturalHeight = 0;
  private baseScale = 1;
  private offsetX = 0;
  private offsetY = 0;
  private viewportWidth = 0;
  private viewportHeight = 0;
  private dragging = false;
  private dragStartX = 0;
  private dragStartY = 0;
  private dragOffsetX = 0;
  private dragOffsetY = 0;

  constructor(private cdr: ChangeDetectorRef) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['imageSrc']) {
      this.zoom = 1;
      this.offsetX = 0;
      this.offsetY = 0;
    }
  }

  get imgTransform(): string {
    const scale = this.baseScale * this.zoom;
    return `translate(${this.offsetX}px, ${this.offsetY}px) scale(${scale})`;
  }

  onImageLoad(): void {
    const img = this.imgRef?.nativeElement;
    const viewport = this.viewportRef?.nativeElement;
    if (!img || !viewport) return;

    const rect = viewport.getBoundingClientRect();
    this.viewportWidth = rect.width;
    this.viewportHeight = rect.height;
    this.naturalWidth = img.naturalWidth;
    this.naturalHeight = img.naturalHeight;
    this.baseScale = Math.max(this.viewportWidth / this.naturalWidth, this.viewportHeight / this.naturalHeight);

    const dispW = this.naturalWidth * this.baseScale;
    const dispH = this.naturalHeight * this.baseScale;
    this.offsetX = (this.viewportWidth - dispW) / 2;
    this.offsetY = (this.viewportHeight - dispH) / 2;
    this.cdr.markForCheck();
  }

  onZoomInput(): void {
    this.clampOffset();
    this.cdr.markForCheck();
  }

  onWheel(event: WheelEvent): void {
    event.preventDefault();
    const delta = event.deltaY > 0 ? -0.05 : 0.05;
    this.zoom = Math.min(3, Math.max(1, this.zoom + delta));
    this.clampOffset();
    this.cdr.markForCheck();
  }

  onPointerDown(event: PointerEvent): void {
    this.dragging = true;
    this.dragStartX = event.clientX;
    this.dragStartY = event.clientY;
    this.dragOffsetX = this.offsetX;
    this.dragOffsetY = this.offsetY;
    this.viewportRef?.nativeElement.setPointerCapture(event.pointerId);
  }

  onPointerMove(event: PointerEvent): void {
    if (!this.dragging) return;
    this.offsetX = this.dragOffsetX + (event.clientX - this.dragStartX);
    this.offsetY = this.dragOffsetY + (event.clientY - this.dragStartY);
    this.clampOffset();
    this.cdr.markForCheck();
  }

  onPointerUp(event: PointerEvent): void {
    this.dragging = false;
    this.viewportRef?.nativeElement.releasePointerCapture(event.pointerId);
  }

  onCancel(): void {
    this.cancel.emit();
  }

  onOverlayClick(event: MouseEvent): void {
    if ((event.target as HTMLElement).classList.contains('cm-overlay')) this.onCancel();
  }

  onConfirm(): void {
    const img = this.imgRef?.nativeElement;
    if (!img) return;

    const outputWidth = this.outputWidth;
    const outputHeight = Math.round(outputWidth / this.aspectRatio);
    const scale = this.baseScale * this.zoom;

    const sx = -this.offsetX / scale;
    const sy = -this.offsetY / scale;
    const sw = this.viewportWidth / scale;
    const sh = this.viewportHeight / scale;

    const canvas = document.createElement('canvas');
    canvas.width = outputWidth;
    canvas.height = outputHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outputWidth, outputHeight);

    this.confirm.emit(canvas.toDataURL('image/jpeg', 0.88));
  }

  private clampOffset(): void {
    const scale = this.baseScale * this.zoom;
    const dispW = this.naturalWidth * scale;
    const dispH = this.naturalHeight * scale;
    const minX = Math.min(0, this.viewportWidth - dispW);
    const minY = Math.min(0, this.viewportHeight - dispH);
    this.offsetX = Math.min(0, Math.max(minX, this.offsetX));
    this.offsetY = Math.min(0, Math.max(minY, this.offsetY));
  }
}
