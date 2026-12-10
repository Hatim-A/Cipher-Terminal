import { expect, type Page, test } from "@playwright/test";

async function fixtures(page: Page) {
  // Deliberately synthetic boundary data. Tests intercept every provider request.
  await page.routeWebSocket("wss://data-stream.binance.vision/**", () => {});
  await page.route("https://hn.algolia.com/**", (route) => route.fulfill({ json: { hits: [] } }));
  await page.route("https://data-api.binance.vision/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/24hr"))
      return route.fulfill({
        json: ["BTCUSDT", "ETHUSDT"].map((symbol, index) => ({
          symbol,
          count: 4,
          lastPrice: String(101 + index),
          openPrice: "100",
          quoteVolume: String(20 - index),
          closeTime: Date.now(),
        })),
      });
    if (url.pathname.endsWith("/klines"))
      return route.fulfill({
        json: Array.from({ length: 32 }, (_, i) => [
          (1700000000 + i * 60) * 1000,
          "100",
          "120",
          "90",
          String(100 + (i % 5)),
          "10",
        ]),
      });
    return route.fulfill({
      json: { lastUpdateId: 141, bids: [["100", "0.3300"]], asks: [["101", "1.2340"]] },
    });
  });
}
test("switches pairs, intervals and chart tools; shows provider precision and source", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await fixtures(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "BTC / USDT" })).toBeVisible();
  await expect(page.getByText("REST snapshot", { exact: true })).toBeVisible();
  await expect(page.getByRole("cell", { name: "1.234", exact: true })).toBeVisible();
  await page.getByLabel("Sort pairs").selectOption("gainers");
  await expect(page.locator(".market-row").first()).toContainText("ETH");
  await page.getByLabel("Search pairs").fill("ETH");
  await page.locator(".market-row").click();
  await expect(page.getByRole("heading", { name: "ETH / USDT" })).toBeVisible();
  await page.getByRole("button", { name: "1h", exact: true }).click();
  await expect(page.getByRole("button", { name: "1h", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByRole("button", { name: "SMA 20" }).click();
  await expect(page.getByRole("button", { name: "SMA 20" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByLabel("Chart tool").selectOption("Trend");
  const drawing = page.getByLabel("Chart annotation surface");
  const bounds = await drawing.boundingBox();
  expect(bounds).toBeTruthy();
  if (bounds) {
    await page.mouse.move(bounds.x + 50, bounds.y + 60);
    await page.mouse.down();
    await page.mouse.move(bounds.x + 150, bounds.y + 95);
    await page.mouse.up();
  }
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.getByText(/32 candles/)).toBeVisible();
  expect(errors).toEqual([]);
});
test("provider failure leaves a labelled empty market, and mobile view fits horizontally", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.routeWebSocket("wss://data-stream.binance.vision/**", () => {});
  await page.route(/^https:\/\//, (route) => route.fulfill({ status: 503, body: "Unavailable" }));
  await page.goto("/");
  await expect(page.getByText("Awaiting ticker")).toBeVisible();
  await expect(page.getByText(/Candle history unavailable/)).toBeVisible();
  await expect(page.getByText("Unavailable", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});

test("mobile picker saves pairs, restores them on reload and returns focus", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 780 });
  await fixtures(page);
  await page.goto("/");
  const toggle = page.locator(".picker-toggle");
  const save = page.getByRole("button", { name: "Save pair to watchlist" });
  await expect(page.getByRole("heading", { name: "BTC / USDT" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Market watch" })).toBeHidden();
  await save.click();
  await expect(save).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(save).toHaveAttribute("aria-pressed", "true");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await page.getByRole("button", { name: "Watchlist 1" }).click();
  await expect(page.locator(".market-row")).toHaveCount(1);
  await page.getByLabel("Search pairs").fill("BTC / USDT");
  await page.locator(".market-row").click();
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await save.click();
  await toggle.click();
  await expect(page.getByText("Save a pair from the chart header.")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});
