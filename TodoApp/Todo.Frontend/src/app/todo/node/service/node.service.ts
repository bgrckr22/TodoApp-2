// node.service.ts
import { HttpClient } from '@angular/common/http';
import { Inject, Injectable } from '@angular/core';
import { Node } from '../../board/model/node';
import { Observable, Subject } from 'rxjs';

@Injectable({
  providedIn: 'root'
})
export class NodeService {
  private updateSubject = new Subject<any>();
  update$ = this.updateSubject.asObservable();


  constructor(
    @Inject("apiUrl") private apiUrl: string,
    private http: HttpClient
  ) { }

  create(node: any): Observable<Node> {
    return this.http.post<Node>(this.apiUrl + "Node/Create", node);
  }
  updateLayout(data: any) {
    return this.http.post<Node>(this.apiUrl + 'Node/UpdateLayout', data);
  }

  updateContent(data: any) {
    return this.http.post<Node>(this.apiUrl + 'Node/UpdateContent', data);
  }

  moveNode(data: any) {
    return this.http.post<Node>(this.apiUrl + 'Node/Move', data);
  }

  delete(nodeId: string): Observable<any> {
    return this.http.post(
      this.apiUrl + "Node/Delete/",
      { id: nodeId }
    );
  }

  notifyUpdate(node: any) {
    this.updateSubject.next(node);
  }
}