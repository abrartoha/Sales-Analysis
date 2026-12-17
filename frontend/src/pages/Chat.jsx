import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { AlertCircle, BrainCircuit, Cpu, Database, RotateCcw, Send, Sparkles, User } from "lucide-react";
import { apiPost } from "../api/client";
import { Badge, Button } from "../components/ui";
import { useApp } from "../context/AppContext";
import { useApiData } from "../hooks/useApiData";

const SUGGESTIONS = [
  "How are sales this month?",
  "What are my top sellers this week?",
  "Which branch is doing best?",
  "What stock is running low?",
  "Who is rostered this week?",
  "What invoices are due?",
  "What will sales look like next week?",
  "How is the festive campaign going?",
];

const TOOL_LABELS = {
  get_sales_summary: "sales summary",
  get_top_sellers: "best sellers",
  get_sales_by_hour: "hourly sales",
  get_sales_breakdown: "sales breakdown",
  get_sales_forecast: "forecast",
  get_customer_insights: "customers",
  get_inventory_status: "stock levels",
  get_stock_movements: "stock movements",
  get_staff_overview: "staff",
  get_roster_summary: "roster",
  get_availability_status: "leave and availability",
  get_finance_summary: "profit and loss",
  get_expense_breakdown: "expenses",
  get_invoices_due: "supplier invoices",
  get_campaign_performance: "campaigns",
};

export default function Chat() {
  const { chatMessages: messages, addChatMessage, resetChat } = useApp();
  const { data: status } = useApiData("/api/chat/status", null);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const endRef = useRef(null);
  const inputRef = useRef(null);
  const location = useLocation();
  const navigate = useNavigate();

  const send = useCallback(
    async (text) => {
      const question = text.trim();
      if (!question || loading) return;

      // The conversation so far, without the welcome message or failed replies.
      const history = messages
        .slice(1)
        .filter((message) => !message.isError)
        .slice(-10)
        .map((message) => ({ role: message.role, content: message.content }));

      addChatMessage({ role: "user", content: question });
      setInput("");
      setLoading(true);
      try {
        const data = await apiPost("/api/chat", { message: question, history });
        addChatMessage({
          role: "assistant",
          content: data.reply,
          toolsUsed: data.toolsUsed,
          mode: data.mode,
        });
      } catch (err) {
        addChatMessage({
          role: "assistant",
          content: err.message || "Something went wrong. Please try again.",
          isError: true,
        });
      } finally {
        setLoading(false);
      }
    },
    [messages, loading, addChatMessage],
  );

  // A question typed into the header search arrives as navigation state.
  // Each navigation is handled once, however many times this effect re-runs.
  const pending = location.state?.question;
  const handledNavigation = useRef(null);
  useEffect(() => {
    if (!pending || handledNavigation.current === location.key) return;
    handledNavigation.current = location.key;
    navigate(location.pathname, { replace: true, state: null });
    send(pending);
  }, [pending, send, navigate, location.pathname, location.key]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
    if (!loading) inputRef.current?.focus();
  }, [messages, loading]);

  function handleSubmit(event) {
    event.preventDefault();
    send(input);
  }

  return (
    <div className="flex flex-col h-[calc(100vh-8rem)]">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center">
            <BrainCircuit size={28} className="mr-2 text-blue-600 dark:text-blue-400" /> Ask Your Data
          </h1>
          <p className="text-sm text-gray-600 dark:text-slate-400">
            Answers come from your own sales, stock, staff and finance records. The assistant can read them
            but never change them.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {status && (
            <span title={status.reason ?? `Model: ${status.model}`}>
              {status.mode === "ai" ? (
                <Badge tone="purple">
                  <Sparkles size={12} className="mr-1" /> AI model
                </Badge>
              ) : (
                <Badge tone="blue">
                  <Cpu size={12} className="mr-1" /> Built-in analyst
                </Badge>
              )}
            </span>
          )}
          {messages.length > 1 && (
            <Button variant="ghost" size="sm" icon={RotateCcw} onClick={resetChat}>
              New chat
            </Button>
          )}
        </div>
      </div>

      {status?.mode === "local" && (
        <p className="mb-3 text-xs text-gray-600 dark:text-slate-400 bg-gray-100 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-lg px-3 py-2">
          Running on the built-in analyst, which answers common questions straight from your data.{" "}
          {status.reason} Add a key to <code>backend/.env</code> for free-form questions and follow-ups.
        </p>
      )}

      <div
        className="flex-1 bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700 overflow-y-auto p-4 space-y-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        role="log"
        aria-label="Conversation"
        aria-live="polite"
        tabIndex={0}
      >
        {messages.map((message, index) => (
          <Message key={index} message={message} />
        ))}
        {loading && (
          <div className="flex items-start">
            <Avatar />
            <div className="bg-gray-100 dark:bg-slate-700 px-4 py-3 rounded-2xl rounded-bl-md flex items-center gap-2">
              <span className="flex space-x-1">
                {[0, 150, 300].map((delay) => (
                  <span
                    key={delay}
                    className="w-2 h-2 bg-gray-400 rounded-full animate-bounce"
                    style={{ animationDelay: `${delay}ms` }}
                  />
                ))}
              </span>
              <span className="text-xs text-gray-500 dark:text-slate-400">Checking your data…</span>
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {messages.length <= 1 && !loading && (
        <div className="flex flex-wrap gap-2 mt-3">
          {SUGGESTIONS.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => send(suggestion)}
              className="px-3 py-1.5 bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-full text-xs text-gray-700 dark:text-slate-300 hover:bg-blue-50 dark:hover:bg-slate-700 hover:border-blue-300 transition-colors"
            >
              {suggestion}
            </button>
          ))}
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="mt-3 flex items-center bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700 px-4 py-3"
      >
        <input
          ref={inputRef}
          type="text"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="Ask about sales, stock, staff or finances"
          aria-label="Your question"
          className="flex-1 bg-transparent border-none outline-none text-sm text-gray-800 dark:text-white placeholder-gray-400"
          disabled={loading}
          maxLength={2000}
        />
        <button
          type="submit"
          disabled={!input.trim() || loading}
          aria-label="Send"
          className="ml-2 p-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          <Send size={18} />
        </button>
      </form>
    </div>
  );
}

function Avatar({ user = false }) {
  return (
    <div
      className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${user ? "bg-blue-600 ml-2" : "bg-gradient-to-br from-blue-500 to-purple-600 mr-2"}`}
    >
      {user ? <User size={16} className="text-white" /> : <Sparkles size={16} className="text-white" />}
    </div>
  );
}

function Message({ message }) {
  const fromUser = message.role === "user";
  const bubble = fromUser
    ? "bg-blue-600 text-white rounded-br-md"
    : message.isError
      ? "bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-400 rounded-bl-md border border-red-200 dark:border-red-800"
      : "bg-gray-100 dark:bg-slate-700 text-gray-800 dark:text-slate-200 rounded-bl-md";

  return (
    <div className={`flex ${fromUser ? "justify-end" : "justify-start"}`}>
      <div className={`flex items-start max-w-[85%] ${fromUser ? "flex-row-reverse" : ""}`}>
        <Avatar user={fromUser} />
        <div className={`px-4 py-3 rounded-2xl text-sm ${bubble}`}>
          {message.isError && <AlertCircle size={14} className="inline mr-1 -mt-0.5" />}
          <MessageContent content={message.content} />
          {message.toolsUsed?.length > 0 && (
            <p className="mt-2 pt-2 border-t border-gray-200 dark:border-slate-600 flex items-center gap-1 text-[11px] text-gray-600 dark:text-slate-300">
              <Database size={11} />
              From your{" "}
              {message.toolsUsed
                .map((tool) => TOOL_LABELS[tool] ?? tool.replace(/^get_/, "").replace(/_/g, " "))
                .join(", ")}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Render the light markdown the assistant uses (bold, bullets, numbered lists).
 * Everything is rendered as text nodes, never as HTML, so a reply can never
 * inject markup into the page.
 */
function MessageContent({ content }) {
  if (!content) return null;
  return (
    <div className="space-y-1">
      {content.split("\n").map((line, index) => {
        if (/^[-•*]\s/.test(line)) {
          return (
            <p key={index} className="pl-3 before:content-['•'] before:mr-2 before:text-gray-400">
              {withBold(line.replace(/^[-•*]\s/, ""))}
            </p>
          );
        }
        if (/^\d+\.\s/.test(line)) {
          return (
            <p key={index} className="pl-3">
              {withBold(line)}
            </p>
          );
        }
        if (!line.trim()) return <div key={index} className="h-1" />;
        return <p key={index}>{withBold(line)}</p>;
      })}
    </div>
  );
}

function withBold(text) {
  return text.split(/\*\*(.*?)\*\*/g).map((part, index) =>
    index % 2 === 1 ? (
      <strong key={index} className="font-semibold">
        {part}
      </strong>
    ) : (
      part
    ),
  );
}
