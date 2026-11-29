import React, { useMemo, useState } from 'react';
import { BookOpen, Calculator, Compass, Stamp, X } from 'lucide-react';
import {
  evaluateMathExpression,
  GEOMETRY_FORMULAS,
  type GeometryFormulaItem,
} from '../utils/geometryTools';

interface MathsAssistantPanelProps {
  onStampText: (text: string) => void;
  onClose: () => void;
}

type MathsTab = 'calc' | 'solvers' | 'formulas';
type FormulaCategory = 'All' | GeometryFormulaItem['category'];

const FORMULA_CATEGORIES: FormulaCategory[] = [
  'All',
  'Triangles',
  'Circles',
  '2D Areas',
  '3D Solids',
  'Trig',
  'Coordinate',
];

const CALC_KEYS = [
  'sin(',
  'cos(',
  'tan(',
  '√(',
  'π',
  '(',
  ')',
  '^2',
  '7',
  '8',
  '9',
  '÷',
  '4',
  '5',
  '6',
  '×',
  '1',
  '2',
  '3',
  '-',
  '0',
  '.',
  '^',
  '+',
];

export const MathsAssistantPanel: React.FC<MathsAssistantPanelProps> = ({
  onStampText,
  onClose,
}) => {
  const [tab, setTab] = useState<MathsTab>('calc');
  const [expr, setExpr] = useState('sqrt(3^2 + 4^2)');
  const [degMode, setDegMode] = useState(true);
  const [formulaCat, setFormulaCat] = useState<FormulaCategory>('All');

  // Geometry Quick Solver states
  const [triA, setTriA] = useState('3');
  const [triB, setTriB] = useState('4');
  const [circleR, setCircleR] = useState('7');
  const [coordX1, setCoordX1] = useState('1');
  const [coordY1, setCoordY1] = useState('2');
  const [coordX2, setCoordX2] = useState('5');
  const [coordY2, setCoordY2] = useState('5');
  const [quadA, setQuadA] = useState('1');
  const [quadB, setQuadB] = useState('-5');
  const [quadC, setQuadC] = useState('6');

  const calcResult = useMemo(() => {
    if (!expr.trim()) return { ok: true, value: '' };
    try {
      const val = evaluateMathExpression(expr, degMode);
      return { ok: true, value: String(val) };
    } catch (err) {
      return {
        ok: false,
        value: err instanceof Error ? err.message : 'Check expression',
      };
    }
  }, [expr, degMode]);

  const triSummary = useMemo(() => {
    const a = Number(triA);
    const b = Number(triB);
    if (!Number.isFinite(a) || !Number.isFinite(b) || a <= 0 || b <= 0) {
      return 'Enter positive legs a and b';
    }
    const c = Math.hypot(a, b);
    const area = 0.5 * a * b;
    const angleA = (Math.atan2(a, b) * 180) / Math.PI;
    return `c = ${c.toFixed(3)}, Area = ${area.toFixed(2)}, ∠A = ${angleA.toFixed(1)}°, ∠B = ${(90 - angleA).toFixed(1)}°`;
  }, [triA, triB]);

  const circleSummary = useMemo(() => {
    const r = Number(circleR);
    if (!Number.isFinite(r) || r <= 0) return 'Enter positive radius r';
    const d = 2 * r;
    const c = 2 * Math.PI * r;
    const a = Math.PI * r * r;
    return `d = ${d.toFixed(2)}, C = ${c.toFixed(3)}, Area = ${a.toFixed(3)}`;
  }, [circleR]);

  const coordSummary = useMemo(() => {
    const x1 = Number(coordX1);
    const y1 = Number(coordY1);
    const x2 = Number(coordX2);
    const y2 = Number(coordY2);
    if (![x1, y1, x2, y2].every(Number.isFinite)) return 'Enter valid coordinates';
    const d = Math.hypot(x2 - x1, y2 - y1);
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    const slope = x2 === x1 ? 'undefined (vertical)' : ((y2 - y1) / (x2 - x1)).toFixed(3);
    return `d = ${d.toFixed(3)}, Mid = (${mx}, ${my}), Slope m = ${slope}`;
  }, [coordX1, coordY1, coordX2, coordY2]);

  const quadSummary = useMemo(() => {
    const a = Number(quadA);
    const b = Number(quadB);
    const c = Number(quadC);
    if (![a, b, c].every(Number.isFinite) || a === 0) return 'Enter valid a ≠ 0, b, c';
    const disc = b * b - 4 * a * c;
    if (disc > 0) {
      const r1 = (-b + Math.sqrt(disc)) / (2 * a);
      const r2 = (-b - Math.sqrt(disc)) / (2 * a);
      return `Δ = ${disc.toFixed(2)} · Roots: x = ${r1.toFixed(3)}, ${r2.toFixed(3)}`;
    }
    if (disc === 0) {
      return `Δ = 0 · Double root: x = ${(-b / (2 * a)).toFixed(3)}`;
    }
    const real = (-b / (2 * a)).toFixed(3);
    const imag = (Math.sqrt(-disc) / Math.abs(2 * a)).toFixed(3);
    return `Δ = ${disc.toFixed(2)} · Complex: ${real} ± ${imag}i`;
  }, [quadA, quadB, quadC]);

  const filteredFormulas = useMemo(
    () =>
      formulaCat === 'All'
        ? GEOMETRY_FORMULAS
        : GEOMETRY_FORMULAS.filter((f) => f.category === formulaCat),
    [formulaCat]
  );

  return (
    <div className="rounded-2xl border border-[#cfd8dd] bg-white p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#e5edf2] pb-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTab('calc')}
            className={`flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 text-sm font-medium transition ${
              tab === 'calc' ? 'bg-[#1d2b3a] text-white' : 'bg-[#f1f5f8] text-[#1d2b3a]'
            }`}
          >
            <Calculator className="h-4 w-4" />
            Scientific Calc
          </button>
          <button
            type="button"
            onClick={() => setTab('solvers')}
            className={`flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 text-sm font-medium transition ${
              tab === 'solvers' ? 'bg-[#1d2b3a] text-white' : 'bg-[#f1f5f8] text-[#1d2b3a]'
            }`}
          >
            <Compass className="h-4 w-4" />
            Geometry Solvers
          </button>
          <button
            type="button"
            onClick={() => setTab('formulas')}
            className={`flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 text-sm font-medium transition ${
              tab === 'formulas' ? 'bg-[#1d2b3a] text-white' : 'bg-[#f1f5f8] text-[#1d2b3a]'
            }`}
          >
            <BookOpen className="h-4 w-4" />
            Formula Sheet
          </button>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close Maths Kit"
          className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl bg-[#f1f5f8] text-[#1d2b3a]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {tab === 'calc' && (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="sci-expr-input" className="text-sm font-medium text-[#1d2b3a]">
                Expression
              </label>
              <div className="flex items-center gap-1 rounded-lg bg-[#f1f5f8] p-0.5 text-xs font-medium">
                <button
                  type="button"
                  onClick={() => setDegMode(true)}
                  className={`min-h-[30px] rounded-md px-2.5 ${
                    degMode ? 'bg-[#1d6f6f] text-white' : 'text-[#4a5c6b]'
                  }`}
                >
                  DEG
                </button>
                <button
                  type="button"
                  onClick={() => setDegMode(false)}
                  className={`min-h-[30px] rounded-md px-2.5 ${
                    !degMode ? 'bg-[#1d6f6f] text-white' : 'text-[#4a5c6b]'
                  }`}
                >
                  RAD
                </button>
              </div>
            </div>

            <input
              id="sci-expr-input"
              type="text"
              value={expr}
              onChange={(e) => setExpr(e.target.value)}
              placeholder="e.g. 2*pi*7 or sin(30) + cos(60)"
              className="w-full rounded-xl border border-[#9fb0bb] bg-[#f8fafb] px-3.5 py-2.5 font-mono text-base text-[#1d2b3a] focus:border-[#2b6c8f] focus:outline-none"
            />

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#dce4e9] bg-[#f8fafb] px-3.5 py-2.5">
              <div>
                <span className="text-xs text-[#5d6f7c]">Result</span>
                <div
                  className={`font-mono text-lg font-semibold tabular-nums ${
                    calcResult.ok ? 'text-[#1d2b3a]' : 'text-[#b3402f]'
                  }`}
                >
                  {calcResult.value || '—'}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setExpr('')}
                  className="min-h-[38px] rounded-lg bg-[#eef2f5] px-3 text-xs font-medium text-[#4a5c6b]"
                >
                  Clear
                </button>
                <button
                  type="button"
                  disabled={!calcResult.ok || !calcResult.value}
                  onClick={() => onStampText(`${expr} = ${calcResult.value}`)}
                  className="flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#2b6c8f] px-3 text-xs font-medium text-white disabled:opacity-40"
                >
                  <Stamp className="h-3.5 w-3.5" />
                  Stamp to Page
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            {CALC_KEYS.map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setExpr((prev) => prev + k)}
                className="min-h-[40px] rounded-xl border border-[#e2e8ed] bg-[#f8fafb] font-mono text-sm font-medium text-[#1d2b3a] hover:bg-[#eef3f7] active:bg-[#dce6ee]"
              >
                {k}
              </button>
            ))}
          </div>
        </div>
      )}

      {tab === 'solvers' && (
        <div className="grid gap-3 md:grid-cols-2">
          {/* Right Triangle Pythagoras */}
          <div className="space-y-2 rounded-xl border border-[#dce4e9] bg-[#f8fafb] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-[#1d2b3a]">Right Triangle (a, b → c)</span>
              <button
                type="button"
                onClick={() => onStampText(`Right △ (a=${triA}, b=${triB}): ${triSummary}`)}
                className="flex min-h-[34px] items-center gap-1 rounded-lg bg-[#2b6c8f] px-2.5 text-xs font-medium text-white"
              >
                <Stamp className="h-3.5 w-3.5" />
                Stamp
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs text-[#5d6f7c]">
                Leg a
                <input
                  type="number"
                  value={triA}
                  onChange={(e) => setTriA(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#cfd8dd] bg-white px-2.5 py-1.5 font-mono text-sm text-[#1d2b3a]"
                />
              </label>
              <label className="text-xs text-[#5d6f7c]">
                Leg b
                <input
                  type="number"
                  value={triB}
                  onChange={(e) => setTriB(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#cfd8dd] bg-white px-2.5 py-1.5 font-mono text-sm text-[#1d2b3a]"
                />
              </label>
            </div>
            <div className="font-mono text-xs font-medium text-[#1d4e6b] tabular-nums">
              {triSummary}
            </div>
          </div>

          {/* Circle Mensuration */}
          <div className="space-y-2 rounded-xl border border-[#dce4e9] bg-[#f8fafb] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-[#1d2b3a]">Circle Properties (r)</span>
              <button
                type="button"
                onClick={() => onStampText(`Circle (r=${circleR}): ${circleSummary}`)}
                className="flex min-h-[34px] items-center gap-1 rounded-lg bg-[#2b6c8f] px-2.5 text-xs font-medium text-white"
              >
                <Stamp className="h-3.5 w-3.5" />
                Stamp
              </button>
            </div>
            <label className="block text-xs text-[#5d6f7c]">
              Radius r
              <input
                type="number"
                value={circleR}
                onChange={(e) => setCircleR(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#cfd8dd] bg-white px-2.5 py-1.5 font-mono text-sm text-[#1d2b3a]"
              />
            </label>
            <div className="font-mono text-xs font-medium text-[#1d4e6b] tabular-nums">
              {circleSummary}
            </div>
          </div>

          {/* Coordinate Geometry */}
          <div className="space-y-2 rounded-xl border border-[#dce4e9] bg-[#f8fafb] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-[#1d2b3a]">
                Coordinate Distance &amp; Slope
              </span>
              <button
                type="button"
                onClick={() =>
                  onStampText(
                    `Points (${coordX1},${coordY1}) & (${coordX2},${coordY2}): ${coordSummary}`
                  )
                }
                className="flex min-h-[34px] items-center gap-1 rounded-lg bg-[#2b6c8f] px-2.5 text-xs font-medium text-white"
              >
                <Stamp className="h-3.5 w-3.5" />
                Stamp
              </button>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              <input
                aria-label="x1"
                type="number"
                value={coordX1}
                onChange={(e) => setCoordX1(e.target.value)}
                placeholder="x1"
                className="rounded-lg border border-[#cfd8dd] bg-white px-2 py-1.5 font-mono text-sm text-[#1d2b3a]"
              />
              <input
                aria-label="y1"
                type="number"
                value={coordY1}
                onChange={(e) => setCoordY1(e.target.value)}
                placeholder="y1"
                className="rounded-lg border border-[#cfd8dd] bg-white px-2 py-1.5 font-mono text-sm text-[#1d2b3a]"
              />
              <input
                aria-label="x2"
                type="number"
                value={coordX2}
                onChange={(e) => setCoordX2(e.target.value)}
                placeholder="x2"
                className="rounded-lg border border-[#cfd8dd] bg-white px-2 py-1.5 font-mono text-sm text-[#1d2b3a]"
              />
              <input
                aria-label="y2"
                type="number"
                value={coordY2}
                onChange={(e) => setCoordY2(e.target.value)}
                placeholder="y2"
                className="rounded-lg border border-[#cfd8dd] bg-white px-2 py-1.5 font-mono text-sm text-[#1d2b3a]"
              />
            </div>
            <div className="font-mono text-xs font-medium text-[#1d4e6b] tabular-nums">
              {coordSummary}
            </div>
          </div>

          {/* Quadratic Formula */}
          <div className="space-y-2 rounded-xl border border-[#dce4e9] bg-[#f8fafb] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-[#1d2b3a]">
                Quadratic Roots (ax² + bx + c = 0)
              </span>
              <button
                type="button"
                onClick={() =>
                  onStampText(`${quadA}x² + (${quadB})x + (${quadC}) = 0 → ${quadSummary}`)
                }
                className="flex min-h-[34px] items-center gap-1 rounded-lg bg-[#2b6c8f] px-2.5 text-xs font-medium text-white"
              >
                <Stamp className="h-3.5 w-3.5" />
                Stamp
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <input
                aria-label="a"
                type="number"
                value={quadA}
                onChange={(e) => setQuadA(e.target.value)}
                placeholder="a"
                className="rounded-lg border border-[#cfd8dd] bg-white px-2.5 py-1.5 font-mono text-sm text-[#1d2b3a]"
              />
              <input
                aria-label="b"
                type="number"
                value={quadB}
                onChange={(e) => setQuadB(e.target.value)}
                placeholder="b"
                className="rounded-lg border border-[#cfd8dd] bg-white px-2.5 py-1.5 font-mono text-sm text-[#1d2b3a]"
              />
              <input
                aria-label="c"
                type="number"
                value={quadC}
                onChange={(e) => setQuadC(e.target.value)}
                placeholder="c"
                className="rounded-lg border border-[#cfd8dd] bg-white px-2.5 py-1.5 font-mono text-sm text-[#1d2b3a]"
              />
            </div>
            <div className="font-mono text-xs font-medium text-[#1d4e6b] tabular-nums">
              {quadSummary}
            </div>
          </div>
        </div>
      )}

      {tab === 'formulas' && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {FORMULA_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setFormulaCat(cat)}
                className={`min-h-[36px] rounded-lg px-3 text-xs font-medium transition ${
                  formulaCat === cat
                    ? 'bg-[#1d6f6f] text-white'
                    : 'bg-[#f1f5f8] text-[#4a5c6b] hover:bg-[#e5edf2]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="grid max-h-64 gap-2 overflow-y-auto pr-1 md:grid-cols-2">
            {filteredFormulas.map((item) => (
              <div
                key={item.title}
                className="flex items-start justify-between gap-2 rounded-xl border border-[#dce4e9] bg-[#f8fafb] p-3"
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium text-[#5d6f7c]">
                    {item.category} · {item.title}
                  </div>
                  <div className="mt-0.5 font-mono text-sm font-semibold text-[#1d2b3a]">
                    {item.formula}
                  </div>
                  <div className="mt-0.5 text-xs text-[#5d6f7c]">{item.note}</div>
                </div>
                <button
                  type="button"
                  onClick={() => onStampText(`${item.title}: ${item.formula}`)}
                  className="flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg bg-[#2b6c8f] px-2.5 text-xs font-medium text-white"
                  title="Stamp formula onto notebook page"
                >
                  <Stamp className="h-3.5 w-3.5" />
                  Stamp
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
