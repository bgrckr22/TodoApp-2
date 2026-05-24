import { NodeType } from "../../board/model/nodeType";

export interface NodeTool {
  type: NodeType;
  label: string;
  icon: string;
}