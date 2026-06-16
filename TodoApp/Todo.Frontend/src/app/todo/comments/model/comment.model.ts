export type CommentRole = 'Owner' | 'Editor' | 'Viewer';

export interface ProjectComment {
  id: string;
  projectId: string;
  parentCommentId: string | null;
  content: string;
  authorId: string;
  authorName: string;
  authorUserName: string;
  authorAvatarUrl?: string | null;
  authorRole: CommentRole;
  createdDate: string;
  isEdited: boolean;
  isDeleted: boolean;
}

/** A comment plus its nested replies, built client-side from the flat list. */
export interface CommentNode extends ProjectComment {
  children: CommentNode[];
  depth: number;
}

export type CommentSort = 'newest' | 'oldest' | 'mostReplies';
