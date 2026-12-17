import { useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { DollarSign, Percent, Receipt, ShoppingBag } from "lucide-react";
import { CHART_COLORS, SERIES_COLORS, axisTick, gridProps, tooltipProps } from "../components/charts";
import {
  Badge,
  Card,
  EmptyState,
  ErrorNote,
  PageHeader,
  PeriodSelect,
  StatCard,
  Table,
  Td,
  Th,
  Trend,
  rowClass,
} from "../components/ui";
import { useApiData } from "../hooks/useApiData";
import {
  formatCompactCurrency,
  formatCurrency,
  formatDate,
  formatNumber,
  formatRange,
} from "../utils/format";

// How finely the trend chart is drawn for each period.
const INTERVALS = {
  last_90_days: "week",
  this_quarter: "week",
  this_year: "month",
  last_12_months: "month",
};
const SINGLE_DAY = new Set(["today", "yesterday"]);
const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export default function Analytics() {
  const [period, setPeriod] = useState("last_30_days");
  const [branchId, setBranchId] = useState("");

  const query = `period=${period}${branchId ? `&branchId=${branchId}` : ""}`;
  const { data: branchList } = useApiData("/api/branches", { branches: [] });
  const { data: summary, error } = useApiData(`/api/sales/summary?${query}`, null);
  const { data: series } = useApiData(
    `/api/sales/timeseries?${query}&interval=${INTERVALS[period] ?? "day"}`,
    [],
  );
  const { data: hourly } = useApiData(`/api/sales/hourly?${query}`, []);
  const { data: heatmap } = useApiData(`/api/sales/heatmap?${branchId ? `branchId=${branchId}` : ""}`, []);
  const { data: categories } = useApiData(`/api/sales/categories?${query}`, []);
  const { data: channels } = useApiData(`/api/sales/channels?${query}`, []);
  const { data: payments } = useApiData(`/api/sales/payments?${query}`, []);
  const { data: topProducts } = useApiData(`/api/sales/top-products?${query}&limit=8`, []);
  const { data: forecast } = useApiData(
    `/api/sales/forecast${branchId ? `?branchId=${branchId}` : ""}`,
    null,
  );
  const { data: monthly } = useApiData("/api/dashboard/monthly", []);

  const comparison = summary ? `vs ${formatRange(summary.previousRange)}` : "";

  return (
    <div className="space-y-6">
      <PageHeader title="Sales Analytics" subtitle={summary ? formatRange(summary.range) : "Loading…"}>
        <select
          value={branchId}
          onChange={(event) => setBranchId(event.target.value)}
          aria-label="Branch"
          className="rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-gray-700 dark:text-white"
        >
          <option value="">All branches</option>
          {branchList.branches.map((branch) => (
            <option key={branch.id} value={branch.id}>
              {branch.name}
            </option>
          ))}
        </select>
        <PeriodSelect value={period} onChange={setPeriod} />
      </PageHeader>

      <ErrorNote message={error} />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Revenue"
          value={formatCurrency(summary?.revenue)}
          change={summary?.change.revenue}
          comparison={comparison}
          icon={DollarSign}
        />
        <StatCard
          label="Orders"
          value={formatNumber(summary?.orders)}
          change={summary?.change.orders}
          comparison={comparison}
          icon={Receipt}
        />
        <StatCard
          label="Average order"
          value={formatCurrency(summary?.avgOrderValue)}
          change={summary?.change.avgOrderValue}
          comparison={comparison}
          icon={ShoppingBag}
        />
        <StatCard
          label="Gross margin"
          value={`${summary?.grossMarginPct ?? 0}%`}
          change={summary?.change.grossMarginPts}
          changeSuffix=" pts"
          comparison={comparison}
          icon={Percent}
        />
      </div>

      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <Figure label="Gross profit" value={formatCurrency(summary.grossProfit)} />
          <Figure label="Items per order" value={summary.itemsPerOrder} />
          <Figure label="GST collected" value={formatCurrency(summary.gst)} />
          <Figure label="Surcharges" value={formatCurrency(summary.surcharges)} />
          <Figure label="Discounts given" value={formatCurrency(summary.discounts)} />
          <Figure label="Member orders" value={`${summary.memberOrderPct}%`} />
        </div>
      )}

      {!SINGLE_DAY.has(period) && (
        <Card
          title="Revenue and gross profit"
          subtitle="Revenue is what customers paid, GST included. Gross profit is after GST and the cost of goods."
        >
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={series}>
                <CartesianGrid {...gridProps} />
                <XAxis dataKey="label" axisLine={false} tickLine={false} tick={axisTick} minTickGap={24} />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={formatCompactCurrency}
                  tick={axisTick}
                  width={52}
                />
                <Tooltip {...tooltipProps} formatter={(value) => formatCurrency(value)} />
                <Legend />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  stroke={CHART_COLORS.revenue}
                  fill={CHART_COLORS.revenue}
                  fillOpacity={0.15}
                  strokeWidth={2}
                  name="Revenue"
                />
                <Area
                  type="monotone"
                  dataKey="grossProfit"
                  stroke={CHART_COLORS.profit}
                  fill={CHART_COLORS.profit}
                  fillOpacity={0.15}
                  strokeWidth={2}
                  name="Gross profit"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card title="Through the day" subtitle="Average sales per trading day, by hour">
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={hourly}>
                <CartesianGrid {...gridProps} />
                <XAxis
                  dataKey="time"
                  axisLine={false}
                  tickLine={false}
                  tick={axisTick}
                  interval={0}
                  angle={-30}
                  textAnchor="end"
                  height={44}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={formatCompactCurrency}
                  tick={axisTick}
                  width={52}
                />
                <Tooltip
                  {...tooltipProps}
                  formatter={(value, name) => (name === "Orders" ? value : formatCurrency(value))}
                />
                <Bar dataKey="sales" fill={CHART_COLORS.orders} radius={[4, 4, 0, 0]} name="Sales" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card title="Busiest times" subtitle="Average sales by weekday and hour over the last 90 days">
          <Heatmap cells={heatmap} />
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card title="By category">
          <MixChart rows={categories} />
        </Card>
        <Card title="By channel">
          <MixBars rows={channels} />
        </Card>
        <Card title="By payment method">
          <MixBars rows={payments} />
        </Card>
      </div>

      <Card
        title="Best sellers"
        subtitle={comparison ? `Unit change ${comparison}` : undefined}
        padded={false}
      >
        {topProducts.length === 0 ? (
          <EmptyState title="No sales in this period" />
        ) : (
          <Table label="Products">
            <thead>
              <tr>
                <Th>Product</Th>
                <Th>Category</Th>
                <Th align="right">Units</Th>
                <Th align="right">Revenue</Th>
                <Th align="right">Gross profit</Th>
                <Th align="right">Margin</Th>
                <Th align="right">Share</Th>
                <Th align="right">Change</Th>
              </tr>
            </thead>
            <tbody>
              {topProducts.map((product) => (
                <tr key={product.name} className={rowClass}>
                  <Td className="font-medium text-gray-900 dark:text-white">{product.name}</Td>
                  <Td>
                    <Badge>{product.category}</Badge>
                  </Td>
                  <Td align="right">{formatNumber(product.units)}</Td>
                  <Td align="right">{formatCurrency(product.revenue)}</Td>
                  <Td align="right">{formatCurrency(product.grossProfit)}</Td>
                  <Td align="right">{product.marginPct}%</Td>
                  <Td align="right">{product.sharePct}%</Td>
                  <Td align="right">
                    <Trend value={product.unitsChangePct} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      {forecast && <ForecastCard forecast={forecast} />}

      <Card title="Revenue and net profit by month" subtitle="All branches, from the profit and loss ledger">
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={monthly}>
              <CartesianGrid {...gridProps} />
              <XAxis dataKey="label" axisLine={false} tickLine={false} tick={axisTick} />
              <YAxis
                axisLine={false}
                tickLine={false}
                tickFormatter={formatCompactCurrency}
                tick={axisTick}
                width={52}
              />
              <Tooltip {...tooltipProps} formatter={(value) => formatCurrency(value)} />
              <Legend />
              <Bar dataKey="revenue" fill={CHART_COLORS.revenue} radius={[4, 4, 0, 0]} name="Revenue" />
              <Bar dataKey="expenses" fill={CHART_COLORS.costs} radius={[4, 4, 0, 0]} name="Expenses" />
              <Bar dataKey="profit" fill={CHART_COLORS.profit} radius={[4, 4, 0, 0]} name="Net profit" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>
    </div>
  );
}

function Figure({ label, value }) {
  return (
    <div className="bg-white dark:bg-slate-800 px-4 py-3 rounded-xl border border-gray-200 dark:border-slate-700">
      <p className="text-[11px] uppercase tracking-wide text-gray-600 dark:text-slate-400">{label}</p>
      <p className="text-sm font-bold text-gray-900 dark:text-white tabular-nums mt-0.5">{value}</p>
    </div>
  );
}

/** Weekday-by-hour grid; the darker the cell, the more is sold in that hour. */
function Heatmap({ cells }) {
  const { hours, lookup, peak } = useMemo(() => {
    const byKey = new Map(cells.map((cell) => [`${cell.dayOfWeek}-${cell.hour}`, cell]));
    return {
      hours: [...new Set(cells.map((cell) => cell.hour))].sort((a, b) => a - b),
      lookup: byKey,
      peak: Math.max(1, ...cells.map((cell) => cell.revenue)),
    };
  }, [cells]);

  if (!cells.length) return <EmptyState title="Not enough history yet" />;
  const hourLabel = (hour) => `${hour % 12 || 12}${hour < 12 ? "am" : "pm"}`;

  return (
    <div className="overflow-x-auto" role="region" aria-label="Sales by weekday and hour" tabIndex={0}>
      <table className="w-full border-separate border-spacing-1 text-xs">
        <thead>
          <tr>
            <th className="w-10" />
            {hours.map((hour) => (
              <th key={hour} scope="col" className="font-normal text-gray-600 dark:text-slate-300 pb-1">
                {hourLabel(hour)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {WEEKDAY_ORDER.map((day) => (
            <tr key={day}>
              <th scope="row" className="text-left font-medium text-gray-600 dark:text-slate-300 pr-2">
                {WEEKDAY_NAMES[day]}
              </th>
              {hours.map((hour) => {
                const cell = lookup.get(`${day}-${hour}`);
                const strength = cell ? cell.revenue / peak : 0;
                return (
                  <td
                    key={hour}
                    title={
                      cell
                        ? `${WEEKDAY_NAMES[day]} ${hourLabel(hour)}: ${formatCurrency(cell.revenue)} from ${cell.orders} orders`
                        : "Closed"
                    }
                    className="h-7 min-w-[26px] rounded"
                    style={{
                      backgroundColor: cell ? `rgba(59, 130, 246, ${0.08 + strength * 0.92})` : "transparent",
                    }}
                  />
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-xs text-gray-500 dark:text-slate-400 mt-2">Hover a cell for the figures.</p>
    </div>
  );
}

function MixChart({ rows }) {
  if (!rows.length) return <EmptyState title="No sales in this period" />;
  return (
    <>
      <div className="h-44">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={rows}
              dataKey="revenue"
              nameKey="name"
              cx="50%"
              cy="50%"
              innerRadius={45}
              outerRadius={75}
              paddingAngle={2}
            >
              {rows.map((row, index) => (
                <Cell key={row.name} fill={SERIES_COLORS[index % SERIES_COLORS.length]} />
              ))}
            </Pie>
            <Tooltip {...tooltipProps} formatter={(value) => formatCurrency(value)} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className="space-y-1.5 mt-3">
        {rows.map((row, index) => (
          <li key={row.name} className="flex items-center justify-between text-sm gap-2">
            <span className="flex items-center text-gray-700 dark:text-slate-300 min-w-0">
              <span
                className="w-2.5 h-2.5 rounded-full mr-2 shrink-0"
                style={{ backgroundColor: SERIES_COLORS[index % SERIES_COLORS.length] }}
              />
              <span className="truncate">{row.name}</span>
            </span>
            <span className="text-gray-600 dark:text-slate-400 tabular-nums shrink-0">
              {row.sharePct}% · {row.marginPct}% margin
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

function MixBars({ rows }) {
  if (!rows.length) return <EmptyState title="No sales in this period" />;
  return (
    <ul className="space-y-3">
      {rows.map((row, index) => (
        <li key={row.key}>
          <div className="flex justify-between text-sm mb-1 gap-2">
            <span className="text-gray-700 dark:text-slate-300 font-medium">{row.name}</span>
            <span className="text-gray-900 dark:text-white font-semibold tabular-nums">
              {formatCurrency(row.revenue)}
            </span>
          </div>
          <div className="w-full bg-gray-100 dark:bg-slate-700 rounded-full h-2">
            <div
              className="h-2 rounded-full"
              style={{
                width: `${row.sharePct}%`,
                backgroundColor: SERIES_COLORS[index % SERIES_COLORS.length],
              }}
            />
          </div>
          <p className="text-xs text-gray-600 dark:text-slate-400 mt-1">
            {row.sharePct}% of sales · {formatNumber(row.orders)} orders · {formatCurrency(row.avgOrderValue)}{" "}
            average
          </p>
        </li>
      ))}
    </ul>
  );
}

function ForecastCard({ forecast }) {
  const data = forecast.days.map((day) => ({ ...day, band: [day.low, day.high] }));
  return (
    <Card
      title="Next 7 days"
      subtitle={`${forecast.method}. Recent trend ${forecast.trendPct >= 0 ? "+" : ""}${forecast.trendPct}%.`}
      action={
        <div className="text-right shrink-0">
          <p className="text-xs text-gray-600 dark:text-slate-400">Expected total</p>
          <p className="text-lg font-bold text-gray-900 dark:text-white tabular-nums">
            {formatCurrency(forecast.weekTotal)}
          </p>
        </div>
      }
    >
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data}>
            <CartesianGrid {...gridProps} />
            <XAxis dataKey="label" axisLine={false} tickLine={false} tick={axisTick} />
            <YAxis
              axisLine={false}
              tickLine={false}
              tickFormatter={formatCompactCurrency}
              tick={axisTick}
              width={52}
              domain={["auto", "auto"]}
            />
            <Tooltip
              {...tooltipProps}
              labelFormatter={(_, points) => {
                const day = points?.[0]?.payload;
                return day
                  ? `${formatDate(day.date, { weekday: "long", day: "numeric", month: "short" })}${day.holidayName ? ` · ${day.holidayName}` : ""}`
                  : "";
              }}
              formatter={(value, name) => [
                Array.isArray(value)
                  ? `${formatCurrency(value[0])} – ${formatCurrency(value[1])}`
                  : formatCurrency(value),
                name,
              ]}
            />
            <Legend />
            <Area
              type="monotone"
              dataKey="band"
              stroke="none"
              fill={CHART_COLORS.revenue}
              fillOpacity={0.15}
              name="Likely range"
            />
            <Line
              type="monotone"
              dataKey="predicted"
              stroke={CHART_COLORS.revenue}
              strokeWidth={3}
              dot={{ r: 4 }}
              name="Forecast"
            />
            <Line
              type="monotone"
              dataKey="actual"
              stroke={CHART_COLORS.profit}
              strokeWidth={0}
              dot={{ r: 5 }}
              name="Actual so far"
              connectNulls={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}
