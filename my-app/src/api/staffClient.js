// Staff portal API client — mirrors client.js but uses /auth/staff/* endpoints
let staffAccessToken = null;
let isRefreshing = false;
let refreshQueue = [];

export function setStaffAccessToken(token) {
  staffAccessToken = token;
}

export function clearStaffAccessToken() {
  staffAccessToken = null;
}

function processQueue(error, token = null) {
  refreshQueue.forEach(({ resolve, reject }) => {
    if (error) reject(error);
    else resolve(token);
  });
  refreshQueue = [];
}

async function refreshStaffToken() {
  const res = await fetch("/auth/staff/refresh", {
    method: "POST",
    credentials: "include",
  });
  if (!res.ok) throw new Error("Session expired. Please log in again.");
  const data = await res.json();
  setStaffAccessToken(data.accessToken);
  return data.accessToken;
}

export async function staffFetch(url, options = {}) {
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {}),
  };

  if (staffAccessToken) {
    headers["Authorization"] = `Bearer ${staffAccessToken}`;
  }

  let res = await fetch(url, { ...options, headers, credentials: "include" });

  if (res.status === 401 && staffAccessToken) {
    if (isRefreshing) {
      const newToken = await new Promise((resolve, reject) => {
        refreshQueue.push({ resolve, reject });
      });
      headers["Authorization"] = `Bearer ${newToken}`;
      res = await fetch(url, { ...options, headers, credentials: "include" });
    } else {
      isRefreshing = true;
      try {
        const newToken = await refreshStaffToken();
        processQueue(null, newToken);
        headers["Authorization"] = `Bearer ${newToken}`;
        res = await fetch(url, { ...options, headers, credentials: "include" });
      } catch (err) {
        processQueue(err, null);
        clearStaffAccessToken();
        throw err;
      } finally {
        isRefreshing = false;
      }
    }
  }

  return res;
}

export async function staffGet(url) {
  const res = await staffFetch(url);
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: "Request failed" }));
    throw new Error(err.error || "Request failed");
  }
  return res.json();
}

export async function staffPost(url, body) {
  const res = await staffFetch(url, { method: "POST", body: JSON.stringify(body) });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: "Request failed" }));
    throw new Error(err.error || "Request failed");
  }
  return res.json();
}

export async function staffDelete(url) {
  const res = await staffFetch(url, { method: "DELETE" });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: "Request failed" }));
    throw new Error(err.error || "Request failed");
  }
  return res.json();
}

export async function staffPatch(url, body) {
  const res = await staffFetch(url, { method: "PATCH", body: JSON.stringify(body) });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: "Request failed" }));
    throw new Error(err.error || "Request failed");
  }
  return res.json();
}
