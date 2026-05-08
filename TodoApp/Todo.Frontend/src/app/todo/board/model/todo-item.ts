export interface TodoItem {
  id: string;
  nodeId: string;
  text: string;
  isCompleted: boolean;
  orderIndex: number;
  createdDate?: Date;
}