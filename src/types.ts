// 领域模型：岩墙、岩点库存、线路

/** 安装方向（角度制：0 = 朝上，顺时针） */
export type Direction = 0 | 45 | 90 | 135 | 180 | 225 | 270 | 315;

export const ALL_DIRECTIONS: Direction[] = [0, 45, 90, 135, 180, 225, 270, 315];

/** 岩点类型 */
export type HoldType = 'jug' | 'crimp' | 'sloper' | 'pinch' | 'pocket' | 'volume';

export const HOLD_TYPE_LABELS: Record<HoldType, string> = {
  jug: '大把手点',
  crimp: '小扣扣点',
  sloper: '斜面点',
  pinch: '捏点',
  pocket: '指洞点',
  volume: '造型点',
};

/** 岩点在某条线路里的角色 */
export type HoldRole = 'start' | 'finish' | 'middle';

export const ROLE_LABELS: Record<HoldRole, string> = {
  start: '起步点',
  finish: '完攀点',
  middle: '中途点',
};

/** V 等级 */
export type Grade = `V${number}`;

export const GRADES: Grade[] = [
  'V0', 'V1', 'V2', 'V3', 'V4', 'V5', 'V6', 'V7', 'V8', 'V9', 'V10',
];

/** 入门线路等级（受最小岩点尺寸约束） */
export const BEGINNER_GRADES: Grade[] = ['V0', 'V1', 'V2'];

/** V0–V2 入门线路允许的最小岩点尺寸（毫米） */
export const BEGINNER_MIN_HOLD_SIZE_MM = 120;

/** 岩点颜色（同一面墙两条线路不能同色） */
export type HoldColor =
  | 'red' | 'orange' | 'yellow' | 'green' | 'teal'
  | 'blue' | 'purple' | 'pink' | 'white' | 'black';

export const COLOR_LABELS: Record<HoldColor, string> = {
  red: '红色',
  orange: '橙色',
  yellow: '黄色',
  green: '绿色',
  teal: '青色',
  blue: '蓝色',
  purple: '紫色',
  pink: '粉色',
  white: '白色',
  black: '黑色',
};

export const COLOR_HEX: Record<HoldColor, string> = {
  red: '#e5484d',
  orange: '#f76b15',
  yellow: '#f5d90a',
  green: '#30a46c',
  teal: '#12a594',
  blue: '#3e63dd',
  purple: '#8e4ec6',
  pink: '#d6409f',
  white: '#f1f0ed',
  black: '#2a2826',
};

/** 库存里的一种岩点（SKU：颜色 + 类型 + 变体） */
export interface HoldSpec {
  id: string;
  sku: string;
  color: HoldColor;
  type: HoldType;
  /** 尺寸，单位毫米（取岩点抓握面的等效直径） */
  sizeMm: number;
  /** 是否有朝向要求。false = 无朝向，装哪个方向都行 */
  oriented: boolean;
  /** 有朝向时允许的安装方向；无朝向时为空数组 */
  allowedDirections: Direction[];
  /** 库存数量 */
  stock: number;
}

/** 螺丝孔 */
export interface Hole {
  id: string;
  x: number;
  y: number;
}

/** 岩板 */
export interface Panel {
  id: string;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  holes: Hole[];
}

/** 岩墙 */
export interface Wall {
  id: string;
  name: string;
  width: number;
  height: number;
  panels: Panel[];
}

/** 一次安放：某个孔装哪个岩点、朝哪、在线路里的角色 */
export interface Placement {
  holeId: string;
  holdSpecId: string;
  /** 无朝向岩点为 null */
  direction: Direction | null;
  role: HoldRole;
}

/** 抱石线路 */
export interface Route {
  id: string;
  name: string;
  wallId: string;
  color: HoldColor;
  grade: Grade;
  placements: Placement[];
  note?: string;
}

/** 整个应用的持久化数据 */
export interface AppData {
  version: number;
  walls: Wall[];
  holdSpecs: HoldSpec[];
  routes: Route[];
}

/** 找到某个孔属于哪块板 */
export function findPanelOfHole(wall: Wall, holeId: string): Panel | undefined {
  return wall.panels.find((p) => p.holes.some((h) => h.id === holeId));
}

export function findHole(wall: Wall, holeId: string): Hole | undefined {
  for (const panel of wall.panels) {
    const hole = panel.holes.find((h) => h.id === holeId);
    if (hole) return hole;
  }
  return undefined;
}
