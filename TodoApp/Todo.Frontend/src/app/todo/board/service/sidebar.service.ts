import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class SidebarService {

  private sidebar = new BehaviorSubject<string | null>(null);
  sidebar$ = this.sidebar.asObservable();

  open(type: string) {
    this.sidebar.next(type);
  }

  close() {
    this.sidebar.next(null);
  }
}