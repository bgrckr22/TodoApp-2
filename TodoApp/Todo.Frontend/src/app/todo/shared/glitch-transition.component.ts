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

    // Force the CSS animations to restart by dropping the class for one frame.
    this.active = false;
    this.cdr.markForCheck();

    // Orion's reflective glass dissolve breathes a little longer than the snappy
    // cyberpunk datamosh — keep these in sync with the CSS animation durations.
    const lifeMs = this.theme.isCyberpunk ? 660 : 860;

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
