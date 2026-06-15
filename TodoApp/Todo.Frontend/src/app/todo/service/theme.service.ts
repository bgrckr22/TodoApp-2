import { Injectable } from '@angular/core';
import { BehaviorSubject, Subject } from 'rxjs';

export type ThemeId = 'default' | 'cyberpunk';

export interface ThemeOption {
  id: ThemeId;
  /** Display name shown in the picker */
  name: string;
  /** Short one-line description */
  tagline: string;
  /** Accent colours used to render the preview swatch */
  swatch: string[];
  /** Cyberpunk-style themes are always dark (neon on black) and ignore the light/dark toggle */
  forcesDark: boolean;
}

@Injectable({ providedIn: 'root' })
export class ThemeService {

  /** Legacy key — 'dark' | 'light' for the base light/dark toggle */
  private readonly DARK_KEY = 'app-theme';
  /** New key — the selected named theme */
  private readonly THEME_KEY = 'app-theme-id';

  readonly themes: ThemeOption[] = [
    {
      id: 'default',
      name: 'Orion',
      tagline: 'Sakin uzay — yansımalı cam geçişler',
      swatch: ['#6366f1', '#06b6d4', '#0a0d1a'],
      forcesDark: false,
    },
    {
      id: 'cyberpunk',
      name: 'Neon Cyberpunk',
      tagline: 'Elektrik mavi & cyan, datamosh geçişler',
      swatch: ['#05d9e8', '#2f6bff', '#04070e'],
      // Supports both a dark (neon-on-black) and a light (daylight-blueprint)
      // variant — the topbar sun/moon toggle flips between them like Orion.
      forcesDark: false,
    },
  ];

  isDark = false;
  themeId: ThemeId = 'default';

  // changed$ keeps its original contract (emits the dark flag) so existing
  // subscribers (board canvas re-render) keep working untouched.
  private _changed = new Subject<boolean>();
  changed$ = this._changed.asObservable();

  private _theme = new BehaviorSubject<ThemeId>('default');
  theme$ = this._theme.asObservable();

  constructor() {
    const savedDark = localStorage.getItem(this.DARK_KEY);
    this.isDark = savedDark !== 'light';

    const savedTheme = localStorage.getItem(this.THEME_KEY) as ThemeId | null;
    this.themeId = this.themes.some(t => t.id === savedTheme) ? savedTheme! : 'default';

    this.apply();
    this._theme.next(this.themeId);
  }

  get current(): ThemeOption {
    return this.themes.find(t => t.id === this.themeId) ?? this.themes[0];
  }

  get isCyberpunk(): boolean {
    return this.themeId === 'cyberpunk';
  }

  /** Light/dark toggle — only meaningful for themes that don't force dark. */
  toggle(): void {
    this.isDark = !this.isDark;
    localStorage.setItem(this.DARK_KEY, this.isDark ? 'dark' : 'light');
    this.apply();
    this._changed.next(this.effectiveDark);
  }

  setTheme(id: ThemeId): void {
    if (this.themeId === id || !this.themes.some(t => t.id === id)) return;
    this.themeId = id;
    localStorage.setItem(this.THEME_KEY, id);
    this.apply();
    this._theme.next(id);
    // A theme switch can flip the effective dark state (cyberpunk forces dark) —
    // let canvas/colour subscribers know.
    this._changed.next(this.effectiveDark);
  }

  /** True when the rendered surface is dark, accounting for themes that force it. */
  get effectiveDark(): boolean {
    return this.isDark || this.current.forcesDark;
  }

  private apply(): void {
    const root = document.documentElement;
    root.classList.toggle('dark-mode', this.effectiveDark);

    for (const t of this.themes) {
      root.classList.toggle('theme-' + t.id, t.id === this.themeId);
    }
    root.setAttribute('data-theme', this.themeId);
  }
}
