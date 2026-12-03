import {
  ALL_DIRECTIONS,
  AppData,
  BEGINNER_GRADES,
  BEGINNER_MIN_HOLD_SIZE_MM,
  Direction,
  HoldSpec,
  Placement,
  Route,
  Wall,
  findHole,
  findPanelOfHole,
} from './types';

/** 方向的中文说法 */
export function directionLabel(d: Direction | null): string {
  if (d === null) return '无朝向';
  const labels: Record<Direction, string> = {
    0: '朝上',
    45: '朝右上',
    90: '朝右',
    135: '朝右下',
    180: '朝下',
    225: '朝左下',
    270: '朝左',
    315: '朝左上',
  };
  return labels[d];
}

/** 把 8 个方向压缩成简洁文案，如「朝上 / 朝右」 */
export function allowedDirectionsText(spec: HoldSpec): string {
  if (!spec.oriented) return '任意方向';
  return spec.allowedDirections.map(directionLabel).join('、');
}

export interface StockStatus {
  spec: HoldSpec;
  /** 所有线路已用数量 */
  used: number;
  /** 剩余可用（可能为负） */
  remaining: number;
  /** 缺口数量，0 表示不缺 */
  shortage: number;
}

/** 统计每种岩点在所有线路中的用量 */
export function countSpecUsage(routes: Route[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const route of routes) {
    for (const p of route.placements) {
      counts.set(p.holdSpecId, (counts.get(p.holdSpecId) ?? 0) + 1);
    }
  }
  return counts;
}

export function getStockStatuses(data: AppData): StockStatus[] {
  const usage = countSpecUsage(data.routes);
  return data.holdSpecs
    .map((spec) => {
      const used = usage.get(spec.id) ?? 0;
      const remaining = spec.stock - used;
      return { spec, used, remaining, shortage: Math.max(0, -remaining) };
    })
    .sort((a, b) => b.shortage - a.shortage || b.used - a.used);
}

export type IssueLevel = 'error' | 'warning';

export interface RouteIssue {
  routeId: string;
  level: IssueLevel;
  code: string;
  message: string;
  holeId?: string;
}

/** 单条线路自身的结构与规则校验（不含跨线路冲突） */
function routeOwnIssues(route: Route, specById: Map<string, HoldSpec>): RouteIssue[] {
  const issues: RouteIssue[] = [];
  const push = (code: string, message: string, holeId?: string, level: IssueLevel = 'error') =>
    issues.push({ routeId: route.id, level, code, message, holeId });

  const starts = route.placements.filter((p) => p.role === 'start');
  const finishes = route.placements.filter((p) => p.role === 'finish');

  if (starts.length !== 2) {
    push('start-count', `起步点必须是 2 个手起步点，当前 ${starts.length} 个`);
  }
  if (finishes.length !== 1) {
    push('finish-count', `完攀点必须是 1 个，当前 ${finishes.length} 个`);
  }
  if (route.placements.length < 3) {
    push('too-few', `线路至少要有 3 个岩点，当前 ${route.placements.length} 个`);
  }

  const isBeginner = (BEGINNER_GRADES as string[]).includes(route.grade);

  for (const p of route.placements) {
    const spec = specById.get(p.holdSpecId);
    if (!spec) {
      push('missing-spec', `孔 ${p.holeId} 上的岩点库存已不存在`, p.holeId);
      continue;
    }
    if (spec.color !== route.color) {
      push(
        'color-mismatch',
        `孔 ${p.holeId} 装的是 ${spec.sku}，颜色与线路颜色不一致`,
        p.holeId,
      );
    }
    if (spec.oriented) {
      if (p.direction === null) {
        push('direction-required', `孔 ${p.holeId} 的 ${spec.sku} 是有朝向岩点，必须标出朝向`, p.holeId);
      } else if (!spec.allowedDirections.includes(p.direction)) {
        push(
          'direction-not-allowed',
          `孔 ${p.holeId} 的 ${spec.sku} 不允许${directionLabel(p.direction)}安装`,
          p.holeId,
        );
      }
    }
    if (isBeginner && spec.sizeMm < BEGINNER_MIN_HOLD_SIZE_MM) {
      push(
        'beginner-size',
        `${route.grade} 入门线路不能用小于 ${BEGINNER_MIN_HOLD_SIZE_MM}mm 的岩点，` +
          `${spec.sku} 只有 ${spec.sizeMm}mm`,
        p.holeId,
      );
    }
  }
  return issues;
}

/** 全量校验：结构、颜色、孔位、库存 */
export function validateAll(data: AppData): RouteIssue[] {
  const specById = new Map(data.holdSpecs.map((s) => [s.id, s]));
  const issues: RouteIssue[] = [];

  for (const route of data.routes) {
    issues.push(...routeOwnIssues(route, specById));
  }

  const wallById = new Map(data.walls.map((w) => [w.id, w]));

  // 同一面墙：线路颜色唯一
  const wallRoutes = new Map<string, Route[]>();
  for (const route of data.routes) {
    const list = wallRoutes.get(route.wallId) ?? [];
    list.push(route);
    wallRoutes.set(route.wallId, list);
  }
  for (const [wallId, list] of wallRoutes) {
    const seen = new Map<string, Route>();
    for (const route of list) {
      const other = seen.get(route.color);
      if (other) {
        const wallName = wallById.get(wallId)?.name ?? wallId;
        for (const r of [other, route]) {
          issues.push({
            routeId: r.id,
            level: 'error',
            code: 'duplicate-route-color',
            message: `${wallName}上「${other.name}」和「${route.name}」用了同一种颜色`,
          });
        }
      }
      seen.set(route.color, route);
    }
  }

  // 同一面墙：一个孔只能装一个岩点
  const holeOwners = new Map<string, { route: Route; placement: Placement }>();
  for (const route of data.routes) {
    for (const placement of route.placements) {
      const key = `${route.wallId}::${placement.holeId}`;
      const prev = holeOwners.get(key);
      if (prev) {
        for (const owner of [prev, { route, placement }]) {
          issues.push({
            routeId: owner.route.id,
            level: 'error',
            code: 'hole-conflict',
            message: `孔 ${placement.holeId} 被「${prev.route.name}」和「${route.name}」同时占用`,
            holeId: owner.placement.holeId,
          });
        }
      } else {
        holeOwners.set(key, { route, placement });
      }
    }
  }

  // 库存缺口（按 SKU 汇总，挂到每条使用该 SKU 的线路上）
  const usage = countSpecUsage(data.routes);
  for (const [specId, used] of usage) {
    const spec = specById.get(specId);
    if (!spec) continue;
    if (used > spec.stock) {
      const shortage = used - spec.stock;
      for (const route of data.routes) {
        if (route.placements.some((p) => p.holdSpecId === specId)) {
          issues.push({
            routeId: route.id,
            level: 'error',
            code: 'stock-shortage',
            message: `${spec.sku} 库存 ${spec.stock} 个、已用 ${used} 个，缺 ${shortage} 个`,
          });
        }
      }
    }
  }

  return issues;
}

export interface PlacementCheck {
  ok: boolean;
  errors: string[];
  warnings: string[];
}

/** 安放前的当场校验（编辑器点孔位时调用） */
export function checkPlacement(
  data: AppData,
  route: Route,
  holeId: string,
  spec: HoldSpec,
  direction: Direction | null,
): PlacementCheck {
  const errors: string[] = [];
  const warnings: string[] = [];

  const wall = data.walls.find((w) => w.id === route.wallId);
  if (!wall) return { ok: false, errors: ['岩墙不存在'], warnings };
  if (!findHole(wall, holeId)) {
    errors.push('该孔位不在当前岩墙上');
  }

  // 孔位占用（同一条线路自己占着算编辑，不算冲突）
  const occupiedBy = data.routes.find(
    (r) =>
      r.wallId === route.wallId &&
      r.id !== route.id &&
      r.placements.some((p) => p.holeId === holeId),
  );
  if (occupiedBy) {
    errors.push(`孔位已被「${occupiedBy.name}」占用，一个螺丝孔只能装一个岩点`);
  }

  if (spec.color !== route.color) {
    errors.push(`这条线路只能用同一种颜色，当前线路颜色与 ${spec.sku} 不一致`);
  }

  if (spec.oriented) {
    if (direction === null || !spec.allowedDirections.includes(direction)) {
      errors.push(`${spec.sku} 必须选择一个允许的朝向`);
    }
  }

  if ((BEGINNER_GRADES as string[]).includes(route.grade) &&
      spec.sizeMm < BEGINNER_MIN_HOLD_SIZE_MM) {
    errors.push(
      `${route.grade} 入门线路不能用小于 ${BEGINNER_MIN_HOLD_SIZE_MM}mm 的岩点` +
      `（${spec.sku} 为 ${spec.sizeMm}mm）`,
    );
  }

  // 库存：加上这一次安放后是否超库存
  const used = countSpecUsage(data.routes).get(spec.id) ?? 0;
  const alreadyOnRoute = route.placements.some(
    (p) => p.holeId === holeId && p.holdSpecId === spec.id,
  );
  const projected = used + (alreadyOnRoute ? 0 : 1);
  if (projected > spec.stock) {
    warnings.push(`${spec.sku} 库存不足：库存 ${spec.stock} 个，装好后需 ${projected} 个，缺 ${projected - spec.stock} 个`);
  }

  return { ok: errors.length === 0, errors, warnings };
}

/** 清单行：按岩板分组的装点信息 */
export interface ManifestLine {
  panelId: string;
  panelName: string;
  holeId: string;
  x: number;
  y: number;
  routeName: string;
  grade: string;
  color: Route['color'];
  sku: string;
  type: HoldSpec['type'];
  sizeMm: number;
  direction: Direction | null;
  role: Placement['role'];
}

export function buildManifest(wall: Wall, routes: Route[], specs: HoldSpec[]): ManifestLine[] {
  const specById = new Map(specs.map((s) => [s.id, s]));
  const lines: ManifestLine[] = [];
  for (const route of routes) {
    if (route.wallId !== wall.id) continue;
    for (const p of route.placements) {
      const panel = findPanelOfHole(wall, p.holeId);
      const hole = panel?.holes.find((h) => h.id === p.holeId);
      const spec = specById.get(p.holdSpecId);
      if (!panel || !hole || !spec) continue;
      lines.push({
        panelId: panel.id,
        panelName: panel.name,
        holeId: p.holeId,
        x: hole.x,
        y: hole.y,
        routeName: route.name,
        grade: route.grade,
        color: route.color,
        sku: spec.sku,
        type: spec.type,
        sizeMm: spec.sizeMm,
        direction: p.direction,
        role: p.role,
      });
    }
  }
  // 按岩板、再按孔位坐标（从上到下、从左到右）排序
  lines.sort((a, b) =>
    a.panelId.localeCompare(b.panelId) || a.y - b.y || a.x - b.x,
  );
  return lines;
}

/** 下一个可选方向（拖拽旋转 / 按钮旋转时用） */
export function nextDirection(spec: HoldSpec, current: Direction | null): Direction | null {
  if (!spec.oriented) return null;
  const options = spec.allowedDirections.length > 0
    ? spec.allowedDirections
    : ALL_DIRECTIONS;
  const idx = options.indexOf(current as Direction);
  return options[(idx + 1) % options.length];
}
