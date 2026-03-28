import { useCallback } from "react";
import { Upload } from "lucide-react";
import Papa from "papaparse";
import { useApp } from "../context/AppContext";

export default function CsvUploader() {
  const { csvData, setCsvData } = useApp();

  const handleFile = useCallback(
    (e) => {
      const file = e.target.files[0];
      if (!file) return;

      Papa.parse(file, {
        header: true,
        skipEmptyLines: true,
        complete: (results) => {
          setCsvData({
            filename: file.name,
            data: results.data,
            fields: results.meta.fields,
          });
        },
      });
    },
    [setCsvData],
  );

  return (
    <div className="bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700 p-6">
      <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-4">
        Import Data
      </h2>

      <label className="flex flex-col items-center justify-center border-2 border-dashed border-gray-300 dark:border-slate-600 rounded-lg p-8 cursor-pointer hover:border-blue-400 transition-colors">
        <Upload size={32} className="text-gray-400 mb-2" />
        <span className="text-sm text-gray-600 dark:text-slate-400">
          Click to upload CSV or Excel file
        </span>
        <span className="text-xs text-gray-400 mt-1">Supports .csv files</span>
        <input
          type="file"
          accept=".csv"
          onChange={handleFile}
          className="hidden"
        />
      </label>

      {csvData && (
        <div className="mt-4">
          <div className="flex items-center justify-between mb-2">
            <p className="text-sm font-medium text-green-600">
              Loaded: {csvData.filename}
            </p>
            <p className="text-xs text-gray-500">
              {csvData.data.length} rows, {csvData.fields.length} columns
            </p>
          </div>
          <div className="overflow-x-auto max-h-64 overflow-y-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-gray-50 dark:bg-slate-700">
                  {csvData.fields.map((f) => (
                    <th
                      key={f}
                      className="px-3 py-2 text-left font-medium text-gray-600 dark:text-slate-300"
                    >
                      {f}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {csvData.data.slice(0, 20).map((row, i) => (
                  <tr
                    key={i}
                    className="border-t border-gray-100 dark:border-slate-700"
                  >
                    {csvData.fields.map((f) => (
                      <td
                        key={f}
                        className="px-3 py-2 text-gray-700 dark:text-slate-300"
                      >
                        {row[f]}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            {csvData.data.length > 20 && (
              <p className="text-xs text-gray-400 mt-2 text-center">
                Showing first 20 of {csvData.data.length} rows
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
