import { HttpClient, HttpParams } from '@angular/common/http';
import { Inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

@Injectable({
  providedIn: 'root'
})
export class BoardService {

  constructor(
    @Inject('apiUrl') private apiUrl: string,
    private httpClient: HttpClient
  ) { }

  //#region BOARD

  getBoardSpace(boardId: string): Observable<any> {

    const params =
      new HttpParams().set('boardId', boardId);

    return this.httpClient.get<any>(
      this.apiUrl + 'Board/GetBoardSpace',
      { params }
    );
  }

  createBoard(data: any) {

    return this.httpClient.post(
      this.apiUrl + 'Board/Create',
      data
    );
  }

  updateBoard(data: any) {

    return this.httpClient.put(
      this.apiUrl + 'Board/Update',
      data
    );
  }

  deleteBoard(id: string) {

    return this.httpClient.delete(
      this.apiUrl + 'Board/Delete?id=' + id
    );
  }

  //#endregion

  //#region VIEWPORT

  getViewport(boardId: string) {

    const params =
      new HttpParams().set('boardId', boardId);

    return this.httpClient.get<any>(
      this.apiUrl + 'BoardViewport/GetViewport',
      { params }
    );
  }

  updateViewport(data: any) {

    return this.httpClient.post(
      this.apiUrl + 'BoardViewport/UpdateViewport',
      data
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
    return this.httpClient.post<any>(this.apiUrl + "BoardViewport/GetVisibleNodes", request);
  }

  getVisibleCanvas(request: {
    boardId: string;
    offsetX: number;
    offsetY: number;
    zoom: number;
    width: number;
    height: number;
  }): Observable<any> {

    return this.httpClient.post<any>(
      this.apiUrl + 'BoardViewport/GetVisibleCanvas',
      request
    );
  }

  //#endregion
}