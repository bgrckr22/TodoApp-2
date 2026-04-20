export class Node {
  id: string;
  boardId: string;

  title: string;
  type: number;

  positionX: number;
  positionY: number;

  width: number;
  height: number;

  color?: string; 
  
  rotation?: number;
  zIndex?: number;

  // UI için
  _group?: any;

  createdDate: Date;
  updatedDate?: Date;
  deletedDate?: Date;
}