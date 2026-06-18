import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  NgZone,
  OnDestroy,
  OnInit,
} from '@angular/core';
import { NavigationStart, Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { ThemeService } from '../service/theme.service';
import { HyperspaceService } from './hyperspace.service';

interface TxBar {
  top: number; left: number; width: number; h: number;
  color: string; delay: number; dur: number;
}

interface PetalSpec {
  top: number; size: number; delay: number; dur: number; color: string;
  amp: number; loop: number; lc: number; rotEnd: number; op: number;
}

/**
 * Full-screen page-transition overlay played on every route change.
 *  - Cyberpunk theme  → horizontal "datamosh" neon streaks (the reference look).
 *  - Other themes     → a soft, calm warp/fade (the non-glitch transition).
 * Both variants share the same DOM; the cyberpunk partial / global styles pick
 * the right visuals per theme. The overlay never blocks pointer events and is
 * suppressed while the hyperspace board-open portal is running so the two
 * transitions don't stack. Mounted once inside the app shell.
 */
@Component({
  selector: 'app-glitch-transition',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page-tx" [class.tx-active]="active" aria-hidden="true">
      <div class="tx-flash"></div>
      <div class="tx-scan"></div>
      <div class="tx-bars">
        <span class="tx-bar"
          *ngFor="let b of bars"
          [style.top.%]="b.top"
          [style.left.%]="b.left"
          [style.width.%]="b.width"
          [style.height.px]="b.h"
          [style.background]="b.color"
          [style.animation-delay.ms]="b.delay"
          [style.animation-duration.ms]="b.dur"></span>
      </div>
      <div class="tx-tag" data-text="// RE-ROUTING">// RE-ROUTING</div>
      <div class="tx-petals">
        <span class="tx-petal"
          *ngFor="let p of petals"
          [style.top.vh]="p.top"
          [style.width.px]="p.size"
          [style.height.px]="p.size"
          [style.background]="p.color"
          [style.animation-delay.ms]="p.delay"
          [style.animation-duration.ms]="p.dur"
          [style.--amp]="p.amp"
          [style.--loop]="p.loop"
          [style.--lc]="p.lc"
          [style.--rotEnd]="p.rotEnd + 'deg'"
          [style.--op]="p.op"></span>
      </div>
    </div>
  `,
})
export class GlitchTransitionComponent implements OnInit, OnDestroy {

  active = false;

  // Cyan/blue-dominant palette with sparing red/magenta accents (matches the
  // reference glitch frames). Generated once, deterministically, so the streak
  // layout is stable across renders.
  private static readonly PALETTE = [
    '#05d9e8', '#05d9e8', '#19f0ff', '#2f6bff',
    '#1e90ff', '#0affc2', '#ff2e4d', '#ff2e97',
  ];

  readonly bars: TxBar[] = (() => {
    let seed = 1337;
    const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    return Array.from({ length: 26 }, (): TxBar => ({
      top: +(rnd() * 100).toFixed(2),
      left: +(rnd() * 28).toFixed(2),
      width: +(20 + rnd() * 78).toFixed(2),
      h: Math.round(2 + rnd() * 7),
      color: GlitchTransitionComponent.PALETTE[Math.floor(rnd() * 8)],
      delay: Math.round(rnd() * 260),
      dur: Math.round(220 + rnd() * 300),
    }));
  })();

  // Sakura: cherry-blossom petals blown left→right by a wind that curls into a
  // small loop near the middle. Shown only under html.theme-sakura (CSS-gated).
  // Regenerated on every transition (makePetals, Math.random) so no two gusts are
  // identical — but bounded, so it never feels chaotic.
  private static readonly PETAL_COLORS = ['#f4a6c0', '#e98bb0', '#f7c5d6', '#fbd3df'];

  petals: PetalSpec[] = [];

  private makePetals(): PetalSpec[] {
    const R = (a: number, b: number) => a + Math.random() * (b - a);
    const colors = GlitchTransitionComponent.PETAL_COLORS;
    const n = 9 + Math.floor(Math.random() * 4); // 9–12 petals (each draws a clear loop)
    return Array.from({ length: n }, (): PetalSpec => ({
      top: +R(8, 72).toFixed(1),       // starting vertical band (vh)
      size: Math.round(R(9, 17)),
      delay: Math.round(R(0, 300)),
      dur: Math.round(R(1700, 2300)),
      color: colors[Math.floor(Math.random() * colors.length)],
      amp: Math.round(R(14, 52)),      // vertical bob amplitude (px)
      loop: Math.round(R(48, 92)),     // swirl radius (px) — a clearly round, face-on loop
      lc: +R(40, 68).toFixed(1),       // swirl centre across the screen (vw)
      rotEnd: Math.round(R(320, 480)), // final spin (deg)
      op: +R(0.62, 0.9).toFixed(2),
    }));
  }

  private sub = new Subscription();
  private hideTimer?: ReturnType<typeof setTimeout>;
  private restartTimer?: ReturnType<typeof setTimeout>;
  private hyperspaceActive = false;

  constructor(
    private router: Router,
    private theme: ThemeService,
    private hyperspace: HyperspaceService,
    private cdr: ChangeDetectorRef,
    private zone: NgZone,
  ) {}

  ngOnInit(): void {
    this.sub.add(this.hyperspace.active$.subscribe(v => { this.hyperspaceActive = v; }));

    this.sub.add(this.router.events.subscribe(e => {
      // The board-open portal already supplies its own cinematic transition.
      if (e instanceof NavigationStart && !this.hyperspaceActive) this.trigger();
    }));

    // Fire a transition the instant the user switches theme so the change feels
    // physical even without a navigation.
    this.sub.add(this.theme.theme$.subscribe(() => this.trigger()));
  }

  private trigger(): void {
    clearTimeout(this.hideTimer);
    clearTimeout(this.restartTimer);

    // Fresh petals each time so the gust is never identical (sakura only).
    if (this.theme.isSakura) this.petals = this.makePetals();

    // Force the CSS animations to restart by dropping the class for one frame.
    this.active = false;
    this.cdr.markForCheck();

    // Orion's reflective glass dissolve breathes a little longer than the snappy
    // cyberpunk datamosh; sakura's petals drift longest. Keep in sync with the CSS.
    const lifeMs = this.theme.isCyberpunk ? 660 : this.theme.isSakura ? 2600 : 860;

    this.zone.runOutsideAngular(() => {
      this.restartTimer = setTimeout(() => this.zone.run(() => {
        this.active = true;
        this.cdr.markForCheck();
      }), 16);

      this.hideTimer = setTimeout(() => this.zone.run(() => {
        this.active = false;
        this.cdr.markForCheck();
      }), lifeMs);
    });
  }

  ngOnDestroy(): void {
    this.sub.unsubscribe();
    clearTimeout(this.hideTimer);
    clearTimeout(this.restartTimer);
  }
}
