import { useCallback, useEffect, useState } from "react";

export function useLoad(fn, deps = []) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const reload = useCallback(() => fn().then(setData).catch((e) => setError(e.message)), deps);
  useEffect(() => { reload(); }, [reload]);
  return { data, error, reload };
}
