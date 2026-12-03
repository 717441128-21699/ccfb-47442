import { COLOR_HEX, HoldType } from '../types';

/** 根据岩点类型画不同的形状（以 0,0 为中心，半径约 r） */
export function HoldShape({
  type,
  r,
  fill,
}: {
  type: HoldType;
  r: number;
  fill: string;
}) {
  const stroke = 'rgba(0,0,0,0.35)';
  switch (type) {
    case 'jug':
      // 大圆 + 内凹弧线，像把手
      return (
        <g>
          <circle r={r} fill={fill} stroke={stroke} strokeWidth={2} />
          <path
            d={`M ${-r * 0.62} ${r * 0.15} Q 0 ${r * 0.72} ${r * 0.62} ${r * 0.15}`}
            fill="none"
            stroke={stroke}
            strokeWidth={3}
          />
        </g>
      );
    case 'crimp':
      // 窄长条
      return (
        <rect
          x={-r * 1.15}
          y={-r * 0.42}
          width={r * 2.3}
          height={r * 0.84}
          rx={r * 0.3}
          fill={fill}
          stroke={stroke}
          strokeWidth={2}
        />
      );
    case 'sloper':
      // 半圆斜面
      return (
        <path
          d={`M ${-r} ${r * 0.3} A ${r * 1.05} ${r * 1.05} 0 0 1 ${r} ${r * 0.3} Z`}
          fill={fill}
          stroke={stroke}
          strokeWidth={2}
        />
      );
    case 'pinch':
      // 竖椭圆
      return (
        <ellipse
          rx={r * 0.62}
          ry={r}
          fill={fill}
          stroke={stroke}
          strokeWidth={2}
        />
      );
    case 'pocket':
      // 圆环 + 中心洞
      return (
        <g>
          <circle r={r} fill={fill} stroke={stroke} strokeWidth={2} />
          <circle r={r * 0.38} fill="rgba(0,0,0,0.35)" />
        </g>
      );
    case 'volume':
      // 多边形造型块
      return (
        <polygon
          points={polygonPoints(r * 1.18, 6)}
          fill={fill}
          stroke={stroke}
          strokeWidth={2}
        />
      );
    default:
      return <circle r={r} fill={fill} stroke={stroke} strokeWidth={2} />;
  }
}

function polygonPoints(r: number, sides: number): string {
  const pts: string[] = [];
  for (let i = 0; i < sides; i++) {
    const a = (Math.PI * 2 * i) / sides - Math.PI / 2;
    pts.push(`${(Math.cos(a) * r).toFixed(1)},${(Math.sin(a) * r).toFixed(1)}`);
  }
  return pts.join(' ');
}

export { COLOR_HEX };
