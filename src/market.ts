import { Decimal as DecimalNumber } from "decimal.js";

// Inputs allow 64 decimal characters. Keep guard digits for the midpoint ratio.
const Decimal = DecimalNumber.clone({ precision: 140 });

export const intervals = ["1m", "15m", "1h", "4h", "1d", "1w"] as const;
export type Interval = (typeof intervals)[number];
export interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}
export interface Quote {
  symbol: string;
  last: string;
  change: number;
  turnover: number;
  at: number;
}
export interface Level {
  price: string;
  size: string;
}
export interface Book {
  id: number;
  bids: [Level, ...Level[]];
  asks: [Level, ...Level[]];
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw Error("Invalid provider record");
  return value as Record<string, unknown>;
}
function decimal(value: unknown, allowZero = false): string {
  if (
    typeof value !== "string" ||
    value.length > 64 ||
    !/^\d+(\.\d+)?$/.test(value) ||
    (!allowZero && Number(value) === 0)
  )
    throw Error("Invalid decimal amount");
  return value;
}
function integer(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0)
    throw Error("Invalid identifier or time");
  return value;
}
function timestamp(value: unknown): number {
  const ms = integer(value);
  if (!Number.isFinite(new Date(ms).getTime())) throw Error("Timestamp outside date range");
  return ms;
}
export function parseQuotes(raw: unknown): Quote[] {
  if (!Array.isArray(raw)) throw Error("Invalid ticker response");
  const quotes: Quote[] = [];
  for (const row of raw) {
    const item = record(row);
    if (
      typeof item.symbol !== "string" ||
      !/^[A-Z0-9]+USDT$/.test(item.symbol) ||
      integer(item.count) === 0
    )
      continue;
    const last = decimal(item.lastPrice);
    const open = decimal(item.openPrice);
    quotes.push({
      symbol: item.symbol,
      last,
      change: new Decimal(last).div(open).minus(1).times(100).toNumber(),
      turnover: Number(decimal(item.quoteVolume, true)),
      at: timestamp(item.closeTime),
    });
  }
  if (!quotes.length) throw Error("No active USDT markets returned");
  return quotes.sort((a, b) => b.turnover - a.turnover || a.symbol.localeCompare(b.symbol));
}
export function parseCandles(raw: unknown): Candle[] {
  if (!Array.isArray(raw) || !raw.length) throw Error("No candles returned");
  let previous = -1;
  return raw.map((row) => {
    if (!Array.isArray(row) || row.length < 6) throw Error("Incomplete candle");
    const time = timestamp(row[0]) / 1000;
    const open = Number(decimal(row[1])),
      high = Number(decimal(row[2]));
    const low = Number(decimal(row[3])),
      close = Number(decimal(row[4]));
    if (
      !Number.isInteger(time) ||
      time <= previous ||
      low > Math.min(open, close) ||
      high < Math.max(open, close)
    )
      throw Error("Inconsistent candle");
    previous = time;
    return { time, open, high, low, close, volume: Number(decimal(row[5], true)) };
  });
}
function levels(raw: unknown, side: "bid" | "ask"): [Level, ...Level[]] {
  if (!Array.isArray(raw) || !raw.length || raw.length > 20) throw Error("Invalid depth levels");
  let previous: DecimalNumber | undefined;
  const result = raw.map((row) => {
    if (!Array.isArray(row) || row.length !== 2) throw Error("Invalid depth row");
    const price = decimal(row[0]),
      size = decimal(row[1]);
    const value = new Decimal(price);
    if (previous && (side === "bid" ? value.gte(previous) : value.lte(previous)))
      throw Error("Unsorted depth");
    previous = value;
    return { price, size };
  });
  const [best, ...rest] = result;
  if (!best) throw Error("Empty depth");
  return [best, ...rest];
}
export function parseBook(raw: unknown): Book {
  const item = record(raw);
  const id = integer(item.lastUpdateId);
  const bids = levels(item.bids, "bid"),
    asks = levels(item.asks, "ask");
  if (new Decimal(bids[0].price).gte(asks[0].price)) throw Error("Crossed depth");
  return { id, bids, asks };
}
export function spread(book: Book) {
  const bid = new Decimal(book.bids[0].price),
    ask = new Decimal(book.asks[0].price);
  const width = ask.minus(bid);
  return { absolute: width.toFixed(), bps: width.times(20000).div(ask.plus(bid)).toFixed(2) };
}
export function indicators(candles: Candle[], period = 20) {
  if (!Number.isInteger(period) || period < 1) throw Error("Invalid period");
  const sma: { time: number; value: number }[] = [],
    ema: typeof sma = [];
  let sum = 0,
    exponential = 0;
  candles.forEach(({ time, close }, i) => {
    sum += close;
    const expired = candles[i - period];
    if (expired) sum -= expired.close;
    if (i < period - 1) return;
    const average = sum / period;
    exponential =
      i === period - 1 ? average : exponential + (2 / (period + 1)) * (close - exponential);
    sma.push({ time, value: average });
    ema.push({ time, value: exponential });
  });
  return { sma, ema };
}
export function parseNews(raw: unknown): { title: string; url: string }[] {
  const { hits } = record(raw);
  if (!Array.isArray(hits)) throw Error("Invalid news response");
  const unique = new Map<string, string>();
  for (const hit of hits) {
    const { title, url } = record(hit);
    if (typeof title !== "string" || !title.trim() || typeof url !== "string") continue;
    try {
      if (new URL(url).protocol === "https:") unique.set(url, title);
    } catch {
      /* Provider permits posts without external links. */
    }
  }
  return Array.from(unique, ([url, title]) => ({ title, url })).slice(0, 5);
}
export const displayAmount = (s: string) => new Decimal(s).toFixed();
