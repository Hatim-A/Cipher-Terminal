import { useEffect, useState } from "react";

type Resource<T> = { value?: T; error?: string; received?: number };
export function useResource<T>(load: (signal: AbortSignal) => Promise<T>, interval: number) {
  const [resource, setResource] = useState<Resource<T>>({});
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const value = await load(controller.signal);
        if (!controller.signal.aborted) setResource({ value, received: Date.now() });
      } catch (error) {
        if (!controller.signal.aborted)
          setResource((old) => ({
            ...old,
            error: error instanceof Error ? error.message : "Provider unavailable",
          }));
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(refresh, interval);
      }
    }
    setResource({});
    void refresh();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [load, interval]);
  return resource;
}
