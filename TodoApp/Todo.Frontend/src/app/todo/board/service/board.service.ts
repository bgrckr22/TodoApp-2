import { HttpClient, HttpParams } from '@angular/common/http';
import { Inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

@Injectable({
  providedIn: 'root'
})
export class BoardService {

  constructor(
    @Inject("apiUrl") private apiUrl: string,
    private httpClient: HttpClient,
  ) { }

  getBoardSpace(boardId: string): Observable<any> {
    const params = new HttpParams().set('boardId', boardId);

    return this.httpClient.get<any>(
      this.apiUrl + "Board/GetBoardSpace",
      { params }
    );
  }
  getVisibleNodes(request: {
    boardId: string;
    offsetX: number;
    offsetY: number;
    zoom: number;
    width: number;
    height: number;
  }) {

    return this.httpClient.post<any>(
      this.apiUrl + "BoardViewport/GetVisibleNodes",
      request
    );
  }

  getViewport(boardId: string) {
    const params = new HttpParams().set('boardId', boardId);

    return this.httpClient.get<any>(
      this.apiUrl + "BoardViewport/GetViewport",
      { params }
    );
  }
  updateBoard(data: any) {
    return this.httpClient.put(
      this.apiUrl + "Board/Update",
      data
    );
  }

  deleteBoard(id: string) {
    return this.httpClient.delete(
      this.apiUrl + "Board/Delete?id=" + id
    );
  }
  updateViewport(data: any) {
    return this.httpClient.post(
      this.apiUrl + "BoardViewport/UpdateViewport",
      data
    );
  }
  createBoard(data: any) {
    return this.httpClient.post(
      this.apiUrl + "Board/Create",
      data
    );
  }
}