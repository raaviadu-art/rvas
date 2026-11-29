import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import {
  Download,
  Eraser,
  Hand,
  Highlighter,
  Minus,
  MousePointer,
  PenTool,
  Redo2,
  Trash2,
  Undo2,
} from 'lucide-react';
import type { InkTool, Stroke, StrokePoint } from '../types';
import { uid } from '../db/studyDb';
import { downloadFileOffline } from '../utils/nativeBridge';

export type PdfOverlayTool = 'read' | InkTool;

interface AnnotatablePdfCanvasProps {
  pdfDoc: PDFDocumentProxy;
  pageNum: number;
  scale: number;
  strokes: Stroke[];
  fingerDraw: boolean;
  onToggleFingerDraw?: () => void;
  onChangeScale?: (nextScale: number) => void;
  onChangeStrokes: (next: Stroke[]) => void;
  onToast: (msg: string) => void;
  hideToolbar?: boolean;
  externalTool?: PdfOverlayTool;
  externalColor?: string;
  externalWidth?: number;
  onInteract?: () => void;
}

const HIGHLIGHT_COLORS = ['#fde047', '#86efac', '#93c5fd', '#f9a8d4'];
const PEN_COLORS = ['#1d2b3a', '#1d4ed8', '#b3402f', '#15803d', '#7e22ce'];

// Normalized coordinates 0..1000 so annotations stay locked to exact PDF content across zoom & resize
const NORM = 1000;

function drawNormalizedStroke(
  ctx: CanvasRenderingContext2D,
  stroke: Stroke,
  w: number,
  h: number
) {
  const pts = stroke.points;
  if (pts.length === 0) return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = stroke.geometric ? 'miter' : 'round';

  const sx = w / NORM;
  const sy = h / NORM;
  const avgScale = (sx + sy) / 2;

  if (stroke.tool === 'highlighter') {
    ctx.globalAlpha = 0.36;
    ctx.strokeStyle = stroke.color;
  } else if (stroke.tool === 'eraser') {
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'destination-out';
    ctx.strokeStyle = '#000000';
  } else {
    ctx.globalAlpha = 1;
    ctx.strokeStyle = stroke.color;
  }

  if (pts.length === 1) {
    const p = pts[0];
    const r = Math.max(1, (stroke.width * avgScale) / 2);
    ctx.fillStyle = ctx.strokeStyle;
    ctx.beginPath();
    ctx.arc(p.x * sx, p.y * sy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  if (stroke.geometric || pts.length === 2) {
    ctx.lineWidth = Math.max(1.5, stroke.width * avgScale);
    ctx.beginPath();
    ctx.moveTo(pts[0].x * sx, pts[0].y * sy);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i].x * sx, pts[i].y * sy);
    }
    ctx.stroke();
    ctx.restore();
    return;
  }

  for (let i = 1; i < pts.length; i++) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const pScale = stroke.tool === 'pen' ? 0.5 + ((prev.p + curr.p) / 2) * 0.85 : 1;
    ctx.lineWidth = Math.max(1.5, stroke.width * avgScale * pScale);

    ctx.beginPath();
    if (i === 1) {
      ctx.moveTo(prev.x * sx, prev.y * sy);
      ctx.lineTo(((prev.x + curr.x) / 2) * sx, ((prev.y + curr.y) / 2) * sy);
    } else {
      const prev2 = pts[i - 2];
      ctx.moveTo(((prev2.x + prev.x) / 2) * sx, ((prev2.y + prev.y) / 2) * sy);
      ctx.quadraticCurveTo(
        prev.x * sx,
        prev.y * sy,
        ((prev.x + curr.x) / 2) * sx,
        ((prev.y + curr.y) / 2) * sy
      );
    }
    ctx.stroke();
  }

  // Complete final half-segment cleanly to exact endpoint
  const secondLast = pts[pts.length - 2];
  const last = pts[pts.length - 1];
  ctx.beginPath();
  ctx.moveTo(((secondLast.x + last.x) / 2) * sx, ((secondLast.y + last.y) / 2) * sy);
  ctx.lineTo(last.x * sx, last.y * sy);
  ctx.stroke();

  ctx.restore();
}

export const AnnotatablePdfCanvas: React.FC<AnnotatablePdfCanvasProps> = ({
  pdfDoc,
  pageNum,
  scale,
  strokes,
  fingerDraw,
  onToggleFingerDraw,
  onChangeScale,
  onChangeStrokes,
  onToast,
  hideToolbar = false,
  externalTool,
  externalColor,
  externalWidth,
  onInteract,
}) => {
  const pdfCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const inkCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [localTool, setLocalTool] = useState<PdfOverlayTool>('highlighter');
  const [hiColor, setHiColor] = useState<string>(HIGHLIGHT_COLORS[0]);
  const [penColor, setPenColor] = useState<string>(PEN_COLORS[2]);
  const [localWidth, setLocalWidth] = useState<number>(3.5);
  const [straightMode, setStraightMode] = useState<boolean>(false);
  const [redoStack, setRedoStack] = useState<Stroke[]>([]);
  const [palmHintCount, setPalmHintCount] = useState(0);
  const [dims, setDims] = useState<{ w: number; h: number }>({ w: 600, h: 800 });

  const tool = externalTool ?? localTool;

  const activeStrokeRef = useRef<Stroke | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const pinchRef = useRef<{ dist: number; scale: number } | null>(null);
  const strokesRef = useRef<Stroke[]>(strokes);
  strokesRef.current = strokes;

  useEffect(() => {
    setRedoStack([]);
  }, [pageNum]);

  const renderInkOverlay = useCallback((live?: Stroke | null) => {
    const canvas = inkCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const s of strokesRef.current) {
      drawNormalizedStroke(ctx, s, canvas.width, canvas.height);
    }
    if (live) {
      drawNormalizedStroke(ctx, live, canvas.width, canvas.height);
    }
  }, []);

  // Render PDF page onto base canvas
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const page = await pdfDoc.getPage(pageNum);
      if (cancelled) return;
      const viewport = page.getViewport({ scale });
      const canvas = pdfCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      setDims({ w: viewport.width, h: viewport.height });
      await page.render({ canvasContext: ctx, viewport, canvas }).promise;
      if (!cancelled) {
        renderInkOverlay(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pdfDoc, pageNum, scale, renderInkOverlay]);

  useEffect(() => {
    renderInkOverlay(null);
  }, [strokes, dims, renderInkOverlay]);

  const toNormalizedPoint = (clientX: number, clientY: number, pressure: number): StrokePoint => {
    const canvas = inkCanvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const x = Math.min(NORM, Math.max(0, ((clientX - rect.left) / rect.width) * NORM));
    const y = Math.min(NORM, Math.max(0, ((clientY - rect.top) / rect.height) * NORM));
    const p = pressure && pressure > 0 ? Math.min(1, Math.max(0.15, pressure)) : 0.5;
    return { x, y, p };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (pinchRef.current) return;
    if (tool === 'read') return;

    // Palm rejection: when fingerDraw is false, touch pans/scrolls/pinches the PDF while stylus marks
    if (e.pointerType === 'touch' && !fingerDraw) {
      if (palmHintCount < 2) {
        setPalmHintCount((c) => c + 1);
        onToast('Stylus-only mode: tap "Finger: On" in the toolbar to highlight with your finger.');
      }
      return;
    }

    e.preventDefault();
    const canvas = inkCanvasRef.current;
    if (canvas?.setPointerCapture) {
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
    }

    const isBarrelEraser = e.pointerType === 'pen' && ((e.buttons & 32) === 32 || e.button === 5);
    const effectiveTool: InkTool = isBarrelEraser ? 'eraser' : (tool as InkTool);
    onInteract?.();

    const baseWidth = externalWidth ?? localWidth;
    const resolvedColor =
      externalColor ?? (effectiveTool === 'highlighter' ? hiColor : penColor);
    const resolvedWidth =
      effectiveTool === 'highlighter'
        ? Math.max(20, baseWidth * 5)
        : effectiveTool === 'eraser'
        ? Math.max(24, baseWidth * 6)
        : baseWidth;

    const pt = toNormalizedPoint(e.clientX, e.clientY, e.pressure);
    const isStraight = !hideToolbar && straightMode && effectiveTool !== 'eraser';
    const stroke: Stroke = {
      id: uid(),
      tool: effectiveTool,
      color: resolvedColor,
      width: resolvedWidth,
      points: [pt],
      geometric: isStraight ? true : undefined,
    };

    activePointerIdRef.current = e.pointerId;
    activeStrokeRef.current = stroke;
    renderInkOverlay(stroke);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerIdRef.current !== e.pointerId || !activeStrokeRef.current) return;
    e.preventDefault();

    const stroke = activeStrokeRef.current;
    if (stroke.geometric) {
      const start = stroke.points[0];
      const rawEnd = toNormalizedPoint(e.clientX, e.clientY, 0.58);
      // Snap gently to horizontal highlight when nearly horizontal (< 8 deg)
      const dx = rawEnd.x - start.x;
      const dy = rawEnd.y - start.y;
      const end =
        Math.abs(dy) < Math.abs(dx) * 0.14
          ? { x: rawEnd.x, y: start.y, p: 0.58 }
          : rawEnd;
      if (stroke.points.length === 1) stroke.points.push(end);
      else stroke.points[1] = end;
      renderInkOverlay(stroke);
      return;
    }

    const nativeEvent = e.nativeEvent as PointerEvent;
    const coalesced =
      typeof nativeEvent.getCoalescedEvents === 'function'
        ? nativeEvent.getCoalescedEvents()
        : [nativeEvent];

    const pts = stroke.points;
    for (const ce of coalesced.length ? coalesced : [nativeEvent]) {
      const pt = toNormalizedPoint(ce.clientX, ce.clientY, ce.pressure);
      const last = pts[pts.length - 1];
      if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 1.5) {
        pts.push(pt);
      }
    }
    renderInkOverlay(stroke);
  };

  const finishStroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerIdRef.current !== e.pointerId || !activeStrokeRef.current) return;
    const finished = activeStrokeRef.current;
    activeStrokeRef.current = null;
    activePointerIdRef.current = null;
    setRedoStack([]);
    onChangeStrokes([...strokesRef.current, finished]);
  };

  const getTouchDist = (t1: React.Touch, t2: React.Touch) =>
    Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 && onChangeScale) {
      activeStrokeRef.current = null;
      activePointerIdRef.current = null;
      pinchRef.current = {
        dist: getTouchDist(e.touches[0], e.touches[1]),
        scale,
      };
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 && pinchRef.current && onChangeScale) {
      e.preventDefault();
      const dist = getTouchDist(e.touches[0], e.touches[1]);
      const ratio = dist / Math.max(10, pinchRef.current.dist);
      const next = Math.min(3, Math.max(0.55, +(pinchRef.current.scale * ratio).toFixed(2)));
      onChangeScale(next);
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length < 2) {
      pinchRef.current = null;
    }
  };

  const handleUndo = () => {
    if (strokes.length === 0) return;
    const last = strokes[strokes.length - 1];
    setRedoStack((r) => [...r, last]);
    onChangeStrokes(strokes.slice(0, -1));
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    onChangeStrokes([...strokes, next]);
  };

  const handleExportAnnotatedPage = async () => {
    const pdfCanvas = pdfCanvasRef.current;
    const inkCanvas = inkCanvasRef.current;
    if (!pdfCanvas || !inkCanvas) return;

    const merged = document.createElement('canvas');
    merged.width = pdfCanvas.width;
    merged.height = pdfCanvas.height;
    const ctx = merged.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, merged.width, merged.height);
    ctx.drawImage(pdfCanvas, 0, 0);
    ctx.drawImage(inkCanvas, 0, 0);

    await downloadFileOffline(
      `textbook-page-${pageNum}-annotated.png`,
      merged.toDataURL('image/png'),
      'image/png'
    );
    onToast(`Saved annotated page ${pageNum} as PNG`);
  };

  const activeColors = tool === 'highlighter' ? HIGHLIGHT_COLORS : PEN_COLORS;
  const currentColor = tool === 'highlighter' ? hiColor : penColor;

  return (
    <div className="space-y-2">
      {/* PDF Highlighter & Pen Toolbar (hidden when unified toolbar is active in Dual View) */}
      {!hideToolbar && (
        <div className="slate-subcard flex flex-wrap items-center justify-between gap-2 p-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setLocalTool('highlighter')}
              className={`flex min-h-[40px] items-center gap-1 rounded-lg px-2.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                tool === 'highlighter' ? 'slate-btn-inv' : 'slate-btn'
              }`}
            >
              <Highlighter className="h-3.5 w-3.5" />
              Highlight
            </button>
            <button
              type="button"
              onClick={() => setLocalTool('pen')}
              className={`flex min-h-[40px] items-center gap-1 rounded-lg px-2.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                tool === 'pen' ? 'slate-btn-inv' : 'slate-btn'
              }`}
            >
              <PenTool className="h-3.5 w-3.5" />
              Pen
            </button>
            <button
              type="button"
              onClick={() => setLocalTool('eraser')}
              className={`flex min-h-[40px] items-center gap-1 rounded-lg px-2.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                tool === 'eraser' ? 'slate-btn-inv' : 'slate-btn'
              }`}
            >
              <Eraser className="h-3.5 w-3.5" />
              Eraser
            </button>
            <button
              type="button"
              onClick={() => setLocalTool('read')}
              className={`flex min-h-[40px] items-center gap-1 rounded-lg px-2.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                tool === 'read' ? 'slate-btn-or' : 'slate-btn'
              }`}
              title="Scroll/pan PDF without drawing"
            >
              <MousePointer className="h-3.5 w-3.5" />
              Scroll
            </button>

            {(tool === 'highlighter' || tool === 'pen') && (
              <>
                <div className="mx-0.5 h-6 w-px bg-[var(--line)]" />
                <div className="flex items-center gap-1">
                  {activeColors.map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-label={`Color ${c}`}
                      onClick={() => (tool === 'highlighter' ? setHiColor(c) : setPenColor(c))}
                      className={`h-7 w-7 rounded-full border-2 ${
                        currentColor === c ? 'scale-110 border-[var(--ink)]' : 'border-white shadow-xs'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setStraightMode((v) => !v)}
                  className={`flex min-h-[38px] items-center gap-1 rounded-lg px-2.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                    straightMode ? 'slate-btn-inv' : 'slate-btn'
                  }`}
                  title="Draw straight horizontal or angled highlight/pen lines"
                >
                  <Minus className="h-3.5 w-3.5" />
                  Straight
                </button>
              </>
            )}

            <div className="flex items-center gap-1">
              {[
                { label: 'Thin', val: 2.5 },
                { label: 'Med', val: 3.5 },
                { label: 'Bold', val: 6.5 },
              ].map((sz) => (
                <button
                  key={sz.label}
                  type="button"
                  onClick={() => setLocalWidth(sz.val)}
                  className={`min-h-[38px] rounded-lg px-2 text-xs font-medium ${
                    localWidth === sz.val ? 'slate-btn-or' : 'slate-btn'
                  }`}
                >
                  {sz.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {onToggleFingerDraw && (
              <button
                type="button"
                onClick={onToggleFingerDraw}
                className={`flex min-h-[40px] items-center gap-1 rounded-lg px-2.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                  fingerDraw ? 'slate-btn-or' : 'slate-btn-inv'
                }`}
                title="Toggle drawing with finger vs stylus-only palm rejection"
              >
                <Hand className="h-3.5 w-3.5" />
                {fingerDraw ? 'Finger: On' : 'Stylus Only'}
              </button>
            )}
            <button
              type="button"
              disabled={strokes.length === 0}
              onClick={handleUndo}
              aria-label="Undo PDF mark"
              className="slate-btn flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg disabled:opacity-40"
            >
              <Undo2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={redoStack.length === 0}
              onClick={handleRedo}
              aria-label="Redo PDF mark"
              className="slate-btn flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg disabled:opacity-40"
            >
              <Redo2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleExportAnnotatedPage}
              aria-label="Export annotated page as PNG"
              title="Download page with annotations as PNG"
              className="slate-btn flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg"
            >
              <Download className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={strokes.length === 0}
              onClick={() => {
                setRedoStack([]);
                onChangeStrokes([]);
                onToast('Cleared annotations on this page');
              }}
              aria-label="Clear PDF page annotations"
              className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg bg-[var(--danger-bg)] text-[var(--danger)] disabled:opacity-40"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Scrollable & Finger Pinch-Zoomable PDF + Synchronized Transparent Annotation Canvas */}
      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        className="max-h-[68vh] overflow-auto rounded-xl border border-[var(--line)] bg-[var(--bg2)] p-2.5 text-center"
      >
        <div
          className="relative mx-auto inline-block shadow-md"
          style={{ width: dims.w, height: dims.h }}
        >
          <canvas
            ref={pdfCanvasRef}
            style={{ width: dims.w, height: dims.h }}
            className="block rounded bg-white"
          />
          <canvas
            ref={inkCanvasRef}
            width={dims.w}
            height={dims.h}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={finishStroke}
            onPointerCancel={finishStroke}
            style={{
              touchAction: tool === 'read' || !fingerDraw ? 'pan-x pan-y' : 'none',
              pointerEvents: tool === 'read' ? 'none' : 'auto',
            }}
            className="absolute inset-0 h-full w-full cursor-crosshair rounded"
          />
        </div>
      </div>
    </div>
  );
};
