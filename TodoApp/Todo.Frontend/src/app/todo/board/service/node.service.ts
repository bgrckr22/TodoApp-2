// node.service.ts
import { HttpClient } from '@angular/common/http';
import { Inject, Injectable } from '@angular/core';
import { Node } from '../model/node';
import { Tag } from '../../tag/model/tag';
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

  delete(node: Node): Observable<Node> {
    return this.http.post<Node>(this.apiUrl + "Node/Delete/", node);
  }

  notifyUpdate(node: any) {
    this.updateSubject.next(node);
  }
}