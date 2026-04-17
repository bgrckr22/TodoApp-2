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
}