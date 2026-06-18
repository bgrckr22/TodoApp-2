import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { ThemeService } from '../service/theme.service';

export interface JumpOrigin {
  x: number; y: number; w: number; h: number;
  accent: string;
}

@Injectable({ providedIn: 'root' })
export class HyperspaceService {
  private _active$ = new BehaviorSubject(false);
  private _origin$ = new BehaviorSubject<JumpOrigin>({ x: 0, y: 0, w: 0, h: 0, accent: '#6366f1' });

  readonly active$ = this._active$.asObservable();
  readonly origin$ = this._origin$.asObservable();

  constructor(private theme: ThemeService) {}

  jump(origin: JumpOrigin, onNavigate: () => void): void {
    // Cyberpunk & Sakura → no reflective glass portal. We skip activating the
    // overlay so the route's NavigationStart fires the themed page transition
    // instead (datamosh for cyberpunk, drifting petals for sakura) — keeping
    // EVERY transition on-theme, board-open included.
    if (this.theme.isCyberpunk || this.theme.isSakura) {
      setTimeout(() => onNavigate(), 60);
      return;
    }

    // Orion → the reflective glass portal expanding from the clicked card.
    this._origin$.next(origin);
    this._active$.next(true);

    // Navigate while the portal is fully open and glass is visible
    setTimeout(() => onNavigate(), 360);

    // Begin cinematic implosion close — board has started loading behind
    setTimeout(() => this._active$.next(false), 680);

    // Total: 520ms expand + ~160ms hold + 420ms implode + 220ms fade = ~1320ms
  }
}
