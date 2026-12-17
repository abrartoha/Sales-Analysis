import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../api/client", () => ({ apiGet: vi.fn() }));
const { apiGet } = await import("../api/client");
const { useApiData } = await import("./useApiData");

afterEach(() => {
  cleanup();
  apiGet.mockReset();
});

/** A request that stays pending until the test settles it. */
function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("useApiData", () => {
  it("starts with the default value and then holds the response", async () => {
    apiGet.mockResolvedValue({ products: ["Flat White"] });
    const { result } = renderHook(() => useApiData("/api/products", { products: [] }));

    expect(result.current).toMatchObject({ data: { products: [] }, loading: true, error: null });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.data).toEqual({ products: ["Flat White"] });
  });

  it("keeps the previous data on screen while a new URL loads", async () => {
    apiGet.mockResolvedValueOnce({ period: "today" });
    const { result, rerender } = renderHook(({ url }) => useApiData(url), {
      initialProps: { url: "/api/sales?period=today" },
    });
    await waitFor(() => expect(result.current.loading).toBe(false));

    const next = deferred();
    apiGet.mockReturnValueOnce(next.promise);
    rerender({ url: "/api/sales?period=last_week" });
    expect(result.current).toMatchObject({ data: { period: "today" }, loading: true });

    await act(async () => next.resolve({ period: "last_week" }));
    expect(result.current).toMatchObject({ data: { period: "last_week" }, loading: false });
  });

  it("ignores a slow response that arrives after the URL has changed again", async () => {
    const slow = deferred();
    const fast = deferred();
    apiGet.mockReturnValueOnce(slow.promise).mockReturnValueOnce(fast.promise);
    const { result, rerender } = renderHook(({ url }) => useApiData(url), {
      initialProps: { url: "/api/a" },
    });
    rerender({ url: "/api/b" });

    await act(async () => fast.resolve("b"));
    await act(async () => slow.resolve("a"));
    expect(result.current.data).toBe("b");
  });

  it("reports an error without discarding what was already shown", async () => {
    apiGet.mockResolvedValueOnce(["row"]);
    const { result } = renderHook(() => useApiData("/api/orders", []));
    await waitFor(() => expect(result.current.loading).toBe(false));

    apiGet.mockRejectedValueOnce(new Error("Could not reach the server."));
    act(() => result.current.refetch());
    await waitFor(() => expect(result.current.error).toBe("Could not reach the server."));
    expect(result.current.data).toEqual(["row"]);

    apiGet.mockResolvedValueOnce(["row", "another"]);
    act(() => result.current.refetch());
    await waitFor(() => expect(result.current.data).toHaveLength(2));
    expect(result.current.error).toBeNull();
  });

  it("makes no request until it is given a URL", () => {
    const { result } = renderHook(() => useApiData(null, "nothing yet"));
    expect(apiGet).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({ data: "nothing yet", loading: false, error: null });
  });
});
