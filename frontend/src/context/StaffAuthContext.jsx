import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import {
  clearStaffAccessToken,
  onStaffSessionExpired,
  restoreStaffSession,
  setStaffAccessToken,
} from "../api/staffClient";

const StaffAuthContext = createContext(null);

export function StaffAuthProvider({ children }) {
  const [staffUser, setStaffUser] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  // Restore the session from the staff portal's own httpOnly refresh cookie.
  useEffect(() => {
    let cancelled = false;
    restoreStaffSession()
      .then((data) => !cancelled && setStaffUser(data.staff))
      .catch(() => {})
      .finally(() => !cancelled && setIsLoading(false));
    onStaffSessionExpired(() => setStaffUser(null));
    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (email, password) => {
    const res = await fetch("/auth/staff/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
      credentials: "include",
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Sign-in failed.");
    setStaffAccessToken(data.accessToken);
    setStaffUser(data.staff);
    return data.staff;
  }, []);

  const logout = useCallback(async () => {
    await fetch("/auth/staff/logout", { method: "POST", credentials: "include" }).catch(() => {});
    clearStaffAccessToken();
    setStaffUser(null);
  }, []);

  const value = useMemo(
    () => ({ staffUser, isLoading, login, logout }),
    [staffUser, isLoading, login, logout],
  );
  return <StaffAuthContext.Provider value={value}>{children}</StaffAuthContext.Provider>;
}

export const useStaffAuth = () => useContext(StaffAuthContext);
