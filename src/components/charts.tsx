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

export function PrepConsumedChart({
  data,
}: {
  data: Array<{ label: string; prepared: number; consumed: number }>;
}) {
  return (
    <div className="h-[260px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
          <CartesianGrid stroke={grid} strokeDasharray="3 4" vertical={false} />
          <XAxis dataKey="label" tick={tick} tickLine={false} axisLine={{ stroke: grid }} />
          <YAxis tick={tick} tickLine={false} axisLine={false} />
          <Tooltip contentStyle={tooltipStyle} labelStyle={{ color: "#1d221e" }} />
          <Legend
            iconType="circle"
            iconSize={7}
            wrapperStyle={{ fontSize: 11, color: "#6f786f", paddingTop: 8 }}
          />
          <Line
            type="monotone"
            dataKey="prepared"
            name="Prepared (portions)"
            stroke="#1e5140"
            strokeWidth={2}
            dot={{ r: 2.5, fill: "#1e5140", strokeWidth: 0 }}
            activeDot={{ r: 4 }}
          />
          <Line
            type="monotone"
            dataKey="consumed"
            name="Consumed (portions)"
            stroke="#bcc6b1"
            strokeWidth={2}
            dot={{ r: 2.5, fill: "#bcc6b1", strokeWidth: 0 }}
            activeDot={{ r: 4 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function SurplusBars({ data }: { data: Array<{ name: string; kg: number }> }) {
  return (
    <div className="h-[240px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
          <CartesianGrid stroke={grid} strokeDasharray="3 4" vertical={false} />
          <XAxis dataKey="name" tick={tick} tickLine={false} axisLine={{ stroke: grid }} />
          <YAxis tick={tick} tickLine={false} axisLine={false} unit=" kg" />
          <Tooltip
            contentStyle={tooltipStyle}
            labelStyle={{ color: "#1d221e" }}
            formatter={(value) => [`${Number(value).toFixed(1)} kg`, "Surplus"]}
          />
          <Bar dataKey="kg" radius={[6, 6, 0, 0]} maxBarSize={46}>
            {data.map((entry, index) => (
              <Cell key={entry.name} fill={index === 0 ? "#1e5140" : "#3f8567"} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function SimulatorBars({
  data,
}: {
  data: Array<{ name: string; habit: number; plan: number }>;
}) {
  return (
    <div className="h-[230px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
          <CartesianGrid stroke={grid} strokeDasharray="3 4" vertical={false} />
          <XAxis
            dataKey="name"
            tick={{ ...tick, fontSize: 10 }}
            tickLine={false}
            axisLine={{ stroke: grid }}
            interval={0}
          />
          <YAxis tick={tick} tickLine={false} axisLine={false} />
          <Tooltip contentStyle={tooltipStyle} labelStyle={{ color: "#1d221e" }} />
          <Legend
            iconType="circle"
            iconSize={7}
            wrapperStyle={{ fontSize: 11, color: "#6f786f", paddingTop: 8 }}
          />
          <Bar dataKey="habit" name="Current habit" fill="#d8dfcf" radius={[5, 5, 0, 0]} maxBarSize={26} />
          <Bar dataKey="plan" name="FoodWise plan" fill="#1e5140" radius={[5, 5, 0, 0]} maxBarSize={26} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
