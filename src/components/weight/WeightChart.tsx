import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { WeightUnit } from "@/lib/weightUnits";
import type { ChartPoint } from "./weightView";

const TICK = { fontSize: 12, fill: "var(--mute)" };

export function WeightChart({ points, unit }: Readonly<{ points: ChartPoint[]; unit: WeightUnit }>) {
  return (
    <div className="weight-chart" role="img" aria-label={`Weight in ${unit} over the last ${points.length} entries`}>
      <ResponsiveContainer width="100%" height={200}>
        <AreaChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id="weight-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--spice)" stopOpacity={0.7} />
              <stop offset="100%" stopColor="var(--spice)" stopOpacity={0.05} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="var(--hair)" strokeDasharray="3 4" vertical={false} />
          <XAxis dataKey="date" tick={TICK} tickLine={false} axisLine={false} minTickGap={24} />
          <YAxis domain={["dataMin - 2", "dataMax + 2"]} tick={TICK} tickLine={false} axisLine={false} width={44} />
          <Tooltip
            formatter={(value) => [`${value} ${unit}`, "Weight"]}
            contentStyle={{
              background: "var(--panel)",
              border: "2px solid var(--edge)",
              borderRadius: 0,
              color: "var(--ink)",
              fontSize: 13,
            }}
            labelStyle={{ color: "var(--mute)" }}
            itemStyle={{ color: "var(--ink)" }}
          />
          <Area
            type="monotone"
            dataKey="weight"
            stroke="var(--lead)"
            strokeWidth={3}
            fill="url(#weight-fill)"
            dot={{ r: 4, stroke: "var(--lead)", strokeWidth: 2, fill: "var(--panel)" }}
            activeDot={{ r: 6, fill: "var(--lead)" }}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
