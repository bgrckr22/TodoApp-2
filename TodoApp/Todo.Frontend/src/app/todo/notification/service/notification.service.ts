import { HttpClient } from '@angular/common/http';
import { Inject, Injectable, NgZone } from '@angular/core';
import * as signalR from '@microsoft/signalr';
import { BehaviorSubject, Observable, tap } from 'rxjs';
import { AppNotification } from '../model/notification.model';

@Injectable({ providedIn: 'root' })
export class NotificationService {

  private _notifications$ = new BehaviorSubject<AppNotification[]>([]);
  private _unreadCount$   = new BehaviorSubject<number>(0);

  readonly notifications$ = this._notifications$.asObservable();
  readonly unreadCount$   = this._unreadCount$.asObservable();

  get unreadCount(): number { return this._unreadCount$.value; }

  private hub: signalR.HubConnection | null = null;

  constructor(
    @Inject('apiUrl') private apiUrl: string,
    private http: HttpClient,
    private zone: NgZone,
  ) {}

  loadNotifications(page = 1, pageSize = 20): Observable<any> {
    return this.http.get<any>(`${this.apiUrl}Notification/GetList?page=${page}&pageSize=${pageSize}`).pipe(
      tap(res => this._notifications$.next(res.data?.items ?? []))
    );
  }

  loadUnreadCount(): Observable<any> {
    return this.http.get<any>(`${this.apiUrl}Notification/GetUnreadCount`).pipe(
      tap(res => this._unreadCount$.next(res.data ?? 0))
    );
  }

  markAsRead(id: string): Observable<any> {
    return this.http.post(`${this.apiUrl}Notification/MarkRead`, { notificationId: id }).pipe(
      tap(() => {
        const list = this._notifications$.value.map(n => n.id === id ? { ...n, isRead: true } : n);
        this._notifications$.next(list);
        this._unreadCount$.next(Math.max(0, this._unreadCount$.value - 1));
      })
    );
  }

  markAllAsRead(): Observable<any> {
    return this.http.post(`${this.apiUrl}Notification/MarkAllRead`, {}).pipe(
      tap(() => {
        const list = this._notifications$.value.map(n => ({ ...n, isRead: true }));
        this._notifications$.next(list);
        this._unreadCount$.next(0);
      })
    );
  }

  resetAll(): void {
    this._notifications$.next([]);
    this._unreadCount$.next(0);
    this.disconnect();
  }

  // ── SignalR ──────────────────────────────────────────────────────────────

  async connect(hubUrl: string): Promise<void> {
    if (this.hub?.state === signalR.HubConnectionState.Connected) return;

    this.hub = new signalR.HubConnectionBuilder()
      .withUrl(hubUrl, {
        accessTokenFactory: () => localStorage.getItem('sbToken') ?? '',
      })
      .withAutomaticReconnect([0, 2000, 5000, 10000])
      .build();

    this.hub.on('NewNotification', (notification: AppNotification) => {
      this.zone.run(() => {
        this._notifications$.next([notification, ...this._notifications$.value]);
        this._unreadCount$.next(this._unreadCount$.value + 1);
      });
    });

    try {
      await this.hub.start();
    } catch (err) {
      console.error('[Notifications] Connection FAILED:', err);
    }
  }

  async disconnect(): Promise<void> {
    await this.hub?.stop();
    this.hub = null;
  }
}
