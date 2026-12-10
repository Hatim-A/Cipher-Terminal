import { StrictMode, useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { fetchCandles, fetchNews, fetchQuotes } from "./api";
import { Chart } from "./Chart";
import { type DepthView, subscribeDepth } from "./depth";
import { displayAmount, type Interval, intervals, type Level, type Quote, spread } from "./market";
import { useResource } from "./use-resource";
import "./style.css";

const utc = (ms: number) => `${new Date(ms).toISOString().slice(11, 19)} UTC`;
const watchlistKey = "cipher-terminal.watchlist.v1";
function readWatchlist(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(watchlistKey) ?? "[]");
    if (Array.isArray(saved)) {
      return [
        ...new Set(
          saved.filter(
            (value): value is string =>
              typeof value === "string" && /^[A-Z0-9]{1,32}USDT$/.test(value),
          ),
        ),
      ];
    }
  } catch {
    // Browser storage may be unavailable or contain malformed data.
  }
  return [];
}
const signed = (n: number) => `${(n > 0 ? "+" : "") + n.toFixed(2)}%`;
function BookSide({ levels, side, base }: { levels: Level[]; side: string; base: string }) {
  return (
    <table>
      <caption>{side}</caption>
      <thead>
        <tr>
          <th>Price · USDT</th>
          <th>Size · {base}</th>
        </tr>
      </thead>
      <tbody>
        {levels.slice(0, 10).map((l) => (
          <tr key={l.price}>
            <td>{displayAmount(l.price)}</td>
            <td>{displayAmount(l.size)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
function Depth({ symbol }: { symbol: string }) {
  const [view, setView] = useState<DepthView>({ status: "Connecting" });
  useEffect(() => subscribeDepth(symbol, setView), [symbol]);
  const { book, status, received } = view;
  const width = book && spread(book);
  const base = symbol.slice(0, -4);
  return (
    <section className="panel depth">
      <header>
        <h2>Order book</h2>
        <span className="status">{status}</span>
      </header>
      <p className="meta">
        {received
          ? `Last received ${utc(received)} · update ${book?.id}`
          : "Waiting for a validated snapshot"}
      </p>
      {book && width && (
        <>
          <div className="spread">
            Spread <b>{width.absolute} USDT</b> <span>{width.bps} bp</span>
          </div>
          <div className="sides">
            <BookSide levels={book.bids} side="Bids" base={base} />
            <BookSide levels={book.asks} side="Asks" base={base} />
          </div>
        </>
      )}
    </section>
  );
}
function History({ symbol, interval }: { symbol: string; interval: Interval }) {
  const load = useCallback(
    (signal: AbortSignal) => fetchCandles(symbol, interval, signal),
    [symbol, interval],
  );
  const { value, error, received } = useResource(load, 15000);
  const latest = value?.at(-1);
  return (
    <>
      {value && latest && received !== undefined ? (
        <>
          <Chart data={value} />
          <p className="meta chart-note">
            {error ? "Refresh failed · " : ""}
            {value.length} candles · latest open{" "}
            {new Date(latest.time * 1000).toISOString().replace("T", " ").slice(0, 19)} UTC ·
            received {utc(received)}
          </p>
        </>
      ) : (
        <p className="unavailable" role="status">
          {error ? `Candle history unavailable · ${error}` : "Loading candle history…"}
        </p>
      )}
    </>
  );
}
function Markets({
  quotes,
  symbol,
  onSelect,
  saved,
}: {
  quotes: Quote[];
  symbol: string;
  onSelect: (s: string) => void;
  saved: string[];
}) {
  const [search, setSearch] = useState(""),
    [sort, setSort] = useState("turnover");
  const [savedOnly, setSavedOnly] = useState(false);
  const term = search.trim().toUpperCase().replace(/[\s/]/g, "");
  const visible = savedOnly ? quotes.filter((q) => saved.includes(q.symbol)) : quotes;
  const filtered = visible.filter((q) => q.symbol.includes(term));
  if (sort !== "turnover")
    filtered.sort((a, b) => (sort === "gainers" ? b.change - a.change : a.change - b.change));
  return (
    <section className="panel markets">
      <header>
        <h2>Market watch</h2>
        <span className="count">{filtered.length} pairs</span>
      </header>
      <fieldset className="market-filters" aria-label="Market list">
        <button type="button" aria-pressed={!savedOnly} onClick={() => setSavedOnly(false)}>
          All pairs
        </button>
        <button type="button" aria-pressed={savedOnly} onClick={() => setSavedOnly(true)}>
          Watchlist <span>{saved.length}</span>
        </button>
      </fieldset>
      <div className="market-controls">
        <input
          aria-label="Search pairs"
          placeholder="Search pairs"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select aria-label="Sort pairs" value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="turnover">Turnover</option>
          <option value="gainers">Top gainers</option>
          <option value="losers">Top losers</option>
        </select>
      </div>
      <div className="market-scroll">
        {filtered.map((q) => (
          <button
            className="market-row"
            type="button"
            key={q.symbol}
            aria-pressed={q.symbol === symbol}
            onClick={() => onSelect(q.symbol)}
          >
            <span>
              {q.symbol.slice(0, -4)}
              <small> / USDT</small>
            </span>
            <span className={q.change < 0 ? "negative" : "positive"}>{signed(q.change)}</span>
          </button>
        ))}
        {!filtered.length && (
          <p className="meta">
            {savedOnly && !saved.length
              ? "Save a pair from the chart header."
              : quotes.length
                ? "No matching pairs"
                : "Waiting for ticker data"}
          </p>
        )}
      </div>
    </section>
  );
}
function Headlines() {
  const news = useResource(fetchNews, 300000);
  return (
    <section className="panel news">
      <header>
        <h2>Research wire</h2>
        <span className="meta">Hacker News · Bitcoin</span>
      </header>
      {news.error && <p className="meta">News refresh unavailable</p>}
      {news.value?.length ? (
        news.value.map((n) => (
          <a key={n.url} href={n.url} target="_blank" rel="noreferrer">
            {n.title}
            <span aria-hidden="true"> ↗</span>
          </a>
        ))
      ) : (
        <p className="meta">
          {news.value
            ? "No recent linked stories"
            : news.error
              ? "Source unavailable"
              : "Loading stories…"}
        </p>
      )}
    </section>
  );
}
function App() {
  const quotes = useResource(fetchQuotes, 30000);
  const [symbol, setSymbol] = useState("BTCUSDT"),
    [interval, setIntervalValue] = useState<Interval>("15m");
  const [saved, setSaved] = useState(readWatchlist);
  const [pickerOpen, setPickerOpen] = useState(false);
  const pickerButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    try {
      localStorage.setItem(watchlistKey, JSON.stringify(saved));
    } catch {
      // The watchlist still works for this session.
    }
  }, [saved]);
  const isSaved = saved.includes(symbol);
  const quote = quotes.value?.find((q) => q.symbol === symbol);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 10000);
    return () => clearInterval(id);
  }, []);
  const base = symbol.slice(0, -4);
  const stale = quote && now - quote.at > 120000;
  return (
    <main>
      <nav aria-label="Terminal">
        <strong>
          <i aria-hidden="true">◈</i> Cipher Terminal
        </strong>
        <div className="nav-actions">
          <span>Binance Spot</span>
          <button
            ref={pickerButton}
            className="picker-toggle"
            type="button"
            aria-expanded={pickerOpen}
            aria-controls="market-picker"
            onClick={() => setPickerOpen((open) => !open)}
          >
            {pickerOpen ? "Close markets" : "Browse markets"}
          </button>
        </div>
      </nav>
      <div className="columns">
        <aside
          id="market-picker"
          className={pickerOpen ? "market-picker is-open" : "market-picker"}
        >
          <Markets
            quotes={quotes.value ?? []}
            symbol={symbol}
            saved={saved}
            onSelect={(next) => {
              setSymbol(next);
              if (pickerOpen) {
                setPickerOpen(false);
                pickerButton.current?.focus();
              }
            }}
          />
          <p className="meta">
            {quotes.error
              ? `Ticker refresh failed · ${quotes.error}`
              : quotes.received
                ? `Tickers received ${utc(quotes.received)}`
                : "Loading markets…"}
          </p>
        </aside>
        <div className="workspace">
          <section className="panel chart-panel">
            <header className="quote-head">
              <div>
                <div className="instrument">
                  <h1>
                    {base} <em>/ USDT</em>
                  </h1>
                  <button
                    className="favorite"
                    type="button"
                    aria-label="Save pair to watchlist"
                    title={isSaved ? "Remove from watchlist" : "Save to watchlist"}
                    aria-pressed={isSaved}
                    onClick={() =>
                      setSaved((values) =>
                        isSaved ? values.filter((value) => value !== symbol) : [...values, symbol],
                      )
                    }
                  >
                    <span aria-hidden="true">{isSaved ? "★" : "☆"}</span>
                  </button>
                </div>
              </div>
              <div className="quote">
                <strong>{quote ? displayAmount(quote.last) : "—"}</strong>
                <small className={quote ? (quote.change < 0 ? "negative" : "positive") : undefined}>
                  {quote ? `${signed(quote.change)} · 24h` : "Awaiting ticker"}
                </small>
              </div>
            </header>
            {quote && (
              <p className="meta quote-asof">
                {stale ? "Delayed ticker · " : "Ticker as of "}
                {new Date(quote.at).toISOString().replace("T", " ").slice(0, 19)} UTC
              </p>
            )}
            <div className="intervals">
              {intervals.map((i) => (
                <button
                  key={i}
                  type="button"
                  aria-pressed={i === interval}
                  onClick={() => setIntervalValue(i)}
                >
                  {i}
                </button>
              ))}
              <button
                className="expand"
                type="button"
                onClick={(e) => {
                  const panel = e.currentTarget.closest("section");
                  if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
                  else if (panel?.requestFullscreen) void panel.requestFullscreen().catch(() => {});
                }}
              >
                Fullscreen
              </button>
            </div>
            <History key={symbol + interval} symbol={symbol} interval={interval} />
          </section>
          <div className="detail-grid">
            <Depth key={symbol} symbol={symbol} />
            <Headlines />
          </div>
        </div>
      </div>
      <footer>
        Public spot data · Quotes in USDT{" "}
        <a href="https://www.tradingview.com/" rel="noreferrer">
          TradingView Lightweight Charts™ · © 2025 TradingView, Inc.
        </a>
      </footer>
    </main>
  );
}
const root = document.getElementById("root");
if (root)
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
