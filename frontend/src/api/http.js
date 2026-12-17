/**
 * The HTTP layer shared by the dashboard and the staff portal.
 *
 * Access tokens live in memory only, never in localStorage or sessionStorage,
 * so a script injected into the page cannot read one from disk. The session is
 * restored on load from the httpOnly refresh cookie, which scripts cannot see
 * at all.
 */

/** An error response from the API, with everything the server said about it. */
export class ApiError extends Error {
  constructor(message, { status = 0, code = null, details = null, requestId = null } = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }
}

const NETWORK_MESSAGE = "Could not reach the server. Check that the API is running and try again.";

/**
 * @param {{ refreshUrl: string }} options
 */
export function createApiClient({ refreshUrl }) {
  let accessToken = null;
  let refreshing = null;
  let onExpired = null;

  /**
   * Exchange the refresh cookie for a new access token. Concurrent callers
   * share one request, so a burst of 401s triggers a single refresh.
   */
  function refresh() {
    refreshing ??= (async () => {
      let res;
      try {
        res = await fetch(refreshUrl, { method: "POST", credentials: "include" });
      } catch {
        throw new ApiError(NETWORK_MESSAGE);
      }
      if (!res.ok) throw new ApiError("Your session has expired. Please sign in again.", { status: 401 });
      const data = await res.json();
      accessToken = data.accessToken;
      return data;
    })().finally(() => {
      refreshing = null;
    });
    return refreshing;
  }

  async function send(url, { headers, body, ...options }) {
    const finalHeaders = { ...headers };
    if (body !== undefined) finalHeaders["Content-Type"] = "application/json";
    if (accessToken) finalHeaders.Authorization = `Bearer ${accessToken}`;
    try {
      return await fetch(url, { ...options, body, headers: finalHeaders, credentials: "include" });
    } catch {
      throw new ApiError(NETWORK_MESSAGE);
    }
  }

  /** Fetch with one silent refresh-and-retry when the access token has expired. */
  async function request(url, options = {}) {
    let res = await send(url, options);
    if (res.status === 401 && accessToken) {
      try {
        await refresh();
      } catch (err) {
        accessToken = null;
        onExpired?.();
        throw err;
      }
      res = await send(url, options);
    }
    return res;
  }

  async function toError(res) {
    const body = await res.json().catch(() => null);
    return new ApiError(body?.error ?? `Request failed (${res.status}).`, {
      status: res.status,
      code: body?.code,
      details: body?.details,
      requestId: body?.requestId,
    });
  }

  async function json(url, options) {
    const res = await request(url, options);
    if (!res.ok) throw await toError(res);
    return res.status === 204 ? null : res.json();
  }

  const withBody = (method) => (url, body) =>
    json(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });

  /** Fetch a file (a CSV export, say) and hand it to the browser as a download. */
  async function download(url, fallbackName = "download") {
    const res = await request(url);
    if (!res.ok) throw await toError(res);
    const named = /filename="?([^";]+)"?/.exec(res.headers.get("Content-Disposition") ?? "");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(await res.blob());
    link.download = named?.[1] ?? fallbackName;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  return {
    setToken: (token) => {
      accessToken = token;
    },
    clearToken: () => {
      accessToken = null;
    },
    /** Called when a refresh fails mid-session, so the app can return to the sign-in page. */
    onSessionExpired: (handler) => {
      onExpired = handler;
    },
    refresh,
    request,
    get: (url) => json(url),
    post: withBody("POST"),
    put: withBody("PUT"),
    patch: withBody("PATCH"),
    del: (url) => json(url, { method: "DELETE" }),
    download,
  };
}
