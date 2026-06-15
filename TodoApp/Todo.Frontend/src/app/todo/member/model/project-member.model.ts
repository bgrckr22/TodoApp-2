export enum ProjectRole {
  Owner  = 0,
  Editor = 1,
  Viewer = 2,
}

export enum InvitationStatus {
  Pending  = 0,
  Accepted = 1,
  Declined = 2,
}

export interface ProjectMember {
  membershipId: string;
  userId:       string;
  fullName:     string;
  email:        string;
  userName:     string;
  avatarUrl?:   string;
  role:         ProjectRole;
  status:       InvitationStatus;
  invitedAt:    string;
  acceptedAt?:  string;
}

export interface MyInvitation {
  membershipId:  string;
  projectId:     string;
  projectName:   string;
  invitedByName: string;
  role:          ProjectRole;
  invitedAt:     string;
}

export const ROLE_LABELS: Record<ProjectRole, string> = {
  [ProjectRole.Owner]:  'Owner',
  [ProjectRole.Editor]: 'Editor',
  [ProjectRole.Viewer]: 'Viewer',
};
