import { Edge } from "../../edge/model/edge";
import { Node } from "../../node/model/node";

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