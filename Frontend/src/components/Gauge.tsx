interface GaugeProps {
  label: string;
  value: number;
  min?: number;
  max: number;
  displayValue: string;
  color: string;
}

const SIZE = 140;
const R = 56;
const CX = SIZE / 2;
const CY = SIZE / 2 + 8;

function polarToCartesian(angleDeg: number) {
  const rad = (angleDeg * Math.PI) / 180;
  return { x: CX + R * Math.cos(rad), y: CY - R * Math.sin(rad) };
}

function arcPath(startAngle: number, endAngle: number) {
  const start = polarToCartesian(startAngle);
  const end = polarToCartesian(endAngle);
  const largeArc = startAngle - endAngle > 180 ? 1 : 0;
  return `M ${start.x} ${start.y} A ${R} ${R} 0 ${largeArc} 1 ${end.x} ${end.y}`;
}

export default function Gauge({ label, value, min = 0, max, displayValue, color }: GaugeProps) {
  const pct = Math.min(1, Math.max(0, (value - min) / (max - min || 1)));
  const needleAngle = 180 - 180 * pct;
  const needleEnd = polarToCartesian(needleAngle);

  return (
    <div className="card flex flex-col items-center p-5">
      <p className="self-start text-sm font-medium text-ink-500">{label}</p>
      <svg width={SIZE} height={SIZE / 2 + 24} viewBox={`0 0 ${SIZE} ${SIZE / 2 + 24}`}>
        <path d={arcPath(180, 0)} fill="none" stroke="#e2e8f0" strokeWidth={10} strokeLinecap="round" />
        <path d={arcPath(180, needleAngle)} fill="none" stroke={color} strokeWidth={10} strokeLinecap="round" />
        <line x1={CX} y1={CY} x2={needleEnd.x} y2={needleEnd.y} stroke="#1e293b" strokeWidth={2.5} strokeLinecap="round" />
        <circle cx={CX} cy={CY} r={4} fill="#1e293b" />
      </svg>
      <p className="-mt-1 text-xl font-semibold text-ink-900">{displayValue}</p>
      <div className="mt-1 flex w-full justify-between text-[11px] text-ink-500">
        <span>{min}</span>
        <span>{max}</span>
      </div>
    </div>
  );
}
