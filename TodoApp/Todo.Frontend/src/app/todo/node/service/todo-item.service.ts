import { HttpClient } from '@angular/common/http';
import { Inject, Injectable } from '@angular/core';
import { Observable, Subject } from 'rxjs';
import { TodoItem } from '../../board/model/todo-item';

@Injectable({
  providedIn: 'root'
})
export class TodoItemService {

  private updateSubject = new Subject<any>();
  update$ = this.updateSubject.asObservable();

  constructor(
    @Inject("apiUrl") private apiUrl: string,
    private http: HttpClient
  ) { }

  create(data: any): Observable<TodoItem> {
    return this.http.post<TodoItem>(
      this.apiUrl + 'TodoItem/Create',
      data
    );
  }

  update(data: any): Observable<TodoItem> {
    return this.http.post<TodoItem>(
      this.apiUrl + 'TodoItem/Update',
      data
    );
  }

  delete(data: any): Observable<TodoItem> {
    return this.http.post<TodoItem>(
      this.apiUrl + 'TodoItem/Delete',
      data
    );
  }

  reorder(data: any): Observable<any> {
    return this.http.post(
      this.apiUrl + 'TodoItem/Reorder',
      data
    );
  }

  getByNode(nodeId: string): Observable<TodoItem[]> {
    return this.http.get<TodoItem[]>(
      this.apiUrl + 'TodoItem/GetByNode?nodeId=' + nodeId
    );
  }

  getByBoard(boardId: string): Observable<TodoItem[]> {
    return this.http.get<TodoItem[]>(
      this.apiUrl + 'TodoItem/GetByBoard?boardId=' + boardId
    );
  }

  notifyUpdate(data: any) {
    this.updateSubject.next(data);
  }
}