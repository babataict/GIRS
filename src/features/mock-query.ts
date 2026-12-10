import { queryOptions, type QueryKey } from "@tanstack/react-query";

/**
 * Query options for mock-backed services. `seed` is passed as `initialData` so pages
 * render synchronously, exactly as they did when they imported the mock module. When a
 * service is backed by the real API, drop the seed and use plain `queryOptions`.
 */
export function mockQuery<T extends object>(queryKey: QueryKey, seed: T, queryFn: () => Promise<T>) {
  return queryOptions({ queryKey, queryFn, initialData: seed, staleTime: Infinity });
}
