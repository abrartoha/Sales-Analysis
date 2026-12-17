import { useState } from "react";
import { FileText, Download, Calendar, TrendingUp, DollarSign, Users, Package } from "lucide-react";
import { useApiData } from "../hooks/useApiData";
import { formatCurrency, exportToCSV } from "../utils/helpers";
import CsvUploader from "../components/CsvUploader";

export default function Reports() {
  const { data: weeklyRevenue } = useApiData("/api/sales/weekly", []);
  const { data: products } = useApiData("/api/products", []);
  const { data: customers } = useApiData("/api/customers", []);
  const { data: inventory } = useApiData("/api/inventory", []);

  const [generating, setGenerating] = useState(null);

  const reports = [
    {
      id: "weekly-sales",
      title: "Weekly Sales Report",
      description: "Revenue, orders, costs, and profit breakdown by day",
      icon: DollarSign,
      lastGenerated: "March 23, 2026",
      getData: () => weeklyRevenue,
      filename: "weekly-sales-report",
    },
    {
      id: "product-performance",
      title: "Product Performance",
      description: "Sales volume, revenue, margins, and trends for all products",
      icon: TrendingUp,
      lastGenerated: "March 22, 2026",
      getData: () => products,
      filename: "product-performance",
    },
    {
      id: "customer-report",
      title: "Customer Report",
      description: "Customer segments, CLV, visit frequency, and favorites",
      icon: Users,
      lastGenerated: "March 21, 2026",
      getData: () => customers.map(({ notes, ...rest }) => rest),
      filename: "customer-report",
    },
    {
      id: "inventory-report",
      title: "Inventory Status",
      description: "Current stock levels, supplier details, and reorder needs",
      icon: Package,
      lastGenerated: "March 24, 2026",
      getData: () => inventory,
      filename: "inventory-status",
    },
  ];

  function handleGenerate(report) {
    const data = report.getData();
    if (!data.length) return;
    setGenerating(report.id);
    setTimeout(() => {
      exportToCSV(data, report.filename);
      setGenerating(null);
    }, 1000);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center">
          <FileText size={24} className="mr-2" /> Reports
        </h1>
        <p className="text-sm text-gray-500 dark:text-slate-400">Generate and export business reports</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {reports.map((report) => {
          const Icon = report.icon;
          return (
            <div
              key={report.id}
              className="bg-white dark:bg-slate-800 p-6 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700"
            >
              <div className="flex items-start justify-between">
                <div className="flex items-center">
                  <div className="p-2 bg-blue-50 dark:bg-blue-900/30 text-blue-600 rounded-lg mr-3">
                    <Icon size={20} />
                  </div>
                  <div>
                    <h3 className="font-bold text-gray-900 dark:text-white">{report.title}</h3>
                    <p className="text-xs text-gray-500 dark:text-slate-400 mt-1">{report.description}</p>
                  </div>
                </div>
              </div>
              <div className="mt-4 flex items-center justify-between">
                <span className="text-xs text-gray-400 flex items-center">
                  <Calendar size={12} className="mr-1" /> Last: {report.lastGenerated}
                </span>
                <button
                  onClick={() => handleGenerate(report)}
                  disabled={generating === report.id}
                  className="flex items-center px-4 py-2 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700 disabled:opacity-50 transition-colors"
                >
                  <Download size={14} className="mr-2" />
                  {generating === report.id ? "Generating..." : "Export CSV"}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <CsvUploader />

      <div className="bg-gradient-to-br from-purple-50 to-blue-50 dark:from-purple-900/20 dark:to-blue-900/20 p-6 rounded-xl border border-purple-100 dark:border-purple-800">
        <h2 className="text-lg font-bold text-purple-800 dark:text-purple-300 mb-2">Auto Report Generator</h2>
        <p className="text-sm text-gray-600 dark:text-slate-400 mb-4">
          Set up automatic weekly PDF reports delivered to your email every Monday morning.
        </p>
        <div className="flex flex-wrap gap-3">
          <button className="px-4 py-2 bg-purple-600 text-white rounded-lg text-sm hover:bg-purple-700 transition-colors">
            Enable Weekly Reports
          </button>
          <button className="px-4 py-2 bg-white dark:bg-slate-800 text-purple-700 dark:text-purple-400 border border-purple-200 dark:border-purple-800 rounded-lg text-sm hover:bg-purple-50 transition-colors">
            Configure Schedule
          </button>
        </div>
      </div>
    </div>
  );
}
