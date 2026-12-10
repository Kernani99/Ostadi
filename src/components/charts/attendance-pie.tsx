"use client";

import { Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";

const COLORS = ["hsl(var(--success))", "hsl(var(--destructive))"];

export default function AttendancePie({ present, absent }: { present: number; absent: number }) {
  const data = [
    { name: "حضور", value: present },
    { name: "غياب", value: absent },
  ];
  return (
    <ResponsiveContainer width="100%" height={200}>
      <PieChart>
        <Pie
          data={data}
          dataKey="value"
          nameKey="name"
          cx="50%"
          cy="50%"
          outerRadius={80}
          innerRadius={50}
          label={({ percent }) => `${(percent * 100).toFixed(0)}%`}
          labelLine={false}
          isAnimationActive={false}
        >
          {data.map((_, i) => <Cell key={i} fill={COLORS[i]} />)}
        </Pie>
        <Tooltip
          formatter={(value: number) => `${value.toFixed(1)}%`}
          contentStyle={{ direction: "rtl", background: "hsl(var(--popover))", border: "1px solid hsl(var(--border))", borderRadius: 8, color: "hsl(var(--popover-foreground))", fontSize: 13 }}
        />
        <Legend iconType="circle" />
      </PieChart>
    </ResponsiveContainer>
  );
}
