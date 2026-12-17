import { useState, useRef, useEffect } from "react";
import { useLocation } from "react-router-dom";
import { Send, BrainCircuit, User, Sparkles, AlertCircle, Wrench } from "lucide-react";
import { apiPost } from "../api/client";

const SUGGESTIONS = [
  "How are my sales this month?",
  "What's running low in stock?",
  "Show me my profit and expenses",
  "Who's working this week?",
  "What are my top sellers?",
  "Any pending leave requests?",
  "What did I spend on labour?",
  "How much GST do I owe?",
];

export default function Chat() {
  const [messages, setMessages] = useState([
    {
      role: "assistant",
      content:
        "G'day! I'm your InsightBrew assistant. Ask me anything about your sales, inventory, staff, roster, or finances — I'll pull the real data for you.",
    },
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);
  const processedRef = useRef(null);
  const location = useLocation();

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    if (!loading) inputRef.current?.focus();
  }, [messages, loading]);

  useEffect(() => {
    const q = location.state?.question;
    if (q && processedRef.current !== q) {
      processedRef.current = q;
      handleSend(q);
      window.history.replaceState({}, document.title);
    }
  }, [location.state]);

  async function handleSend(text) {
    const question = (text || input).trim();
    if (!question || loading) return;

    const userMsg = { role: "user", content: question };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setLoading(true);

    try {
      // Send last 10 messages as history for context
      const history = messages.slice(-10).map((m) => ({ role: m.role, content: m.content }));
      const data = await apiPost("/api/chat", { message: question, history });

      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: data.reply,
          toolsUsed: data.toolsUsed,
          blocked: data.blocked,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: err.message || "Sorry, something went wrong. Please try again.",
          isError: true,
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  function handleKeyDown(e) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  return (
    <div className="flex flex-col h-[calc(100vh-8rem)]">
      {/* Header */}
      <div className="mb-4">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center">
          <BrainCircuit size={28} className="mr-2 text-blue-600" /> Chat with Your Data
        </h1>
        <p className="text-sm text-gray-500 dark:text-slate-400">
          Ask questions about your business — powered by real-time data
        </p>
      </div>

      {/* Messages */}
      <div className="flex-1 bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700 overflow-y-auto p-4 space-y-4">
        {messages.map((msg, i) => (
          <div key={i} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
            <div className={`flex items-start max-w-[85%] ${msg.role === "user" ? "flex-row-reverse" : ""}`}>
              <div
                className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                  msg.role === "user"
                    ? "bg-blue-600 ml-2"
                    : "bg-gradient-to-br from-blue-500 to-purple-600 mr-2"
                }`}
              >
                {msg.role === "user" ? (
                  <User size={16} className="text-white" />
                ) : (
                  <Sparkles size={16} className="text-white" />
                )}
              </div>
              <div
                className={`px-4 py-3 rounded-2xl text-sm ${
                  msg.role === "user"
                    ? "bg-blue-600 text-white rounded-br-md"
                    : msg.isError
                      ? "bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 rounded-bl-md border border-red-200 dark:border-red-800"
                      : "bg-gray-100 dark:bg-slate-700 text-gray-800 dark:text-slate-200 rounded-bl-md"
                }`}
              >
                {msg.isError && <AlertCircle size={14} className="inline mr-1 -mt-0.5" />}
                <MessageContent content={msg.content} />
                {msg.toolsUsed && msg.toolsUsed.length > 0 && (
                  <div className="mt-2 pt-2 border-t border-gray-200 dark:border-slate-600 flex items-center gap-1 text-[10px] text-gray-400 dark:text-slate-500">
                    <Wrench size={10} />
                    Data from: {msg.toolsUsed.map((t) => t.replace("get_", "").replace(/_/g, " ")).join(", ")}
                  </div>
                )}
              </div>
            </div>
          </div>
        ))}

        {/* Typing indicator */}
        {loading && (
          <div className="flex justify-start">
            <div className="flex items-start">
              <div className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center mr-2">
                <Sparkles size={16} className="text-white" />
              </div>
              <div className="bg-gray-100 dark:bg-slate-700 px-4 py-3 rounded-2xl rounded-bl-md">
                <div className="flex items-center gap-2">
                  <div className="flex space-x-1">
                    <div
                      className="w-2 h-2 bg-gray-400 rounded-full animate-bounce"
                      style={{ animationDelay: "0ms" }}
                    />
                    <div
                      className="w-2 h-2 bg-gray-400 rounded-full animate-bounce"
                      style={{ animationDelay: "150ms" }}
                    />
                    <div
                      className="w-2 h-2 bg-gray-400 rounded-full animate-bounce"
                      style={{ animationDelay: "300ms" }}
                    />
                  </div>
                  <span className="text-xs text-gray-400 dark:text-slate-500">Checking your data…</span>
                </div>
              </div>
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Suggestions */}
      {messages.length <= 2 && !loading && (
        <div className="flex flex-wrap gap-2 mt-3">
          {SUGGESTIONS.map((s, i) => (
            <button
              key={i}
              onClick={() => handleSend(s)}
              className="px-3 py-1.5 bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-full text-xs text-gray-700 dark:text-slate-300 hover:bg-blue-50 dark:hover:bg-slate-700 hover:border-blue-300 transition-colors"
            >
              {s}
            </button>
          ))}
        </div>
      )}

      {/* Input */}
      <div className="mt-3 flex items-center bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700 px-4 py-3">
        <input
          ref={inputRef}
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Ask about your sales, inventory, staff, finances…"
          className="flex-1 bg-transparent border-none outline-none text-sm text-gray-800 dark:text-white placeholder-gray-400"
          disabled={loading}
          maxLength={2000}
        />
        <button
          onClick={() => handleSend()}
          disabled={!input.trim() || loading}
          className="ml-2 p-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          <Send size={18} />
        </button>
      </div>
    </div>
  );
}

/* ═══════ Render markdown-light content (bold, bullets, line breaks) ═══════ */

function MessageContent({ content }) {
  if (!content) return null;

  const lines = content.split("\n");
  return (
    <div className="space-y-1">
      {lines.map((line, i) => {
        // Bullet points
        if (line.match(/^[-•*]\s/)) {
          const text = line.replace(/^[-•*]\s/, "");
          return (
            <p key={i} className="pl-3 before:content-['•'] before:mr-2 before:text-gray-400">
              {formatBold(text)}
            </p>
          );
        }
        // Numbered list
        if (line.match(/^\d+\.\s/)) {
          return (
            <p key={i} className="pl-3">
              {formatBold(line)}
            </p>
          );
        }
        // Empty line
        if (!line.trim()) return <div key={i} className="h-1" />;
        // Normal line
        return <p key={i}>{formatBold(line)}</p>;
      })}
    </div>
  );
}

function formatBold(text) {
  const parts = text.split(/\*\*(.*?)\*\*/g);
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <strong key={i} className="font-semibold">
        {part}
      </strong>
    ) : (
      part
    ),
  );
}
