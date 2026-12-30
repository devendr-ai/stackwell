import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";

/** Loads an API path, with pull-to-refresh and an error state. */
export function useData<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const alive = useRef(true);
  const load = useCallback(async (isRefresh = false) => {
    if (!path) return;
    if (isRefresh) setRefreshing(true);
    try { const d = await api<T>(path); if (alive.current) { setData(d); setError(null); } }
    catch (e) { if (alive.current) setError(e instanceof Error ? e.message : "Could not load."); }
    finally { if (alive.current) setRefreshing(false); }
  }, [path]);
  useEffect(() => { alive.current = true; void load(); return () => { alive.current = false; }; }, [load]);
  return { data, error, refreshing, reload: () => load(true) };
}
