import { endpoints, fetchDepth } from "./api.ts";
import { type Book, parseBook } from "./market.ts";
export interface DepthView {
  book?: Book;
  status: "Connecting" | "Stream" | "REST snapshot" | "Reconnecting" | "Unavailable";
  received?: number;
}
type Wire = Pick<WebSocket, "close" | "onclose" | "onerror" | "onmessage">;
interface Transport {
  socket: (url: string) => Wire;
  snapshot: typeof fetchDepth;
  now: () => number;
  later: (fn: () => void, delay: number) => ReturnType<typeof setTimeout>;
  cancel: typeof clearTimeout;
}
const browser: Transport = {
  socket: (url) => new WebSocket(url),
  snapshot: fetchDepth,
  now: Date.now,
  later: (fn, delay) => setTimeout(fn, delay),
  cancel: (timer) => clearTimeout(timer),
};

// Each Binance partial-depth event contains the entire top 20. A skipped update ID
// is safe; applying these messages as deltas would invent missing levels.
export function subscribeDepth(symbol: string, emit: (view: DepthView) => void, io = browser) {
  const abort = new AbortController();
  let last: Book | undefined, received: number | undefined;
  let socket: Wire | undefined,
    attempts = 0;
  let retry: ReturnType<typeof setTimeout> | undefined, watchdog: typeof retry, poll: typeof retry;
  const show = (status: DepthView["status"]) => {
    if (!abort.signal.aborted) emit({ book: last, received, status });
  };
  function apply(book: Book, status: "Stream" | "REST snapshot") {
    if (last && book.id < last.id) return false;
    last = book;
    received = io.now();
    show(status);
    return true;
  }
  let streaming = false;
  async function snapshot() {
    if (!streaming) {
      try {
        const data = await io.snapshot(symbol, abort.signal);
        if (!streaming && !abort.signal.aborted) apply(data, "REST snapshot");
      } catch {
        if (!streaming) show(last ? "Reconnecting" : "Unavailable");
      }
    }
    if (!abort.signal.aborted) poll = io.later(snapshot, 5000);
  }
  function connect() {
    if (abort.signal.aborted) return;
    function dropped() {
      if (abort.signal.aborted) return;
      io.cancel(watchdog);
      streaming = false;
      if (socket) {
        socket.onclose = null;
        socket.onerror = null;
        socket.onmessage = null;
        socket.close();
        socket = undefined;
      }
      show("Reconnecting");
      retry = io.later(connect, Math.min(1000 * 2 ** Math.min(attempts++, 5), 30000));
    }
    try {
      socket = io.socket(endpoints.stream(symbol));
    } catch {
      dropped();
      return;
    }
    const keepAlive = () => {
      io.cancel(watchdog);
      watchdog = io.later(dropped, 12000);
    };
    keepAlive();
    socket.onclose = dropped;
    socket.onerror = dropped;
    socket.onmessage = (event) => {
      try {
        const data = parseBook(JSON.parse(event.data));
        if (apply(data, "Stream")) {
          streaming = true;
          attempts = 0;
          keepAlive();
        }
      } catch {
        dropped();
      }
    };
  }
  show("Connecting");
  connect();
  void snapshot();
  return () => {
    abort.abort();
    io.cancel(poll);
    io.cancel(retry);
    io.cancel(watchdog);
    if (socket) {
      socket.onclose = null;
      socket.onerror = null;
      socket.onmessage = null;
      socket.close();
    }
  };
}
