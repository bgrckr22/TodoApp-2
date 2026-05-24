export type AnchorSide = 'top' | 'right' | 'bottom' | 'left';
export type EdgeStyle = 'bezier' | 'straight';

export interface Edge {
  id: string;
  boardId: string;
  sourceNodeId: string;
  targetNodeId: string;
  sourceAnchor: AnchorSide;
  targetAnchor: AnchorSide;
  style: EdgeStyle;
  color: string;
  label?: string;
  thickness?: number;
  arrowStart?: boolean;
  arrowEnd?: boolean;
}
