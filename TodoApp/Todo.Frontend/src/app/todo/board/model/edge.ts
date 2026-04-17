export class Edge {
  id: string;
  boardId: string;

  sourceNodeId: string;
  targetNodeId: string;

  color?: string;

  createdDate: Date;
  updatedDate?: Date;
  deletedDate?: Date;
}