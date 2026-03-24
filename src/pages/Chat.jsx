import { useState, useRef, useEffect } from "react";
import { useLocation } from "react-router-dom";
import { Send, BrainCircuit, User, Sparkles } from "lucide-react";
import { useApp } from "../context/AppContext";
import { generateAIResponse } from "../utils/helpers";

const suggestions = [
  "Why are my sales low today?",
  "Which product should I promote?",
  "Show me customer trends",
  "What should I reorder?",
  "How is my profit margin?",
  "Compare weekend vs weekday sales",
  "Any competitor insights?",
];

export default function Chat() {
  const { chatMessages, addChatMessage } = useApp();
  const [input, setInput] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const messagesEndRef = useRef(null);
  const location = useLocation();

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatMessages]);

  useEffect(() => {
    if (location.state?.question) {
      handleSend(location.state.question);
      window.history.replaceState({}, document.title);
    }
  }, [location.state]);

  function handleSend(text) {
    const question = text || input.trim();
    if (!question) return;
    addChatMessage({ role: "user", content: question });
    setInput("");
    setIsTyping(true);
    setTimeout(
      () => {
        const response = generateAIResponse(question);
        addChatMessage({ role: "assistant", content: response });
        setIsTyping(false);
      },
      800 + Math.random() * 1200,
    );
  }

  function handleKeyDown(e) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  return (
    <div className="flex flex-col h-[calc(100vh-8rem)]">
      <div className="mb-4">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center">
          <BrainCircuit size={28} className="mr-2 text-blue-600" /> Chat with
          Your Data
        </h1>
        <p className="text-sm text-gray-500 dark:text-slate-400">
          Ask questions about your business in plain English
        </p>
      </div>

      <div className="flex-1 bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700 overflow-y-auto p-4 space-y-4">
        {chatMessages.map((msg, i) => (
          <div
            key={i}
            className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
          >
            <div
              className={`flex items-start max-w-[80%] ${msg.role === "user" ? "flex-row-reverse" : ""}`}
            >
              <div
                className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${msg.role === "user" ? "bg-blue-600 ml-2" : "bg-gradient-to-br from-blue-500 to-purple-600 mr-2"}`}
              >
                {msg.role === "user" ? (
                  <User size={16} className="text-white" />
                ) : (
                  <Sparkles size={16} className="text-white" />
                )}
              </div>
              <div
                className={`px-4 py-3 rounded-2xl text-sm whitespace-pre-wrap ${msg.role === "user" ? "bg-blue-600 text-white rounded-br-md" : "bg-gray-100 dark:bg-slate-700 text-gray-800 dark:text-slate-200 rounded-bl-md"}`}
              >
                {msg.content}
              </div>
            </div>
          </div>
        ))}
        {isTyping && (
          <div className="flex justify-start">
            <div className="flex items-start">
              <div className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center mr-2">
                <Sparkles size={16} className="text-white" />
              </div>
              <div className="bg-gray-100 dark:bg-slate-700 px-4 py-3 rounded-2xl rounded-bl-md">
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
              </div>
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {chatMessages.length <= 1 && (
        <div className="flex flex-wrap gap-2 mt-3">
          {suggestions.map((s, i) => (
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

      <div className="mt-3 flex items-center bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700 px-4 py-3">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder='Ask anything... "Why are my sales low today?"'
          className="flex-1 bg-transparent border-none outline-none text-sm text-gray-800 dark:text-white placeholder-gray-400"
          disabled={isTyping}
        />
        <button
          onClick={() => handleSend()}
          disabled={!input.trim() || isTyping}
          className="ml-2 p-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          <Send size={18} />
        </button>
      </div>
    </div>
  );
}
