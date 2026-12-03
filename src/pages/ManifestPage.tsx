import { useMemo, useState } from 'react';
import { COLOR_HEX, COLOR_LABELS, HOLD_TYPE_LABELS } from '../types';
import { buildManifest, directionLabel, validateAll } from '../rules';
import { useStore } from '../store';

const CHECK_KEY = 'boulder-setter-manifest-checks-v1';

function loadChecks(): Record<string, boolean> {
  try {
    return JSON.parse(localStorage.getItem(CHECK_KEY) ?? '{}');
  } catch {
    return {};
  }
}

export default function ManifestPage() {
  const { data } = useStore();
  const [wallId, setWallId] = useState(data.walls[0]?.id ?? '');
  const [checks, setChecks] = useState<Record<string, boolean>>(loadChecks);

  const wall = data.walls.find((w) => w.id === wallId) ?? data.walls[0];
  const lines = useMemo(
    () => (wall ? buildManifest(wall, data.routes, data.holdSpecs) : []),
    [wall, data.routes, data.holdSpecs],
  );
  const wallRoutes = useMemo(
    () => data.routes.filter((r) => r.wallId === wall?.id),
    [data.routes, wall],
  );
  const issues = useMemo(() => validateAll(data), [data]);
  const wallErrors = issues.filter(
    (i) => i.level === 'error' && wallRoutes.some((r) => r.id === i.routeId),
  );

  const groups = useMemo(() => {
    const map = new Map<string, typeof lines>();
    for (const line of lines) {
      const list = map.get(line.panelId) ?? [];
      list.push(line);
      map.set(line.panelId, list);
    }
    return [...map.entries()];
  }, [lines]);

  const toggleCheck = (key: string) => {
    setChecks((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      localStorage.setItem(CHECK_KEY, JSON.stringify(next));
      return next;
    });
  };

  const checkedCount = lines.filter((l) => checks[`${wall.id}:${l.holeId}`]).length;

  const exportCsv = () => {
    const header = [
      '岩板', '孔位编号', 'X', 'Y', '线路', '难度', '颜色',
      '岩点SKU', '类型', '尺寸mm', '朝向', '角色',
    ];
    const rows = lines.map((l) => [
      l.panelName,
      l.holeId,
      String(l.x),
      String(l.y),
      l.routeName,
      l.grade,
      COLOR_LABELS[l.color],
      l.sku,
      HOLD_TYPE_LABELS[l.type],
      String(l.sizeMm),
      l.direction === null ? '无朝向' : directionLabel(l.direction),
      l.role === 'start' ? '起步点' : l.role === 'finish' ? '完攀点' : '中途点',
    ]);
    const csv = [header, ...rows]
      .map((row) => row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(','))
      .join('\r\n');
    const BOM = '﻿';
    const blob = new Blob([BOM + csv], { type: 'text/csv;charset=utf-8' });    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `装点清单-${wall?.name ?? ''}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!wall) return <div className="empty-state">没有岩墙数据</div>;

  return (
    <div>
      <h1 className="page-title">装点清单</h1>
      <p className="page-sub">
        给装点工按岩板分组的施工清单：每个孔装哪个岩点、朝哪个方向、在线路里是什么角色。
      </p>

      <div className="toolbar no-print">
        <label className="field">
          <b>岩墙</b>
          <select value={wall.id} onChange={(e) => setWallId(e.target.value)}>
            {data.walls.map((w) => (
              <option key={w.id} value={w.id}>{w.name}</option>
            ))}
          </select>
        </label>
        <div className="spacer" />
        <span className="badge blue">
          已装点 {checkedCount} / {lines.length}
        </span>
        <button className="btn" onClick={exportCsv} disabled={lines.length === 0}>
          导出 CSV
        </button>
        <button className="btn primary" onClick={() => window.print()} disabled={lines.length === 0}>
          打印 / 存 PDF
        </button>
      </div>

      {wallErrors.length > 0 && (
        <div className="issue error" style={{ marginBottom: 16 }}>
          <span className="code">!</span>
          <div>
            这面墙的线路还有 {wallErrors.length} 个规则问题（孔位冲突 / 缺岩点 / 颜色冲突等），
            建议回定线编辑页解决后再装点。
          </div>
        </div>
      )}

      {lines.length === 0 ? (
        <div className="empty-state">这面墙上还没有安放任何岩点，先去定线编辑页编线路</div>
      ) : (
        <>
          {/* 线路汇总 */}
          <div className="card" style={{ marginBottom: 20 }}>
            <div className="card-hd">线路汇总</div>
            <table className="grid">
              <thead>
                <tr>
                  <th>线路</th>
                  <th>颜色</th>
                  <th>难度</th>
                  <th className="num">岩点数</th>
                  <th>起步 / 完攀</th>
                  <th>备注</th>
                </tr>
              </thead>
              <tbody>
                {wallRoutes.map((r) => {
                  const starts = r.placements.filter((p) => p.role === 'start').length;
                  const finishes = r.placements.filter((p) => p.role === 'finish').length;
                  const bad = issues.some((i) => i.routeId === r.id && i.level === 'error');
                  return (
                    <tr key={r.id}>
                      <td>
                        <b>{r.name}</b>
                        {bad && <span className="badge red" style={{ marginLeft: 8 }}>有问题</span>}
                      </td>
                      <td>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <span className="swatch" style={{ background: COLOR_HEX[r.color] }} />
                          {COLOR_LABELS[r.color]}
                        </span>
                      </td>
                      <td className="mono">{r.grade}</td>
                      <td className="num">{r.placements.length}</td>
                      <td>
                        {starts} 个起步 / {finishes} 个完攀
                      </td>
                      <td style={{ color: 'var(--text-2)' }}>{r.note ?? '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* 按岩板分组 */}
          {groups.map(([panelId, panelLines]) => (
            <div key={panelId} className="manifest-group">
              <h3>
                {panelLines[0].panelName}
                <span style={{ fontWeight: 400, color: 'var(--text-2)', marginLeft: 10, fontSize: 13 }}>
                  {panelLines.length} 个装点任务
                </span>
              </h3>
              <div className="card">
                <table className="grid">
                  <thead>
                    <tr>
                      <th className="checklist-cell no-print">✓</th>
                      <th>孔位</th>
                      <th>坐标</th>
                      <th>线路</th>
                      <th>岩点 SKU</th>
                      <th>类型 / 尺寸</th>
                      <th>朝向</th>
                      <th>角色</th>
                    </tr>
                  </thead>
                  <tbody>
                    {panelLines.map((l) => {
                      const key = `${wall.id}:${l.holeId}`;
                      const done = !!checks[key];
                      return (
                        <tr key={key} style={done ? { opacity: 0.55 } : undefined}>
                          <td className="checklist-cell no-print">
                            <input
                              type="checkbox"
                              checked={done}
                              onChange={() => toggleCheck(key)}
                            />
                          </td>
                          <td className="mono">{l.holeId}</td>
                          <td className="mono">({l.x}, {l.y})</td>
                          <td>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                              <span className="swatch" style={{ background: COLOR_HEX[l.color] }} />
                              {l.routeName}
                              <span className="badge gray">{l.grade}</span>
                            </span>
                          </td>
                          <td className="mono">{l.sku}</td>
                          <td>
                            {HOLD_TYPE_LABELS[l.type]} · {l.sizeMm}mm
                          </td>
                          <td>
                            {l.direction === null ? (
                              <span className="badge gray">无朝向</span>
                            ) : (
                              <span className="badge blue">{directionLabel(l.direction)}（{l.direction}°）</span>
                            )}
                          </td>
                          <td>
                            <span className={`badge ${l.role === 'finish' ? 'amber' : l.role === 'start' ? 'green' : 'gray'}`}>
                              {l.role === 'start' ? '起步点' : l.role === 'finish' ? '完攀点' : '中途点'}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </>
      )}
    </div>
  );
}
