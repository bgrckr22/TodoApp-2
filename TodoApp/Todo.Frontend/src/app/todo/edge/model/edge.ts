export type AnchorSide = 'top' | 'right' | 'bottom' | 'left';
export type EdgeStyle = 'bezier' | 'straight';

export interface Edge {
  id: string;
  boardId: string;
  sourceNodeId?: string;
  targetNodeId?: string;
  sourceAnchor?: AnchorSide;
  targetAnchor?: AnchorSide;
  // Floating endpoint world positions (used when nodeId is absent)
  sourceX?: number;
  sourceY?: number;
  targetX?: number;
  targetY?: number;
  style: EdgeStyle;
  color: string;
  label?: string;
  thickness?: number;
  arrowStart?: boolean;
  arrowEnd?: boolean;
}
