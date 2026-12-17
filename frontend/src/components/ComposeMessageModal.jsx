import { useState } from "react";
import { X, Send, Mail, Loader, CheckCircle, AlertCircle } from "lucide-react";
import { apiFetch } from "../api/client";

export default function ComposeMessageModal({ recipients, onClose }) {
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [senderName, setSenderName] = useState("InsightBrew Team");
  const [status, setStatus] = useState(null); // null | 'sending' | 'success' | 'error'
  const [result, setResult] = useState(null);

  async function handleSend(e) {
    e.preventDefault();
    setStatus("sending");
    setResult(null);

    try {
      const res = await apiFetch("/api/email/send", {
        method: "POST",
        body: JSON.stringify({ recipients, subject, message, senderName }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to send.");
      setResult(data);
      setStatus("success");
    } catch (err) {
      setResult({ message: err.message });
      setStatus("error");
    }
  }

  const isDone = status === "success" || status === "error";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
      <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl border border-gray-200 dark:border-slate-700 w-full max-w-lg">
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-gray-200 dark:border-slate-700">
          <div className="flex items-center gap-2">
            <Mail size={20} className="text-blue-600" />
            <h2 className="text-lg font-bold text-gray-900 dark:text-white">Send Promotion</h2>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 hover:bg-gray-100 dark:hover:bg-slate-700 rounded-lg transition-colors"
          >
            <X size={18} className="text-gray-500" />
          </button>
        </div>

        {/* Recipients */}
        <div className="px-5 pt-4">
          <p className="text-xs font-medium text-gray-500 dark:text-slate-400 uppercase mb-2">
            Sending to {recipients.length} customer{recipients.length !== 1 ? "s" : ""}
          </p>
          <div className="flex flex-wrap gap-1.5 max-h-20 overflow-y-auto">
            {recipients.map((r) => (
              <span
                key={r.email}
                className="inline-flex items-center px-2.5 py-1 bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 rounded-full text-xs font-medium"
              >
                {r.name}
              </span>
            ))}
          </div>
        </div>

        {/* Result banner */}
        {isDone && (
          <div
            className={`mx-5 mt-4 px-4 py-3 rounded-lg flex items-start gap-2 text-sm ${status === "success" ? "bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-400 border border-green-200 dark:border-green-800" : "bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-400 border border-red-200 dark:border-red-800"}`}
          >
            {status === "success" ? (
              <CheckCircle size={16} className="shrink-0 mt-0.5" />
            ) : (
              <AlertCircle size={16} className="shrink-0 mt-0.5" />
            )}
            <span>{result?.message}</span>
          </div>
        )}

        {/* Form */}
        {!isDone ? (
          <form onSubmit={handleSend} className="p-5 space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1.5">
                From (Sender Name)
              </label>
              <input
                type="text"
                value={senderName}
                onChange={(e) => setSenderName(e.target.value)}
                className="w-full px-3 py-2 bg-white dark:bg-slate-700 border border-gray-200 dark:border-slate-600 rounded-lg text-sm text-gray-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1.5">
                Subject
              </label>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                required
                placeholder="e.g. Special Offer Just for You ☕"
                className="w-full px-3 py-2 bg-white dark:bg-slate-700 border border-gray-200 dark:border-slate-600 rounded-lg text-sm text-gray-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1.5">
                Message
              </label>
              <textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                required
                rows={5}
                placeholder="Write your promotional message here..."
                className="w-full px-3 py-2 bg-white dark:bg-slate-700 border border-gray-200 dark:border-slate-600 rounded-lg text-sm text-gray-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              />
              <p className="text-xs text-gray-400 mt-1">
                Each email will be addressed to the customer by name.
              </p>
            </div>
            <div className="flex gap-3 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 py-2 px-4 bg-gray-100 dark:bg-slate-700 text-gray-700 dark:text-slate-300 rounded-lg text-sm hover:bg-gray-200 dark:hover:bg-slate-600 transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={status === "sending"}
                className="flex-1 py-2 px-4 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-800 text-white rounded-lg text-sm font-medium transition-colors flex items-center justify-center gap-2"
              >
                {status === "sending" ? (
                  <>
                    <Loader size={15} className="animate-spin" /> Sending...
                  </>
                ) : (
                  <>
                    <Send size={15} /> Send Email
                  </>
                )}
              </button>
            </div>
          </form>
        ) : (
          <div className="p-5">
            <button
              onClick={onClose}
              className="w-full py-2 px-4 bg-gray-100 dark:bg-slate-700 text-gray-700 dark:text-slate-300 rounded-lg text-sm hover:bg-gray-200 transition-colors"
            >
              Close
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
