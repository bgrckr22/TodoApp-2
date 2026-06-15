import { Inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import { Project } from '../../board/service/project.service';

export interface UserFollowSummary {
  userId: string;
  fullName: string;
  userName: string;
  email: string;
  isFollowedByMe: boolean;
}

@Injectable({ providedIn: 'root' })
export class UserFollowService {

  constructor(
    @Inject('apiUrl') private apiUrl: string,
    private http: HttpClient,
  ) { }

  /** Search people by name/username — backs the feed search bar */
  searchUsers(term: string): Observable<any> {
    return this.http.get<any>(`${this.apiUrl}UserFollow/Search`, { params: { search: term } });
  }

  /** "People you may want to follow" — surfaced in the feed sidebar */
  getSuggestions(): Observable<any> {
    return this.http.get<any>(`${this.apiUrl}UserFollow/GetSuggestions`);
  }

  /** Personalized project feed — newest from people you follow, filled with discovery. Paginated + optionally filtered by tag. */
  getFeed(page: number = 1, pageSize: number = 20, tag?: string): Observable<any> {
    const params: Record<string, string | number> = { page, pageSize };
    if (tag) params['tag'] = tag;
    return this.http.get<any>(`${this.apiUrl}Project/GetFeed`, { params });
  }

  /** List of users who follow `userId` */
  getFollowers(userId: string): Observable<any> {
    return this.http.get<any>(`${this.apiUrl}UserFollow/GetFollowers`, { params: { userId } });
  }

  /** List of users that `userId` follows */
  getFollowing(userId: string): Observable<any> {
    return this.http.get<any>(`${this.apiUrl}UserFollow/GetFollowing`, { params: { userId } });
  }

  follow(targetUserId: string): Observable<any> {
    return this.http.post(`${this.apiUrl}UserFollow/Follow`, { targetUserId });
  }

  unfollow(targetUserId: string): Observable<any> {
    return this.http.post(`${this.apiUrl}UserFollow/Unfollow`, { targetUserId });
  }

  /**
   * Optimistically flips `isFollowedByMe` on every matching summary across the
   * given lists (suggestions + search results may both reference the same user),
   * then fires the actual follow/unfollow request.
   */
  toggleFollow(user: UserFollowSummary, lists: UserFollowSummary[][]): Observable<any> {
    const next = !user.isFollowedByMe;
    lists.forEach(list => list.forEach(u => {
      if (u.userId === user.userId) u.isFollowedByMe = next;
    }));

    const request = next ? this.follow(user.userId) : this.unfollow(user.userId);
    return request.pipe(
      tap({
        error: () => lists.forEach(list => list.forEach(u => {
          if (u.userId === user.userId) u.isFollowedByMe = !next;
        })),
      }),
    );
  }
}
