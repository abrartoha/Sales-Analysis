import { useCallback } from "react";
import { Link } from "react-router-dom";
import {
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowRight,
  BrainCircuit,
  DollarSign,
  Package,
  Percent,
  Receipt,
  ShoppingBag,
  TrendingDown,
  TrendingUp,
  UserCheck,
  Users,
} from "lucide-react";
import { CHART_COLORS, axisTick, gridProps, tooltipProps } from "../components/charts";
import { Card, EmptyState, PageHeader, StatCard, Trend } from "../components/ui";
import { useApiData } from "../hooks/useApiData";
import { useAutoRefresh } from "../hooks/useAutoRefresh";
import { formatCompactCurrency, formatCurrency, formatDate, formatNumber } from "../utils/format";

export default function Dashboard() {
  const { data: summary, refetch: refetchSummary } = useApiData("/api/dashboard/summary", {});
  const { data: today, refetch: refetchToday } = useApiData("/api/sales/summary?period=today", null);
  const { data: branches, refetch: refetchBranches } = useApiData("/api/branches?period=today", {
    branches: [],
  });
  const { data: topToday, refetch: refetchTop } = useApiData(
    "/api/sales/top-products?period=today&limit=5",
    [],
  );
  const { data: lastSevenDays } = useApiData("/api/sales/timeseries?period=last_7_days", []);
  const { data: incomeByCategory } = useApiData("/api/dashboard/by-category", []);
  const { data: topIncome } = useApiData("/api/dashboard/top-income", []);
  const { data: suggestions } = useApiData("/api/suggestions", []);

  // Sales arrive all day, so the "today" figures refresh every minute.
  useAutoRefresh(
    useCallback(() => {
      refetchSummary();
      refetchToday();
      refetchBranches();
      refetchTop();
    }, [refetchSummary, refetchToday, refetchBranches, refetchTop]),
  );

  const sameTime = today?.comparedToSameTimeOfDay ? "vs same time last week" : "vs last week";
  const largestIncome = topIncome[0]?.total || 1;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        subtitle={
          summary.asOf
            ? `${formatDate(summary.asOf, { weekday: "long", day: "numeric", month: "long", year: "numeric" })} · ${branches.branches.length} branches`
            : "Loading…"
        }
      />

      <section aria-label="Today">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-slate-400 mb-2">
          Today so far
        </h2>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            label="Sales"
            value={formatCurrency(today?.revenue)}
            change={today?.change.revenue}
            comparison={sameTime}
            icon={DollarSign}
          />
          <StatCard
            label="Orders"
            value={formatNumber(today?.orders)}
            change={today?.change.orders}
            comparison={sameTime}
            icon={Receipt}
          />
          <StatCard
            label="Average order"
            value={formatCurrency(today?.avgOrderValue)}
            change={today?.change.avgOrderValue}
            comparison={sameTime}
            icon={ShoppingBag}
          />
          <StatCard
            label="Gross margin"
            value={`${today?.grossMarginPct ?? 0}%`}
            change={today?.change.grossMarginPts}
            changeSuffix=" pts"
            comparison={sameTime}
            icon={Percent}
          />
        </div>
      </section>

      <section aria-label="Month to date">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-slate-400 mb-2">
          Month to date{" "}
          <span className="normal-case font-normal tracking-normal">
            · compared with the same days last month; bills due later this month are not in yet
          </span>
        </h2>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            label="Revenue"
            value={formatCurrency(summary.monthRevenue)}
            change={summary.incomeChange}
            comparison="vs last month"
            icon={TrendingUp}
          />
          <StatCard
            label="Expenses"
            value={formatCurrency(summary.monthExpenses)}
            change={summary.expenseChange}
            comparison="vs last month"
            goodWhen="down"
            icon={TrendingDown}
          />
          <StatCard
            label="Net profit"
            value={formatCurrency(summary.monthProfit)}
            change={summary.profitChange}
            comparison="vs last month"
            icon={DollarSign}
          />
          <StatCard
            label="Profit margin"
            value={`${summary.profitMargin ?? 0}%`}
            change={summary.marginChange}
            changeSuffix=" pts"
            comparison="vs last month"
            icon={Percent}
          />
        </div>
      </section>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <QuickStat
          icon={Receipt}
          label="Orders this month"
          value={formatNumber(summary.monthOrders)}
          to="/orders"
        />
        <QuickStat
          icon={Users}
          label="Loyalty members"
          value={formatNumber(summary.customers)}
          to="/customers"
        />
        <QuickStat icon={UserCheck} label="Staff" value={formatNumber(summary.staffCount)} to="/staff" />
        <QuickStat
          icon={Package}
          label="Low stock lines"
          value={formatNumber(summary.lowStockItems)}
          to="/inventory"
          alert={summary.lowStockItems > 0}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="bg-gradient-to-br from-blue-50 to-indigo-50 dark:from-blue-900/20 dark:to-indigo-900/20 p-6 rounded-xl border border-blue-100 dark:border-blue-800">
          <div className="flex items-center justify-between mb-4">
            <h2 className="flex items-center text-lg font-bold text-blue-800 dark:text-blue-300">
              <BrainCircuit size={22} className="mr-2" /> What to do next
            </h2>
            <Link
              to="/ai-insights"
              className="text-xs text-blue-600 dark:text-blue-400 hover:underline flex items-center"
            >
              View all <ArrowRight size={12} className="ml-1" />
            </Link>
          </div>
          {suggestions.length === 0 ? (
            <p className="text-sm text-blue-700/70 dark:text-blue-300/70">
              Nothing needs a decision right now. New suggestions appear here as patterns are spotted.
            </p>
          ) : (
            <ul className="space-y-3">
              {suggestions.slice(0, 3).map((suggestion) => (
                <li
                  key={suggestion.id}
                  className="bg-white dark:bg-slate-800 p-3 rounded-lg shadow-sm text-sm border-l-4 border-blue-500"
                >
                  <p className="font-bold text-gray-800 dark:text-white">{suggestion.title}</p>
                  <p className="text-gray-600 dark:text-slate-400 text-xs mt-1 line-clamp-3">
                    {suggestion.description}
                  </p>
                  {suggestion.expectedImpact && (
                    <p className="text-xs text-green-600 dark:text-green-400 mt-1.5 font-semibold">
                      {suggestion.expectedImpact}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <Card
          title="Sales and gross profit, last 7 days"
          subtitle="Gross profit is sales less GST and the cost of goods"
          className="lg:col-span-2"
        >
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={lastSevenDays}>
                <CartesianGrid {...gridProps} />
                <XAxis dataKey="day" axisLine={false} tickLine={false} tick={axisTick} />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={formatCompactCurrency}
                  tick={axisTick}
                  width={52}
                />
                <Tooltip
                  {...tooltipProps}
                  formatter={(value) => formatCurrency(value)}
                  labelFormatter={(_, points) => formatDate(points?.[0]?.payload?.date)}
                />
                <Line
                  type="monotone"
                  dataKey="revenue"
                  stroke={CHART_COLORS.revenue}
                  strokeWidth={3}
                  dot={{ r: 4 }}
                  activeDot={{ r: 6 }}
                  name="Sales"
                />
                <Line
                  type="monotone"
                  dataKey="grossProfit"
                  stroke={CHART_COLORS.profit}
                  strokeWidth={2}
                  dot={{ r: 3 }}
                  name="Gross profit"
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card title="Branches today" action={<CardLink to="/branches">All branches</CardLink>}>
          {branches.branches.length === 0 ? (
            <EmptyState title="No branches yet" message="Add your first branch to start recording sales." />
          ) : (
            <ul className="divide-y divide-gray-100 dark:divide-slate-700">
              {branches.branches.map((branch) => (
                <li key={branch.id} className="py-3 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-gray-900 dark:text-white truncate">
                      {branch.name}
                    </p>
                    <p className="text-xs text-gray-500 dark:text-slate-400">
                      {formatNumber(branch.orders)} orders · {formatCurrency(branch.avgOrderValue)} average
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-bold text-gray-900 dark:text-white tabular-nums">
                      {formatCurrency(branch.revenue)}
                    </p>
                    <Trend value={branch.growthPct} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Best sellers today" action={<CardLink to="/products">All products</CardLink>}>
          {topToday.length === 0 ? (
            <EmptyState title="No sales yet today" message="Best sellers appear here as orders come in." />
          ) : (
            <ol className="divide-y divide-gray-100 dark:divide-slate-700">
              {topToday.map((product, index) => (
                <li key={product.name} className="py-3 flex items-center gap-3">
                  <span className="w-6 h-6 rounded-full bg-blue-50 dark:bg-blue-900/40 text-blue-600 dark:text-blue-300 text-xs font-bold flex items-center justify-center shrink-0">
                    {index + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-gray-900 dark:text-white truncate">
                      {product.name}
                    </p>
                    <p className="text-xs text-gray-500 dark:text-slate-400">
                      {formatNumber(product.units)} sold · {product.marginPct}% margin
                    </p>
                  </div>
                  <p className="text-sm font-bold text-gray-900 dark:text-white tabular-nums">
                    {formatCurrency(product.revenue)}
                  </p>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card
          title="Top revenue lines this month"
          className="lg:col-span-2"
          action={<CardLink to="/business-overview">Profit &amp; loss</CardLink>}
        >
          {topIncome.length === 0 ? (
            <EmptyState title="No income recorded this month" />
          ) : (
            <div className="space-y-3">
              {topIncome.map((item) => (
                <div key={item.name}>
                  <div className="flex justify-between text-sm mb-1">
                    <span className="text-gray-700 dark:text-slate-300 font-medium">{item.name}</span>
                    <span className="text-gray-900 dark:text-white font-bold tabular-nums">
                      {formatCurrency(item.total)}
                    </span>
                  </div>
                  <div className="w-full bg-gray-100 dark:bg-slate-700 rounded-full h-2">
                    <div
                      className="bg-blue-500 h-2 rounded-full"
                      style={{ width: `${Math.round((item.total / largestIncome) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card title="Income by source">
          {incomeByCategory.length === 0 ? (
            <EmptyState title="No data yet" />
          ) : (
            <>
              <div className="h-48">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={incomeByCategory}
                      cx="50%"
                      cy="50%"
                      innerRadius={50}
                      outerRadius={80}
                      dataKey="value"
                      paddingAngle={2}
                    >
                      {incomeByCategory.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip {...tooltipProps} formatter={(value) => formatCurrency(value)} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="space-y-2 mt-2">
                {incomeByCategory.map((category) => (
                  <li key={category.name} className="flex items-center justify-between text-sm">
                    <span className="flex items-center text-gray-700 dark:text-slate-300">
                      <span
                        className="w-3 h-3 rounded-full mr-2"
                        style={{ backgroundColor: category.color }}
                      />
                      {category.name}
                    </span>
                    <span className="font-medium text-gray-900 dark:text-white tabular-nums">
                      {formatCurrency(category.value)}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}

function CardLink({ to, children }) {
  return (
    <Link
      to={to}
      className="text-sm text-blue-600 dark:text-blue-400 hover:underline flex items-center shrink-0"
    >
      {children} <ArrowRight size={14} className="ml-1" />
    </Link>
  );
}

function QuickStat({ icon: Icon, label, value, to, alert = false }) {
  return (
    <Link
      to={to}
      className="bg-white dark:bg-slate-800 p-3 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700 flex items-center gap-3 hover:border-blue-300 dark:hover:border-blue-600 transition-colors"
    >
      <Icon size={18} className={alert ? "text-red-500" : "text-blue-600 dark:text-blue-400"} />
      <div className="min-w-0">
        <p className="text-[11px] text-gray-500 dark:text-slate-400 uppercase tracking-wide truncate">
          {label}
        </p>
        <p
          className={`text-sm font-bold tabular-nums ${alert ? "text-red-600 dark:text-red-400" : "text-gray-900 dark:text-white"}`}
        >
          {value}
        </p>
      </div>
    </Link>
  );
}
