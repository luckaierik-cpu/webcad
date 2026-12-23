import { bboxIntersects, bboxOfShape } from '../geometry/bbox';
import { dimensionGeometry, screenDimStyle, type DimGeometry } from '../geometry/dimension';
import type { Mark } from '../geometry/mark';
import { primitivesOf } from '../geometry/primitives';
import type { AnyShape, Primitive, TextShape } from '../geometry/shapes';
import { textLength } from '../geometry/text';
import { vec, type Vec2 } from '../geometry/vec';
import type { CamData } from '../model/cam';
import type { ReadonlyDocument } from '../model/document';
import type { Entity, EntityId } from '../model/entities';
import type { SnapResult } from '../snap/osnap';
import { sk } from '../i18n/sk';
import { aciToCss } from './aci';
import { visibleWorld, worldToScreen, type Camera, type Viewport } from './camera';
import { gridSteps } from './grid';

export interface CursorState {
  /** Effective cursor in screen px (after touch offset, before snap). */
  readonly screen: Vec2;
  /** Finger position for touch (to draw the guide line), otherwise null. */
  readonly finger: Vec2 | null;
  readonly touch: boolean;
}

/** Selection rectangle in world coordinates; crossing = drawn right to left. */
export interface SelectionRect {
  readonly a: Vec2;
  readonly b: Vec2;
  readonly crossing: boolean;
}

export interface FrameState {
  readonly doc: ReadonlyDocument;
  readonly camera: Camera;
  readonly viewport: Viewport;
  readonly preview: readonly AnyShape[];
  readonly cursor: CursorState | null;
  readonly snap: SnapResult | null;
  readonly showGrid: boolean;
  /** Selected entities (drawn dashed). */
  readonly selected: ReadonlySet<EntityId>;
  /** Entities a running tool works on (drawn dashed like a selection). */
  readonly highlighted: ReadonlySet<EntityId>;
  /** Entity under the cursor while selecting (drawn thicker). */
  readonly hover: EntityId | null;
  readonly selectionRect: SelectionRect | null;
  /** Places pointed at by a command. */
  readonly marks: readonly Mark[];
}

const COLORS = {
  background: '#1f2329',
  gridMinor: 'rgba(255,255,255,0.05)',
  gridMajor: 'rgba(255,255,255,0.11)',
  axisX: 'rgba(230,80,80,0.55)',
  axisY: 'rgba(80,200,90,0.55)',
  preview: '#7fc4ff',
  cursor: 'rgba(255,255,255,0.75)',
  snap: '#ffb000',
  mark: '#ff4d6d',
  cam: '#c78bff',
  snapText: '#1f2329',
  windowStroke: '#4f9dff',
  windowFill: 'rgba(79,157,255,0.12)',
  crossingStroke: '#5ad26a',
  crossingFill: 'rgba(90,210,106,0.12)',
};

/** Radius of the ring around a marked place (screen px). */
const MARK_PX = 13;

/** Radius of the program zero symbol (screen px). */
const DATUM_PX = 9;

const DIM_FONT = 'system-ui, sans-serif';
/** Texts are drawn at this font size and scaled to their height and length in the drawing. */
const TEXT_FONT_PX = 100;
const TEXT_FONT = `${TEXT_FONT_PX}px Arial, Helvetica, sans-serif`;

/** What was drawn for one dimension in the last frame (screen px); read by tests via the debug state. */
export interface DrawnDimension {
  readonly value: string;
  readonly text: { readonly x: number; readonly y: number; readonly px: number; readonly width: number };
  /** Screen centroids of the filled arrow triangles. */
  readonly arrows: readonly { readonly x: number; readonly y: number }[];
}

/** One text drawn in the last frame (screen px of its insertion point, height of capitals, length). */
export interface DrawnText {
  readonly value: string;
  readonly x: number;
  readonly y: number;
  readonly px: number;
  readonly width: number;
}

/** CAM data drawn in the last frame: program zero and the corners of the stock (screen px). */
export interface DrawnCam {
  readonly datum: Vec2 | null;
  readonly stock: { readonly min: Vec2; readonly max: Vec2 } | null;
}

/** Draws a frame onto a 2D canvas. Reads the model; never modifies it. */
export class CanvasRenderer {
  private readonly ctx: CanvasRenderingContext2D;
  /** Dimensions drawn in the last frame. */
  drawnDimensions: DrawnDimension[] = [];
  /** Texts drawn in the last frame. */
  drawnTexts: DrawnText[] = [];

  /** Program zero and stock drawn in the last frame (screen px). */
  drawnCam: DrawnCam = { datum: null, stock: null };

  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D not supported');
    this.ctx = ctx;
  }

  /** Matches the backing store to CSS size × devicePixelRatio. */
  resize(vp: Viewport, dpr: number): void {
    const w = Math.round(vp.width * dpr);
    const h = Math.round(vp.height * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  draw(f: FrameState): void {
    const { ctx } = this;
    this.drawnDimensions = [];
    this.drawnTexts = [];
    ctx.fillStyle = COLORS.background;
    ctx.fillRect(0, 0, f.viewport.width, f.viewport.height);
    if (f.showGrid) this.drawGrid(f.camera, f.viewport);

    const view = visibleWorld(f.camera, f.viewport);
    ctx.lineWidth = 1;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const marked = (e: Entity) => f.selected.has(e.id) || f.highlighted.has(e.id);
    for (const layer of f.doc.layers()) {
      if (!layer.visible) continue;
      const color = aciToCss(layer.color);
      const inView = [...f.doc.entities()].filter(
        (e) => e.layerId === layer.id && bboxIntersects(bboxOfShape(e), view),
      );
      // Locked layers are drawn dimmed (they cannot be selected or modified).
      ctx.globalAlpha = layer.locked ? 0.45 : 1;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.fillStyle = color;
      this.strokeShapes(
        inView.filter((e) => !marked(e) && e.id !== f.hover),
        f.camera,
        f.viewport,
      );
      const sel = inView.filter(marked);
      if (sel.length) {
        ctx.lineWidth = 2;
        ctx.setLineDash([7, 4]);
        this.strokeShapes(sel, f.camera, f.viewport, true);
        ctx.setLineDash([]);
      }
      const hover = inView.find((e) => e.id === f.hover && !marked(e));
      if (hover) {
        ctx.lineWidth = 3;
        this.strokeShapes([hover], f.camera, f.viewport, true);
      }
    }
    ctx.globalAlpha = 1;
    ctx.lineWidth = 1;
    this.drawCam(f.doc.cam, f.camera, f.viewport);
    if (f.selectionRect) this.drawSelectionRect(f.selectionRect, f.camera, f.viewport);

    if (f.preview.length) {
      ctx.strokeStyle = COLORS.preview;
      ctx.fillStyle = COLORS.preview;
      ctx.setLineDash([6, 4]);
      this.strokeShapes(f.preview, f.camera, f.viewport);
      ctx.setLineDash([]);
    }
    if (f.marks.length) this.drawMarks(f.marks, f.camera, f.viewport);
    if (f.cursor) this.drawCursor(f.cursor, f.viewport);
    if (f.snap) this.drawSnap(f.snap, f.camera, f.viewport);
  }

  /** Stock as a dash-dot rectangle, program zero as the usual quartered circle with a fixed screen size. */
  private drawCam(cam: CamData, camera: Camera, vp: Viewport): void {
    const { ctx } = this;
    ctx.strokeStyle = COLORS.cam;
    ctx.fillStyle = COLORS.cam;
    ctx.lineWidth = 1.5;
    let stock: DrawnCam['stock'] = null;
    if (cam.stock) {
      stock = { min: worldToScreen(camera, vp, cam.stock.min), max: worldToScreen(camera, vp, cam.stock.max) };
      const { min, max } = stock;
      ctx.setLineDash([10, 4, 2, 4]);
      ctx.strokeRect(min.x, max.y, max.x - min.x, min.y - max.y);
      ctx.setLineDash([]);
    }
    const datum = cam.datum ? worldToScreen(camera, vp, cam.datum) : null;
    if (datum) {
      const { x, y } = datum;
      ctx.beginPath();
      ctx.arc(x, y, DATUM_PX, 0, 2 * Math.PI);
      ctx.moveTo(x - 1.7 * DATUM_PX, y);
      ctx.lineTo(x + 1.7 * DATUM_PX, y);
      ctx.moveTo(x, y - 1.7 * DATUM_PX);
      ctx.lineTo(x, y + 1.7 * DATUM_PX);
      ctx.stroke();
      ctx.beginPath();
      for (const start of [0, Math.PI]) {
        ctx.moveTo(x, y);
        ctx.arc(x, y, DATUM_PX, start, start + Math.PI / 2);
        ctx.closePath();
      }
      ctx.fill();
    }
    ctx.lineWidth = 1;
    this.drawnCam = { datum, stock };
  }

  /** Rings with a fixed screen size; crossings and overlaps have a cross inside, branches a dot. */
  private drawMarks(marks: readonly Mark[], cam: Camera, vp: Viewport): void {
    const { ctx } = this;
    ctx.strokeStyle = COLORS.mark;
    ctx.fillStyle = COLORS.mark;
    ctx.lineWidth = 2.5;
    for (const m of marks) {
      const p = worldToScreen(cam, vp, m.point);
      ctx.beginPath();
      ctx.arc(p.x, p.y, MARK_PX, 0, 2 * Math.PI);
      if (m.kind === 'crossing' || m.kind === 'overlap') {
        const d = MARK_PX / 2;
        ctx.moveTo(p.x - d, p.y - d);
        ctx.lineTo(p.x + d, p.y + d);
        ctx.moveTo(p.x - d, p.y + d);
        ctx.lineTo(p.x + d, p.y - d);
      }
      ctx.stroke();
      if (m.kind !== 'branch') continue;
      ctx.beginPath();
      ctx.arc(p.x, p.y, MARK_PX / 4, 0, 2 * Math.PI);
      ctx.fill();
    }
    ctx.lineWidth = 1;
  }

  /**
   * Strokes curves and dimension lines in one path, then fills dimension arrows and texts. outlineTexts
   * draws the box of texts too: letters are filled, so a dashed or thicker line would not show on them.
   */
  private strokeShapes(shapes: readonly AnyShape[], cam: Camera, vp: Viewport, outlineTexts = false): void {
    const { ctx } = this;
    const dims: DimGeometry[] = [];
    const texts: TextShape[] = [];
    ctx.beginPath();
    for (const s of shapes) {
      if (s.kind === 'text') texts.push(s);
      if (s.kind === 'text' && !outlineTexts) continue;
      if (s.kind === 'dimension') {
        // Text, arrows and extension offsets keep their screen size at every zoom (px, not mm).
        const g = dimensionGeometry(s, screenDimStyle(cam.scale));
        dims.push(g);
        for (const l of g.lines) this.pathPrimitive(l, cam, vp);
      } else for (const p of primitivesOf(s)) this.pathPrimitive(p, cam, vp);
    }
    ctx.stroke();
    if (dims.length) this.fillDimensions(dims, cam, vp);
    if (texts.length) this.fillTexts(texts, cam, vp);
  }

  /** Texts keep their size in mm. The font is fitted to the text box the geometry works with. */
  private fillTexts(texts: readonly TextShape[], cam: Camera, vp: Viewport): void {
    const { ctx } = this;
    ctx.save();
    ctx.font = TEXT_FONT;
    const capPx = ctx.measureText('H').actualBoundingBoxAscent || TEXT_FONT_PX;
    for (const t of texts) {
      const p = worldToScreen(cam, vp, t.pos);
      const px = t.height * cam.scale;
      const width = textLength(t.value, t.height) * cam.scale;
      const natural = ctx.measureText(t.value).width;
      if (!(natural > 0)) continue;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(-t.angle); // Y flip: world CCW is screen clockwise
      ctx.scale(width / natural, px / capPx);
      ctx.fillText(t.value, 0, 0);
      ctx.restore();
      this.drawnTexts.push({ value: t.value, x: p.x, y: p.y, px, width });
    }
    ctx.restore();
  }

  private fillDimensions(dims: readonly DimGeometry[], cam: Camera, vp: Viewport): void {
    const { ctx } = this;
    ctx.beginPath();
    for (const g of dims) {
      for (const tri of g.arrows) {
        tri.forEach((p, i) => {
          const q = worldToScreen(cam, vp, p);
          if (i === 0) ctx.moveTo(q.x, q.y);
          else ctx.lineTo(q.x, q.y);
        });
        ctx.closePath();
      }
    }
    ctx.fill();
    const px = dims[0]!.text.height * cam.scale;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `${px}px ${DIM_FONT}`;
    for (const g of dims) {
      const p = worldToScreen(cam, vp, g.text.pos);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(-g.text.angle); // Y flip: world CCW is screen clockwise
      ctx.fillText(g.text.value, 0, 0);
      ctx.restore();
      this.drawnDimensions.push({
        value: g.text.value,
        text: { x: p.x, y: p.y, px, width: ctx.measureText(g.text.value).width },
        arrows: g.arrows.map((tri) => {
          const q = tri.map((v) => worldToScreen(cam, vp, v));
          return { x: (q[0]!.x + q[1]!.x + q[2]!.x) / 3, y: (q[0]!.y + q[1]!.y + q[2]!.y) / 3 };
        }),
      });
    }
    ctx.textAlign = 'start';
    ctx.textBaseline = 'alphabetic';
  }

  private pathPrimitive(p: Primitive, cam: Camera, vp: Viewport): void {
    const { ctx } = this;
    switch (p.kind) {
      case 'line': {
        const a = worldToScreen(cam, vp, p.p1);
        const b = worldToScreen(cam, vp, p.p2);
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        break;
      }
      case 'circle': {
        const c = worldToScreen(cam, vp, p.center);
        const r = p.r * cam.scale;
        ctx.moveTo(c.x + r, c.y);
        ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
        break;
      }
      case 'arc': {
        const c = worldToScreen(cam, vp, p.center);
        const r = p.r * cam.scale;
        // Y flip: world CCW becomes screen counter-clockwise with negated angles.
        ctx.moveTo(c.x + r * Math.cos(-p.start), c.y + r * Math.sin(-p.start));
        ctx.arc(c.x, c.y, r, -p.start, -p.end, true);
        break;
      }
    }
  }

  private drawSelectionRect(r: SelectionRect, cam: Camera, vp: Viewport): void {
    const { ctx } = this;
    const a = worldToScreen(cam, vp, r.a);
    const b = worldToScreen(cam, vp, r.b);
    const x = Math.min(a.x, b.x);
    const y = Math.min(a.y, b.y);
    const w = Math.abs(a.x - b.x);
    const h = Math.abs(a.y - b.y);
    ctx.fillStyle = r.crossing ? COLORS.crossingFill : COLORS.windowFill;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = r.crossing ? COLORS.crossingStroke : COLORS.windowStroke;
    ctx.lineWidth = 1;
    ctx.setLineDash(r.crossing ? [6, 4] : []);
    ctx.strokeRect(x + 0.5, y + 0.5, w, h);
    ctx.setLineDash([]);
  }

  private drawGrid(cam: Camera, vp: Viewport): void {
    const { ctx } = this;
    const view = visibleWorld(cam, vp);
    const { minor, major } = gridSteps(cam.scale);
    const line = (x1: number, y1: number, x2: number, y2: number) => {
      ctx.moveTo(Math.round(x1) + 0.5, Math.round(y1) + 0.5);
      ctx.lineTo(Math.round(x2) + 0.5, Math.round(y2) + 0.5);
    };
    const pass = (step: number, style: string) => {
      ctx.strokeStyle = style;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = Math.ceil(view.minX / step) * step; x <= view.maxX; x += step) {
        const s = worldToScreen(cam, vp, vec(x, 0)).x;
        line(s, 0, s, vp.height);
      }
      for (let y = Math.ceil(view.minY / step) * step; y <= view.maxY; y += step) {
        const s = worldToScreen(cam, vp, vec(0, y)).y;
        line(0, s, vp.width, s);
      }
      ctx.stroke();
    };
    pass(minor, COLORS.gridMinor);
    pass(major, COLORS.gridMajor);
    const o = worldToScreen(cam, vp, vec(0, 0));
    ctx.beginPath();
    ctx.strokeStyle = COLORS.axisX;
    line(0, o.y, vp.width, o.y);
    ctx.stroke();
    ctx.beginPath();
    ctx.strokeStyle = COLORS.axisY;
    line(o.x, 0, o.x, vp.height);
    ctx.stroke();
  }

  private drawCursor(c: CursorState, vp: Viewport): void {
    const { ctx } = this;
    const { x, y } = c.screen;
    ctx.strokeStyle = COLORS.cursor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    if (c.touch) {
      const s = 28;
      ctx.moveTo(x - s, y);
      ctx.lineTo(x + s, y);
      ctx.moveTo(x, y - s);
      ctx.lineTo(x, y + s);
      ctx.rect(x - 4, y - 4, 8, 8);
      if (c.finger) {
        ctx.stroke();
        ctx.beginPath();
        ctx.setLineDash([2, 4]);
        ctx.moveTo(c.finger.x, c.finger.y);
        ctx.lineTo(x, y + 4);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath();
      }
    } else {
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(vp.width, y + 0.5);
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, vp.height);
      ctx.rect(x - 4.5, y - 4.5, 9, 9);
    }
    ctx.stroke();
  }

  private drawSnap(s: SnapResult, cam: Camera, vp: Viewport): void {
    const { ctx } = this;
    const p = worldToScreen(cam, vp, s.point);
    const r = 7;
    ctx.strokeStyle = COLORS.snap;
    ctx.lineWidth = 2;
    ctx.beginPath();
    switch (s.kind) {
      case 'endpoint':
        ctx.rect(p.x - r, p.y - r, 2 * r, 2 * r);
        break;
      case 'midpoint':
        ctx.moveTo(p.x, p.y - r);
        ctx.lineTo(p.x + r, p.y + r);
        ctx.lineTo(p.x - r, p.y + r);
        ctx.closePath();
        break;
      case 'center':
        ctx.moveTo(p.x + r, p.y);
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        break;
      case 'intersection':
        ctx.moveTo(p.x - r, p.y - r);
        ctx.lineTo(p.x + r, p.y + r);
        ctx.moveTo(p.x + r, p.y - r);
        ctx.lineTo(p.x - r, p.y + r);
        break;
      case 'perpendicular':
        ctx.moveTo(p.x - r, p.y - r);
        ctx.lineTo(p.x - r, p.y + r);
        ctx.lineTo(p.x + r, p.y + r);
        ctx.moveTo(p.x - r, p.y);
        ctx.lineTo(p.x, p.y);
        ctx.lineTo(p.x, p.y + r);
        break;
      case 'quadrant': // diamond
        ctx.moveTo(p.x, p.y - r);
        ctx.lineTo(p.x + r, p.y);
        ctx.lineTo(p.x, p.y + r);
        ctx.lineTo(p.x - r, p.y);
        ctx.closePath();
        break;
      case 'tangent': // circle with a tangent line on top
        ctx.moveTo(p.x + r * 0.7, p.y);
        ctx.arc(p.x, p.y, r * 0.7, 0, Math.PI * 2);
        ctx.moveTo(p.x - r, p.y - r * 0.7);
        ctx.lineTo(p.x + r, p.y - r * 0.7);
        break;
      case 'nearest': // hourglass
        ctx.moveTo(p.x - r, p.y - r);
        ctx.lineTo(p.x + r, p.y - r);
        ctx.lineTo(p.x - r, p.y + r);
        ctx.lineTo(p.x + r, p.y + r);
        ctx.closePath();
        break;
    }
    ctx.stroke();
    const label = sk.snap[s.kind];
    ctx.font = '12px system-ui, sans-serif';
    const w = ctx.measureText(label).width + 8;
    const lx = Math.min(p.x + 12, vp.width - w - 2);
    const ly = Math.max(p.y - 30, 2);
    ctx.fillStyle = COLORS.snap;
    ctx.fillRect(lx, ly, w, 18);
    ctx.fillStyle = COLORS.snapText;
    ctx.fillText(label, lx + 4, ly + 13);
  }
}
