import { Injectable } from '@angular/core';
import { Subject } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class ThemeService {

  private readonly KEY = 'app-theme';
  isDark = false;

  private _changed = new Subject<boolean>();
  changed$ = this._changed.asObservable();

  constructor() {
    const saved = localStorage.getItem(this.KEY);
    this.isDark = saved !== 'light';
    this.apply();
  }

  toggle() {
    this.isDark = !this.isDark;
    localStorage.setItem(this.KEY, this.isDark ? 'dark' : 'light');
    this.apply();
    this._changed.next(this.isDark);
  }

  private apply() {
    document.documentElement.classList.toggle('dark-mode', this.isDark);
  }
}
