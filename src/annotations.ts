import type {
  IPrimitivePaneRenderer,
  ISeriesPrimitive,
  SeriesAttachedParameter,
  Time,
} from "lightweight-charts";
export const tools = ["Explore", "Trend", "Measure", "Retracement", "Brush", "Label"] as const;
export type Tool = (typeof tools)[number];
type Anchor = { time: Time; price: number };
interface Drawing {
  tool: Tool;
  points: Anchor[];
  label: string;
}
export class Annotations implements ISeriesPrimitive {
  private api?: SeriesAttachedParameter;
  private saved: Drawing[] = [];
  private active?: Drawing;
  attached(api: SeriesAttachedParameter) {
    this.api = api;
  }
  detached() {
    this.api = undefined;
  }
  private anchor(x: number, y: number): Anchor | undefined {
    if (!this.api) return;
    const time = this.api.chart.timeScale().coordinateToTime(x);
    const price = this.api.series.coordinateToPrice(y);
    if (time !== null && price !== null && price > 0) return { time, price };
  }
  start(tool: Tool, x: number, y: number, label: string) {
    const point = this.anchor(x, y);
    if (tool === "Explore" || !point) return;
    this.active = { tool, points: [point], label: label.slice(0, 60) };
    this.api?.requestUpdate();
  }
  move(x: number, y: number) {
    const point = this.anchor(x, y),
      drawing = this.active;
    if (!drawing || !point || drawing.tool === "Label") return;
    if (drawing.tool === "Brush") {
      if (drawing.points.length < 1500) drawing.points.push(point);
    } else drawing.points[1] = point;
    this.api?.requestUpdate();
  }
  finish() {
    if (
      this.active &&
      (this.active.points.length > 1 || (this.active.tool === "Label" && this.active.label))
    ) {
      if (this.saved.length >= 128) this.saved.shift();
      this.saved.push(this.active);
    }
    this.active = undefined;
    this.api?.requestUpdate();
  }
  clear() {
    this.saved = [];
    this.active = undefined;
    this.api?.requestUpdate();
  }
  undo() {
    this.saved.pop();
    this.active = undefined;
    this.api?.requestUpdate();
  }
  private renderer: IPrimitivePaneRenderer = {
    draw: (target) => {
      const api = this.api;
      if (!api) return;
      // biome-ignore lint/correctness/useHookAtTopLevel: fancy-canvas drawing context method.
      target.useMediaCoordinateSpace(({ context: ctx }) => {
        ctx.save();
        ctx.strokeStyle = "#f3c87c";
        ctx.fillStyle = "#f3c87c";
        ctx.font = "12px monospace";
        for (const drawing of this.active ? [...this.saved, this.active] : this.saved) {
          const points = drawing.points.map((p) => ({
            x: api.chart.timeScale().timeToCoordinate(p.time),
            y: api.series.priceToCoordinate(p.price),
          }));
          const first = points[0],
            last = points.at(-1);
          if (
            !first ||
            first.x === null ||
            first.y === null ||
            !last ||
            last.x === null ||
            last.y === null
          )
            continue;
          if (drawing.tool === "Label") {
            ctx.fillText(drawing.label, first.x, first.y);
            continue;
          }
          ctx.beginPath();
          ctx.moveTo(first.x, first.y);
          for (const p of points) if (p.x !== null && p.y !== null) ctx.lineTo(p.x, p.y);
          ctx.stroke();
          if (drawing.tool === "Measure") {
            const start = drawing.points[0],
              end = drawing.points.at(-1);
            if (!start || !end) continue;
            const percent = (end.price / start.price - 1) * 100;
            ctx.fillText(`${percent.toFixed(2)}%`, last.x + 4, last.y - 4);
          }
          if (drawing.tool === "Retracement")
            for (const level of [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1]) {
              const y = first.y + (last.y - first.y) * level;
              ctx.beginPath();
              ctx.moveTo(first.x, y);
              ctx.lineTo(last.x, y);
              ctx.stroke();
              ctx.fillText(String(level), last.x + 2, y);
            }
        }
        ctx.restore();
      });
    },
  };
  private views = [{ renderer: () => this.renderer }];
  paneViews() {
    return this.views;
  }
}
