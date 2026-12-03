import { useMemo, useState } from 'react';
import WallSvg, { DecoratedPlacement } from '../components/WallSvg';
import ToastStack, { Toast } from '../components/ToastStack';
import {
  ALL_DIRECTIONS,
  BEGINNER_GRADES,
  BEGINNER_MIN_HOLD_SIZE_MM,
  COLOR_HEX,
  COLOR_LABELS,
  GRADES,
  HoldColor,
  HoldRole,
  Placement,
  Route,
  findPanelOfHole,
} from '../types';
import {
  allowedDirectionsText,
  directionLabel,
  nextDirection,
  validateAll,
} from '../rules';
import { useStore } from '../store';

const ROLE_OPTIONS: { value: HoldRole; label: string }[] = [
  { value: 'start', label: '起步点' },
  { value: 'middle', label: '中途点' },
  { value: 'finish', label: '完攀点' },
];

export default function EditorPage() {
  const {
    data,
    createRoute,
    updateRoute,
    deleteRoute,
    upsertPlacement,
    removePlacement,
    setPlacementRole,
    rotatePlacement,
  } = useStore();

  const [wallId, setWallId] = useState(data.walls[0]?.id ?? '');
  const [routeId, setRouteId] = useState<string | null>(data.routes[0]?.id ?? null);
  const [selectedSpecId, setSelectedSpecId] = useState<string | null>(null);
  const [chosenDirection, setChosenDirection] = useState<number | null>(null);
  const [selectedHoleId, setSelectedHoleId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);

  const wall = data.walls.find((w) => w.id === wallId) ?? data.walls[0];
  const route = data.routes.find((r) => r.id === routeId) ?? null;

  const pushToast = (t: Omit<Toast, 'id'>) => {
    const id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { ...t, id }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((x) => x.id !== id));
    }, 6000);
  };

  const allIssues = useMemo(() => validateAll(data), [data]);
  const issues = useMemo(
    () => (route ? allIssues.filter((i) => i.routeId === route.id) : []),
    [allIssues, route],
  );

  /** 当前墙上所有线路的安放（含其他线路，灰色显示） */
  const decorated: DecoratedPlacement[] = useMemo(() => {
    if (!wall) return [];
    const specById = new Map(data.holdSpecs.map((s) => [s.id, s]));
    const result: DecoratedPlacement[] = [];
    for (const r of data.routes) {
      if (r.wallId !== wall.id) continue;
      for (const p of r.placements) {
        const spec = specById.get(p.holdSpecId);
        if (!spec) continue;
        result.push({
          ...p,
          routeId: r.id,
          routeName: r.name,
          color: r.color,
          specType: spec.type,
          specOriented: spec.oriented,
          allowedDirections: spec.allowedDirections,
          sizeMm: spec.sizeMm,
          isCurrent: r.id === routeId,
        });
      }
    }
    return result;
  }, [data.routes, data.holdSpecs, wall, routeId]);

  const conflictHoleIds = useMemo(() => {
    const set = new Set<string>();
    for (const issue of allIssues) {
      if (issue.code === 'hole-conflict' && issue.holeId) set.add(issue.holeId);
    }
    return set;
  }, [allIssues]);

  const wallRoutes = useMemo(
    () => data.routes.filter((r) => r.wallId === wall?.id),
    [data.routes, wall],
  );
  const usedColors = useMemo(
    () => new Set(wallRoutes.filter((r) => r.id !== routeId).map((r) => r.color)),
    [wallRoutes, routeId],
  );

  /** 当前线路颜色的可选岩点（一条线路只能用同一种颜色） */
  const availableSpecs = useMemo(() => {
    if (!route) return [];
    const usage = new Map<string, number>();
    for (const r of data.routes) {
      for (const p of r.placements) {
        usage.set(p.holdSpecId, (usage.get(p.holdSpecId) ?? 0) + 1);
      }
    }
    return data.holdSpecs
      .filter((s) => s.color === route.color)
      .map((s) => ({ spec: s, used: usage.get(s.id) ?? 0 }))
      .sort((a, b) => a.spec.type.localeCompare(b.spec.type) || b.spec.sizeMm - a.spec.sizeMm);
  }, [data.holdSpecs, data.routes, route]);

  const selectedSpec = data.holdSpecs.find((s) => s.id === selectedSpecId) ?? null;
  const selectedPlacement = route?.placements.find((p) => p.holeId === selectedHoleId) ?? null;

  const switchWall = (id: string) => {
    setWallId(id);
    const first = data.routes.find((r) => r.wallId === id);
    setRouteId(first?.id ?? null);
    setSelectedHoleId(null);
  };

  const addRoute = () => {
    if (!wall) return;
    const freeColor = (Object.keys(COLOR_LABELS) as HoldColor[]).find(
      (c) => !usedColors.has(c),
    );
    if (!freeColor) {
      pushToast({ kind: 'error', title: '颜色已用尽', lines: ['这面墙的 10 种颜色都被占用了'] });
      return;
    }
    const r = createRoute(wall.id, freeColor);
    setRouteId(r.id);
    setSelectedHoleId(null);
  };

  const pickSpec = (specId: string) => {
    setSelectedSpecId(specId);
    const spec = data.holdSpecs.find((s) => s.id === specId);
    if (spec?.oriented) {
      setChosenDirection(spec.allowedDirections[0] ?? ALL_DIRECTIONS[0]);
    } else {
      setChosenDirection(null);
    }
  };

  const handleHoleClick = (holeId: string) => {
    setSelectedHoleId(holeId);
    if (!route) {
      pushToast({ kind: 'error', title: '还没有线路', lines: ['请先在右侧新建一条线路'] });
      return;
    }
    if (!selectedSpec) {
      pushToast({ kind: 'info', title: '先选岩点', lines: ['在右侧岩点列表里选一个岩点，再点孔位安放'] });
      return;
    }
    const placement: Placement = {
      holeId,
      holdSpecId: selectedSpec.id,
      direction: selectedSpec.oriented ? (chosenDirection as Placement['direction']) : null,
      role: 'middle',
    };
    const check = upsertPlacement(route.id, placement);
    if (!check.ok) {
      pushToast({ kind: 'error', title: '不能装到这个孔', lines: check.errors });
      return;
    }
    if (check.warnings.length) {
      pushToast({ kind: 'warning', title: '已安放，但库存不足', lines: check.warnings });
    }
  };

  const handleHoldClick = (holeId: string, isCurrent: boolean) => {
    setSelectedHoleId(holeId);
    if (!isCurrent) {
      pushToast({ kind: 'info', title: '这是其他线路的岩点', lines: ['切换到对应线路后才能修改'] });
    }
  };

  const handleRotateDrag = (holeId: string, direction: Placement['direction']) => {
    if (!route || direction === null) return;
    const p = route.placements.find((x) => x.holeId === holeId);
    if (!p) return;
    const check = upsertPlacement(route.id, { ...p, direction });
    if (!check.ok) pushToast({ kind: 'error', title: '旋转失败', lines: check.errors });
  };

  const changeRouteColor = (color: HoldColor) => {
    if (!route) return;
    if (usedColors.has(color)) {
      pushToast({
        kind: 'error',
        title: '颜色冲突',
        lines: ['同一面墙上两条线路不能用同一种颜色'],
      });
      return;
    }
    updateRoute(route.id, { color });
    setSelectedSpecId(null);
  };

  const currentPanel = selectedHoleId && wall ? findPanelOfHole(wall, selectedHoleId) : null;

  return (
    <div>
      <h1 className="page-title">定线编辑</h1>
      <p className="page-sub">
        点螺丝孔安放选中的岩点；在有朝向的岩点上按住拖动即可旋转方向，也可用右侧按钮旋转。
      </p>

      <div className="editor-layout">
        <div>
          <div className="toolbar">
            <label className="field">
              <b>岩墙</b>
              <select value={wall?.id ?? ''} onChange={(e) => switchWall(e.target.value)}>
                {data.walls.map((w) => (
                  <option key={w.id} value={w.id}>{w.name}</option>
                ))}
              </select>
            </label>
            {route && (
              <label className="field">
                <b>当前线路</b>
                <select value={route.id} onChange={(e) => { setRouteId(e.target.value); setSelectedHoleId(null); }}>
                  {wallRoutes.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}（{COLOR_LABELS[r.color]} · {r.grade}）
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="spacer" />
            <button className="btn primary" onClick={addRoute}>＋ 新建线路</button>
          </div>

          {wall && (
            <WallSvg
              wall={wall}
              placements={decorated}
              selectedHoleId={selectedHoleId}
              conflictHoleIds={conflictHoleIds}
              onHoleClick={handleHoleClick}
              onHoldClick={handleHoldClick}
              onRotateDrag={handleRotateDrag}
            />
          )}
          <div className="legend">
            <span><span className="swatch" style={{ background: '#fff', border: '2px solid #ffd84d' }} />白环 = 起步点</span>
            <span><span className="swatch" style={{ background: '#ffd84d' }} />金环 + 「完」= 完攀点</span>
            <span><span className="swatch" style={{ background: '#e5484d' }} />红孔 = 孔位冲突</span>
            <span>岩点上的箭头 = 安装朝向</span>
          </div>
        </div>

        <div className="side-stack">
          {/* 线路属性 */}
          {route ? (
            <div className="card">
              <div className="card-hd">线路属性</div>
              <div className="card-bd" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <label className="field">
                  <b>线路名称</b>
                  <input
                    value={route.name}
                    onChange={(e) => updateRoute(route.id, { name: e.target.value })}
                  />
                </label>
                <div style={{ display: 'flex', gap: 10 }}>
                  <label className="field" style={{ flex: 1 }}>
                    <b>颜色（整线统一）</b>
                    <select value={route.color} onChange={(e) => changeRouteColor(e.target.value as HoldColor)}>
                      {(Object.keys(COLOR_LABELS) as HoldColor[]).map((c) => (
                        <option key={c} value={c} disabled={usedColors.has(c)}>
                          {COLOR_LABELS[c]}{usedColors.has(c) ? '（已被占用）' : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field" style={{ flex: 1 }}>
                    <b>难度等级</b>
                    <select
                      value={route.grade}
                      onChange={(e) => updateRoute(route.id, { grade: e.target.value as Route['grade'] })}
                    >
                      {GRADES.map((g) => (
                        <option key={g} value={g}>{g}</option>
                      ))}
                    </select>
                  </label>
                </div>
                {(BEGINNER_GRADES as string[]).includes(route.grade) && (
                  <div className="issue warning">
                    <span className="code">{route.grade}</span>
                    入门线路只能用不小于 {BEGINNER_MIN_HOLD_SIZE_MM}mm 的岩点
                  </div>
                )}
                <label className="field">
                  <b>备注</b>
                  <textarea
                    rows={2}
                    value={route.note ?? ''}
                    onChange={(e) => updateRoute(route.id, { note: e.target.value })}
                  />
                </label>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className="badge blue">{route.placements.length} 个岩点</span>
                  <button
                    className="btn danger sm"
                    onClick={() => {
                      if (window.confirm(`确定删除线路「${route.name}」？`)) {
                        deleteRoute(route.id);
                        setRouteId(null);
                        setSelectedHoleId(null);
                      }
                    }}
                  >
                    删除线路
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="empty-state">这面墙上还没有线路，点「新建线路」开始</div>
          )}

          {/* 选岩点 */}
          {route && (
            <div className="card">
              <div className="card-hd">
                <span className="swatch" style={{ background: COLOR_HEX[route.color] }} />
                {COLOR_LABELS[route.color]}岩点（{availableSpecs.length} 种）
              </div>
              <div className="card-bd">
                <div className="spec-picker">
                  {availableSpecs.length === 0 && (
                    <div className="empty-state">库存里没有这个颜色的岩点，去库存页添加</div>
                  )}
                  {availableSpecs.map(({ spec, used }) => {
                    const shortage = Math.max(0, used - spec.stock);
                    return (
                      <div
                        key={spec.id}
                        className={`spec-row ${selectedSpecId === spec.id ? 'selected' : ''}`}
                        onClick={() => pickSpec(spec.id)}
                      >
                        <span className="swatch" style={{ background: COLOR_HEX[spec.color] }} />
                        <div className="grow">
                          <div className="name mono">{spec.sku}</div>
                          <div className="sub">
                            {spec.sizeMm}mm · {allowedDirectionsText(spec)}
                          </div>
                        </div>
                        <span className={`stock-n badge ${shortage ? 'red' : used >= spec.stock ? 'amber' : 'gray'}`}>
                          库{spec.stock}/用{used}
                          {shortage ? ` 缺${shortage}` : ''}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {selectedSpec?.oriented && (
                  <div style={{ marginTop: 12 }}>
                    <div className="sub" style={{ fontSize: 12, color: 'var(--text-2)', marginBottom: 6 }}>
                      安装朝向（也可在墙上拖岩点旋转）
                    </div>
                    <div className="direction-grid">
                      {(selectedSpec.allowedDirections.length
                        ? selectedSpec.allowedDirections
                        : ALL_DIRECTIONS
                      ).map((d) => (
                        <button
                          key={d}
                          className={`btn sm ${chosenDirection === d ? 'on' : ''}`}
                          onClick={() => setChosenDirection(d)}
                        >
                          {directionLabel(d)}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 选中孔位的操作 */}
          {route && selectedPlacement && (
            <div className="card">
              <div className="card-hd">
                {currentPanel?.name} / {selectedPlacement.holeId}
              </div>
              <div className="card-bd" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <label className="field">
                  <b>角色</b>
                  <select
                    value={selectedPlacement.role}
                    onChange={(e) => setPlacementRole(route.id, selectedPlacement.holeId, e.target.value as HoldRole)}
                  >
                    {ROLE_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </select>
                </label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    className="btn"
                    disabled={!data.holdSpecs.find((s) => s.id === selectedPlacement.holdSpecId)?.oriented}
                    onClick={() => rotatePlacement(route.id, selectedPlacement.holeId)}
                  >
                    旋转到下一朝向
                  </button>
                  <button
                    className="btn danger"
                    onClick={() => {
                      removePlacement(route.id, selectedPlacement.holeId);
                      setSelectedHoleId(null);
                    }}
                  >
                    取下岩点
                  </button>
                </div>
                {(() => {
                  const spec = data.holdSpecs.find((s) => s.id === selectedPlacement.holdSpecId);
                  if (!spec) return null;
                  return (
                    <div className="sub" style={{ fontSize: 12, color: 'var(--text-2)' }}>
                      {spec.sku} · {spec.sizeMm}mm ·
                      朝向：{spec.oriented ? directionLabel(selectedPlacement.direction) : '无朝向'}
                    </div>
                  );
                })()}
              </div>
            </div>
          )}

          {/* 校验问题 */}
          <div className="card">
            <div className="card-hd">
              规则检查
              <span className={`badge ${issues.length ? 'red' : 'green'}`}>
                {issues.length ? `${issues.length} 个问题` : '全部通过'}
              </span>
            </div>
            <div className="card-bd">
              {issues.length === 0 ? (
                <div className="issue warning" style={{ background: 'var(--ok-weak)', color: 'var(--ok)' }}>
                  当前线路没有规则问题，可以出装点清单
                </div>
              ) : (
                <div className="issue-list">
                  {issues.map((issue, i) => (
                    <div key={i} className={`issue ${issue.level}`}>
                      <span className="code">{issue.code}</span>
                      <span>{issue.message}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <ToastStack toasts={toasts} />
    </div>
  );
}
