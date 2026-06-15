import { HttpClient, HttpParams } from '@angular/common/http';
import { Inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { AdminBoard, AdminProject, AdminUser, PagedResult, ProjectVisibility } from '../model/admin-models';

@Injectable({
  providedIn: 'root'
})
export class AdminService {
  constructor(
    @Inject('apiUrl') private apiUrl: string,
    private httpClient: HttpClient,
  ) { }

  private buildParams(params: Record<string, string | number | boolean | undefined | null>): HttpParams {
    let httpParams = new HttpParams();
    for (const key of Object.keys(params)) {
      const value = params[key];
      if (value !== undefined && value !== null && value !== '') {
        httpParams = httpParams.set(key, value as string | number | boolean);
      }
    }
    return httpParams;
  }

  getUsers(search: string | undefined, role: string | undefined, isActive: boolean | undefined, page: number, pageSize: number): Observable<any> {
    const params = this.buildParams({ search, role, isActive, page, pageSize });
    return this.httpClient.get<any>(`${this.apiUrl}Admin/GetUsers`, { params });
  }

  updateUserRole(userId: string, role: string): Observable<any> {
    return this.httpClient.post<any>(`${this.apiUrl}Admin/UpdateUserRole`, { userId, role });
  }

  updateUserStatus(userId: string, isActive: boolean): Observable<any> {
    return this.httpClient.post<any>(`${this.apiUrl}Admin/UpdateUserStatus`, { userId, isActive });
  }

  getProjects(search: string | undefined, visibility: ProjectVisibility | undefined, isActive: boolean | undefined, page: number, pageSize: number): Observable<any> {
    const params = this.buildParams({ search, visibility, isActive, page, pageSize });
    return this.httpClient.get<any>(`${this.apiUrl}Admin/GetProjects`, { params });
  }

  updateProject(id: string, name: string, visibility: ProjectVisibility, isActive: boolean): Observable<any> {
    return this.httpClient.post<any>(`${this.apiUrl}Admin/UpdateProject`, { id, name, visibility, isActive });
  }

  getBoards(search: string | undefined, projectId: string | undefined, isActive: boolean | undefined, page: number, pageSize: number): Observable<any> {
    const params = this.buildParams({ search, projectId, isActive, page, pageSize });
    return this.httpClient.get<any>(`${this.apiUrl}Admin/GetBoards`, { params });
  }

  updateBoard(id: string, name: string, isActive: boolean): Observable<any> {
    return this.httpClient.post<any>(`${this.apiUrl}Admin/UpdateBoard`, { id, name, isActive });
  }
}
