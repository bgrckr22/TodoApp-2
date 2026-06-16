import { Inject, Injectable, NgZone, OnDestroy } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BehaviorSubject, Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import * as signalR from '@microsoft/signalr';
import { ProjectComment } from '../model/comment.model';

/**
 * Project-scoped discussion: REST CRUD + a SignalR connection to /hub/comments.
 * Holds the flat comment list for whichever project is currently open (dashboard
 * tab or in-board panel); the panel builds the thread tree from it.
 */
@Injectable({ providedIn: 'root' })
export class CommentService implements OnDestroy {

  private _comments$ = new BehaviorSubject<ProjectComment[]>([]);
  private _count$    = new BehaviorSubject<number>(0);
  private _loading$  = new BehaviorSubject<boolean>(false);

  readonly comments$ = this._comments$.asObservable();
  readonly count$    = this._count$.asObservable();
  readonly loading$  = this._loading$.asObservable();

  private hub: signalR.HubConnection | null = null;
  private activeProjectId: string | null = null;

  constructor(
    @Inject('apiUrl') private apiUrl: string,
    private http: HttpClient,
    private zone: NgZone,
  ) {}

  // ── Public entry point ─────────────────────────────────────────────────────

  /** Open a project's discussion: connect (once), join its group, (re)load comments. */
  openProject(projectId: string): void {
    this.ensureConnected();
    this.join(projectId);
    this.reload(projectId);
  }

  reload(projectId: string): void {
    this._loading$.next(true);
    this.http.get<any>(`${this.apiUrl}ProjectComment/GetList?projectId=${projectId}`).subscribe({
      next: res => { this.setList(res?.data ?? res ?? []); this._loading$.next(false); },
      error: () => this._loading$.next(false),
    });
  }

  // ── REST mutations (broadcast also echoes these; upsert/delete are idempotent) ─

  create(projectId: string, content: string, parentCommentId: string | null = null): Observable<any> {
    return this.http.post<any>(`${this.apiUrl}ProjectComment/Create`,
      { projectId, parentCommentId, content }).pipe(
      tap(res => { const c = res?.data as ProjectComment; if (c) this.upsert(c); }));
  }

  edit(id: string, content: string): Observable<any> {
    return this.http.post<any>(`${this.apiUrl}ProjectComment/Update`, { id, content }).pipe(
      tap(res => { const c = res?.data as ProjectComment; if (c) this.upsert(c); }));
  }

  remove(id: string): Observable<any> {
    return this.http.post<any>(`${this.apiUrl}ProjectComment/Delete`, { id }).pipe(
      tap(() => this.applyDelete(id)));
  }

  // ── SignalR ────────────────────────────────────────────────────────────────

  private ensureConnected(): void {
    if (this.hub) return;

    const hubUrl = this.apiUrl.replace('/api/', '') + '/hub/comments';

    this.hub = new signalR.HubConnectionBuilder()
      .withUrl(hubUrl, { accessTokenFactory: () => localStorage.getItem('sbToken') ?? '' })
      .withAutomaticReconnect([0, 2000, 5000, 10000])
      .build();

    this.hub.on('CommentAdded',   (c: ProjectComment) => this.zone.run(() => this.upsert(c)));
    this.hub.on('CommentUpdated', (c: ProjectComment) => this.zone.run(() => this.upsert(c)));
    this.hub.on('CommentDeleted', (p: { commentId: string }) =>
      this.zone.run(() => this.applyDelete(p.commentId)));

    // Re-join the active project's group after any automatic reconnect.
    this.hub.onreconnected(() => { if (this.activeProjectId) this.invokeJoin(this.activeProjectId); });

    // Join once the initial connection is actually up (state isn't Connected yet right after start()).
    this.hub.start()
      .then(() => { if (this.activeProjectId) this.invokeJoin(this.activeProjectId); })
      .catch(err => console.error('[Comments] Connection FAILED:', err));
  }

  private join(projectId: string): void {
    if (this.activeProjectId === projectId) return;
    if (this.activeProjectId) this.invokeLeave(this.activeProjectId);
    this.activeProjectId = projectId;
    this.invokeJoin(projectId);
  }

  private invokeJoin(projectId: string): void {
    if (this.hub?.state === signalR.HubConnectionState.Connected)
      this.hub.invoke('JoinProject', projectId).catch(() => {});
  }

  private invokeLeave(projectId: string): void {
    if (this.hub?.state === signalR.HubConnectionState.Connected)
      this.hub.invoke('LeaveProject', projectId).catch(() => {});
  }

  // ── State ──────────────────────────────────────────────────────────────────

  private setList(list: ProjectComment[]): void {
    this._comments$.next(list);
    this.recount();
  }

  /** Insert or replace a comment by id, ignoring events for other projects. */
  private upsert(c: ProjectComment): void {
    if (!c || c.projectId !== this.activeProjectId) return;
    const list = this._comments$.value.slice();
    const i = list.findIndex(x => x.id === c.id);
    if (i >= 0) list[i] = c; else list.push(c);
    this.setList(list);
  }

  /** Mark deleted, then drop any tombstone with no living descendants (matches the server). */
  private applyDelete(id: string): void {
    let list = this._comments$.value.map(c =>
      c.id === id ? { ...c, isDeleted: true, content: '' } : c);
    list = this.prune(list);
    this.setList(list);
  }

  private prune(list: ProjectComment[]): ProjectComment[] {
    const hasLivingDescendant = (parentId: string): boolean =>
      list.some(c => c.parentCommentId === parentId && (!c.isDeleted || hasLivingDescendant(c.id)));
    return list.filter(c => !c.isDeleted || hasLivingDescendant(c.id));
  }

  private recount(): void {
    this._count$.next(this._comments$.value.filter(c => !c.isDeleted).length);
  }

  reset(): void {
    if (this.activeProjectId) this.invokeLeave(this.activeProjectId);
    this.activeProjectId = null;
    this._comments$.next([]);
    this._count$.next(0);
  }

  ngOnDestroy(): void {
    this.hub?.stop();
    this.hub = null;
  }
}
