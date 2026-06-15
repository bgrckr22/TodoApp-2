import { Injectable } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { filter } from 'rxjs/operators';
import { OnboardingService } from '../onboarding/onboarding.service';

export interface CoachStep {
  id: string;
  title: string;
  caption: string;
  placement: 'top' | 'bottom' | 'left' | 'right';
  matchRoute: (url: string) => boolean;
}

export interface CoachActiveStep {
  step: CoachStep;
  getRect: () => DOMRect | null;
}

@Injectable({ providedIn: 'root' })
export class CoachTourService {

  /** Ordered list of coach-mark steps. First eligible (not done, route matches, target ready) wins. */
  readonly steps: CoachStep[] = [
    {
      id: 'dash-projects',
      title: 'Projeleriniz',
      caption: 'Tüm projelerin burada listelenir. Yeni bir proje oluşturmak için + butonuna basabilirsin.',
      placement: 'right',
      matchRoute: url => !url.startsWith('/board') && !url.startsWith('/todo'),
    },
    {
      id: 'board-column-tool',
      title: 'Column Aracı',
      caption: "Column'u tuvale sürükleyip bırak. İçine not, görev ve diğer kartları yerleştirip gruplandırabileceğin bir sütun oluşur. Başlığına tıklayarak adını değiştirebilirsin.",
      placement: 'right',
      matchRoute: url => url.startsWith('/board'),
    },
    {
      id: 'board-column-canvas',
      title: 'Sütunun Hazır!',
      caption: 'Artık diğer kartları sürükleyip bu sütunun içine bırakarak görevlerini gruplandırabilirsin.',
      placement: 'bottom',
      matchRoute: url => url.startsWith('/board'),
    },
    {
      id: 'notif-bell',
      title: 'Bildirimler',
      caption: 'Davetler, yorumlar ve pano güncellemeleri gibi bildirimler buraya gelir. Kırmızı rozet okunmamış bildirim sayısını gösterir.',
      placement: 'bottom',
      matchRoute: () => true,
    },
    {
      id: 'board-edge-tool',
      title: 'Bağlantı (Edge) Aracı',
      caption: 'Bu butona basılı tutup bir karttan diğerine sürükleyerek aralarına ok bağlantısı çekebilirsin. İlişkili görevleri böyle birbirine bağla.',
      placement: 'right',
      matchRoute: url => url.startsWith('/board'),
    },
  ];

  private targets = new Map<string, HTMLElement>();
  private canvasRectFn: (() => DOMRect | null) | null = null;

  private _active = new BehaviorSubject<CoachActiveStep | null>(null);
  active$ = this._active.asObservable();

  constructor(private onboarding: OnboardingService, private router: Router) {
    this.router.events.pipe(filter(e => e instanceof NavigationEnd))
      .subscribe(() => this.recompute());
  }

  registerTarget(id: string, el: HTMLElement): void {
    this.targets.set(id, el);
    this.recompute();
  }

  unregisterTarget(id: string, el: HTMLElement): void {
    if (this.targets.get(id) === el) this.targets.delete(id);
    this.recompute();
  }

  registerCanvasRect(fn: () => DOMRect | null): void {
    this.canvasRectFn = fn;
    this.recompute();
  }

  unregisterCanvasRect(): void {
    this.canvasRectFn = null;
    this.recompute();
  }

  /** Re-evaluate which (if any) step should currently be shown. Cheap — safe to call often. */
  recompute(): void {
    if (!this.onboarding.isTourActive()) {
      if (this._active.value) this._active.next(null);
      return;
    }

    const url = this.router.url;
    const cur = this._active.value;

    // Sticky: a step that's currently shown stays shown until it's dismissed or its
    // target leaves the page — re-registrations elsewhere (e.g. a sidebar toggling)
    // must not bump it out or replace it with an "earlier" step.
    if (cur) {
      const stillEligible = !this.onboarding.isStepDone(cur.step.id)
        && cur.step.matchRoute(url)
        && (cur.step.id === 'board-column-canvas'
          ? !!(this.canvasRectFn && this.canvasRectFn())
          : !!this.targets.get(cur.step.id)?.isConnected);

      if (stillEligible) return;

      // It was shown and is now out of context (dismissed, navigated away, target gone) — seen.
      this.onboarding.markStepDone(cur.step.id);
    }

    for (const step of this.steps) {
      if (this.onboarding.isStepDone(step.id)) continue;
      if (!step.matchRoute(url)) continue;

      if (step.id === 'board-column-canvas') {
        const fn = this.canvasRectFn;
        if (fn && fn()) {
          this._active.next({ step, getRect: fn });
          return;
        }
        continue;
      }

      const el = this.targets.get(step.id);
      if (!el || !el.isConnected) continue;
      this._active.next({ step, getRect: () => el.getBoundingClientRect() });
      return;
    }

    if (this._active.value) this._active.next(null);
  }

  /** "Devam" — mark the current step seen and advance to the next eligible one. */
  next(): void {
    const cur = this._active.value;
    if (!cur) return;
    this.onboarding.markStepDone(cur.step.id);
    this._active.next(null);
    this.recompute();
  }

  /** "Atla" — permanently dismiss the entire tour. */
  skip(): void {
    this.onboarding.dismissTour();
    this._active.next(null);
  }
}
