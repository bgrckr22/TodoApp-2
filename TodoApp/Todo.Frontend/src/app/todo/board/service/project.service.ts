import { Inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BehaviorSubject, Observable } from 'rxjs';
import { tap } from 'rxjs/operators';

export enum ProjectVisibility {
  Public = 0,
  FriendsOnly = 1,
  Private = 2,
}

export interface BoardListItem {
  id: string;
  name: string;
  color?: string;
  createdDate?: string;
  nodeCount?: number;
  edgeCount?: number;
}

export interface Project {
  id: string;
  name: string;
  description?: string;
  coverImageUrl?: string;
  visibility?: ProjectVisibility;
  tags?: string[];
  ownerId?: string;
  ownerName?: string;
  ownerUserName?: string;
  createdDate?: string;
  memberCount?: number;
  starCount?: number;
  commentCount?: number;
  isStarred?: boolean;
  boards: BoardListItem[];
}

@Injectable({ providedIn: 'root' })
export class ProjectService {

  private _projects$ = new BehaviorSubject<Project[]>([]);
  private _activeBoard$ = new BehaviorSubject<{ boardId: string; boardName: string } | null>(null);
  // Set when opening a board from Discover/feed whose project the viewer doesn't own or
  // belong to — lets the topbar show correct project info / "guest viewer" role for it
  // without it being part of the user's own Project/GetList result.
  private _externalProject$ = new BehaviorSubject<Project | null>(null);

  readonly projects$ = this._projects$.asObservable();
  readonly activeBoard$ = this._activeBoard$.asObservable();   // ← board.component bunu dinler
  readonly externalProject$ = this._externalProject$.asObservable();

  constructor(
    @Inject('apiUrl') private apiUrl: string,
    private http: HttpClient,
  ) { }

  loadProjects(): Observable<any> {
    return this.http.get<any>(`${this.apiUrl}Project/GetList`).pipe(
      tap(res => {
        const list: Project[] = res.data ?? res ?? [];
        this._projects$.next(list);

        // localStorage'dan son seçili board'u geri yükle
        const savedBoardId = localStorage.getItem('active_board_id');
        if (savedBoardId) {
          for (const p of list) {
            const found = (p.boards ?? []).find(b => b.id === savedBoardId);
            if (found) {
              this._activeBoard$.next({ boardId: found.id, boardName: found.name });
              return;
            }
          }

          // Not among "my" projects — it may belong to an external project opened as a guest
          // from Discover/the dashboard's starred tab. Leave that selection alone instead of
          // silently bouncing back to the first own-project board.
          const ext = this._externalProject$.value;
          if (ext && (ext.boards ?? []).some(b => b.id === savedBoardId)) return;
        }

        // Kayıt yoksa (ya da artık hiçbir yerde bulunamıyorsa) ilk projenin ilk board'unu seç
        const firstBoard = list[0]?.boards?.[0];
        if (firstBoard) this.selectBoard(firstBoard.id, firstBoard.name);
      })
    );
  }

  /** Board seçimi — board.component bu metodu tetikleyen stream'i dinler */
  selectBoard(boardId: string, boardName: string = ''): void {
    this._activeBoard$.next({ boardId, boardName });
    localStorage.setItem('active_board_id', boardId);
  }

  /** Stash the full project for a board opened from Discover/feed (guest view). Pass null to clear. */
  setExternalProject(project: Project | null): void {
    this._externalProject$.next(project);
  }

  get externalProject(): Project | null {
    return this._externalProject$.value;
  }

  /** Wipes every cached project/board so a freshly logged-in user never sees the previous account's data. */
  reset(): void {
    this._projects$.next([]);
    this._activeBoard$.next(null);
    this._externalProject$.next(null);
    localStorage.removeItem('active_board_id');
  }
  create(data: { name: string; description?: string | null; coverImageUrl?: string | null; visibility?: ProjectVisibility; tags?: string | null }) {
    return this.http.post(this.apiUrl + "Project/Create", data);
  }
  update(data: { id: string; name: string; description?: string | null; tags?: string | null }) {
    return this.http.post(this.apiUrl + "Project/Update", data);
  }
  delete(id: string): Observable<Project> {
    return this.http.post<Project>(this.apiUrl + "Project/Delete", { id: id });
  }
  updateVisibility(projectId: string, visibility: ProjectVisibility) {
    return this.http.post(this.apiUrl + "Project/UpdateVisibility", { projectId, visibility });
  }

  /** Persists the user's drag-and-drop order for their own projects ("Projelerin" list). */
  reorderProjects(projectIds: string[]): Observable<any> {
    return this.http.post(this.apiUrl + "Project/UpdateOrder", { projectIds });
  }

  /** Persists the user's drag-and-drop order for their starred projects ("Yıldızladıkların" list). */
  reorderStarred(projectIds: string[]): Observable<any> {
    return this.http.post(this.apiUrl + "ProjectStar/UpdateOrder", { projectIds });
  }

  /** Paginated, optionally tag-filtered search over public projects. */
  search(term: string, page: number = 1, pageSize: number = 20, tag?: string) {
    const params: Record<string, string | number> = { search: term, page, pageSize };
    if (tag) params['tag'] = tag;
    return this.http.get<any>(`${this.apiUrl}Project/Search`, { params });
  }

  getStarred() {
    return this.http.get<any>(`${this.apiUrl}ProjectStar/GetStarred`);
  }

  star(projectId: string) {
    return this.http.post(`${this.apiUrl}ProjectStar/Star`, { projectId });
  }
  unstar(projectId: string) {
    return this.http.post(`${this.apiUrl}ProjectStar/Unstar`, { projectId });
  }

  /** Optimistically flips isStarred/starCount on every list the project appears in, rolls back on error. */
  toggleStar(project: Project, lists: Project[][]): Observable<any> {
    const wasStarred = !!project.isStarred;
    const apply = (starred: boolean) => {
      for (const list of lists) {
        const match = list.find(p => p.id === project.id);
        if (match) {
          match.isStarred = starred;
          match.starCount = Math.max(0, (match.starCount ?? 0) + (starred ? 1 : -1));
        }
      }
    };

    apply(!wasStarred);
    const request = wasStarred ? this.unstar(project.id) : this.star(project.id);

    return request.pipe(
      tap({ error: () => apply(wasStarred) })
    );
  }


  get activeBoardId(): string | null {
    return this._activeBoard$.value?.boardId ?? null;
  }

  /** Resolves which project a board belongs to (own projects first, then a guest-opened external one). */
  projectForBoard(boardId: string | null): Project | null {
    if (!boardId) return null;
    for (const p of this._projects$.value) {
      if ((p.boards ?? []).some(b => b.id === boardId)) return p;
    }
    const ext = this._externalProject$.value;
    if (ext && (ext.boards ?? []).some(b => b.id === boardId)) return ext;
    return null;
  }

  get projects(): Project[] {
    return this._projects$.value;
  }
}

