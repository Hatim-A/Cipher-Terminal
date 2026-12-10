import { type Interval, parseBook, parseCandles, parseNews, parseQuotes } from "./market.ts";

const base = "https://data-api.binance.vision/api/v3";
export const endpoints = {
  quotes: `${base}/ticker/24hr?type=MINI&symbolStatus=TRADING`,
  candles: (symbol: string, interval: Interval) =>
    `${base}/klines?${new URLSearchParams({ symbol, interval, limit: "300" })}`,
  depth: (symbol: string) => `${base}/depth?${new URLSearchParams({ symbol, limit: "20" })}`,
  stream: (symbol: string) =>
    `wss://data-stream.binance.vision/ws/${symbol.toLowerCase()}@depth20@100ms`,
  news: "https://hn.algolia.com/api/v1/search_by_date?tags=story&query=bitcoin&hitsPerPage=25",
};
const blockedUntil = new Map<string, number>();
export function cooldownMs(header: string | null, now: number) {
  if (header !== null && /^\d+$/.test(header)) return Math.max(1000, Number(header) * 1000);
  const date = header ? Date.parse(header) : NaN;
  return Number.isFinite(date) ? Math.max(1000, date - now) : 60000;
}
export async function request<T>(
  url: string,
  parse: (raw: unknown) => T,
  signal: AbortSignal,
): Promise<T> {
  const origin = new URL(url).origin;
  const blocked = blockedUntil.get(origin);
  if (blocked && Date.now() < blocked) throw Error("Provider rate limit · waiting to retry");
  const response = await fetch(url, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
    credentials: "omit",
    cache: "no-store",
  });
  if (response.status === 429 || response.status === 418) {
    const now = Date.now();
    blockedUntil.set(origin, now + cooldownMs(response.headers.get("retry-after"), now));
  }
  if (!response.ok) throw Error(`Provider HTTP ${response.status}`);
  return parse(await response.json());
}
export const fetchQuotes = (signal: AbortSignal) => request(endpoints.quotes, parseQuotes, signal);
export const fetchNews = (signal: AbortSignal) => request(endpoints.news, parseNews, signal);
export const fetchCandles = (symbol: string, interval: Interval, signal: AbortSignal) =>
  request(endpoints.candles(symbol, interval), parseCandles, signal);
export const fetchDepth = (symbol: string, signal: AbortSignal) =>
  request(endpoints.depth(symbol), parseBook, signal);
