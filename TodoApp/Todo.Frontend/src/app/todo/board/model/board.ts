import { Edge } from "./edge";
import { Node } from "./node";

export class Board {
  id: string;
  name: string;
  projectId: string;

  createdDate: Date;
  updatedDate?: Date;
  deletedDate?: Date;
}

export class BoardSpace {
  boardId: string;
  boardName: string;

  nodes: Node[];
  edges: Edge[];
}