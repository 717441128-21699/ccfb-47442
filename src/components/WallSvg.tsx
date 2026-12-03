import { useRef, useState } from 'react';
import {
  COLOR_HEX,
  Direction,
  HoldColor,
  HoldRole,
  HoldType,
  Placement,
  Wall,
  findHole,
} from '../types';
import { HoldShape } from './HoldShape';

export interface DecoratedPlacement extends Placement {
  routeId: string;
  routeName: string;
  color: HoldColor;
  specType: HoldType;
  specOriented: boolean;
  allowedDirections: Direction[];
  sizeMm: number;
  isCurrent: boolean;
}

interface WallSvgProps {
  wall: Wall;
  placements: DecoratedPlacement[];
  selectedHoleId: string | null;
  conflictHoleIds: Set<string>;
  onHoleClick: (holeId: string) => void;
  onHoldClick: (holeId: string, isCurrent: boolean) => void;
  onRotateDrag: (holeId: string, direction: Direction) => void;
}

const ALL_OPTS: Direction[] = [0, 45, 90, 135, 180, 225, 270, 315];
const ROLE_TEXT: Record<HoldRole, string> = { start: '起', finish: '完', middle: '' };
const ROLE_RING: Record<HoldRole, string> = {
  start: '#ffffff',
  finish: '#ffd84d',
  middle: 'transparent',
};

/** 屏幕坐标 -> 元素局部坐标（局部原点即孔心） */
function toLocalPoint(clientX: number, clientY: number, el: SVGGraphicsElement) {
  const ctm = el.getScreenCTM();
  if (!ctm) return null;
  return new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
}

/** 局部坐标角度：0 = 朝上，顺时针递增（SVG 的 y 向下，需取负） */
function pointAngle(pt: DOMPoint) {
  const deg = (Math.atan2(-pt.y, pt.x) * 180) / Math.PI;
  return (deg + 360) % 360;
}

function snapDirection(deg: number, options: Direction[]): Direction {
  let best = options[0];
  let bestDelta = 360;
  for (const d of options) {
    const delta = Math.min(Math.abs(deg - d), 360 - Math.abs(deg - d));
    if (delta < bestDelta) {
      bestDelta = delta;
      best = d;
    }
  }
  return best;
}

export default function WallSvg({
  wall,
  placements,
  selectedHoleId,
  conflictHoleIds,
  onHoleClick,
  onHoldClick,
  onRotateDrag,
}: WallSvgProps) {
  const [previewDir, setPreviewDir] = useState<{ holeId: string; dir: Direction } | null>(null);
  const dragRef = useRef<{
    holeId: string;
    options: Direction[];
    startAngle: number;
    moved: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);

  const byHole = new Map(placements.map((p) => [p.holeId, p]));

  const beginDrag = (e: React.PointerEvent, p: DecoratedPlacement, groupEl: SVGGraphicsElement) => {
    if (!p.isCurrent || !p.specOriented || p.direction === null) return;
    const pt = toLocalPoint(e.clientX, e.clientY, groupEl);
    if (!pt) return;
    e.preventDefault();
    groupEl.setPointerCapture(e.pointerId);
    dragRef.current = {
      holeId: p.holeId,
      options: p.allowedDirections.length ? p.allowedDirections : ALL_OPTS,
      startAngle: pointAngle(pt),
      moved: false,
    };
  };

  const moveDrag = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;
    const gEl = document.getElementById(
      `hold-${wall.id}-${drag.holeId}`,
    ) as SVGGraphicsElement | null;
    const pt = gEl ? toLocalPoint(e.clientX, e.clientY, gEl) : null;
    if (!pt) return;
    const angle = pointAngle(pt);
    const delta = Math.min(
      Math.abs(angle - drag.startAngle),
      360 - Math.abs(angle - drag.startAngle),
    );
    if (delta > 6) drag.moved = true;
    setPreviewDir({ holeId: drag.holeId, dir: snapDirection(angle, drag.options) });
  };

  const endDrag = () => {
    const drag = dragRef.current;
    if (!drag) return;
    if (drag.moved && previewDir) {
      onRotateDrag(drag.holeId, previewDir.dir);
      suppressClickRef.current = true;
    }
    dragRef.current = null;
    setPreviewDir(null);
  };

  return (
    <div className="wall-scroll card">
      <svg
        className="wall-svg"
        viewBox={`0 0 ${wall.width} ${wall.height}`}
        role="img"
        aria-label={wall.name}
      >
        {/* 岩板 */}
        {wall.panels.map((panel) => (
          <g key={panel.id}>
            <rect
              className="panel-rect"
              x={panel.x}
              y={panel.y}
              width={panel.width}
              height={panel.height}
              rx={8}
            />
            <text className="panel-label" x={panel.x + 28} y={panel.y + 52}>
              {panel.name}
            </text>
          </g>
        ))}

        {/* 螺丝孔 */}
        {wall.panels.map((panel) =>
          panel.holes.map((hole) => {
            const p = byHole.get(hole.id);
            const isConflict = conflictHoleIds.has(hole.id);
            const selected = selectedHoleId === hole.id;
            return (
              <g key={hole.id}>
                <circle
                  className={`hole ${p ? 'occupied-other' : 'available'}`}
                  cx={hole.x}
                  cy={hole.y}
                  r={p ? 9 : 11}
                  fill={isConflict ? '#e5484d' : undefined}
                  onClick={() => {
                    if (!p) onHoleClick(hole.id);
                  }}
                >
                  <title>
                    {`${panel.name} / ${hole.id} (${hole.x}, ${hole.y})` +
                      (p ? ` — ${p.routeName}` : '')}
                  </title>
                </circle>
                {selected && (
                  <circle className="hole selected-ring" cx={hole.x} cy={hole.y} r={18} />
                )}
              </g>
            );
          }),
        )}

        {/* 已安放的岩点 */}
        {placements.map((p) => {
          const hole = findHole(wall, p.holeId);
          if (!hole) return null;
          const dir = previewDir?.holeId === p.holeId ? previewDir.dir : p.direction;
          const radius = 26 + Math.min(22, p.sizeMm / 10);
          const fill = COLOR_HEX[p.color];
          return (
            <g
              key={`${p.routeId}-${p.holeId}`}
              id={`hold-${wall.id}-${p.holeId}`}
              className={`hold-group ${p.isCurrent ? 'current' : 'other'}`}
              transform={`translate(${hole.x} ${hole.y})`}
              onPointerDown={(e) => beginDrag(e, p, e.currentTarget)}
              onPointerMove={moveDrag}
              onPointerUp={endDrag}
              onClick={(e) => {
                e.stopPropagation();
                if (suppressClickRef.current) {
                  suppressClickRef.current = false;
                  return;
                }
                onHoldClick(p.holeId, p.isCurrent);
              }}
            >
              <g transform={dir === null ? undefined : `rotate(${dir})`}>
                <g className="hold-body">
                  <HoldShape type={p.specType} r={radius} fill={fill} />
                </g>
                {/* 朝向箭头：从孔心指向安装方向 */}
                {p.specOriented && dir !== null && (
                  <g
                    stroke={p.isCurrent ? '#1c2028' : 'rgba(28,32,40,0.55)'}
                    className="dir-arrow"
                  >
                    <line x1={0} y1={radius * 0.5} x2={0} y2={-radius - 10} />
                    <polyline points={`-8,${-radius - 2} 0,${-radius - 12} 8,${-radius - 2}`} />
                  </g>
                )}
              </g>
              {/* 角色标记不随岩点旋转 */}
              {p.role !== 'middle' && (
                <g>
                  <circle className="role-ring" r={radius + 12} stroke={ROLE_RING[p.role]} />
                  <text
                    className="role-tag"
                    y={-radius - 26}
                    fill={p.role === 'finish' ? '#8a6200' : '#1c2028'}
                    stroke="#fff"
                    strokeWidth={4}
                    paintOrder="stroke"
                  >
                    {ROLE_TEXT[p.role]}
                  </text>
                </g>
              )}
              <title>
                {`${p.routeName} · ${
                  p.role === 'start' ? '起步点' : p.role === 'finish' ? '完攀点' : '中途点'
                }${p.specOriented && dir !== null ? ` · ${dir}°` : ''}`}
              </title>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
