export type NotificationKind = 'NewFollower' | 'ProjectInvite';

export interface AppNotification {
  id:               string;
  type:             NotificationKind;
  actorUserId:      string;
  actorUserName:    string;
  actorFullName:    string;
  actorAvatarUrl?:  string;
  relatedEntityId?: string;
  projectName?:     string;
  isRead:           boolean;
  createdDate:      string;
}
