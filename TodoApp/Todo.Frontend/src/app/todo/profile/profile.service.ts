import { Inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

export interface UserProfile {
  id: string;
  userName: string;
  fullName: string;
  firstName: string;
  lastName: string;
  bio?: string;
  location?: string;
  tags: string[];
  avatarUrl?: string;
  coverImageUrl?: string;
  createdDate?: string;
  projectCount: number;
  boardCount: number;
  totalStarsReceived: number;
  followerCount: number;
  followingCount: number;
  isOwnProfile: boolean;
  isFollowedByMe: boolean;
  isFollowingMe: boolean;
}

export interface ActivityDay {
  date: string;
  count: number;
}

@Injectable({ providedIn: 'root' })
export class ProfileService {
  constructor(
    @Inject('apiUrl') private apiUrl: string,
    private http: HttpClient,
  ) {}

  getProfile(username: string): Observable<any> {
    return this.http.get<any>(`${this.apiUrl}UserProfile/GetProfile`, { params: { username } });
  }

  getProjects(username: string): Observable<any> {
    return this.http.get<any>(`${this.apiUrl}UserProfile/GetProjects`, { params: { username } });
  }

  getActivity(username: string): Observable<any> {
    return this.http.get<any>(`${this.apiUrl}UserProfile/GetActivity`, { params: { username } });
  }

  getStarredProjects(username: string): Observable<any> {
    return this.http.get<any>(`${this.apiUrl}UserProfile/GetStarredProjects`, { params: { username } });
  }

  updateProfile(data: { bio?: string; location?: string; tags?: string; coverImageUrl?: string; avatarUrl?: string; firstName?: string; lastName?: string }): Observable<any> {
    return this.http.post<any>(`${this.apiUrl}UserProfile/Update`, data);
  }
}
