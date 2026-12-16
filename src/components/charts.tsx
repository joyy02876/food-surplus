"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

const grid = "#e5dfd2";
const tick = { fill: "#6f786f", fontSize: 11 };
const tooltipStyle = {
  background: "#fffcf6",
  border: "1px solid #e5dfd2",
  borderRadius: 12,
  fontSize: 12,
  color: "#1d221e",
  boxShadow: "0 8px 24px -18px rgba(23, 32, 26, 0.35)",
};
const legendStyle = { fontSize: 11, color: "#6f786f", paddingTop: 8 };

const NAVY = "#1f4066";
const FOREST = "#2a6952";
const SAGE = "#bcc6b1";
const AMBER = "#b07a25";
const DANGER = "#9f3a2f";

export function ConsumptionChart({
  data,
}: {
  data: Array<{ label: string; produced: number; consumed: number; discarded: number }>;
}) {
  return (
    <div className="h-[260px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 10, left: -14, bottom: 0 }}>
          <CartesianGrid stroke={grid} strokeDasharray="3 4" vertical={false} />
          <XAxis dataKey="label" tick={tick} tickLine={false} axisLine={{ stroke: grid }} interval="preserveStartEnd" />
          <YAxis tick={tick} tickLine={false} axisLine={false} />
          <Tooltip contentStyle={tooltipStyle} labelStyle={{ color: "#1d221e" }} />
          <Legend iconType="circle" iconSize={7} wrapperStyle={legendStyle} />
          <Line type="monotone" dataKey="produced" name="Produced" stroke={NAVY} strokeWidth={2.2} dot={{ r: 2.5, fill: NAVY, strokeWidth: 0 }} activeDot={{ r: 4 }} />
          <Line type="monotone" dataKey="consumed" name="Consumed" stroke={FOREST} strokeWidth={2.2} dot={{ r: 2.5, fill: FOREST, strokeWidth: 0 }} activeDot={{ r: 4 }} />
          <Line type="monotone" dataKey="discarded" name="Discarded" stroke={AMBER} strokeWidth={1.8} strokeDasharray="4 3" dot={{ r: 2, fill: AMBER, strokeWidth: 0 }} activeDot={{ r: 3.5 }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function WasteTrendChart({
  data,
}: {
  data: Array<{ label: string; wastePct: number; surplusPct: number }>;
}) {
  return (
    <div className="h-[260px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 10, left: -18, bottom: 0 }}>
          <CartesianGrid stroke={grid} strokeDasharray="3 4" vertical={false} />
          <XAxis dataKey="label" tick={tick} tickLine={false} axisLine={{ stroke: grid }} interval="preserveStartEnd" />
          <YAxis tick={tick} tickLine={false} axisLine={false} unit="%" />
          <Tooltip contentStyle={tooltipStyle} labelStyle={{ color: "#1d221e" }} formatter={(value, name) => [`${Number(value).toFixed(1)}%`, name]} />
          <Legend iconType="circle" iconSize={7} wrapperStyle={legendStyle} />
          <Line type="monotone" dataKey="surplusPct" name="Surplus % of production" stroke={SAGE} strokeWidth={2.2} dot={false} activeDot={{ r: 4 }} />
          <Line type="monotone" dataKey="wastePct" name="Discarded % of production" stroke={DANGER} strokeWidth={2.2} dot={false} activeDot={{ r: 4 }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function BudgetExpenditureChart({
  data,
  height = 260,
}: {
  data: Array<{ label: string; budget: number; expenditure: number; planned?: boolean }>;
  height?: number;
}) {
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 10, left: -6, bottom: 0 }}>
          <CartesianGrid stroke={grid} strokeDasharray="3 4" vertical={false} />
          <XAxis dataKey="label" tick={{ ...tick, fontSize: 10 }} tickLine={false} axisLine={{ stroke: grid }} interval={0} angle={-18} textAnchor="end" height={44} />
          <YAxis tick={tick} tickLine={false} axisLine={false} width={62} tickFormatter={(value) => `AED ${Math.round(Number(value) / 1000)}k`} />
          <Tooltip
            contentStyle={tooltipStyle}
            labelStyle={{ color: "#1d221e" }}
            formatter={(value, name) => [`AED ${Number(value).toLocaleString("en-US", { maximumFractionDigits: 0 })}`, name]}
          />
          <Legend iconType="circle" iconSize={7} wrapperStyle={legendStyle} />
          <Bar dataKey="budget" name="Daily budget" fill="#d8dfcf" radius={[5, 5, 0, 0]} maxBarSize={22} />
          <Bar dataKey="expenditure" name="Expenditure" radius={[5, 5, 0, 0]} maxBarSize={22}>
            {data.map((entry, index) => (
              <Cell key={`${entry.label}-${index}`} fill={entry.expenditure > entry.budget ? DANGER : entry.planned ? NAVY : FOREST} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function CategoryWasteBars({
  data,
}: {
  data: Array<{ category: string; cost: number; sharePct: number }>;
}) {
  if (data.length === 0) return null;
  const palette = [FOREST, NAVY, "#4b7a63", "#6b8f7d", AMBER, SAGE];
  return (
    <div className="h-[240px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 18, left: 8, bottom: 0 }}>
          <CartesianGrid stroke={grid} strokeDasharray="3 4" horizontal={false} />
          <XAxis type="number" tick={tick} tickLine={false} axisLine={false} tickFormatter={(value) => `AED ${Math.round(Number(value))}`} />
          <YAxis type="category" dataKey="category" tick={{ ...tick, fontSize: 11 }} tickLine={false} axisLine={false} width={112} />
          <Tooltip
            contentStyle={tooltipStyle}
            labelStyle={{ color: "#1d221e" }}
            formatter={(value) => [`AED ${Number(value).toFixed(2)}`, "Discarded value"]}
          />
          <Bar dataKey="cost" radius={[0, 6, 6, 0]} maxBarSize={22}>
            {data.map((entry, index) => (
              <Cell key={entry.category} fill={palette[index % palette.length]} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function EfficiencyTrendChart({
  data,
}: {
  data: Array<{ label: string; efficiencyPct: number; wastePct: number }>;
}) {
  return (
    <div className="h-[240px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 10, left: -18, bottom: 0 }}>
          <CartesianGrid stroke={grid} strokeDasharray="3 4" vertical={false} />
          <XAxis dataKey="label" tick={tick} tickLine={false} axisLine={{ stroke: grid }} interval="preserveStartEnd" />
          <YAxis tick={tick} tickLine={false} axisLine={false} unit="%" domain={[0, 100]} />
          <Tooltip contentStyle={tooltipStyle} labelStyle={{ color: "#1d221e" }} formatter={(value, name) => [`${Number(value).toFixed(1)}%`, name]} />
          <Legend iconType="circle" iconSize={7} wrapperStyle={legendStyle} />
          <Line type="monotone" dataKey="efficiencyPct" name="Efficiency (consumed ÷ produced)" stroke={FOREST} strokeWidth={2.2} dot={false} activeDot={{ r: 4 }} />
          <Line type="monotone" dataKey="wastePct" name="Waste (discarded ÷ produced)" stroke={AMBER} strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
