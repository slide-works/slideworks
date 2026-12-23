export type Direction = 'right' | 'down';
export type NodeTone = 'normal' | 'accent' | 'quiet';

export type ArchitectureData = {
  direction?: Direction;
  groups?: { id: string; label: string }[];
  nodes: {
    id: string;
    label: string;
    detail?: string;
    icon?: string;
    group?: string;
    tone?: NodeTone;
  }[];
  edges: { from: string; to: string; label?: string; dashed?: boolean }[];
};

export type Rect = { x: number; y: number; width: number; height: number };
export type Point = { x: number; y: number };
