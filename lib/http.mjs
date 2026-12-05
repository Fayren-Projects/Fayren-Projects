// Small fetch helper shared by every card: timeout, retries with back-off, and errors that are
// safe to print (never include URLs with tokens or response bodies).
export class ApiError extends Error {
  constructor(message, { status = 0, rateLimited = false } = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.rateLimited = rateLimited;
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// fetch() that retries network errors, 5xx and 429 (honouring Retry-After up to 10 s).
export async function fetchRetry(url, init = {}, { retries = 2, timeoutMs = 15000 } = {}) {
  let last;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
      if ((res.status >= 500 || res.status === 429) && attempt < retries) {
        const wait = Math.min(Number(res.headers.get("retry-after")) * 1000 || 1500 * (attempt + 1), 10000);
        await sleep(wait);
        continue;
      }
      return res;
    } catch (err) {
      last = err;
      if (attempt < retries) await sleep(1000 * (attempt + 1));
    }
  }
  throw new ApiError(`network error (${last?.name === "TimeoutError" ? "timeout" : "unreachable"})`);
}

// Turns a failed Response into an ApiError, recognising GitHub / Spotify rate limits.
export function httpError(res, what) {
  const limited = res.status === 429 || (res.status === 403 && res.headers.get("x-ratelimit-remaining") === "0");
  if (limited) return new ApiError(`${what}: rate limit reached`, { status: res.status, rateLimited: true });
  if (res.status === 401) return new ApiError(`${what}: not authorised (check the token)`, { status: 401 });
  if (res.status === 404) return new ApiError(`${what}: not found (check the username)`, { status: 404 });
  return new ApiError(`${what}: HTTP ${res.status}`, { status: res.status });
}

// Short, secret-free text for a status card or a log line.
export const describeError = (err) => (err instanceof ApiError || err?.name === "Error" ? String(err.message) : "unexpected error").slice(0, 120);
