import { HttpClient, HttpParams } from '@angular/common/http';
import { Inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { Storyboard, StoryboardScene } from '../model/storyboard-scene';

// Data layer for storyboards.
//
// Phase A (current): the editor runs without the backend — scenes are saved to
// localStorage and can be exported as JSON/PNG. The HTTP methods below mirror
// BoardService and are ready for Phase B (Storyboard CQRS endpoints) but are
// not required for the trial.
@Injectable({ providedIn: 'root' })
export class StoryboardService {

  private readonly localKeyPrefix = 'sb_storyboard_';

  constructor(
    @Inject('apiUrl') private apiUrl: string,
    private httpClient: HttpClient
  ) { }

  //#region API (Phase B — wired, not yet required)

  get(id: string): Observable<any> {
    const params = new HttpParams().set('id', id);
    return this.httpClient.get<any>(this.apiUrl + 'Storyboard/Get', { params });
  }

  getList(projectId: string): Observable<any> {
    const params = new HttpParams().set('projectId', projectId);
    return this.httpClient.get<any>(this.apiUrl + 'Storyboard/GetList', { params });
  }

  create(data: Storyboard) {
    return this.httpClient.post(this.apiUrl + 'Storyboard/Create', data);
  }

  update(data: Storyboard) {
    return this.httpClient.put(this.apiUrl + 'Storyboard/Update', data);
  }

  delete(id: string) {
    return this.httpClient.delete(this.apiUrl + 'Storyboard/Delete?id=' + id);
  }

  //#endregion

  //#region Local persistence (Phase A)

  saveLocal(id: string, sb: Storyboard): void {
    localStorage.setItem(this.localKeyPrefix + id, JSON.stringify(sb));
  }

  loadLocal(id: string): Storyboard | null {
    const raw = localStorage.getItem(this.localKeyPrefix + id);
    return raw ? JSON.parse(raw) as Storyboard : null;
  }

  /** Trigger a browser download of the scene JSON. */
  downloadScene(name: string, scene: StoryboardScene): void {
    const blob = new Blob([JSON.stringify(scene, null, 2)], { type: 'application/json' });
    this.triggerDownload(blob, `${name || 'storyboard'}.json`);
  }

  /** Trigger a browser download of a rendered preview frame. */
  downloadPreview(name: string, dataUrl: string): void {
    fetch(dataUrl)
      .then(r => r.blob())
      .then(blob => this.triggerDownload(blob, `${name || 'storyboard'}.png`));
  }

  private triggerDownload(blob: Blob, filename: string): void {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  //#endregion
}
