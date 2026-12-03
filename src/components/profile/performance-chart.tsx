import { formatSignedCents } from "@/lib/finance/money";
import { formatDate } from "@/lib/format";

export function PerformanceChart({
  series,
  currencySymbol = "$",
}: {
  series: { date: string; cumulativeCents: number }[];
  currencySymbol?: string;
}) {
  if (series.length < 1) {
    return (
      <div className="flex h-44 items-center justify-center rounded-xl border border-dashed border-border text-xs text-muted-foreground">
        Complete a session to start your performance graph.
      </div>
    );
  }

  const width = 640;
  const height = 176;
  const paddingX = 8;
  const paddingY = 16;
  const values = [0, ...series.map((point) => point.cumulativeCents)];
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;

  const points = series.map((point, index) => {
    const x =
      series.length === 1
        ? width / 2
        : paddingX + (index / (series.length - 1)) * (width - paddingX * 2);
    const y = paddingY + (1 - (point.cumulativeCents - min) / range) * (height - paddingY * 2);
    return { x, y };
  });

  const zeroY = paddingY + (1 - (0 - min) / range) * (height - paddingY * 2);
  const line = points.map((point) => `${point.x},${point.y}`).join(" ");
  const area = `${points[0]!.x},${zeroY} ${line} ${points[points.length - 1]!.x},${zeroY}`;
  const final = series[series.length - 1]!.cumulativeCents;
  const tone = final >= 0 ? "#3ddc84" : "#ff5d6c";

  return (
    <div>
      <div className="relative h-44 w-full">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-full w-full overflow-visible"
          preserveAspectRatio="none"
          role="img"
          aria-label="Cumulative net profit over completed sessions"
        >
          <defs>
            <linearGradient id="profile-chart-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={tone} stopOpacity="0.22" />
              <stop offset="100%" stopColor={tone} stopOpacity="0" />
            </linearGradient>
          </defs>
          <line
            x1={paddingX}
            y1={zeroY}
            x2={width - paddingX}
            y2={zeroY}
            stroke="#3a3f49"
            strokeWidth="1"
            strokeDasharray="4 5"
          />
          <polygon points={area} fill="url(#profile-chart-fill)" />
          <polyline
            points={line}
            fill="none"
            stroke={tone}
            strokeWidth="2.5"
            strokeLinejoin="round"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
          {points.map((point, index) => (
            <circle
              key={index}
              cx={point.x}
              cy={point.y}
              r={series.length > 30 ? 1.5 : 2.5}
              fill={tone}
            />
          ))}
        </svg>
      </div>
      <div className="mt-2 flex items-center justify-between text-[10px] text-muted-foreground">
        <span>{formatDate(series[0]!.date)}</span>
        <span className="numeral font-semibold text-foreground">
          {formatSignedCents(final, currencySymbol)}
        </span>
        <span>{formatDate(series[series.length - 1]!.date)}</span>
      </div>
    </div>
  );
}
