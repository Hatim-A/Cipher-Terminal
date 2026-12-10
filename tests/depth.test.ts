import assert from "node:assert/strict";
import { test } from "node:test";
import { type DepthView, subscribeDepth } from "../src/depth.ts";
import { parseBook } from "../src/market.ts";

function wire() {
  return { onmessage: null, onerror: null, onclose: null, close() {} } as Pick<
    WebSocket,
    "onmessage" | "onerror" | "onclose" | "close"
  >;
}
const payload = (id: number) => ({ lastUpdateId: id, bids: [["1", "1"]], asks: [["2", "4"]] });
function rig() {
  const timers = new Map<number, { fn: () => void; ms: number }>();
  const states: DepthView[] = [];
  const sockets: ReturnType<typeof wire>[] = [];
  let clock = 0,
    next = 1;
  let resolve!: (book: ReturnType<typeof parseBook>) => void;
  const stop = subscribeDepth("BTCUSDT", (v) => states.push(v), {
    snapshot: () =>
      new Promise((r) => {
        resolve = r;
      }),
    socket: () => {
      const s = wire();
      sockets.push(s);
      return s;
    },
    now: () => ++clock,
    later: (fn, ms) => {
      const id = next++;
      timers.set(id, { fn, ms });
      return id as unknown as ReturnType<typeof setTimeout>;
    },
    cancel: (id) => {
      timers.delete(Number(id));
    },
  });
  const message = (id: number) =>
    sockets
      .at(-1)
      ?.onmessage?.call(
        {} as WebSocket,
        new MessageEvent("message", { data: JSON.stringify(payload(id)) }),
      );
  const fire = (delay: number) => {
    const entry = [...timers.entries()].find(([, t]) => t.ms === delay);
    assert.ok(entry);
    timers.delete(entry[0]);
    entry[1].fn();
  };
  return {
    states,
    sockets,
    message,
    fire,
    resolve: (id: number) => resolve(parseBook(payload(id))),
    stop,
    timers,
  };
}
test("full snapshot tolerates sequence gaps, rejects regressions and delayed REST", async () => {
  const r = rig();
  r.message(3);
  r.message(57);
  r.message(4);
  r.resolve(1);
  await Promise.resolve();
  assert.equal(r.states.at(-1)?.book?.id, 57);
  assert.equal(r.states.at(-1)?.status, "Stream");
  r.stop();
  assert.equal(r.timers.size, 0);
});
test("idle connection reconnects and retains explicitly stale data", async () => {
  const r = rig();
  r.resolve(2);
  await Promise.resolve();
  assert.equal(r.states.at(-1)?.status, "REST snapshot");
  r.message(3);
  r.fire(12000);
  assert.equal(r.states.at(-1)?.status, "Reconnecting");
  assert.equal(r.states.at(-1)?.book?.id, 3);
  r.fire(1000);
  assert.equal(r.sockets.length, 2);
  r.message(4);
  assert.equal(r.states.at(-1)?.status, "Stream");
  r.stop();
});
test("cleanup cancels reconnect and ignores late HTTP", async () => {
  const r = rig();
  r.sockets[0]?.onerror?.call({} as WebSocket, new Event("error"));
  r.stop();
  const count = r.states.length;
  r.resolve(42);
  await Promise.resolve();
  assert.equal(r.states.length, count);
  assert.equal(r.timers.size, 0);
});
