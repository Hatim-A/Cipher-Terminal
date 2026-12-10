import {
  CandlestickSeries,
  ColorType,
  createChart,
  LineSeries,
  type UTCTimestamp,
} from "lightweight-charts";
import { useEffect, useRef, useState } from "react";
import { Annotations, type Tool, tools } from "./annotations";
import { type Candle, indicators } from "./market";

function makeChart(host: HTMLDivElement) {
  const chart = createChart(host, {
    autoSize: true,
    layout: { background: { type: ColorType.Solid, color: "#101818" }, textColor: "#aebeb9" },
    grid: { vertLines: { color: "#192524" }, horzLines: { color: "#23302e" } },
    timeScale: { timeVisible: true, secondsVisible: false },
    rightPriceScale: { borderVisible: false },
    crosshair: { mode: 0 },
  });
  const candles = chart.addSeries(CandlestickSeries, {
    upColor: "#78dfb0",
    downColor: "#ee988c",
    borderVisible: false,
    wickUpColor: "#78dfb0",
    wickDownColor: "#ee988c",
  });
  const sma = chart.addSeries(LineSeries, {
    color: "#e9c976",
    lineWidth: 1,
    lastValueVisible: false,
    priceLineVisible: false,
  });
  const ema = chart.addSeries(LineSeries, {
    color: "#a9a8ff",
    lineWidth: 1,
    lastValueVisible: false,
    priceLineVisible: false,
  });
  const drawings = new Annotations();
  candles.attachPrimitive(drawings);
  return { chart, candles, sma, ema, drawings };
}
const chartTime = <T extends { time: number }>(point: T) => ({
  ...point,
  time: point.time as UTCTimestamp,
});
export function Chart({ data }: { data: Candle[] }) {
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<ReturnType<typeof makeChart> | null>(null);
  const initialized = useRef(false);
  const [sma, setSma] = useState(false),
    [ema, setEma] = useState(false);
  const [tool, setTool] = useState<Tool>("Explore"),
    [label, setLabel] = useState("");
  useEffect(() => {
    if (!host.current) return;
    const instance = makeChart(host.current);
    api.current = instance;
    return () => {
      api.current = null;
      initialized.current = false;
      instance.chart.remove();
    };
  }, []);
  useEffect(() => {
    const instance = api.current;
    const latest = data.at(-1);
    if (!instance || !latest) return;
    const precision = Math.min(12, Math.max(2, 3 - Math.floor(Math.log10(latest.close))));
    instance.candles.applyOptions({
      priceFormat: { type: "price", precision, minMove: 10 ** -precision },
    });
    instance.candles.setData(data.map(chartTime));
    const lines = indicators(data);
    instance.sma.setData(sma ? lines.sma.map(chartTime) : []);
    instance.ema.setData(ema ? lines.ema.map(chartTime) : []);
    if (!initialized.current) {
      instance.chart
        .timeScale()
        .setVisibleLogicalRange({ from: Math.max(0, data.length - 100), to: data.length + 2 });
      initialized.current = true;
    }
  }, [data, sma, ema]);
  return (
    <>
      <div className="chart-actions">
        <button type="button" aria-pressed={sma} onClick={() => setSma(!sma)}>
          SMA 20
        </button>
        <button type="button" aria-pressed={ema} onClick={() => setEma(!ema)}>
          EMA 20
        </button>
        <select
          aria-label="Chart tool"
          value={tool}
          onChange={(e) => setTool(e.target.value as Tool)}
        >
          {tools.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
        {tool === "Label" && (
          <input
            aria-label="Chart label"
            placeholder="Label text"
            maxLength={60}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
          />
        )}
        <button type="button" onClick={() => api.current?.drawings.undo()}>
          Undo
        </button>
        <button type="button" onClick={() => api.current?.drawings.clear()}>
          Clear
        </button>
        <button type="button" onClick={() => api.current?.chart.timeScale().fitContent()}>
          Fit
        </button>
      </div>
      <div className="plot">
        <div className="canvas" ref={host} />
        {tool !== "Explore" && (
          <canvas
            aria-label="Chart annotation surface"
            className="drawing"
            onPointerDown={(e) => {
              const b = e.currentTarget.getBoundingClientRect();
              e.currentTarget.setPointerCapture(e.pointerId);
              api.current?.drawings.start(tool, e.clientX - b.left, e.clientY - b.top, label);
            }}
            onPointerMove={(e) => {
              if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
              const b = e.currentTarget.getBoundingClientRect();
              api.current?.drawings.move(e.clientX - b.left, e.clientY - b.top);
            }}
            onPointerUp={(e) => {
              e.currentTarget.releasePointerCapture(e.pointerId);
              api.current?.drawings.finish();
            }}
            onPointerCancel={() => api.current?.drawings.finish()}
          />
        )}
      </div>
    </>
  );
}
