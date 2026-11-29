import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Download,
  Eraser,
  Hand,
  Highlighter,
  PenTool,
  Redo2,
  RotateCw,
  Trash2,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { InkTool, PageTextBox, PaperStyle, Stroke, StrokePoint } from '../types';
import { uid } from '../db/studyDb';
import {
  drawPaperPattern,
  LOGICAL_H,
  LOGICAL_W,
  renderStroke,
} from '../utils/canvasRender';
import {
  buildGeometryStrokes,
  describeGeometryPreview,
  GRID_UNIT_PX,
  snapLineAngle,
  snapPoint,
  type GeometryTool,
} from '../utils/geometryTools';

interface StylusCanvasProps {
  strokes: Stroke[];
  paper: PaperStyle;
  fingerDraw: boolean;
  onToggleFingerDraw: () => void;
  onChangeStrokes: (next: Stroke[]) => void;
  onChangePaper: (paper: PaperStyle) => void;
  onToast: (msg: string) => void;
  hideToolbar?: boolean;
  externalTool?: InkTool;
  externalColor?: string;
  externalWidth?: number;
  externalZoom?: number;
  onChangeZoom?: (z: number) => void;
  onInteract?: () => void;
  canvasElementRef?: React.MutableRefObject<HTMLCanvasElement | null>;
  textMode?: boolean;
  textBoxes?: PageTextBox[];
  onChangeTextBoxes?: (next: PageTextBox[]) => void;
  activeTextId?: string | null;
  onActiveTextIdChange?: (id: string | null) => void;
  geometryTool?: GeometryTool | null;
  dashedLine?: boolean;
  snapToGrid?: boolean;
  showRuler?: boolean;
  showProtractor?: boolean;
}

const INK_COLORS = ['#1d2b3a', '#1d4ed8', '#b3402f', '#15803d', '#7e22ce', '#d97706'];
const HIGHLIGHT_COLORS = ['#fde047', '#86efac', '#93c5fd', '#f9a8d4'];
const PAPER_OPTIONS: Array<{ id: PaperStyle; label: string }> = [
  { id: 'ruled', label: 'Ruled' },
  { id: 'grid', label: 'Grid' },
  { id: 'dot', label: 'Dots' },
  { id: 'axes', label: 'XY Axes' },
  { id: 'isometric', label: '3D Iso' },
  { id: 'blank', label: 'Blank' },
];

export const StylusCanvas: React.FC<StylusCanvasProps> = ({
  strokes,
  paper,
  fingerDraw,
  onToggleFingerDraw,
  onChangeStrokes,
  onChangePaper,
  onToast,
  hideToolbar = false,
  externalTool,
  externalColor,
  externalWidth,
  externalZoom,
  onChangeZoom,
  onInteract,
  canvasElementRef,
  textMode = false,
  textBoxes = [],
  onChangeTextBoxes,
  activeTextId: controlledTextId,
  onActiveTextIdChange,
  geometryTool = null,
  dashedLine = false,
  snapToGrid = false,
  showRuler = false,
  showProtractor = false,
}) => {
  const internalCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const canvasRef = canvasElementRef || internalCanvasRef;
  const [localTool, setLocalTool] = useState<InkTool>('pen');
  const [penColor, setPenColor] = useState<string>(INK_COLORS[0]);
  const [hiColor, setHiColor] = useState<string>(HIGHLIGHT_COLORS[0]);
  const [localWidth, setLocalWidth] = useState<number>(3.5);
  const [localZoom, setLocalZoom] = useState<number>(1);
  const [redoStack, setRedoStack] = useState<Stroke[]>([]);
  const [palmHintCount, setPalmHintCount] = useState(0);
  const [localTextId, setLocalTextId] = useState<string | null>(null);

  const activeTextId = controlledTextId !== undefined ? controlledTextId : localTextId;
  const setActiveTextId = (id: string | null) => {
    setLocalTextId(id);
    onActiveTextIdChange?.(id);
  };

  // Live geometry shape drag state
  const [geoHud, setGeoHud] = useState<{ x: number; y: number; text: string } | null>(null);
  const geoDragRef = useRef<{ start: StrokePoint; end: StrokePoint } | null>(null);
  const rulerLockRef = useRef(false);

  // Interactive Virtual Ruler state (logical canvas coords: center x,y and angle deg)
  const [ruler, setRuler] = useState({ cx: 640, cy: 480, angleDeg: 0 });
  const rulerDragRef = useRef<{
    mode: 'move' | 'rotate';
    startClientX: number;
    startClientY: number;
    origCx: number;
    origCy: number;
    origAngle: number;
  } | null>(null);

  // Interactive Virtual Protractor state (vertex cx,cy, base baseline rotation, and ray angle 0..180)
  const [protractor, setProtractor] = useState({
    cx: 680,
    cy: 580,
    baseDeg: 0,
    measureDeg: 45,
  });
  const protDragRef = useRef<{
    mode: 'move' | 'rotate' | 'ray';
    startClientX: number;
    startClientY: number;
    origCx: number;
    origCy: number;
    origBase: number;
  } | null>(null);

  const tool = externalTool ?? localTool;
  const width = externalWidth ?? localWidth;
  const zoom = externalZoom ?? localZoom;
  const setZoom = (updater: number | ((z: number) => number)) => {
    const next = typeof updater === 'function' ? updater(zoom) : updater;
    if (onChangeZoom) onChangeZoom(next);
    else setLocalZoom(next);
  };

  const activeStrokeRef = useRef<Stroke | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const pinchStartRef = useRef<{ dist: number; zoom: number } | null>(null);
  const strokesRef = useRef<Stroke[]>(strokes);
  strokesRef.current = strokes;

  // Dual-layer compositing so eraser erases ink WITHOUT erasing ruled/grid/axes lines
  const inkLayerRef = useRef<HTMLCanvasElement | null>(null);

  const compositeCanvas = useCallback(
    (liveStrokes?: Stroke[] | null) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      if (!inkLayerRef.current) {
        const off = document.createElement('canvas');
        off.width = LOGICAL_W;
        off.height = LOGICAL_H;
        inkLayerRef.current = off;
      }
      const inkCanvas = inkLayerRef.current;
      const inkCtx = inkCanvas.getContext('2d');
      if (!inkCtx) return;

      inkCtx.clearRect(0, 0, LOGICAL_W, LOGICAL_H);
      const drawOne = (s: Stroke) => {
        if (s.tool === 'eraser') {
          inkCtx.save();
          inkCtx.globalCompositeOperation = 'destination-out';
          renderStroke(inkCtx, { ...s, color: '#000000' });
          inkCtx.restore();
        } else {
          renderStroke(inkCtx, s);
        }
      };

      for (const s of strokesRef.current) {
        drawOne(s);
      }
      if (liveStrokes) {
        for (const s of liveStrokes) {
          drawOne(s);
        }
      }

      drawPaperPattern(ctx, LOGICAL_W, LOGICAL_H, paper);
      ctx.drawImage(inkCanvas, 0, 0);
    },
    [paper, canvasRef]
  );

  useEffect(() => {
    compositeCanvas(null);
  }, [strokes, paper, compositeCanvas]);

  const toLogicalPoint = useCallback(
    (clientX: number, clientY: number, pressure: number): StrokePoint => {
      const canvas = canvasRef.current!;
      const rect = canvas.getBoundingClientRect();
      const x = ((clientX - rect.left) / rect.width) * LOGICAL_W;
      const y = ((clientY - rect.top) / rect.height) * LOGICAL_H;
      const p = pressure && pressure > 0 ? Math.min(1, Math.max(0.15, pressure)) : 0.5;
      return { x, y, p };
    },
    [canvasRef]
  );

  // Project a point onto the ruler's top drawing edge if close enough
  const projectOntoRulerEdge = useCallback(
    (pt: StrokePoint): { projected: StrokePoint; dist: number } => {
      const rad = (ruler.angleDeg * Math.PI) / 180;
      const ux = Math.cos(rad);
      const uy = Math.sin(rad);
      // Top edge center is offset by -34 logical px along ruler normal (-uy, ux)
      const edgeOx = ruler.cx + uy * 34;
      const edgeOy = ruler.cy - ux * 34;
      const dx = pt.x - edgeOx;
      const dy = pt.y - edgeOy;
      const along = dx * ux + dy * uy;
      const clampedAlong = Math.max(-270, Math.min(270, along));
      const perp = Math.abs(-dx * uy + dy * ux);
      return {
        projected: {
          x: edgeOx + ux * clampedAlong,
          y: edgeOy + uy * clampedAlong,
          p: 0.58,
        },
        dist: perp,
      };
    },
    [ruler]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (pinchStartRef.current) return;

    // Direct on-canvas typing mode: tap anywhere to create a text box right on the paper
    if (textMode && onChangeTextBoxes) {
      e.preventDefault();
      onInteract?.();
      const pt = toLogicalPoint(e.clientX, e.clientY, 0.5);
      const clampedX = Math.max(24, Math.min(LOGICAL_W - 260, pt.x));
      const clampedY = Math.max(18, Math.min(LOGICAL_H - 80, pt.y));
      const newBox: PageTextBox = {
        id: uid(),
        x: clampedX,
        y: clampedY,
        text: '',
        color: externalColor || penColor,
        fontSize: width >= 7 ? 32 : width >= 4 ? 26 : 22,
      };
      onChangeTextBoxes([...textBoxes, newBox]);
      setActiveTextId(newBox.id);
      return;
    }

    // Palm rejection: if fingerDraw is OFF (and not dragging a shape tool with finger? respect stylus-only!)
    if (e.pointerType === 'touch' && !fingerDraw) {
      if (palmHintCount < 2) {
        setPalmHintCount((c) => c + 1);
        onToast(
          'Stylus-only mode active (palm rejected). Pinch with 2 fingers to zoom or tap "Stylus Only" to allow finger ink.'
        );
      }
      return;
    }

    e.preventDefault();
    const canvas = canvasRef.current;
    if (canvas && canvas.setPointerCapture) {
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if not capturable
      }
    }

    const isBarrelEraser = e.pointerType === 'pen' && ((e.buttons & 32) === 32 || e.button === 5);
    const effectiveTool: InkTool = isBarrelEraser ? 'eraser' : tool;
    onInteract?.();

    const resolvedColor =
      externalColor ?? (effectiveTool === 'highlighter' ? hiColor : penColor);

    // Geometry Shape Drawing mode (when geometryTool is chosen and not using barrel eraser)
    if (geometryTool && !isBarrelEraser && effectiveTool === 'pen') {
      const rawPt = toLogicalPoint(e.clientX, e.clientY, 0.58);
      const startPt = snapPoint(rawPt, snapToGrid);
      activePointerIdRef.current = e.pointerId;
      geoDragRef.current = { start: startPt, end: startPt };
      rulerLockRef.current = false;
      setGeoHud({
        x: (startPt.x / LOGICAL_W) * 100,
        y: (startPt.y / LOGICAL_H) * 100,
        text: 'Drag to draw',
      });
      return;
    }

    let pt = toLogicalPoint(e.clientX, e.clientY, e.pressure);
    rulerLockRef.current = false;

    if (effectiveTool === 'pen' && showRuler) {
      const snapR = projectOntoRulerEdge(pt);
      if (snapR.dist <= 28) {
        pt = snapR.projected;
        rulerLockRef.current = true;
      }
    } else if (effectiveTool === 'pen' && snapToGrid && !showRuler) {
      // Gentle grid snap stays freehand unless using geometry shapes
    }

    const stroke: Stroke = {
      id: uid(),
      tool: effectiveTool,
      color: resolvedColor,
      width:
        effectiveTool === 'highlighter'
          ? Math.max(18, width * 4)
          : effectiveTool === 'eraser'
          ? Math.max(20, width * 4.5)
          : width,
      points: [pt],
      geometric: rulerLockRef.current ? true : undefined,
      dashed: rulerLockRef.current && dashedLine ? true : undefined,
    };

    activePointerIdRef.current = e.pointerId;
    activeStrokeRef.current = stroke;
    compositeCanvas([stroke]);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;

    // Live geometry preview
    if (geoDragRef.current && geometryTool) {
      e.preventDefault();
      const rawEnd = toLogicalPoint(e.clientX, e.clientY, 0.58);
      const start = geoDragRef.current.start;
      const end =
        geometryTool === 'line' || geometryTool === 'arrow'
          ? snapLineAngle(start, rawEnd, snapToGrid)
          : snapPoint(rawEnd, snapToGrid);

      geoDragRef.current.end = end;
      const previewColor = externalColor ?? penColor;
      const previewStrokes = buildGeometryStrokes(
        geometryTool,
        start,
        end,
        previewColor,
        width,
        dashedLine
      );
      compositeCanvas(previewStrokes);
      setGeoHud({
        x: Math.min(86, Math.max(4, (end.x / LOGICAL_W) * 100)),
        y: Math.min(90, Math.max(6, (end.y / LOGICAL_H) * 100)),
        text: describeGeometryPreview(geometryTool, start, end),
      });
      return;
    }

    if (!activeStrokeRef.current) return;
    e.preventDefault();

    if (rulerLockRef.current && showRuler) {
      const pt = projectOntoRulerEdge(toLogicalPoint(e.clientX, e.clientY, 0.58)).projected;
      const pts = activeStrokeRef.current.points;
      if (pts.length === 1) pts.push(pt);
      else pts[1] = pt;
      compositeCanvas([activeStrokeRef.current]);
      return;
    }

    const nativeEvent = e.nativeEvent as PointerEvent;
    const coalesced =
      typeof nativeEvent.getCoalescedEvents === 'function'
        ? nativeEvent.getCoalescedEvents()
        : [nativeEvent];

    const points = activeStrokeRef.current.points;
    for (const ce of coalesced.length ? coalesced : [nativeEvent]) {
      const pt = toLogicalPoint(ce.clientX, ce.clientY, ce.pressure);
      const last = points[points.length - 1];
      if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 1.2) {
        points.push(pt);
      }
    }
    compositeCanvas([activeStrokeRef.current]);
  };

  const finishStroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;

    if (geoDragRef.current && geometryTool) {
      const { start, end } = geoDragRef.current;
      geoDragRef.current = null;
      activePointerIdRef.current = null;
      setGeoHud(null);
      const finalColor = externalColor ?? penColor;
      const built = buildGeometryStrokes(
        geometryTool,
        start,
        end,
        finalColor,
        width,
        dashedLine
      );
      if (built.length > 0) {
        setRedoStack([]);
        onChangeStrokes([...strokesRef.current, ...built]);
      } else {
        compositeCanvas(null);
      }
      return;
    }

    if (!activeStrokeRef.current) return;
    const finished = activeStrokeRef.current;
    activeStrokeRef.current = null;
    activePointerIdRef.current = null;
    rulerLockRef.current = false;
    setRedoStack([]);
    onChangeStrokes([...strokesRef.current, finished]);
  };

  // Window pointer tracking for dragging Ruler / Protractor smoothly
  useEffect(() => {
    const onMove = (ev: PointerEvent) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const scaleX = LOGICAL_W / Math.max(1, rect.width);
      const scaleY = LOGICAL_H / Math.max(1, rect.height);

      if (rulerDragRef.current) {
        const d = rulerDragRef.current;
        if (d.mode === 'move') {
          const dx = (ev.clientX - d.startClientX) * scaleX;
          const dy = (ev.clientY - d.startClientY) * scaleY;
          setRuler((prev) => ({
            ...prev,
            cx: Math.max(120, Math.min(LOGICAL_W - 120, d.origCx + dx)),
            cy: Math.max(60, Math.min(LOGICAL_H - 60, d.origCy + dy)),
          }));
        } else {
          const lx = ((ev.clientX - rect.left) / rect.width) * LOGICAL_W;
          const ly = ((ev.clientY - rect.top) / rect.height) * LOGICAL_H;
          let deg = Math.round((Math.atan2(ly - d.origCy, lx - d.origCx) * 180) / Math.PI);
          if (snapToGrid) deg = Math.round(deg / 5) * 5;
          setRuler((prev) => ({ ...prev, angleDeg: deg }));
        }
      }

      if (protDragRef.current) {
        const d = protDragRef.current;
        if (d.mode === 'move') {
          const dx = (ev.clientX - d.startClientX) * scaleX;
          const dy = (ev.clientY - d.startClientY) * scaleY;
          setProtractor((prev) => ({
            ...prev,
            cx: Math.max(160, Math.min(LOGICAL_W - 160, d.origCx + dx)),
            cy: Math.max(160, Math.min(LOGICAL_H - 60, d.origCy + dy)),
          }));
        } else {
          const lx = ((ev.clientX - rect.left) / rect.width) * LOGICAL_W;
          const ly = ((ev.clientY - rect.top) / rect.height) * LOGICAL_H;
          const rawDeg = (Math.atan2(ly - d.origCy, lx - d.origCx) * 180) / Math.PI;
          if (d.mode === 'rotate') {
            const snapped = snapToGrid ? Math.round(rawDeg / 5) * 5 : Math.round(rawDeg);
            setProtractor((prev) => ({ ...prev, baseDeg: snapped }));
          } else {
            // Measure angle relative to baseline (0..180 counter-clockwise above baseline)
            let rel = -(rawDeg - d.origBase);
            while (rel < -180) rel += 360;
            while (rel > 180) rel -= 360;
            const clamped = Math.max(0, Math.min(180, Math.round(rel)));
            setProtractor((prev) => ({ ...prev, measureDeg: clamped }));
          }
        }
      }
    };

    const onUp = () => {
      rulerDragRef.current = null;
      protDragRef.current = null;
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [canvasRef, snapToGrid]);

  // Stamp measured angle from Protractor directly onto notebook canvas
  const handleStampProtractorAngle = () => {
    const color = externalColor ?? penColor;
    const baseRad = (protractor.baseDeg * Math.PI) / 180;
    const rayRad = ((protractor.baseDeg - protractor.measureDeg) * Math.PI) / 180;
    const len = 180;
    const arcR = 56;
    const vertex: StrokePoint = { x: protractor.cx, y: protractor.cy, p: 0.58 };
    const baseEnd: StrokePoint = {
      x: protractor.cx + Math.cos(baseRad) * len,
      y: protractor.cy + Math.sin(baseRad) * len,
      p: 0.58,
    };
    const rayEnd: StrokePoint = {
      x: protractor.cx + Math.cos(rayRad) * len,
      y: protractor.cy + Math.sin(rayRad) * len,
      p: 0.58,
    };

    const arcPts: StrokePoint[] = [];
    const steps = 24;
    for (let i = 0; i <= steps; i++) {
      const deg = protractor.baseDeg - (protractor.measureDeg * i) / steps;
      const r = (deg * Math.PI) / 180;
      arcPts.push({
        x: protractor.cx + Math.cos(r) * arcR,
        y: protractor.cy + Math.sin(r) * arcR,
        p: 0.58,
      });
    }

    const newStrokes: Stroke[] = [
      ...buildGeometryStrokes('arrow', vertex, baseEnd, color, width),
      ...buildGeometryStrokes('arrow', vertex, rayEnd, color, width),
      {
        id: uid(),
        tool: 'pen',
        color,
        width: Math.max(1.8, width * 0.75),
        points: arcPts,
        geometric: true,
      },
    ];
    setRedoStack([]);
    onChangeStrokes([...strokesRef.current, ...newStrokes]);

    // Also place degree label text box near the arc
    if (onChangeTextBoxes) {
      const midRad = ((protractor.baseDeg - protractor.measureDeg / 2) * Math.PI) / 180;
      onChangeTextBoxes([
        ...textBoxes,
        {
          id: uid(),
          x: Math.round(protractor.cx + Math.cos(midRad) * (arcR + 28)),
          y: Math.round(protractor.cy + Math.sin(midRad) * (arcR + 28) - 12),
          text: `${protractor.measureDeg}°`,
          color,
          fontSize: 24,
        },
      ]);
    }
    onToast(`Stamped ${protractor.measureDeg}° angle onto page`);
  };

  const getTouchDist = (t1: React.Touch, t2: React.Touch) =>
    Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      activeStrokeRef.current = null;
      activePointerIdRef.current = null;
      geoDragRef.current = null;
      setGeoHud(null);
      pinchStartRef.current = {
        dist: getTouchDist(e.touches[0], e.touches[1]),
        zoom,
      };
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 && pinchStartRef.current) {
      e.preventDefault();
      const dist = getTouchDist(e.touches[0], e.touches[1]);
      const ratio = dist / Math.max(10, pinchStartRef.current.dist);
      const next = Math.min(3, Math.max(0.75, +(pinchStartRef.current.zoom * ratio).toFixed(2)));
      setZoom(next);
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length < 2) {
      pinchStartRef.current = null;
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

  const handleExportPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `notebook-page-${Date.now()}.png`;
    a.click();
    onToast('Saved page as PNG');
  };

  const activeColors = tool === 'highlighter' ? HIGHLIGHT_COLORS : INK_COLORS;
  const currentColor = tool === 'highlighter' ? hiColor : penColor;

  return (
    <div className="flex flex-col gap-3">
      {/* Stylus Toolbar (hidden when unified parent toolbar is active) */}
      {!hideToolbar && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#cfd8dd] bg-white p-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setLocalTool('pen')}
              className={`flex min-h-[44px] items-center gap-1.5 rounded-xl px-3.5 text-sm font-medium transition ${
                tool === 'pen' ? 'bg-[#1d2b3a] text-white' : 'bg-[#f1f5f8] text-[#1d2b3a]'
              }`}
            >
              <PenTool className="h-4 w-4" />
              Pen
            </button>
            <button
              type="button"
              onClick={() => setLocalTool('highlighter')}
              className={`flex min-h-[44px] items-center gap-1.5 rounded-xl px-3.5 text-sm font-medium transition ${
                tool === 'highlighter' ? 'bg-[#1d2b3a] text-white' : 'bg-[#f1f5f8] text-[#1d2b3a]'
              }`}
            >
              <Highlighter className="h-4 w-4" />
              Highlight
            </button>
            <button
              type="button"
              onClick={() => setLocalTool('eraser')}
              className={`flex min-h-[44px] items-center gap-1.5 rounded-xl px-3.5 text-sm font-medium transition ${
                tool === 'eraser' ? 'bg-[#1d2b3a] text-white' : 'bg-[#f1f5f8] text-[#1d2b3a]'
              }`}
            >
              <Eraser className="h-4 w-4" />
              Eraser
            </button>

            <div className="mx-1 h-7 w-px bg-[#d5dde2]" />

            {tool !== 'eraser' && (
              <div className="flex items-center gap-1.5 px-1">
                {activeColors.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={`Select color ${c}`}
                    onClick={() => (tool === 'highlighter' ? setHiColor(c) : setPenColor(c))}
                    className={`h-9 w-9 rounded-full border-2 transition ${
                      currentColor === c
                        ? 'scale-110 border-[#1d2b3a] ring-2 ring-[#2b6c8f]/40'
                        : 'border-white shadow-sm'
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            )}

            <div className="flex items-center gap-1 px-1">
              {[
                { label: 'Fine', val: 2.5 },
                { label: 'Med', val: 4.5 },
                { label: 'Bold', val: 7.5 },
              ].map((sz) => (
                <button
                  key={sz.label}
                  type="button"
                  onClick={() => setLocalWidth(sz.val)}
                  className={`min-h-[40px] rounded-lg px-2.5 text-xs font-medium ${
                    width === sz.val ? 'bg-[#2b6c8f] text-white' : 'bg-[#f1f5f8] text-[#4a5c6b]'
                  }`}
                >
                  {sz.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleUndo}
              disabled={strokes.length === 0}
              aria-label="Undo stroke"
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-[#f1f5f8] text-[#1d2b3a] disabled:opacity-40"
            >
              <Undo2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={redoStack.length === 0}
              aria-label="Redo stroke"
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-[#f1f5f8] text-[#1d2b3a] disabled:opacity-40"
            >
              <Redo2 className="h-4 w-4" />
            </button>

            <select
              aria-label="Paper style"
              value={paper}
              onChange={(e) => onChangePaper(e.target.value as PaperStyle)}
              className="min-h-[44px] rounded-xl border border-[#cfd8dd] bg-[#f8fafb] px-3 text-sm font-medium text-[#1d2b3a]"
            >
              {PAPER_OPTIONS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={onToggleFingerDraw}
              className={`flex min-h-[44px] items-center gap-1.5 rounded-xl px-3 text-xs font-medium transition ${
                fingerDraw
                  ? 'border border-[#9fd0e3] bg-[#e6f3f8] text-[#1d5e7a]'
                  : 'bg-[#1d2b3a] text-white'
              }`}
            >
              <Hand className="h-4 w-4" />
              {fingerDraw ? 'Finger: On' : 'Stylus Only'}
            </button>

            <div className="flex items-center gap-1 rounded-xl bg-[#f1f5f8] px-1">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.75, +(z - 0.25).toFixed(2)))}
                aria-label="Zoom out notes"
                className="flex min-h-[40px] min-w-[38px] items-center justify-center rounded-lg text-[#1d2b3a]"
              >
                <ZoomOut className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setZoom(1)}
                className="min-h-[40px] px-1.5 text-xs font-medium text-[#1d2b3a] tabular-nums"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(3, +(z + 0.25).toFixed(2)))}
                aria-label="Zoom in notes"
                className="flex min-h-[40px] min-w-[38px] items-center justify-center rounded-lg text-[#1d2b3a]"
              >
                <ZoomIn className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleExportPng}
              aria-label="Export PNG"
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-[#f1f5f8] text-[#1d2b3a]"
            >
              <Download className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                if (strokes.length === 0) return;
                setRedoStack([]);
                onChangeStrokes([]);
                onToast('Canvas cleared');
              }}
              aria-label="Clear canvas"
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-[#fdf0ee] text-[#b3402f]"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Scrollable & Pinch-Zoomable Stylus Canvas Frame */}
      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        className="relative max-h-[72vh] w-full overflow-auto rounded-2xl border border-[#cfd8dd] bg-[#dde5eb] shadow-sm"
      >
        <div
          className="relative"
          style={{
            width: `${Math.round(zoom * 100)}%`,
            minWidth: '100%',
          }}
        >
          <canvas
            ref={canvasRef}
            width={LOGICAL_W}
            height={LOGICAL_H}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={finishStroke}
            onPointerCancel={finishStroke}
            className={`stylus-canvas block w-full bg-white ${
              textMode ? 'cursor-text' : 'cursor-crosshair'
            }`}
            style={{
              aspectRatio: `${LOGICAL_W} / ${LOGICAL_H}`,
              touchAction: textMode ? 'manipulation' : !fingerDraw ? 'pan-x pan-y' : 'none',
            }}
          />

          {/* Live Geometry Measurement HUD while dragging a shape */}
          {geoHud && (
            <div
              style={{
                left: `${geoHud.x}%`,
                top: `${Math.max(2, geoHud.y - 5)}%`,
              }}
              className="pointer-events-none absolute z-20 rounded-lg bg-[#1d2b3a] px-2.5 py-1 font-mono text-xs font-medium text-white shadow-sm tabular-nums"
            >
              {geoHud.text}
            </div>
          )}

          {/* Virtual Technical Ruler Overlay (drag to move, rotate handle, straight-edge pen snap!) */}
          {showRuler && (
            <div
              style={{
                left: `${(ruler.cx / LOGICAL_W) * 100}%`,
                top: `${(ruler.cy / LOGICAL_H) * 100}%`,
                width: `${(540 / LOGICAL_W) * 100}%`,
                height: `${(68 / LOGICAL_H) * 100}%`,
                transform: `translate(-50%, -50%) rotate(${ruler.angleDeg}deg)`,
                touchAction: 'none',
              }}
              onPointerDown={(ev) => {
                ev.stopPropagation();
                rulerDragRef.current = {
                  mode: 'move',
                  startClientX: ev.clientX,
                  startClientY: ev.clientY,
                  origCx: ruler.cx,
                  origCy: ruler.cy,
                  origAngle: ruler.angleDeg,
                };
              }}
              className="absolute z-20 flex cursor-move select-none flex-col justify-between rounded-md border border-[#2b6c8f] bg-[#e6f3f8]/80 shadow-sm"
            >
              {/* Top cm/unit tick scale along the drawing edge */}
              <svg
                viewBox="0 0 540 24"
                preserveAspectRatio="none"
                className="h-5 w-full pointer-events-none"
              >
                {Array.from({ length: 35 }).map((_, idx) => {
                  const x = 12 + idx * (GRID_UNIT_PX / 2);
                  if (x > 528) return null;
                  const major = idx % 2 === 0;
                  return (
                    <g key={idx}>
                      <line
                        x1={x}
                        y1={0}
                        x2={x}
                        y2={major ? 14 : 8}
                        stroke="#1d2b3a"
                        strokeWidth={major ? 1.4 : 0.9}
                      />
                      {major && idx % 4 === 0 && (
                        <text
                          x={x + 2}
                          y={22}
                          fontSize="9"
                          fill="#1d2b3a"
                          fontFamily="monospace"
                        >
                          {idx / 2}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>

              <div className="flex items-center justify-between px-2 pb-1 text-[11px] font-medium text-[#1d2b3a]">
                <span className="font-mono tabular-nums">{ruler.angleDeg}° · Draw near top edge</span>
                <div className="flex items-center gap-1">
                  {[0, 45, 90].map((deg) => (
                    <button
                      key={deg}
                      type="button"
                      onPointerDown={(ev) => ev.stopPropagation()}
                      onClick={(ev) => {
                        ev.stopPropagation();
                        setRuler((prev) => ({ ...prev, angleDeg: deg }));
                      }}
                      className="rounded bg-white/90 px-1.5 py-0.5 font-mono text-[10px] text-[#1d2b3a] border border-[#b7d6e6]"
                    >
                      {deg}°
                    </button>
                  ))}
                  <button
                    type="button"
                    aria-label="Rotate ruler"
                    onPointerDown={(ev) => {
                      ev.stopPropagation();
                      rulerDragRef.current = {
                        mode: 'rotate',
                        startClientX: ev.clientX,
                        startClientY: ev.clientY,
                        origCx: ruler.cx,
                        origCy: ruler.cy,
                        origAngle: ruler.angleDeg,
                      };
                    }}
                    className="flex h-6 w-6 cursor-grab items-center justify-center rounded-full bg-[#2b6c8f] text-white"
                    title="Drag to rotate ruler"
                  >
                    <RotateCw className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Virtual 180-degree Protractor Overlay (drag vertex, adjust ray, stamp angle) */}
          {showProtractor && (
            <div
              style={{
                left: `${(protractor.cx / LOGICAL_W) * 100}%`,
                top: `${(protractor.cy / LOGICAL_H) * 100}%`,
                width: `${(400 / LOGICAL_W) * 100}%`,
                height: `${(220 / LOGICAL_H) * 100}%`,
                transform: `translate(-50%, -91%) rotate(${protractor.baseDeg}deg)`,
                transformOrigin: '50% 91%',
                touchAction: 'none',
              }}
              onPointerDown={(ev) => {
                ev.stopPropagation();
                protDragRef.current = {
                  mode: 'move',
                  startClientX: ev.clientX,
                  startClientY: ev.clientY,
                  origCx: protractor.cx,
                  origCy: protractor.cy,
                  origBase: protractor.baseDeg,
                };
              }}
              className="absolute z-20 cursor-move select-none"
            >
              <svg viewBox="0 0 400 220" className="h-full w-full overflow-visible">
                {/* Semi-circle protractor body */}
                <path
                  d="M 20 200 A 180 180 0 0 1 380 200 L 20 200 Z"
                  fill="rgba(230, 243, 248, 0.78)"
                  stroke="#2b6c8f"
                  strokeWidth="2"
                />
                <path
                  d="M 80 200 A 120 120 0 0 1 320 200"
                  fill="none"
                  stroke="#9fc5d8"
                  strokeWidth="1"
                  strokeDasharray="4 4"
                />

                {/* Degree ticks every 5 deg */}
                {Array.from({ length: 37 }).map((_, i) => {
                  const deg = i * 5;
                  const rad = (deg * Math.PI) / 180;
                  const rOuter = 180;
                  const isMajor = deg % 15 === 0;
                  const rInner = isMajor ? 162 : deg % 10 === 0 ? 168 : 173;
                  const x1 = 200 + Math.cos(rad) * rOuter;
                  const y1 = 200 - Math.sin(rad) * rOuter;
                  const x2 = 200 + Math.cos(rad) * rInner;
                  const y2 = 200 - Math.sin(rad) * rInner;
                  const lx = 200 + Math.cos(rad) * 145;
                  const ly = 200 - Math.sin(rad) * 145;
                  return (
                    <g key={deg}>
                      <line
                        x1={x1}
                        y1={y1}
                        x2={x2}
                        y2={y2}
                        stroke="#1d2b3a"
                        strokeWidth={isMajor ? 1.6 : 0.9}
                      />
                      {deg % 30 === 0 && (
                        <text
                          x={lx}
                          y={ly + 4}
                          textAnchor="middle"
                          fontSize="11"
                          fontWeight="600"
                          fill="#1d2b3a"
                          fontFamily="monospace"
                        >
                          {deg}°
                        </text>
                      )}
                    </g>
                  );
                })}

                {/* Active angle measurement ray */}
                {(() => {
                  const rad = (protractor.measureDeg * Math.PI) / 180;
                  const rx = 200 + Math.cos(rad) * 176;
                  const ry = 200 - Math.sin(rad) * 176;
                  return (
                    <g>
                      <line
                        x1={200}
                        y1={200}
                        x2={rx}
                        y2={ry}
                        stroke="#b3402f"
                        strokeWidth="2.5"
                      />
                      <circle
                        cx={rx}
                        cy={ry}
                        r={12}
                        fill="#b3402f"
                        stroke="#ffffff"
                        strokeWidth="2"
                        className="cursor-pointer"
                        onPointerDown={(ev) => {
                          ev.stopPropagation();
                          protDragRef.current = {
                            mode: 'ray',
                            startClientX: ev.clientX,
                            startClientY: ev.clientY,
                            origCx: protractor.cx,
                            origCy: protractor.cy,
                            origBase: protractor.baseDeg,
                          };
                        }}
                      />
                    </g>
                  );
                })()}

                {/* Center vertex crosshair */}
                <circle cx={200} cy={200} r={5} fill="#1d2b3a" />

                {/* Right-end rotate baseline handle */}
                <circle
                  cx={380}
                  cy={200}
                  r={11}
                  fill="#2b6c8f"
                  stroke="#ffffff"
                  strokeWidth="2"
                  className="cursor-grab"
                  onPointerDown={(ev) => {
                    ev.stopPropagation();
                    protDragRef.current = {
                      mode: 'rotate',
                      startClientX: ev.clientX,
                      startClientY: ev.clientY,
                      origCx: protractor.cx,
                      origCy: protractor.cy,
                      origBase: protractor.baseDeg,
                    };
                  }}
                />
              </svg>

              {/* Protractor quick angle controls */}
              <div
                onPointerDown={(ev) => ev.stopPropagation()}
                className="mx-auto mt-1 flex w-max items-center gap-1.5 rounded-lg border border-[#2b6c8f] bg-white/95 px-2 py-1 text-xs font-medium text-[#1d2b3a] shadow-sm"
              >
                <span className="font-mono font-semibold text-[#b3402f] tabular-nums">
                  {protractor.measureDeg}°
                </span>
                <button
                  type="button"
                  onClick={handleStampProtractorAngle}
                  className="rounded bg-[#1d6f6f] px-2 py-0.5 text-white"
                >
                  Draw Angle
                </button>
                <button
                  type="button"
                  onClick={() => setProtractor((p) => ({ ...p, baseDeg: 0 }))}
                  className="rounded bg-[#eef2f5] px-1.5 py-0.5 text-[#1d2b3a]"
                >
                  0° Base
                </button>
              </div>
            </div>
          )}

          {/* Direct On-Canvas Typed Notes Overlay */}
          {textBoxes.map((box) => {
            const isEditing = textMode && activeTextId === box.id;
            const scaledPx = Math.max(13, Math.round(box.fontSize * 0.65 * zoom));
            return (
              <div
                key={box.id}
                style={{
                  left: `${(box.x / LOGICAL_W) * 100}%`,
                  top: `${(box.y / LOGICAL_H) * 100}%`,
                  maxWidth: `${Math.max(22, 96 - (box.x / LOGICAL_W) * 100)}%`,
                }}
                className={`absolute ${
                  textMode ? 'pointer-events-auto' : 'pointer-events-none'
                }`}
              >
                {textMode ? (
                  <div className="relative flex items-start gap-1">
                    <textarea
                      autoFocus={isEditing}
                      rows={Math.max(1, box.text.split('\n').length)}
                      value={box.text}
                      placeholder="Type here..."
                      onFocus={() => setActiveTextId(box.id)}
                      onBlur={() => {
                        if (!box.text.trim() && onChangeTextBoxes) {
                          onChangeTextBoxes(textBoxes.filter((b) => b.id !== box.id));
                        }
                      }}
                      onChange={(e) => {
                        if (!onChangeTextBoxes) return;
                        onChangeTextBoxes(
                          textBoxes.map((b) =>
                            b.id === box.id ? { ...b, text: e.target.value } : b
                          )
                        );
                      }}
                      style={{ color: box.color, fontSize: `${scaledPx}px` }}
                      className={`min-w-[160px] resize rounded-lg px-2 py-1 font-medium leading-snug focus:outline-none ${
                        isEditing
                          ? 'border border-[#2b6c8f] bg-white/90 shadow-sm'
                          : 'border border-dashed border-[#9fb0bb] bg-white/65'
                      }`}
                    />
                    {onChangeTextBoxes && (
                      <button
                        type="button"
                        aria-label="Delete text box"
                        onMouseDown={(ev) => ev.preventDefault()}
                        onClick={() =>
                          onChangeTextBoxes(textBoxes.filter((b) => b.id !== box.id))
                        }
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#fdf0ee] text-[#b3402f] shadow-xs"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ) : (
                  box.text.trim() && (
                    <div
                      style={{ color: box.color, fontSize: `${scaledPx}px` }}
                      className="whitespace-pre-wrap px-1 font-medium leading-snug"
                    >
                      {box.text}
                    </div>
                  )
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
