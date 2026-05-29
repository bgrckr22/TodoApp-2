import { Inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BehaviorSubject, Observable } from 'rxjs';
import { tap } from 'rxjs/operators';

export interface BoardListItem {
  id: string;
  name: string;
}

export interface Project {
  id: string;
  name: string;
  description?: string;
  ownerId?: string;
  boards: BoardListItem[];
}

@Injectable({ providedIn: 'root' })
export class ProjectService {

  private _projects$ = new BehaviorSubject<Project[]>([]);
  private _activeBoard$ = new BehaviorSubject<{ boardId: string; boardName: string } | null>(null);

  readonly projects$ = this._projects$.asObservable();
  readonly activeBoard$ = this._activeBoard$.asObservable();   // ← board.component bunu dinler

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
        }

        // Kayıt yoksa ilk projenin ilk board'unu seç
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
  create(data: any) {
    return this.http.post(this.apiUrl + "Project/Create", data);
  }
  update(data: any) {
    return this.http.post(this.apiUrl + "Project/Update", data);
  }
  delete(id: string): Observable<Project> {
    return this.http.post<Project>(this.apiUrl + "Project/Delete", { id: id });
  }
  
  get activeBoardId(): string | null {
    return this._activeBoard$.value?.boardId ?? null;
  }

  get projects(): Project[] {
    return this._projects$.value;
  }
}

