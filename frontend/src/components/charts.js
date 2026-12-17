/** Shared chart styling so every chart reads the same in light and dark themes. */
export const CHART_COLORS = {
  revenue: "#3B82F6",
  profit: "#10B981",
  costs: "#EF4444",
  orders: "#8B5CF6",
  accent: "#F59E0B",
};

export const SERIES_COLORS = [
  "#3B82F6",
  "#8B5CF6",
  "#10B981",
  "#F59E0B",
  "#EC4899",
  "#14B8A6",
  "#F97316",
  "#64748B",
];

// Mid-grey reads on both white and slate backgrounds.
export const axisTick = { fontSize: 12, fill: "#94A3B8" };
export const gridProps = { strokeDasharray: "3 3", vertical: false, stroke: "#94A3B8", strokeOpacity: 0.25 };

export const tooltipProps = {
  contentStyle: {
    backgroundColor: "#1E293B",
    border: "1px solid #334155",
    borderRadius: 8,
    color: "#F8FAFC",
    fontSize: 12,
  },
  itemStyle: { color: "#F8FAFC" },
  labelStyle: { color: "#CBD5E1", fontWeight: 600, marginBottom: 4 },
  cursor: { fill: "#94A3B8", fillOpacity: 0.12 },
};
