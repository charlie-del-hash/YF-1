"use client";

import { useRef, useState } from "react";
import type { ProjectionPoint } from "@/lib/calculators/savings";
import { fmt } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/client";
import { formatEUR, formatEURCompact } from "@/lib/i18n/format";

/**
 * Line chart, three series, inline SVG (dataviz skill): categorical slots 1–3
 * in fixed order, 2px lines, ≥8px end dots with a surface ring, a legend plus
 * end labels, recessive grid, a snapping crosshair readout (pointer and
 * keyboard), and a table view.
 */
const SERIES = [
  { key: "valueCents", color: "#257de0", label: (t: { seriesValue: string }) => t.seriesValue },
  { key: "contributedCents", color: "#f47230", label: (t: { seriesContributed: string }) => t.seriesContributed },
  { key: "realValueCents", color: "#00b894", label: (t: { seriesReal: string }) => t.seriesReal },
] as const;

const W = 360;
const H = 220;
const PAD = { top: 12, right: 12, bottom: 24, left: 52 };

function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  return Math.ceil(v / p) * p;
}

export function ProjectionChart({ points }: { points: ProjectionPoint[] }) {
  const { m, locale } = useI18n();
  const t = m.investments;
  const [hover, setHover] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const n = points.length - 1;
  const max = niceMax(Math.max(...points.map((p) => Math.max(p.valueCents, p.contributedCents))));
  const x = (i: number) => PAD.left + (n === 0 ? 0 : (i / n) * (W - PAD.left - PAD.right));
  const y = (v: number) => PAD.top + (1 - v / max) * (H - PAD.top - PAD.bottom);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max);
  const path = (key: (typeof SERIES)[number]["key"]) => points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p[key]).toFixed(1)}`).join(" ");

  function pick(clientX: number) {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const sx = ((clientX - rect.left) / rect.width) * W;
    const i = Math.round(((sx - PAD.left) / (W - PAD.left - PAD.right)) * n);
    setHover(Math.max(0, Math.min(n, i)));
  }

  const active = hover ?? n;
  const p = points[active];

  return (
    <figure className="space-y-3">
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-foreground">
        {SERIES.map((s) => (
          <li key={s.key} className="flex items-center gap-1.5">
            <span aria-hidden className="inline-block h-0.5 w-4 rounded" style={{ background: s.color }} />
            {s.label(t)}
          </li>
        ))}
      </ul>
      <div className="relative">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          className="h-auto w-full touch-pan-y select-none outline-none focus-visible:outline-2 focus-visible:outline-ring"
          role="img"
          aria-label={t.chartLabel}
          tabIndex={0}
          onPointerMove={(e) => pick(e.clientX)}
          onPointerDown={(e) => pick(e.clientX)}
          onPointerLeave={() => setHover(null)}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") setHover(Math.max(0, active - 1));
            if (e.key === "ArrowRight") setHover(Math.min(n, active + 1));
          }}
        >
          {ticks.map((v) => (
            <g key={v}>
              <line x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} stroke="var(--border)" strokeWidth={1} />
              <text x={PAD.left - 6} y={y(v)} textAnchor="end" dominantBaseline="middle" className="fill-muted-foreground text-[10px]">
                {formatEURCompact(v, locale)}
              </text>
            </g>
          ))}
          {[0, Math.round(n / 2), n].filter((v, i, a) => a.indexOf(v) === i).map((i) => (
            <text key={i} x={x(i)} y={H - 6} textAnchor={i === 0 ? "start" : i === n ? "end" : "middle"} className="fill-muted-foreground text-[10px]">
              {fmt(t.year, { n: points[i].year })}
            </text>
          ))}
          {SERIES.map((s) => (
            <path key={s.key} d={path(s.key)} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          ))}
          {hover !== null && <line x1={x(active)} x2={x(active)} y1={PAD.top} y2={H - PAD.bottom} stroke="var(--muted-foreground)" strokeWidth={1} strokeDasharray="2 3" />}
          {SERIES.map((s) => (
            <circle key={s.key} cx={x(active)} cy={y(p[s.key])} r={4.5} fill={s.color} stroke="var(--card)" strokeWidth={2} />
          ))}
        </svg>
        <div className="pointer-events-none mt-2 rounded-lg border bg-card p-2 text-xs shadow-xs" aria-live="polite" data-testid="projection-readout">
          <p className="mb-1 font-semibold">{fmt(t.year, { n: p.year })}</p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
            {SERIES.map((s) => (
              <div key={s.key} className="contents">
                <dt className="flex items-center gap-1.5 text-muted-foreground">
                  <span aria-hidden className="inline-block size-2 rounded-full" style={{ background: s.color }} />
                  {s.label(t)}
                </dt>
                <dd className="text-right font-medium tabular-nums">{formatEUR(p[s.key], locale, { decimals: false })}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer text-muted-foreground underline-offset-2 hover:underline">{t.tableView}</summary>
        <div className="mt-2 max-h-64 overflow-auto">
          <table className="w-full text-xs tabular-nums">
            <thead className="sticky top-0 bg-card text-left text-muted-foreground">
              <tr>
                <th scope="col" className="py-1 pr-2 font-medium" />
                {SERIES.map((s) => (
                  <th key={s.key} scope="col" className="py-1 pr-2 text-right font-medium">{s.label(t)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {points.map((pt) => (
                <tr key={pt.year} className="border-t">
                  <th scope="row" className="py-1 pr-2 text-left font-medium">{fmt(t.year, { n: pt.year })}</th>
                  {SERIES.map((s) => (
                    <td key={s.key} className="py-1 pr-2 text-right">{formatEUR(pt[s.key], locale, { decimals: false })}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
