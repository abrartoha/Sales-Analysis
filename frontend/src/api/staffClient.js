/** API client for the staff portal. It has its own session, separate from the dashboard's. */
import { createApiClient } from "./http";

const client = createApiClient({ refreshUrl: "/auth/staff/refresh" });

export const setStaffAccessToken = client.setToken;
export const clearStaffAccessToken = client.clearToken;
export const onStaffSessionExpired = client.onSessionExpired;
export const restoreStaffSession = client.refresh;

export const staffFetch = client.request;
export const staffGet = client.get;
export const staffPost = client.post;
export const staffPut = client.put;
export const staffPatch = client.patch;
export const staffDelete = client.del;
