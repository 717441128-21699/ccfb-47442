import {
  AppData,
  Direction,
  HoldColor,
  HoldSpec,
  HoldType,
  Panel,
  Route,
  Wall,
} from '../types';

/** 可复现的伪随机数（保证每次打开演示数据一致） */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const COLORS: HoldColor[] = [
  'red', 'orange', 'yellow', 'green', 'teal',
  'blue', 'purple', 'pink', 'white', 'black',
];

const COLOR_CODE: Record<HoldColor, string> = {
  red: 'R', orange: 'O', yellow: 'Y', green: 'G', teal: 'T',
  blue: 'B', purple: 'P', pink: 'K', white: 'W', black: 'X',
};

const TYPE_CODE: Record<HoldType, string> = {
  jug: 'JUG',
  crimp: 'CRM',
  sloper: 'SLP',
  pinch: 'PNC',
  pocket: 'PKT',
  volume: 'VOL',
};

interface TypeTemplate {
  min: number;
  max: number;
  oriented: boolean;
  directions: Direction[];
}

const TYPE_TEMPLATES: Record<HoldType, TypeTemplate> = {
  // 大把手点：无朝向，尺寸大，入门线路主力
  jug: { min: 150, max: 230, oriented: false, directions: [] },
  // 小扣扣点：有朝向，尺寸小
  crimp: { min: 40, max: 95, oriented: true, directions: [0, 45, 90, 270] },
  // 斜面点：有朝向，只能朝上区域
  sloper: { min: 100, max: 165, oriented: true, directions: [0, 45, 315] },
  // 捏点：只能朝左右
  pinch: { min: 70, max: 125, oriented: true, directions: [90, 270] },
  // 指洞点：八个方向都能装
  pocket: {
    min: 60, max: 115, oriented: true,
    directions: [0, 45, 90, 135, 180, 225, 270, 315],
  },
  // 造型点：大体积，四个正方向
  volume: { min: 200, max: 320, oriented: true, directions: [0, 90, 180, 270] },
};

/** 生成一块岩板上的规则螺丝孔阵列 */
function buildPanel(
  id: string,
  name: string,
  offsetX: number,
  offsetY: number,
  width: number,
  height: number,
  cols: number,
  rows: number,
  margin: number,
): Panel {
  const holes = [];
  const stepX = (width - margin * 2) / (cols - 1);
  const stepY = (height - margin * 2) / (rows - 1);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      holes.push({
        id: `H-${id}-${c}-${r}`,
        x: offsetX + Math.round(margin + c * stepX),
        y: offsetY + Math.round(margin + r * stepY),
      });
    }
  }
  return { id, name, x: offsetX, y: offsetY, width, height, holes };
}

function buildWalls(): Wall[] {
  const W = 1200;
  const H = 1500;

  // A 墙：2x2 共四块板，每板 6 列 x 5 行 = 30 孔，共 120 孔
  const wallA: Wall = {
    id: 'wall-A',
    name: 'A 墙（主抱石墙）',
    width: W * 2,
    height: H * 2,
    panels: [
      buildPanel('A1', 'A1 板', 0, 0, W, H, 6, 5, 150),
      buildPanel('A2', 'A2 板', W, 0, W, H, 6, 5, 150),
      buildPanel('A3', 'A3 板', 0, H, W, H, 6, 5, 150),
      buildPanel('A4', 'A4 板', W, H, W, H, 6, 5, 150),
    ],
  };

  // B 墙：横向三块板，每板 5 列 x 6 行 = 30 孔，共 90 孔
  const wallB: Wall = {
    id: 'wall-B',
    name: 'B 墙（训练墙）',
    width: W * 3,
    height: H,
    panels: [
      buildPanel('B1', 'B1 板', 0, 0, W, H, 5, 6, 150),
      buildPanel('B2', 'B2 板', W, 0, W, H, 5, 6, 150),
      buildPanel('B3', 'B3 板', W * 2, 0, W, H, 5, 6, 150),
    ],
  };

  return [wallA, wallB];
}

function buildHoldSpecs(): HoldSpec[] {
  const rng = mulberry32(20261204);
  const types = Object.keys(TYPE_TEMPLATES) as HoldType[];
  const specs: HoldSpec[] = [];

  for (const color of COLORS) {
    for (const type of types) {
      const tpl = TYPE_TEMPLATES[type];
      // 大把手点和扣扣点各出两个尺寸变体，其余类型一个
      const variants = type === 'jug' || type === 'crimp' ? 2 : 1;
      for (let v = 1; v <= variants; v++) {
        const sizeMm = Math.round(tpl.min + rng() * (tpl.max - tpl.min));
        const stock = 3 + Math.floor(rng() * 6); // 3..8 个
        specs.push({
          id: `${COLOR_CODE[color]}-${TYPE_CODE[type]}-${v}`,
          sku: `${COLOR_CODE[color]}-${TYPE_CODE[type]}-${v}`,
          color,
          type,
          sizeMm,
          oriented: tpl.oriented,
          allowedDirections: tpl.directions,
          stock,
        });
      }
    }
  }
  return specs;
}

/** 保证演示线路用到的 SKU 库存充足（缺了就补） */
function ensureStock(specs: HoldSpec[], skuId: string, needed: number): void {
  const spec = specs.find((s) => s.id === skuId);
  if (!spec) throw new Error(`演示数据缺少 SKU：${skuId}`);
  spec.stock = Math.max(spec.stock, needed + 2);
}

function buildDemoRoutes(specs: HoldSpec[]): Route[] {
  // 线路一：晨光线（V1 入门线，全用红色大把手点，7 个点）
  const redJug1 = 'R-JUG-1';
  const redJug2 = 'R-JUG-2';
  ensureStock(specs, redJug1, 4);
  ensureStock(specs, redJug2, 3);
  const route1: Route = {
    id: 'route-1',
    name: '晨光线',
    wallId: 'wall-A',
    color: 'red',
    grade: 'V1',
    note: '面向新手的入门线，点大、节奏均匀',
    placements: [
      { holeId: 'H-A3-1-4', holdSpecId: redJug1, direction: null, role: 'start' },
      { holeId: 'H-A3-2-4', holdSpecId: redJug2, direction: null, role: 'start' },
      { holeId: 'H-A3-2-3', holdSpecId: redJug1, direction: null, role: 'middle' },
      { holeId: 'H-A3-3-2', holdSpecId: redJug1, direction: null, role: 'middle' },
      { holeId: 'H-A4-2-2', holdSpecId: redJug2, direction: null, role: 'middle' },
      { holeId: 'H-A4-2-1', holdSpecId: redJug1, direction: null, role: 'middle' },
      { holeId: 'H-A4-3-0', holdSpecId: redJug2, direction: null, role: 'finish' },
    ],
  };

  // 线路二：侧压练习（V4，蓝色，6 个点，混合多种点型）
  const blueCrimp = 'B-CRM-1';
  const bluePinch = 'B-PNC-1';
  const bluePocket = 'B-PKT-1';
  const blueSloper = 'B-SLP-1';
  const blueVolume = 'B-VOL-1';
  ensureStock(specs, blueCrimp, 2);
  ensureStock(specs, bluePinch, 1);
  ensureStock(specs, bluePocket, 1);
  ensureStock(specs, blueSloper, 1);
  ensureStock(specs, blueVolume, 1);
  const route2: Route = {
    id: 'route-2',
    name: '侧压练习',
    wallId: 'wall-A',
    color: 'blue',
    grade: 'V4',
    note: '起步扣扣点侧压，中段指洞转斜面，结束在造型点上',
    placements: [
      { holeId: 'H-A1-1-4', holdSpecId: blueCrimp, direction: 90, role: 'start' },
      { holeId: 'H-A1-2-4', holdSpecId: blueCrimp, direction: 270, role: 'start' },
      { holeId: 'H-A1-2-3', holdSpecId: bluePinch, direction: 90, role: 'middle' },
      { holeId: 'H-A2-0-3', holdSpecId: bluePocket, direction: 45, role: 'middle' },
      { holeId: 'H-A2-1-2', holdSpecId: blueSloper, direction: 0, role: 'middle' },
      { holeId: 'H-A2-2-1', holdSpecId: blueVolume, direction: 180, role: 'finish' },
    ],
  };

  return [route1, route2];
}

export function createSeedData(): AppData {
  const walls = buildWalls();
  const holdSpecs = buildHoldSpecs();
  const routes = buildDemoRoutes(holdSpecs);
  return { version: 1, walls, holdSpecs, routes };
}

export function totalHoldCount(specs: HoldSpec[]): number {
  return specs.reduce((sum, s) => sum + s.stock, 0);
}

export function totalHoleCount(walls: Wall[]): number {
  return walls.reduce(
    (sum, w) => sum + w.panels.reduce((n, p) => n + p.holes.length, 0),
    0,
  );
}
