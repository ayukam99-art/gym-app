import type { PostgrestError } from '@supabase/supabase-js';

type QueryResult<T> = {
  data: T | null;
  error: PostgrestError | null;
};

const CACHE_DURATION_MS = 30_000;
const cache = new Map<string, { data: unknown; expiresAt: number }>();
const inFlight = new Map<string, Promise<unknown>>();
let cacheVersion = 0;

export function cachedAdminQuery<T>(
  key: string,
  query: () => PromiseLike<QueryResult<T>>
): Promise<QueryResult<T>> {
  const cached = cache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return Promise.resolve({ data: cached.data as T | null, error: null });
  }

  const pending = inFlight.get(key);
  if (pending) return pending as Promise<QueryResult<T>>;

  const requestVersion = cacheVersion;
  const request = Promise.resolve()
    .then(query)
    .then((result) => {
      if (!result.error && requestVersion === cacheVersion) {
        cache.set(key, { data: result.data, expiresAt: Date.now() + CACHE_DURATION_MS });
      }
      return result;
    })
    .finally(() => {
      if (inFlight.get(key) === request) inFlight.delete(key);
    });

  inFlight.set(key, request);
  return request;
}

export function invalidateAdminDataCache(): void {
  cacheVersion += 1;
  cache.clear();
  inFlight.clear();
}
