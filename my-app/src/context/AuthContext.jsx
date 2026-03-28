import { createContext, useContext, useEffect, useReducer, useCallback } from "react";
import { setAccessToken, clearAccessToken } from "../api/client";

const AuthContext = createContext(null);

const initialState = {
  user: null,
  isLoading: true, // true while we attempt silent refresh on mount
  error: null,
};

function reducer(state, action) {
  switch (action.type) {
    case "AUTH_SUCCESS":
      return { user: action.payload, isLoading: false, error: null };
    case "AUTH_FAILURE":
      return { user: null, isLoading: false, error: action.payload || null };
    case "LOGOUT":
      return { user: null, isLoading: false, error: null };
    default:
      return state;
  }
}

export function AuthProvider({ children }) {
  const [state, dispatch] = useReducer(reducer, initialState);

  // On mount: attempt silent token refresh to restore session
  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/auth/refresh", {
          method: "POST",
          credentials: "include",
        });
        if (!res.ok) throw new Error("No active session.");
        const data = await res.json();
        setAccessToken(data.accessToken);
        dispatch({ type: "AUTH_SUCCESS", payload: data.user });
      } catch {
        dispatch({ type: "AUTH_FAILURE" });
      }
    })();
  }, []);

  const login = useCallback(async (email, password) => {
    const res = await fetch("/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Login failed.");
    setAccessToken(data.accessToken);
    dispatch({ type: "AUTH_SUCCESS", payload: data.user });
    return data.user;
  }, []);

  const register = useCallback(async (name, email, password) => {
    const res = await fetch("/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ name, email, password }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Registration failed.");
    setAccessToken(data.accessToken);
    dispatch({ type: "AUTH_SUCCESS", payload: data.user });
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await fetch("/auth/logout", { method: "POST", credentials: "include" });
    } catch {
      // ignore network errors on logout
    }
    clearAccessToken();
    dispatch({ type: "LOGOUT" });
  }, []);

  return (
    <AuthContext.Provider value={{ ...state, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
