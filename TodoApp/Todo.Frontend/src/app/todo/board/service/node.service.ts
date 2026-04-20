// node.service.ts
import { HttpClient } from '@angular/common/http';
import { Inject, Injectable } from '@angular/core';
import { Node } from '../model/node';

@Injectable({
  providedIn: 'root'
})
export class NodeService {

  constructor(
    @Inject("apiUrl") private apiUrl: string,
    private http: HttpClient
  ) { }

  updateLayout(data: any) {
    return this.http.post<Node>(this.apiUrl + 'Node/UpdateLayout', data);
  }

  updateContent(data: any) {
    return this.http.post<Node>(this.apiUrl + 'Node/UpdateContent', data);
  }
}