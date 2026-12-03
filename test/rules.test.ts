import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSeedData, totalHoleCount } from '../src/data/seed.ts';
import {
  buildManifest,
  checkPlacement,
  directionLabel,
  getStockStatuses,
  nextDirection,
  validateAll,
} from '../src/rules.ts';
import { Route } from '../src/types.ts';

function clone<T>(v: T): T {
  return structuredClone(v);
}

function makeRoute(over: Partial<Route>): Route {
  return {
    id: 'r-x',
    name: '测试线',
    wallId: 'wall-A',
    color: 'green',
    grade: 'V3',
    placements: [],
    ...over,
  };
}

test('演示数据：两面墙共 210 个孔，示例线路零错误', () => {
  const data = createSeedData();
  assert.equal(totalHoleCount(data.walls), 210);
  assert.equal(data.walls[0].panels.length, 4);
  assert.equal(data.walls[1].panels.length, 3);
  const issues = validateAll(data);
  assert.deepEqual(issues, []);
});

test('演示数据：库存总量几百个、SKU 80 种', () => {
  const data = createSeedData();
  assert.equal(data.holdSpecs.length, 80);
  const total = data.holdSpecs.reduce((s, x) => s + x.stock, 0);
  assert.ok(total >= 400, `库存总数应超过 400，实际 ${total}`);
});

test('一个螺丝孔只能装一个岩点：跨线路抢孔报错', () => {
  const data = createSeedData();
  const greenJug = data.holdSpecs.find((s) => s.color === 'green' && s.type === 'jug')!;
  const conflict: Route = makeRoute({
    id: 'r-conflict',
    placements: [
      { holeId: 'H-A3-1-4', holdSpecId: greenJug.id, direction: null, role: 'start' },
      { holeId: 'H-A3-2-4', holdSpecId: greenJug.id, direction: null, role: 'start' },
      { holeId: 'H-A4-3-0', holdSpecId: greenJug.id, direction: null, role: 'finish' },
    ],
  });
  data.routes.push(conflict);
  const issues = validateAll(data).filter((i) => i.code === 'hole-conflict');
  assert.ok(issues.length >= 2, '冲突双方都应被标记');
});

test('同墙同色报错；不同墙同色允许', () => {
  const data = createSeedData();
  const redJug = data.holdSpecs.find((s) => s.color === 'red' && s.type === 'jug')!;
  data.routes.push(makeRoute({
    id: 'r-same-wall',
    color: 'red', // A 墙的「晨光线」已经是红色
    placements: [
      { holeId: 'H-A1-4-0', holdSpecId: redJug.id, direction: null, role: 'start' },
      { holeId: 'H-A1-4-1', holdSpecId: redJug.id, direction: null, role: 'start' },
      { holeId: 'H-A1-4-2', holdSpecId: redJug.id, direction: null, role: 'finish' },
    ],
  }));
  assert.ok(validateAll(data).some((i) => i.code === 'duplicate-route-color'));

  const data2 = createSeedData();
  data2.routes.push(makeRoute({
    id: 'r-other-wall',
    wallId: 'wall-B',
    color: 'red', // A 墙已有红色，但 B 墙允许
    placements: [
      { holeId: 'H-B1-0-0', holdSpecId: data2.holdSpecs.find((s) => s.sku === 'R-JUG-1')!.id, direction: null, role: 'start' },
      { holeId: 'H-B1-1-0', holdSpecId: data2.holdSpecs.find((s) => s.sku === 'R-JUG-1')!.id, direction: null, role: 'start' },
      { holeId: 'H-B1-2-0', holdSpecId: data2.holdSpecs.find((s) => s.sku === 'R-JUG-1')!.id, direction: null, role: 'finish' },
    ],
  }));
  assert.deepEqual(
    validateAll(data2).filter((i) => i.code === 'duplicate-route-color'),
    [],
  );
});

test('每条线路必须 2 个起步点 + 1 个完攀点', () => {
  const data = createSeedData();
  const spec = data.holdSpecs.find((s) => s.color === 'green' && s.type === 'jug')!;
  data.routes.push(makeRoute({
    id: 'r-bad-structure',
    placements: [
      { holeId: 'H-A1-4-0', holdSpecId: spec.id, direction: null, role: 'start' },
      { holeId: 'H-A1-4-2', holdSpecId: spec.id, direction: null, role: 'finish' },
    ],
  }));
  const codes = validateAll(data).map((i) => i.code);
  assert.ok(codes.includes('start-count'));
});

test('V0–V2 不能用小于 120mm 的岩点；V3 不受限', () => {
  const data = createSeedData();
  const small = data.holdSpecs.find((s) => s.color === 'green' && s.type === 'crimp')!;
  assert.ok(small.sizeMm < 120);

  const mk = (grade: Route['grade'], id: string): Route =>
    makeRoute({
      id,
      grade,
      placements: [
        { holeId: 'H-A1-4-0', holdSpecId: small.id, direction: small.allowedDirections[0], role: 'start' },
        { holeId: 'H-A1-4-1', holdSpecId: small.id, direction: small.allowedDirections[0], role: 'start' },
        { holeId: 'H-A1-4-2', holdSpecId: small.id, direction: small.allowedDirections[0], role: 'finish' },
      ],
    });

  const beginner = clone(data);
  beginner.routes.push(mk('V0', 'r-v0'));
  assert.ok(validateAll(beginner).some((i) => i.code === 'beginner-size'));

  const advanced = clone(data);
  advanced.routes.push(mk('V3', 'r-v3'));
  assert.deepEqual(
    validateAll(advanced).filter((i) => i.code === 'beginner-size'),
    [],
  );
});

test('有朝向的岩点：漏标朝向 / 用了不允许的朝向都报错', () => {
  const data = createSeedData();
  const pinch = data.holdSpecs.find((s) => s.color === 'green' && s.type === 'pinch')!;
  assert.deepEqual(pinch.allowedDirections, [90, 270]);

  const missingDir = makeRoute({
    id: 'r-no-dir',
    placements: [
      { holeId: 'H-A1-4-0', holdSpecId: pinch.id, direction: null, role: 'start' },
      { holeId: 'H-A1-4-1', holdSpecId: pinch.id, direction: 90, role: 'start' },
      { holeId: 'H-A1-4-2', holdSpecId: pinch.id, direction: 90, role: 'finish' },
    ],
  });
  data.routes.push(missingDir);
  assert.ok(validateAll(data).some((i) => i.code === 'direction-required'));

  const data2 = createSeedData();
  const badDir = makeRoute({
    id: 'r-bad-dir',
    placements: [
      { holeId: 'H-A1-4-0', holdSpecId: pinch.id, direction: 0, role: 'start' },
      { holeId: 'H-A1-4-1', holdSpecId: pinch.id, direction: 90, role: 'start' },
      { holeId: 'H-A1-4-2', holdSpecId: pinch.id, direction: 90, role: 'finish' },
    ],
  });
  data2.routes.push(badDir);
  assert.ok(validateAll(data2).some((i) => i.code === 'direction-not-allowed'));
});

test('超库存时报缺口数量，库存状态正确统计', () => {
  const data = createSeedData();
  const spec = data.holdSpecs.find((s) => s.sku === 'R-JUG-1')!;
  const originalStock = spec.stock;
  spec.stock = 2; // 演示线路 route-1 用了 4 个
  const issues = validateAll(data).filter((i) => i.code === 'stock-shortage');
  assert.ok(issues.some((i) => i.message.includes('缺 2')));

  const statuses = getStockStatuses(data);
  const status = statuses.find((s) => s.spec.id === spec.id)!;
  assert.equal(status.used, 4);
  assert.equal(status.shortage, 2);
  assert.equal(status.remaining, -2);
  void originalStock;
});

test('checkPlacement：孔被占、颜色不符、入门尺寸、库存预警', () => {
  const data = createSeedData();
  const route = data.routes[0]; // 晨光线，V1 红色
  const redJug = data.holdSpecs.find((s) => s.sku === 'R-JUG-1')!;
  const blueJug = data.holdSpecs.find((s) => s.color === 'blue' && s.type === 'jug')!;
  const redCrimp = data.holdSpecs.find((s) => s.color === 'red' && s.type === 'crimp')!;

  // 被其他线路占用的孔
  const occupied = checkPlacement(data, route, 'H-A1-1-4', redJug, null);
  assert.equal(occupied.ok, false);
  assert.ok(occupied.errors[0].includes('占用'));

  // 颜色不符
  const wrongColor = checkPlacement(data, route, 'H-A1-4-0', blueJug, null);
  assert.equal(wrongColor.ok, false);
  assert.ok(wrongColor.errors.some((e) => e.includes('颜色')));

  // V1 用小岩点
  const tooSmall = checkPlacement(data, route, 'H-A1-4-0', redCrimp, redCrimp.allowedDirections[0]);
  assert.equal(tooSmall.ok, false);
  assert.ok(tooSmall.errors.some((e) => e.includes('120mm')));

  // 库存预警：把库存压到刚好等于当前用量，再放一个就缺 1
  const squeezed = clone(data);
  const usedNow = squeezed.routes
    .flatMap((r) => r.placements)
    .filter((p) => p.holdSpecId === redJug.id).length;
  squeezed.holdSpecs.find((s) => s.id === redJug.id)!.stock = usedNow;
  const warn = checkPlacement(
    squeezed,
    squeezed.routes[0],
    'H-A1-4-0',
    squeezed.holdSpecs.find((s) => s.id === redJug.id)!,
    null,
  );
  assert.equal(warn.ok, true, '库存不足是 warning 不是 error，允许安放');
  assert.equal(warn.warnings.length, 1);
  assert.ok(warn.warnings[0].includes('缺 1'));
});

test('颜色不一致的安放被拒绝（线路只能用同一种颜色）', () => {
  const data = createSeedData();
  const route = data.routes[0];
  const blue = data.holdSpecs.find((s) => s.color === 'blue')!;
  const check = checkPlacement(data, route, 'H-A1-4-0', blue, blue.oriented ? blue.allowedDirections[0] : null);
  assert.equal(check.ok, false);
});

test('装点清单：按岩板分组、含朝向和角色', () => {
  const data = createSeedData();
  const wallA = data.walls.find((w) => w.id === 'wall-A')!;
  const manifest = buildManifest(wallA, data.routes, data.holdSpecs);
  assert.ok(manifest.length >= 13);
  const panels = new Set(manifest.map((l) => l.panelId));
  assert.ok(panels.size >= 2);
  // 有朝向的行必须带方向文案
  const orientedLine = manifest.find((l) => l.direction !== null)!;
  assert.ok(orientedLine);
  assert.ok(directionLabel(orientedLine.direction).includes('朝'));
  // 无朝向的行方向为 null
  assert.ok(manifest.some((l) => l.direction === null));
  // 排序：同一岩板内 y 从小到大
  const a1 = manifest.filter((l) => l.panelId === 'A1');
  for (let i = 1; i < a1.length; i++) {
    assert.ok(a1[i - 1].y <= a1[i].y);
  }
});

test('nextDirection 在允许方向里循环', () => {
  const data = createSeedData();
  const pinch = data.holdSpecs.find((s) => s.type === 'pinch')!;
  assert.equal(nextDirection(pinch, 90), 270);
  assert.equal(nextDirection(pinch, 270), 90);
  const jug = data.holdSpecs.find((s) => s.type === 'jug')!;
  assert.equal(nextDirection(jug, null), null);
});

test('同一条线路在自己已占的孔上换岩点不算孔位冲突', () => {
  const data = createSeedData();
  const route = data.routes[0];
  const redJug2 = data.holdSpecs.find((s) => s.sku === 'R-JUG-2')!;
  const check = checkPlacement(data, route, 'H-A3-1-4', redJug2, null);
  assert.equal(check.ok, true);
});
