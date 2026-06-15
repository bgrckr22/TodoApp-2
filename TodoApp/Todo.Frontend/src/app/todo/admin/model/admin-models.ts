import { ProjectVisibility } from '../../board/service/project.service';

export interface PagedResult<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalCount: number;
  hasMore: boolean;
}

export interface AdminUser {
  id: string;
  fullName: string;
  userName: string;
  email: string;
  roles: string[];
  isActive: boolean;
}

export interface AdminProject {
  id: string;
  name: string;
  ownerName: string;
  visibility: ProjectVisibility;
  isActive: boolean;
  boardCount: number;
  memberCount: number;
  createdDate: string;
}

export interface AdminBoard {
  id: string;
  name: string;
  projectId: string;
  projectName: string;
  isActive: boolean;
  nodeCount: number;
  createdDate: string;
}

export { ProjectVisibility };
