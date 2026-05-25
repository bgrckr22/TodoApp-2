import { HttpClient } from '@angular/common/http';
import { Inject, Injectable } from '@angular/core';
import { Observable, Subject } from 'rxjs';

@Injectable({
  providedIn: 'root'
})
export class EdgeService {

  private updateSubject = new Subject<any>();
  update$ = this.updateSubject.asObservable();

  constructor(
    @Inject('apiUrl') private apiUrl: string,
    private http: HttpClient
  ) { }

  getList(boardId: string): Observable<any> {
    return this.http.get<any>(this.apiUrl + 'Edge/GetList?boardId=' + boardId);
  }

  create(edge: any): Observable<any> {
    return this.http.post<any>(
      this.apiUrl + 'Edge/Create',
      {
        ...edge,
        style: edge.style === 'bezier' ? 0 : 1,
        sourceNodeId: edge.sourceNodeId ?? null,
        targetNodeId: edge.targetNodeId ?? null,
      }
    );
  }

  update(edge: any): Observable<any> {
    return this.http.post<any>(
      this.apiUrl + 'Edge/Update',
      {
        ...edge,
        style: edge.style === 'bezier' ? 0 : 1,
        sourceNodeId: edge.sourceNodeId ?? null,
        targetNodeId: edge.targetNodeId ?? null,
      }
    );
  }

  delete(edgeId: string): Observable<any> {
    return this.http.post<any>(this.apiUrl + 'Edge/Delete', { id: edgeId });
  }

  notifyUpdate(edge: any) {
    this.updateSubject.next(edge);
  }
}
