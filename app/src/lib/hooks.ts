import { useCallback, useEffect, useState, type DependencyList } from "react";
import { errorMessage } from "./errors";

/** Loads something and keeps it: `const { data, error, reload } = useLoad(() => api.x(), [])`. */
export function useLoad<T>(load: () => Promise<T>, deps: DependencyList) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const reload = useCallback(async () => {
    try {
      setData(await load());
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, deps);
  useEffect(() => void reload(), [reload]);
  return { data, error, reload };
}
