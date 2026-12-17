import { useCallback, useEffect, useState } from "react";
import { apiGet } from "../api/client";

/**
 * Load JSON from the API and keep it in state.
 *
 * While a new URL loads, the previous data stays on screen (with `loading`
 * true) so filters and period changes do not flash an empty page.
 *
 * @template T
 * @param {string|null} url pass null to skip the request
 * @param {T} [defaultValue] value to use until the first response arrives
 * @returns {{ data: T, loading: boolean, error: string|null, refetch: () => void }}
 */
export function useApiData(url, defaultValue = null) {
  const [attempt, setAttempt] = useState(0);
  // The result of the most recent request to finish, and which request that was.
  const [settled, setSettled] = useState({ key: null, data: defaultValue, error: null });
  const key = url ? `${attempt}:${url}` : null;

  useEffect(() => {
    if (!key) return undefined;
    let cancelled = false;
    apiGet(url).then(
      (data) => {
        if (!cancelled) setSettled({ key, data, error: null });
      },
      (err) => {
        if (!cancelled) setSettled((previous) => ({ key, data: previous.data, error: err.message }));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [url, key]);

  const refetch = useCallback(() => setAttempt((value) => value + 1), []);
  const loading = key !== null && settled.key !== key;

  return { data: settled.data, loading, error: loading ? null : settled.error, refetch };
}
