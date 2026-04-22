// node.service.ts
import { HttpClient } from '@angular/common/http';
import { Inject, Injectable } from '@angular/core';
import { Node } from '../model/node';
import { Tag } from '../../tag/model/tag';
import { Observable } from 'rxjs';

@Injectable({
  providedIn: 'root'
})
export class NodeService {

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

  delete(node: Node): Observable<Node> {
    return this.http.post<Node>(this.apiUrl + "Node/Delete/", node);
  }


}