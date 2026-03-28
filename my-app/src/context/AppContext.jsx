import { createContext, useContext, useReducer, useCallback, useEffect } from "react";
import { apiGet } from "../api/client";

const AppContext = createContext();

function getInitialDarkMode() {
  const saved = localStorage.getItem("insightbrew-theme");
  if (saved !== null) return saved === "dark";
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

const initialState = {
  darkMode: getInitialDarkMode(),
  sidebarOpen: true,
  mobileSidebarOpen: false,
  alerts: [],
  notifications: [],
  csvData: null,
  dateRange: "week",
  selectedBranch: "all",
  chatMessages: [
    {
      role: "assistant",
      content:
        'Hi! I\'m your AI business assistant. Ask me anything about your sales, customers, or inventory. For example:\n\n- "Why are my sales low today?"\n- "Which product should I promote?"\n- "Show me customer trends"',
    },
  ],
};

function reducer(state, action) {
  switch (action.type) {
    case "SET_ALERTS":
      return {
        ...state,
        alerts: action.payload,
        notifications: action.payload.filter((a) => !a.read),
      };
    case "TOGGLE_DARK_MODE":
      return { ...state, darkMode: !state.darkMode };
    case "TOGGLE_SIDEBAR":
      return { ...state, sidebarOpen: !state.sidebarOpen };
    case "TOGGLE_MOBILE_SIDEBAR":
      return { ...state, mobileSidebarOpen: !state.mobileSidebarOpen };
    case "CLOSE_MOBILE_SIDEBAR":
      return { ...state, mobileSidebarOpen: false };
    case "MARK_ALERT_READ":
      return {
        ...state,
        alerts: state.alerts.map((a) =>
          a.id === action.payload ? { ...a, read: true } : a,
        ),
        notifications: state.notifications.filter(
          (a) => a.id !== action.payload,
        ),
      };
    case "MARK_ALL_READ":
      return {
        ...state,
        alerts: state.alerts.map((a) => ({ ...a, read: true })),
        notifications: [],
      };
    case "SET_CSV_DATA":
      return { ...state, csvData: action.payload };
    case "SET_DATE_RANGE":
      return { ...state, dateRange: action.payload };
    case "SET_BRANCH":
      return { ...state, selectedBranch: action.payload };
    case "ADD_CHAT_MESSAGE":
      return {
        ...state,
        chatMessages: [...state.chatMessages, action.payload],
      };
    default:
      return state;
  }
}

export function AppProvider({ children }) {
  const [state, dispatch] = useReducer(reducer, initialState);

  // Sync dark class on <html> and persist preference
  useEffect(() => {
    document.documentElement.classList.toggle("dark", state.darkMode);
    localStorage.setItem("insightbrew-theme", state.darkMode ? "dark" : "light");
  }, [state.darkMode]);

  useEffect(() => {
    apiGet("/api/alerts")
      .then((data) => dispatch({ type: "SET_ALERTS", payload: data }))
      .catch(() => {});
  }, []);

  const toggleDarkMode = useCallback(
    () => dispatch({ type: "TOGGLE_DARK_MODE" }),
    [],
  );
  const toggleSidebar = useCallback(
    () => dispatch({ type: "TOGGLE_SIDEBAR" }),
    [],
  );
  const toggleMobileSidebar = useCallback(
    () => dispatch({ type: "TOGGLE_MOBILE_SIDEBAR" }),
    [],
  );
  const closeMobileSidebar = useCallback(
    () => dispatch({ type: "CLOSE_MOBILE_SIDEBAR" }),
    [],
  );
  const markAlertRead = useCallback(
    (id) => dispatch({ type: "MARK_ALERT_READ", payload: id }),
    [],
  );
  const markAllRead = useCallback(
    () => dispatch({ type: "MARK_ALL_READ" }),
    [],
  );
  const setCsvData = useCallback(
    (data) => dispatch({ type: "SET_CSV_DATA", payload: data }),
    [],
  );
  const setDateRange = useCallback(
    (range) => dispatch({ type: "SET_DATE_RANGE", payload: range }),
    [],
  );
  const setBranch = useCallback(
    (branch) => dispatch({ type: "SET_BRANCH", payload: branch }),
    [],
  );
  const addChatMessage = useCallback(
    (msg) => dispatch({ type: "ADD_CHAT_MESSAGE", payload: msg }),
    [],
  );

  return (
    <AppContext.Provider
      value={{
        ...state,
        toggleDarkMode,
        toggleSidebar,
        toggleMobileSidebar,
        closeMobileSidebar,
        markAlertRead,
        markAllRead,
        setCsvData,
        setDateRange,
        setBranch,
        addChatMessage,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export const useApp = () => useContext(AppContext);
