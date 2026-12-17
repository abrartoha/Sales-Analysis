import { createContext, useCallback, useContext, useEffect, useMemo, useReducer } from "react";
import { apiPost, clearAccessToken, onSessionExpired, restoreSession, setAccessToken } from "../api/client";

const AuthContext = createContext(null);

// `isLoading` is true while the session is being restored from the refresh cookie.
const initialState = { user: null, isLoading: true };

function reducer(state, action) {
  switch (action.type) {
    case "SIGNED_IN":
      return { user: action.user, isLoading: false };
    case "SIGNED_OUT":
      return { user: null, isLoading: false };
    default:
      return state;
  }
}

async function postCredentials(url, body) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = data.details?.[0]?.message;
    throw new Error(
      detail && data.code === "VALIDATION_ERROR" ? detail : data.error || "Something went wrong.",
    );
  }
  return data;
}

export function AuthProvider({ children }) {
  const [state, dispatch] = useReducer(reducer, initialState);

  useEffect(() => {
    let cancelled = false;
    restoreSession()
      .then((data) => !cancelled && dispatch({ type: "SIGNED_IN", user: data.user }))
      .catch(() => !cancelled && dispatch({ type: "SIGNED_OUT" }));
    // If a refresh fails later on, drop back to the sign-in page.
    onSessionExpired(() => dispatch({ type: "SIGNED_OUT" }));
    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (email, password) => {
    const data = await postCredentials("/auth/login", { email, password });
    setAccessToken(data.accessToken);
    dispatch({ type: "SIGNED_IN", user: data.user });
    return data.user;
  }, []);

  const register = useCallback(async (name, email, password) => {
    const data = await postCredentials("/auth/register", { name, email, password });
    setAccessToken(data.accessToken);
    dispatch({ type: "SIGNED_IN", user: data.user });
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    await fetch("/auth/logout", { method: "POST", credentials: "include" }).catch(() => {});
    clearAccessToken();
    dispatch({ type: "SIGNED_OUT" });
  }, []);

  /** Changing the password signs out every other device; this one gets a fresh token. */
  const changePassword = useCallback(async (currentPassword, newPassword) => {
    const data = await apiPost("/auth/change-password", { currentPassword, newPassword });
    if (data?.accessToken) setAccessToken(data.accessToken);
  }, []);

  const value = useMemo(
    () => ({
      ...state,
      // Viewer accounts are read-only; the server enforces it, the interface reflects it.
      canEdit: state.user?.role === "admin",
      login,
      register,
      logout,
      changePassword,
    }),
    [state, login, register, logout, changePassword],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
