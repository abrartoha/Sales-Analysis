import { createContext, useContext, useReducer, useCallback } from "react";
import { alerts as initialAlerts } from "../data/mockData";

const AppContext = createContext();

const initialState = {
  darkMode: false,
  sidebarOpen: true,
  alerts: initialAlerts,
  notifications: initialAlerts.filter((a) => !a.read),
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
    case "TOGGLE_DARK_MODE":
      return { ...state, darkMode: !state.darkMode };
    case "TOGGLE_SIDEBAR":
      return { ...state, sidebarOpen: !state.sidebarOpen };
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

  const toggleDarkMode = useCallback(
    () => dispatch({ type: "TOGGLE_DARK_MODE" }),
    [],
  );
  const toggleSidebar = useCallback(
    () => dispatch({ type: "TOGGLE_SIDEBAR" }),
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
