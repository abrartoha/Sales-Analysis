import { createContext, useCallback, useContext, useEffect, useMemo, useReducer } from "react";
import { apiGet, apiPost } from "../api/client";

const AppContext = createContext(null);

const THEME_KEY = "insightbrew-theme";
const ALERT_POLL_MS = 60_000;

function initialDarkMode() {
  const saved = localStorage.getItem(THEME_KEY);
  if (saved !== null) return saved === "dark";
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

const WELCOME_MESSAGE = {
  role: "assistant",
  content:
    "Hi! I'm your business assistant. I answer from your own sales, stock, staff and finance records. Try:\n\n" +
    '- "How are sales this month?"\n- "What stock is running low?"\n- "Which branch is doing best?"',
};

const initialState = {
  darkMode: initialDarkMode(),
  sidebarOpen: true,
  mobileSidebarOpen: false,
  alerts: [],
  unreadAlerts: 0,
  chatMessages: [WELCOME_MESSAGE],
};

function reducer(state, action) {
  switch (action.type) {
    case "SET_ALERTS":
      return { ...state, alerts: action.alerts, unreadAlerts: action.unread };
    case "TOGGLE_DARK_MODE":
      return { ...state, darkMode: !state.darkMode };
    case "TOGGLE_SIDEBAR":
      return { ...state, sidebarOpen: !state.sidebarOpen };
    case "TOGGLE_MOBILE_SIDEBAR":
      return { ...state, mobileSidebarOpen: !state.mobileSidebarOpen };
    case "CLOSE_MOBILE_SIDEBAR":
      return { ...state, mobileSidebarOpen: false };
    case "ADD_CHAT_MESSAGE":
      return { ...state, chatMessages: [...state.chatMessages, action.message] };
    case "RESET_CHAT":
      return { ...state, chatMessages: [WELCOME_MESSAGE] };
    default:
      return state;
  }
}

export function AppProvider({ children }) {
  const [state, dispatch] = useReducer(reducer, initialState);

  // Keep the <html> class and the saved preference in step with the toggle.
  useEffect(() => {
    document.documentElement.classList.toggle("dark", state.darkMode);
    localStorage.setItem(THEME_KEY, state.darkMode ? "dark" : "light");
    // The staff portal and the sign-in pages have one look only. Without this, leaving the
    // dashboard in the dark theme would leave them half dark.
    return () => document.documentElement.classList.remove("dark");
  }, [state.darkMode]);

  const refreshAlerts = useCallback(async () => {
    try {
      const data = await apiGet("/api/alerts");
      dispatch({ type: "SET_ALERTS", alerts: data.alerts, unread: data.unread });
    } catch {
      // The bell simply keeps its last state if a poll fails.
    }
  }, []);

  useEffect(() => {
    refreshAlerts();
    const timer = setInterval(refreshAlerts, ALERT_POLL_MS);
    return () => clearInterval(timer);
  }, [refreshAlerts]);

  const markAlertRead = useCallback(
    async (id) => {
      await apiPost(`/api/alerts/${id}/read`).catch(() => {});
      refreshAlerts();
    },
    [refreshAlerts],
  );

  const markAllRead = useCallback(async () => {
    await apiPost("/api/alerts/read-all").catch(() => {});
    refreshAlerts();
  }, [refreshAlerts]);

  const actions = useMemo(
    () => ({
      toggleDarkMode: () => dispatch({ type: "TOGGLE_DARK_MODE" }),
      toggleSidebar: () => dispatch({ type: "TOGGLE_SIDEBAR" }),
      toggleMobileSidebar: () => dispatch({ type: "TOGGLE_MOBILE_SIDEBAR" }),
      closeMobileSidebar: () => dispatch({ type: "CLOSE_MOBILE_SIDEBAR" }),
      addChatMessage: (message) => dispatch({ type: "ADD_CHAT_MESSAGE", message }),
      resetChat: () => dispatch({ type: "RESET_CHAT" }),
    }),
    [],
  );

  const value = useMemo(
    () => ({ ...state, ...actions, refreshAlerts, markAlertRead, markAllRead }),
    [state, actions, refreshAlerts, markAlertRead, markAllRead],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export const useApp = () => useContext(AppContext);
