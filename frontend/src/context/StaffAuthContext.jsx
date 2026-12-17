import { createContext, useContext, useState, useEffect, useCallback } from "react";
import { setStaffAccessToken, clearStaffAccessToken } from "../api/staffClient";

const StaffAuthContext = createContext();

export function StaffAuthProvider({ children }) {
  const [staffUser, setStaffUser] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  // On mount try to silently refresh using the httpOnly staffRefreshToken cookie
  useEffect(() => {
    fetch("/auth/staff/refresh", { method: "POST", credentials: "include" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.accessToken) {
          setStaffAccessToken(data.accessToken);
          setStaffUser(data.staff);
        }
      })
      .catch(() => {})
      .finally(() => setIsLoading(false));
  }, []);

  const login = useCallback(async (email, password) => {
    const res = await fetch("/auth/staff/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
      credentials: "include",
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Login failed.");
    setStaffAccessToken(data.accessToken);
    setStaffUser(data.staff);
    return data.staff;
  }, []);

  const logout = useCallback(async () => {
    await fetch("/auth/staff/logout", { method: "POST", credentials: "include" }).catch(() => {});
    clearStaffAccessToken();
    setStaffUser(null);
  }, []);

  return (
    <StaffAuthContext.Provider value={{ staffUser, isLoading, login, logout }}>
      {children}
    </StaffAuthContext.Provider>
  );
}

export const useStaffAuth = () => useContext(StaffAuthContext);
