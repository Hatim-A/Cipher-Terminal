import assert from "node:assert/strict";
import { test } from "node:test";
import {
  indicators,
  parseBook,
  parseCandles,
  parseNews,
  parseQuotes,
  spread,
} from "../src/market.ts";

const row = {
  count: 1,
  symbol: "AAAUSDT",
  lastPrice: "1.05",
  openPrice: "1.00",
  quoteVolume: "30.0001",
  closeTime: 1000,
};
test("rolling change uses quote currency and exact decimal inputs", () => {
  const quotes = parseQuotes([
    row,
    { ...row, symbol: "BBBUSDT", quoteVolume: "100", lastPrice: "0.994" },
    { ...row, symbol: "AAAUSD" },
    { ...row, count: 0 },
  ]);
  assert.deepEqual(
    quotes.map((x) => [x.symbol, x.change]),
    [
      ["BBBUSDT", -0.6],
      ["AAAUSDT", 5],
    ],
  );
});
for (const bad of ["-1", "1e2", "Infinity", "0", "0x01", true, {}, null, 1])
  test(`rejects invalid price ${JSON.stringify(bad)}`, () => {
    assert.throws(() => parseQuotes([{ ...row, lastPrice: bad }]));
  });
const book = {
  lastUpdateId: 99,
  bids: [
    ["0.00000003", "10"],
    ["0.00000002", "1"],
  ],
  asks: [["0.00000004", "2"]],
};
test("exact spread and midpoint basis points for a low-priced pair", () =>
  assert.deepEqual(spread(parseBook(book)), { absolute: "0.00000001", bps: "2857.14" }));
for (const invalid of [
  { lastUpdateId: "99" },
  { lastUpdateId: Number.MAX_SAFE_INTEGER + 1 },
  { asks: [["0.00000003", "2"]] },
  { asks: [] },
  { bids: [...book.bids].reverse() },
  { bids: [["1", "0"]] },
]) {
  test(`rejects invalid depth ${JSON.stringify(invalid)}`, () =>
    assert.throws(() => parseBook({ ...book, ...invalid })));
}
const candle = (time: number, n = 3) => [time, String(n), "10", "1", String(n), "0"];
test("rejects malformed, nonmonotonic and inconsistent OHLC", () => {
  for (const rows of [
    [],
    [candle(1001)],
    [candle(2000), candle(1000)],
    [candle(1000), candle(1000)],
    [candle(1000, 11)],
    [[1000, "1", "2", "0", "1"]],
  ])
    assert.throws(() => parseCandles(rows));
});
test("SMA-seeded EMA, SMA window and insufficient history", () => {
  const bars = parseCandles([candle(0, 2), candle(1000, 4), candle(2000, 6), candle(3000, 10)]);
  assert.deepEqual(indicators(bars, 3), {
    sma: [
      { time: 2, value: 4 },
      { time: 3, value: 20 / 3 },
    ],
    ema: [
      { time: 2, value: 4 },
      { time: 3, value: 7 },
    ],
  });
  assert.deepEqual(indicators(bars), { sma: [], ema: [] });
  assert.throws(() => indicators(bars, 0));
});
test("wire links require HTTPS, valid external URLs, and a nonempty title", () => {
  const news = parseNews({
    hits: [
      { url: "javascript:alert(1)", title: "x" },
      { url: "bad", title: "x" },
      { url: "https://example.org", title: "  " },
      { url: "https://example.org", title: "Story" },
      { url: "https://example.org", title: "Story" },
    ],
  });
  assert.deepEqual(news, [{ url: "https://example.org", title: "Story" }]);
});
