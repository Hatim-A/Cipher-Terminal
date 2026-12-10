# Cipher Terminal

A read-only Binance Spot workstation for exploring USDT pairs, inspecting quoted spreads and annotating candles. Open the terminal, select a pair in Market watch, and compare the timestamp on the ticker with the receipt time and source on the order book.

![Cipher Terminal showing BTC/USDT candles, market watch and live depth](docs/terminal.png)

The screenshot records a live browser session on December 10, 2026. Its prices and rankings are historical.

Use the star next to a chart symbol to save it, then select **Watchlist** in Market watch. Saved pairs are stored in the current browser. On compact screens, **Browse markets** opens the picker and choosing a pair returns you to the chart.

## Run locally

Use Node 24 LTS and npm. No exchange account, API key or database is required.

```sh
git clone https://github.com/Hatim-A/Cipher-Terminal.git
cd Cipher-Terminal
npm ci
npm run dev
```

Open the local URL printed by Vite. For a production build, run `npm run build`, then `npm start`. A static HTTPS host can serve the entire `dist/` directory, including its third-party license file. Relative asset paths support subdirectory hosting. Browsers need access to the public provider domains described below.

## Work through a market

1. Choose **Top gainers** to rank the full returned USDT universe by rolling 24-hour percentage change. Search a symbol and select its row. The last price, chart and depth then refer to the same Binance Spot pair.
2. Choose a candle interval from one minute to one week. Scroll or drag to navigate the chart. Enable SMA 20 or EMA 20 to compare the close with its moving averages. Fit restores the entire loaded range. Fullscreen expands the panel on supporting browsers.
3. To measure a price move, choose **Measure**, then drag between two candles. Trend, Fibonacci retracements, brush strokes and text labels are anchored to chart times and prices. Use Explore to pan, Undo to remove the latest drawing, or Clear to reset. Drawings live in memory for the selected pair and interval.
4. Read the spread in USDT and basis points alongside the two sides of the book. Each row shows the quantity available at that price in base-asset units. Compare the receipt timestamp and source label when investigating a disconnect.
5. Open a story in **Research wire** to read a recent Bitcoin-related link submitted to Hacker News. The feed has its own source and refresh cycle.

## Data and methodology

| Panel | Provider and cadence | Interpretation |
| --- | --- | --- |
| Market watch and quote | Binance market-data-only REST, every 30 seconds after completion | Active ASCII USDT pairs with trades. Rank by quote turnover or percentage change calculated from rolling-window open and last price. Quote time is the exchange's ticker close time. |
| Candles | Binance klines, up to 300 bars, refreshed every 15 seconds | UTC open times. The latest bar may still be forming. Gaps are left as supplied. The chart does not interpolate trades or synthesize bars. |
| Order book | Binance partial-depth 20 stream at 100 ms publication cadence, plus REST initialization and fallback | Each event replaces the visible ladder. The interface shows the best ten rows per side. Receipt times are local UTC timestamps, not exchange event times. |
| Research wire | Algolia Hacker News search, every five minutes | Up to five unique HTTPS story links. Availability and coverage depend on the provider. |

Depth uses complete snapshots, so update IDs can jump. Older snapshot IDs are discarded. Crossed books, duplicate or unsorted levels, invalid decimal quantities and unsafe sequence numbers are rejected. If the socket closes, sends an invalid message or stays silent for 12 seconds, the terminal reconnects with capped exponential backoff. During recovery it polls depth every five seconds and explicitly labels REST results. A late HTTP response cannot overwrite a newer streaming ladder. Switching pairs cancels the previous subscription.

Displayed depth preserves the provider's decimal strings. The spread equals ask minus bid. The basis-point spread divides that difference by the bid/ask midpoint and multiplies by 10,000. Price changes and book calculations use decimal arithmetic. Rendering and technical indicators use floating-point numbers. The EMA starts at the first full-period SMA and then uses a smoothing factor of 2 / (period + 1). Both indicators include the latest forming bar.

## Architecture

- `src/market.ts` validates external JSON and implements the financial calculations. `src/api.ts` owns the fixed provider endpoints, request deadlines and origin-wide rate-limit cooldown.
- `src/depth.ts` manages one symbol's socket, fallback polling, update ordering and teardown independently of React.
- `src/use-resource.ts` schedules non-overlapping HTTP refreshes, cancels unmounted requests and retains the last successful value on intermittent failures.
- `src/Chart.tsx` renders TradingView Lightweight Charts. `src/annotations.ts` provides a canvas primitive that translates stored market coordinates into the current chart viewport.
- `src/main.tsx` renders the responsive workstation. Vite emits static assets and a production content-security policy allowing only the configured data sources. No credentials, order execution or user-data storage are involved.

## Verify a change

```sh
npm ci
npm run lint
npm test
npm run build
npx playwright install chromium
npm run test:e2e
npm audit
```

The unit suite covers decimal amounts, spreads, candle ordering, indicator warm-up, news links, depth reconnection and late responses. Playwright serves the built app and intercepts provider requests to verify search, ranking, pair and interval changes, chart controls, unavailable states and mobile layout. Test-only fixtures are synthetic and never bundled. Linux users can set `CHROMIUM_PATH=/usr/bin/chromium` to use an existing Chromium installation. CI runs the checks against a clean lockfile installation.

## Operational limits

Public provider endpoints may rate-limit, restrict regions or be unreachable from a particular network. The application indicates delayed, disconnected and unavailable sources. Partial depth covers displayed levels at observation time. It cannot reproduce queue position, hidden liquidity, historical tick sequences, execution fees or slippage. Quote, chart and book timestamps can differ because the providers publish and the app refreshes them independently.

The terminal sends requests directly from the browser to Binance and Algolia. Static deployments require HTTPS for secure contexts. A denied request can be investigated in the browser network panel without providing a secret.

## Sources and license

- [Binance market-data-only endpoints](https://developers.binance.com/docs/binance-spot-api-docs/faqs/market_data_only) and [partial book depth streams](https://developers.binance.com/docs/binance-spot-api-docs/web-socket-streams#partial-book-depth-streams)
- [Hacker News Search API](https://hn.algolia.com/api)
- [TradingView Lightweight Charts](https://www.tradingview.com/lightweight-charts/)

The repository retains its [existing noncommercial license](LICENSE). Check the terms before redistributing the application or using it commercially. Dependencies retain their respective licenses. The build emits `third-party-licenses.txt`. Market data and linked stories remain subject to their providers' terms.
