// node.service.ts
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Inject, Injectable } from '@angular/core';
import { Node } from '../model/node';
import { catchError, Observable, of, Subject } from 'rxjs';

const SILENT = new HttpHeaders({ 'X-Silent-Error': '1' });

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
    return this.http.post<any>(this.apiUrl + "Node/Delete", { id: nodeId }
    );
  }

  getNodeContent(id: string): Observable<any> {
    return this.http.get<any>(
      `${this.apiUrl}Node/GetNodeContent?id=${id}`,
      { headers: SILENT }
    ).pipe(
      // Graceful fallback: if the endpoint isn't available yet return null
      catchError(() => of(null))
    );
  }

  /** Upload a file to the NodeFiles table. Returns metadata (no binary in response). */
  uploadFile(nodeId: string, fileName: string, mimeType: string, fileDataBase64: string): Observable<any> {
    return this.http.post<any>(`${this.apiUrl}NodeFile/Upload`,
      { nodeId, fileName, mimeType, fileDataBase64 },
      { headers: SILENT });
  }

  /** Download file binary as base64. Use to show image preview or trigger browser download. */
  downloadFile(fileId: string): Observable<any> {
    return this.http.get<any>(`${this.apiUrl}NodeFile/Download?fileId=${fileId}`,
      { headers: SILENT });
  }

  /** Soft-delete a file. */
  deleteFile(fileId: string): Observable<any> {
    return this.http.post<any>(`${this.apiUrl}NodeFile/Delete`, { fileId }, { headers: SILENT });
  }

  getStats(boardId: string): Observable<any> {
    return this.http.get<any>(`${this.apiUrl}Node/GetStats?boardId=${boardId}`, { headers: SILENT });
  }

  getBounds(boardId: string): Observable<any> {
    return this.http.get<any>(`${this.apiUrl}Node/GetBounds?boardId=${boardId}`, { headers: SILENT });
  }

  fetchLinkPreview(url: string): Observable<any> {
    return this.http.get<any>(`${this.apiUrl}LinkPreview/Preview?url=${encodeURIComponent(url)}`);
  }

  notifyUpdate(node: any) {
    this.updateSubject.next(node);
  }
}