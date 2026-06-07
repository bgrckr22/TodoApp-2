import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  ViewChild,
} from '@angular/core';
import { Subscription } from 'rxjs';
import { HyperspaceService, JumpOrigin } from './hyperspace.service';

function hexToRgb(hex: string): string {
  const n = parseInt(hex.replace('#', ''), 16);
  return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
}

@Component({
  selector: 'app-hyperspace',
  template: `
    <div #overlay class="portal-overlay"
         [class.visible]="visible"
         [class.expanding]="expanding"
         [class.closing]="closing">

      <div class="pg-glass"></div>
      <div class="pg-shimmer"></div>

    </div>
  `,
  styleUrls: ['./hyperspace.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HyperspaceComponent implements OnInit, OnDestroy {
  @ViewChild('overlay', { static: true }) overlayRef!: ElementRef<HTMLDivElement>;

  visible   = false;
  expanding = false;
  closing   = false;

  private origin: JumpOrigin = { x: 0, y: 0, w: 0, h: 0, accent: '#6366f1' };
  private sub        = new Subscription();
  private closeTimer?: ReturnType<typeof setTimeout>;

  constructor(private svc: HyperspaceService, private cdr: ChangeDetectorRef) {}

  ngOnInit(): void {
    this.sub.add(this.svc.origin$.subscribe(o => { this.origin = o; }));
    this.sub.add(this.svc.active$.subscribe(v => {
      if (v) this.beginOpen();
      else   this.beginClose();
    }));
  }

  ngOnDestroy(): void {
    this.sub.unsubscribe();
    clearTimeout(this.closeTimer);
  }

  // Card frame expands to fill the screen (entry effect)
  private beginOpen(): void {
    clearTimeout(this.closeTimer);

    const el = this.overlayRef.nativeElement;
    const o  = this.origin;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    el.style.setProperty('--acc-rgb', hexToRgb(o.accent));
    el.style.clipPath  = `inset(${o.y}px ${vw - o.x - o.w}px ${vh - o.y - o.h}px ${o.x}px round 18px)`;
    el.style.transition = 'clip-path 0.52s cubic-bezier(0.22, 1, 0.36, 1)';
    el.style.opacity    = '';

    this.visible   = false;
    this.expanding = false;
    this.closing   = false;
    this.cdr.markForCheck();

    requestAnimationFrame(() => {
      this.visible = true;
      this.cdr.markForCheck();
      requestAnimationFrame(() => {
        el.style.clipPath = 'inset(0px 0px 0px 0px round 0px)';
        this.expanding    = true;
        this.cdr.markForCheck();
      });
    });
  }

  // Soft dissolve — the glass gently fades and reveals the board
  private beginClose(): void {
    clearTimeout(this.closeTimer);

    const el = this.overlayRef.nativeElement;

    // Smooth ease-in-out: feels like the portal "exhales" open and quietly fades
    el.style.transition = 'opacity 0.60s cubic-bezier(0.4, 0, 0.2, 1)';
    el.style.opacity    = '0';

    this.expanding = false;
    this.closing   = true;
    this.cdr.markForCheck();

    this.closeTimer = setTimeout(() => {
      this.visible    = false;
      this.closing    = false;
      el.style.opacity    = '';
      el.style.transition = '';
      el.style.clipPath   = '';
      this.cdr.markForCheck();
    }, 700);
  }
}
