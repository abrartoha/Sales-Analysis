/** API client for the dashboard (owner and viewer accounts). */
import { createApiClient } from "./http";

const client = createApiClient({ refreshUrl: "/auth/refresh" });

export const setAccessToken = client.setToken;
export const clearAccessToken = client.clearToken;
export const onSessionExpired = client.onSessionExpired;
export const restoreSession = client.refresh;

export const apiFetch = client.request;
export const apiGet = client.get;
export const apiPost = client.post;
export const apiPut = client.put;
export const apiPatch = client.patch;
export const apiDelete = client.del;
export const apiDownload = client.download;

export { ApiError } from "./http";
