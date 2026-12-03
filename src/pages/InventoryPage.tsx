import { useMemo, useState } from 'react';
import {
  ALL_DIRECTIONS,
  COLOR_HEX,
  COLOR_LABELS,
  Direction,
  HoldColor,
  HoldType,
  HOLD_TYPE_LABELS,
} from '../types';
import { allowedDirectionsText, getStockStatuses } from '../rules';
import { useStore } from '../store';
import { totalHoldCount } from '../data/seed';

export default function InventoryPage() {
  const { data, setStock, addSpec, removeSpec, resetAll } = useStore();
  const [colorFilter, setColorFilter] = useState<HoldColor | 'all'>('all');
  const [typeFilter, setTypeFilter] = useState<HoldType | 'all'>('all');
  const [showForm, setShowForm] = useState(false);

  const statuses = useMemo(() => getStockStatuses(data), [data]);
  const filtered = statuses.filter(
    (s) =>
      (colorFilter === 'all' || s.spec.color === colorFilter) &&
      (typeFilter === 'all' || s.spec.type === typeFilter),
  );

  const shortageCount = statuses.filter((s) => s.shortage > 0).length;
  const usedSpecCount = statuses.filter((s) => s.used > 0).length;

  return (
    <div>
      <h1 className="page-title">岩点库存</h1>
      <p className="page-sub">
        每种岩点按「颜色 + 类型 + 尺寸」区分 SKU；库存数量可直接在表格里改，所有线路的用量自动统计。
      </p>

      <div className="summary-row">
        <div className="stat-tile">
          <div className="v">{data.holdSpecs.length}</div>
          <div className="k">SKU 种类</div>
        </div>
        <div className="stat-tile">
          <div className="v">{totalHoldCount(data.holdSpecs)}</div>
          <div className="k">岩点总数</div>
        </div>
        <div className="stat-tile">
          <div className="v">{usedSpecCount}</div>
          <div className="k">正在使用的 SKU</div>
        </div>
        <div className="stat-tile">
          <div className="v" style={{ color: shortageCount ? 'var(--danger)' : undefined }}>
            {shortageCount}
          </div>
          <div className="k">缺货 SKU</div>
        </div>
      </div>

      <div className="toolbar">
        <select value={colorFilter} onChange={(e) => setColorFilter(e.target.value as HoldColor | 'all')}>
          <option value="all">全部颜色</option>
          {(Object.keys(COLOR_LABELS) as HoldColor[]).map((c) => (
            <option key={c} value={c}>{COLOR_LABELS[c]}</option>
          ))}
        </select>
        <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as HoldType | 'all')}>
          <option value="all">全部类型</option>
          {(Object.keys(HOLD_TYPE_LABELS) as HoldType[]).map((t) => (
            <option key={t} value={t}>{HOLD_TYPE_LABELS[t]}</option>
          ))}
        </select>
        <div className="spacer" />
        <button className="btn primary" onClick={() => setShowForm((v) => !v)}>
          {showForm ? '收起新增表单' : '＋ 新增岩点'}
        </button>
        <button
          className="btn danger"
          onClick={() => {
            if (window.confirm('恢复演示数据会清掉你编辑的全部线路和库存改动，确定？')) {
              resetAll();
            }
          }}
        >
          恢复演示数据
        </button>
      </div>

      {showForm && <NewSpecForm onDone={() => setShowForm(false)} />}

      <div className="card">
        <table className="grid">
          <thead>
            <tr>
              <th>SKU</th>
              <th>颜色</th>
              <th>类型</th>
              <th className="num">尺寸 (mm)</th>
              <th>朝向要求</th>
              <th className="num">库存</th>
              <th className="num">已用</th>
              <th className="num">剩余</th>
              <th>状态</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {filtered.map(({ spec, used, remaining, shortage }) => (
              <tr key={spec.id}>
                <td className="mono">{spec.sku}</td>
                <td>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <span className="swatch" style={{ background: COLOR_HEX[spec.color] }} />
                    {COLOR_LABELS[spec.color]}
                  </span>
                </td>
                <td>{HOLD_TYPE_LABELS[spec.type]}</td>
                <td className="num">{spec.sizeMm}</td>
                <td>{allowedDirectionsText(spec)}</td>
                <td className="num">
                  <div className="stock-cell" style={{ justifyContent: 'flex-end' }}>
                    <input
                      type="number"
                      min={0}
                      value={spec.stock}
                      onChange={(e) => setStock(spec.id, Number(e.target.value))}
                    />
                  </div>
                </td>
                <td className="num">{used}</td>
                <td className="num" style={{ color: remaining < 0 ? 'var(--danger)' : undefined }}>
                  {remaining}
                </td>
                <td>
                  {shortage > 0 ? (
                    <span className="badge red">缺 {shortage} 个</span>
                  ) : remaining === 0 ? (
                    <span className="badge amber">用尽</span>
                  ) : (
                    <span className="badge green">充足</span>
                  )}
                </td>
                <td>
                  <button
                    className="btn sm danger"
                    disabled={used > 0}
                    title={used > 0 ? '正在线路中使用，不能删除' : '删除该 SKU'}
                    onClick={() => {
                      const r = removeSpec(spec.id);
                      if (!r.ok) window.alert(r.error);
                    }}
                  >
                    删除
                  </button>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={10}>
                  <div className="empty-state">没有符合筛选条件的岩点</div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function NewSpecForm({ onDone }: { onDone: () => void }) {
  const { addSpec } = useStore();
  const [color, setColor] = useState<HoldColor>('red');
  const [type, setType] = useState<HoldType>('jug');
  const [sizeMm, setSizeMm] = useState(150);
  const [oriented, setOriented] = useState(false);
  const [dirs, setDirs] = useState<Direction[]>([0]);
  const [stock, setStock] = useState(4);

  const toggleDir = (d: Direction) => {
    setDirs((prev) =>
      prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d].sort((a, b) => a - b),
    );
  };

  const submit = () => {
    if (oriented && dirs.length === 0) {
      window.alert('有朝向的岩点至少要选一个允许方向');
      return;
    }
    addSpec({ color, type, sizeMm, oriented, allowedDirections: oriented ? dirs : [], stock });
    onDone();
  };

  return (
    <div className="card" style={{ marginBottom: 16 }}>
      <div className="card-hd">新增岩点 SKU</div>
      <div className="card-bd" style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <label className="field">
          <b>颜色</b>
          <select value={color} onChange={(e) => setColor(e.target.value as HoldColor)}>
            {(Object.keys(COLOR_LABELS) as HoldColor[]).map((c) => (
              <option key={c} value={c}>{COLOR_LABELS[c]}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <b>类型</b>
          <select value={type} onChange={(e) => setType(e.target.value as HoldType)}>
            {(Object.keys(HOLD_TYPE_LABELS) as HoldType[]).map((t) => (
              <option key={t} value={t}>{HOLD_TYPE_LABELS[t]}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <b>尺寸 (mm)</b>
          <input type="number" min={20} max={500} value={sizeMm}
            onChange={(e) => setSizeMm(Number(e.target.value))} />
        </label>
        <label className="field">
          <b>库存数量</b>
          <input type="number" min={0} value={stock}
            onChange={(e) => setStock(Number(e.target.value))} />
        </label>
        <label className="field" style={{ justifyContent: 'flex-end' }}>
          <b style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <input type="checkbox" checked={oriented}
              onChange={(e) => setOriented(e.target.checked)} />
            有朝向要求
          </b>
        </label>
        {oriented && (
          <label className="field" style={{ minWidth: 260 }}>
            <b>允许方向（可多选）</b>
            <div className="direction-grid" style={{ gridTemplateColumns: 'repeat(8, 1fr)' }}>
              {ALL_DIRECTIONS.map((d) => (
                <button
                  key={d}
                  type="button"
                  className={`btn sm ${dirs.includes(d) ? 'on' : ''}`}
                  onClick={() => toggleDir(d)}
                >
                  {d}°
                </button>
              ))}
            </div>
          </label>
        )}
        <button className="btn primary" onClick={submit}>保存岩点</button>
      </div>
    </div>
  );
}
