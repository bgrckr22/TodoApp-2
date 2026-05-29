import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Inject, Injectable } from '@angular/core';
import { BehaviorSubject, Observable, tap } from 'rxjs';
import { InvitationStatus, MyInvitation, ProjectMember, ProjectRole } from '../model/project-member.model';

// Custom header tells the error interceptor NOT to show a toast for this request
const SILENT_HEADERS = new HttpHeaders({ 'X-Silent-Error': '1' });

@Injectable({ providedIn: 'root' })
export class ProjectMemberService {

  private _members$     = new BehaviorSubject<ProjectMember[]>([]);
  private _invitations$ = new BehaviorSubject<MyInvitation[]>([]);
  // null = owner, ProjectRole.X = member role, undefined = not loaded yet
  private _myRole$      = new BehaviorSubject<ProjectRole | 'owner' | null>(null);

  readonly members$     = this._members$.asObservable();
  readonly invitations$ = this._invitations$.asObservable();
  readonly myRole$      = this._myRole$.asObservable();

  get pendingCount(): number { return this._invitations$.value.length; }
  get members(): ProjectMember[] { return this._members$.value; }
  get myRole(): ProjectRole | 'owner' | null { return this._myRole$.value; }
  get isViewer(): boolean { return this._myRole$.value === ProjectRole.Viewer; }
  get acceptedMembers(): ProjectMember[] {
    return this._members$.value.filter(m => m.status === InvitationStatus.Accepted);
  }

  constructor(
    @Inject('apiUrl') private apiUrl: string,
    private http: HttpClient,
  ) {}

  /** Called by topbar after members load — sets the current user's role. */
  setMyRole(role: ProjectRole | 'owner' | null): void {
    this._myRole$.next(role);
  }

  resetAll(): void {
    this._members$.next([]);
    this._invitations$.next([]);
    this._myRole$.next(null);
  }

  loadMembers(projectId: string): Observable<any> {
    if (!projectId) { this._members$.next([]); return new Observable(o => { o.next({ data: [] }); o.complete(); }); }
    return this.http.get<any>(
      `${this.apiUrl}ProjectMember/GetMembers?projectId=${projectId}`,
      { headers: SILENT_HEADERS }
    ).pipe(tap(res => this._members$.next(res.data ?? [])));
  }

  loadMyInvitations(): Observable<any> {
    return this.http.get<any>(`${this.apiUrl}ProjectMember/GetMyInvitations`).pipe(
      tap(res => this._invitations$.next(res.data ?? []))
    );
  }

  invite(projectId: string, emailOrUsername: string, role: ProjectRole): Observable<any> {
    return this.http.post(
      `${this.apiUrl}ProjectMember/Invite`,
      { projectId, emailOrUsername, role },
      { headers: SILENT_HEADERS }
    );
  }

  accept(membershipId: string): Observable<any> {
    return this.http.post(`${this.apiUrl}ProjectMember/Accept`, { membershipId }).pipe(
      tap(() => {
        this._invitations$.next(this._invitations$.value.filter(i => i.membershipId !== membershipId));
      })
    );
  }

  decline(membershipId: string): Observable<any> {
    return this.http.post(`${this.apiUrl}ProjectMember/Decline`, { membershipId }).pipe(
      tap(() => {
        this._invitations$.next(this._invitations$.value.filter(i => i.membershipId !== membershipId));
      })
    );
  }

  remove(projectId: string, userId: string): Observable<any> {
    return this.http.post(`${this.apiUrl}ProjectMember/Remove`, { projectId, userId }).pipe(
      tap(() => {
        this._members$.next(this._members$.value.filter(m => m.userId !== userId));
      })
    );
  }

  updateRole(membershipId: string, role: ProjectRole): Observable<any> {
    return this.http.post(`${this.apiUrl}ProjectMember/UpdateRole`, { membershipId, role }).pipe(
      tap(() => {
        const updated = this._members$.value.map(m =>
          m.membershipId === membershipId ? { ...m, role } : m
        );
        this._members$.next(updated);
      })
    );
  }

  clearMembers(): void { this._members$.next([]); this._myRole$.next(null); }
}
