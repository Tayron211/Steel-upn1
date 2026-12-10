import React, { useState } from 'react';
import { ArrowUpRight } from 'lucide-react';

/* ============================================================================
 * Compact, interactive chart primitives for the analytics dashboard.
 * - Small footprint (fits 3–4 cards per row on desktop, 1 on mobile)
 * - Hover reveals the exact value in the card header
 * - Click cross-filters the lists below (when onSelect is provided)
 * - Cards stretch to the tallest one in the row, so no dead space is left
 * ========================================================================== */

const numberFmt = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 0 });

export const fmtNum = (n) => numberFmt.format(Number(n) || 0);

const pctOf = (value, total) => {
  const v = Number(value) || 0;
  const t = Number(total) || 0;
  return t > 0 ? Math.round((v / t) * 100) : 0;
};

function EmptyState({ text = 'Sin datos aún' }) {
  return (
    <div className="h-full min-h-[96px] flex flex-col items-center justify-center gap-1 text-center">
      <span className="w-6 h-6 rounded-full border border-dashed border-slate-300 dark:border-zinc-700" />
      <span className="text-[10px] font-semibold text-slate-400 dark:text-zinc-600">{text}</span>
    </div>
  );
}

export function ChartCard({ title, meta, action, children, className = '', bodyClassName = '' }) {
  return (
    <section
      className={`bg-white dark:bg-[#0c0c0f] border border-slate-200/90 dark:border-zinc-800 rounded-xl px-2.5 sm:px-3 pt-2.5 pb-2 shadow-xs flex flex-col min-h-[156px] ${className}`}
    >
      <header className="flex items-center justify-between gap-2 min-h-[14px]">
        <h3 className="text-[10.5px] sm:text-[11px] font-black uppercase tracking-wider text-slate-800 dark:text-zinc-200 truncate">
          {title}
        </h3>
        {action || (meta ? (
          <span className="text-[9.5px] font-mono font-bold text-slate-400 dark:text-zinc-500 tabular-nums truncate max-w-[58%] text-right">
            {meta}
          </span>
        ) : null)}
      </header>
      <div className={`flex-1 min-h-0 mt-1.5 ${bodyClassName}`}>{children}</div>
    </section>
  );
}

/* ---------------------------------------------------------------- Donut --- */
export function DonutChart({
  title,
  total,
  segments = [],
  activeKey = null,
  onSelect,
  centerValue,
  centerLabel,
  meta,
  totalLabel = ''
}) {
  const [hovered, setHovered] = useState(null);
  const sum = total != null ? Number(total) || 0 : segments.reduce((acc, s) => acc + (Number(s.val) || 0), 0);
  const visible = segments.filter((s) => (Number(s.val) || 0) > 0);
  const current = segments.find((s) => s.key === (hovered || activeKey));
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  let offsetAcc = 0;
  const hasData = sum > 0 && visible.length > 0;

  return (
    <ChartCard
      title={title}
      meta={current ? `${current.label} · ${fmtNum(current.val)}` : (meta || `${fmtNum(sum)} ${totalLabel}`.trim())}
    >
      {hasData ? (
        <div className="h-full flex items-center gap-2.5 sm:gap-3">
          <div className="relative w-[84px] h-[84px] sm:w-[88px] sm:h-[88px] shrink-0">
            <svg viewBox="0 0 96 96" className="w-full h-full -rotate-90 overflow-visible">
              <circle
                cx="48"
                cy="48"
                r={radius}
                fill="none"
                stroke="currentColor"
                strokeWidth="11"
                className="text-slate-100 dark:text-zinc-800/80"
              />
              {visible.map((seg) => {
                const value = Number(seg.val) || 0;
                const length = (value / sum) * circumference;
                const offset = -offsetAcc;
                offsetAcc += length;
                const emphasized = hovered === seg.key || activeKey === seg.key;
                return (
                  <circle
                    key={seg.key}
                    cx="48"
                    cy="48"
                    r={radius}
                    fill="none"
                    stroke={seg.color || seg.stroke || '#FDBA30'}
                    strokeWidth={emphasized ? 14 : 11}
                    strokeDasharray={`${Math.max(0, length - 1.5)} ${circumference}`}
                    strokeDashoffset={offset}
                    strokeLinecap="round"
                    onMouseEnter={() => setHovered(seg.key)}
                    onMouseLeave={() => setHovered(null)}
                    onClick={() => onSelect && onSelect(seg.key)}
                    style={{
                      transition:
                        'stroke-dasharray 520ms cubic-bezier(0.22,1,0.36,1), stroke-dashoffset 520ms cubic-bezier(0.22,1,0.36,1), stroke-width 160ms ease'
                    }}
                    className={onSelect ? 'cursor-pointer' : ''}
                  />
                );
              })}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-1">
              <span className="text-[13px] sm:text-sm font-black text-slate-900 dark:text-white leading-none tabular-nums">
                {current ? fmtNum(current.val) : (centerValue ?? fmtNum(sum))}
              </span>
              <span className="text-[8px] font-bold uppercase text-slate-400 dark:text-zinc-500 mt-0.5 truncate max-w-[62px]">
                {current ? `${pctOf(current.val, sum)}%` : (centerLabel || totalLabel)}
              </span>
            </div>
          </div>

          <div className="flex-1 min-w-0 h-full flex flex-col justify-center gap-[1px]">
            {segments.slice(0, 5).map((seg) => {
              const value = Number(seg.val) || 0;
              const isActive = activeKey === seg.key;
              const isHover = hovered === seg.key;
              return (
                <button
                  key={seg.key}
                  type="button"
                  onMouseEnter={() => setHovered(seg.key)}
                  onMouseLeave={() => setHovered(null)}
                  onClick={() => onSelect && onSelect(seg.key)}
                  aria-pressed={isActive}
                  title={`${seg.label}: ${fmtNum(value)} (${pctOf(value, sum)}%)`}
                  className={`w-full flex items-center gap-1.5 rounded-md px-1 py-[3px] text-left transition-colors duration-150 ${
                    onSelect ? 'cursor-pointer' : 'cursor-default'
                  } ${isActive || isHover ? 'bg-amber-500/10' : ''}`}
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{ background: seg.color || seg.stroke || '#FDBA30' }}
                  />
                  <span className={`flex-1 min-w-0 truncate text-[9.5px] font-semibold ${
                    isActive ? 'text-amber-700 dark:text-amber-400' : 'text-slate-600 dark:text-zinc-300'
                  }`}>
                    {seg.label}
                  </span>
                  <span className="text-[9px] font-mono font-black text-slate-500 dark:text-zinc-400 tabular-nums">
                    {fmtNum(value)}
                  </span>
                  <span className="w-7 text-right text-[8.5px] font-mono font-bold text-slate-400 dark:text-zinc-500 tabular-nums">
                    {pctOf(value, sum)}%
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <EmptyState />
      )}
    </ChartCard>
  );
}

/* ------------------------------------------------------------- Bar list --- */
export function BarList({
  title,
  items = [],
  activeKey = null,
  onSelect,
  meta,
  unit = '',
  color = '#FDBA30',
  emptyText = 'Sin datos aún',
  valueFormat
}) {
  const [hovered, setHovered] = useState(null);
  const shown = items.slice(0, 6);
  const max = Math.max(1, ...shown.map((item) => Number(item.val) || 0));
  const current = shown.find((item) => String(item.key) === String(hovered));
  const valueText = (item) => (valueFormat ? valueFormat(item) : `${fmtNum(item.val)}${unit ? ` ${unit}` : ''}`);

  return (
    <ChartCard
      title={title}
      meta={current ? `${current.label} · ${valueText(current)}` : meta}
    >
      {shown.length === 0 ? (
        <EmptyState text={emptyText} />
      ) : (
        <div className="h-full flex flex-col justify-around gap-[1px]">
          {shown.map((item) => {
            const value = Number(item.val) || 0;
            const width = Math.round((value / max) * 100);
            const isActive = activeKey != null && String(activeKey) === String(item.key);
            const isHover = String(hovered) === String(item.key);
            return (
              <button
                key={item.key}
                type="button"
                onMouseEnter={() => setHovered(item.key)}
                onMouseLeave={() => setHovered(null)}
                onClick={() => onSelect && onSelect(item.key)}
                aria-pressed={isActive}
                title={`${item.label}: ${valueText(item)}`}
                className={`group w-full flex items-center gap-2 rounded-md px-1 py-[3px] -mx-1 text-left transition-colors duration-150 ${
                  onSelect ? 'cursor-pointer' : 'cursor-default'
                } ${isActive ? 'bg-amber-500/10' : isHover ? 'bg-slate-50 dark:bg-zinc-900/70' : ''}`}
              >
                <span className={`w-[37%] min-w-[52px] truncate text-[9.5px] font-semibold ${
                  isActive ? 'text-amber-700 dark:text-amber-400' : 'text-slate-700 dark:text-zinc-300'
                }`}>
                  {item.label}
                </span>
                <span className="relative flex-1 h-[6px] rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden">
                  <span
                    className="absolute inset-y-0 left-0 rounded-full transition-[width,opacity] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
                    style={{
                      width: `${Math.max(4, width)}%`,
                      background: item.color || color,
                      opacity: isActive || isHover ? 1 : 0.72
                    }}
                  />
                </span>
                <span className="w-9 shrink-0 text-right font-mono text-[9px] font-black text-slate-500 dark:text-zinc-400 tabular-nums">
                  {valueText(item)}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </ChartCard>
  );
}

/* ------------------------------------------------------------- Columns --- */
export function ColumnsChart({
  title,
  items = [],
  activeKey = null,
  onSelect,
  meta,
  color = '#FDBA30',
  secondaryColor = '#10b981',
  mode = 'single',
  unit = ''
}) {
  const [hovered, setHovered] = useState(null);
  const max = Math.max(1, ...items.map((item) => Number(item.val) || 0));
  const hasData = items.some((item) => (Number(item.val) || 0) > 0);
  const current = items.find((item) => String(item.key) === String(hovered));
  const wideBars = items.length > 0 && items.length <= 5;

  return (
    <ChartCard
      title={title}
      meta={current ? `${current.label} · ${fmtNum(current.val)}${unit}${current.hint ? ` · ${current.hint}` : ''}` : meta}
    >
      {hasData ? (
        <div className="h-full flex items-end gap-1 sm:gap-1.5 pt-0.5">
          {items.map((item) => {
            const value = Number(item.val) || 0;
            const totalPct = Math.max(4, Math.round((value / max) * 100));
            const overlayPct = mode === 'overlay' && value > 0 ? Math.round(((Number(item.second) || 0) / value) * 100) : 0;
            const isActive = activeKey != null && String(activeKey) === String(item.key);
            const isHover = String(hovered) === String(item.key);
            const highlighted = isActive || isHover;
            return (
              <button
                key={item.key}
                type="button"
                onMouseEnter={() => setHovered(item.key)}
                onMouseLeave={() => setHovered(null)}
                onClick={() => onSelect && onSelect(item.key)}
                aria-pressed={isActive}
                title={`${item.label}: ${fmtNum(value)}${unit}${item.hint ? ` (${item.hint})` : ''}`}
                className={`group flex-1 min-w-0 h-full flex flex-col items-center justify-end gap-0.5 ${
                  onSelect ? 'cursor-pointer' : 'cursor-default'
                }`}
              >
                <span className={`text-[8.5px] font-mono font-black leading-none tabular-nums transition-colors ${
                  isActive
                    ? 'text-amber-600 dark:text-[#FDBA30]'
                    : highlighted
                    ? 'text-slate-800 dark:text-white'
                    : 'text-slate-400 dark:text-zinc-500'
                }`}>
                  {fmtNum(value)}
                </span>
                <span className="relative w-full flex-1 flex items-end justify-center">
                  <span
                    className={`relative w-full rounded-t-[5px] overflow-hidden transition-[height,opacity,background-color] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      wideBars ? 'max-w-[88px]' : 'max-w-[32px]'
                    } ${
                      mode === 'overlay'
                        ? highlighted
                          ? 'bg-amber-200/70 dark:bg-amber-900/40'
                          : 'bg-slate-100 dark:bg-zinc-800'
                        : ''
                    }`}
                    style={
                      mode === 'overlay'
                        ? { height: `${totalPct}%` }
                        : { height: `${totalPct}%`, background: color, opacity: highlighted ? 1 : 0.4 }
                    }
                  >
                    {mode === 'overlay' && (
                      <span
                        className="absolute inset-x-0 bottom-0 rounded-t-[4px] transition-[height] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
                        style={{ height: `${overlayPct}%`, background: secondaryColor }}
                      />
                    )}
                  </span>
                </span>
                <span className={`w-full truncate text-center text-[8.5px] font-bold leading-none ${
                  isActive
                    ? 'text-amber-600 dark:text-[#FDBA30]'
                    : highlighted
                    ? 'text-slate-900 dark:text-white'
                    : 'text-slate-400 dark:text-zinc-500'
                }`}>
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <EmptyState />
      )}
    </ChartCard>
  );
}

/* ------------------------------------------------------------------ KPI --- */
const TONES = {
  amber: {
    card: 'bg-amber-50/50 dark:bg-amber-950/20 border-amber-200/80 dark:border-amber-800/60',
    label: 'text-amber-800 dark:text-amber-400',
    value: 'text-amber-950 dark:text-amber-300',
    bar: 'bg-amber-500'
  },
  emerald: {
    card: 'bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-200/80 dark:border-emerald-800/60',
    label: 'text-emerald-800 dark:text-emerald-400',
    value: 'text-emerald-950 dark:text-emerald-300',
    bar: 'bg-emerald-500'
  },
  rose: {
    card: 'bg-rose-50/50 dark:bg-rose-950/20 border-rose-200/80 dark:border-rose-800/60',
    label: 'text-rose-800 dark:text-rose-400',
    value: 'text-rose-950 dark:text-rose-300',
    bar: 'bg-rose-500'
  },
  purple: {
    card: 'bg-purple-50/50 dark:bg-purple-950/20 border-purple-200/80 dark:border-purple-800/60',
    label: 'text-purple-800 dark:text-purple-400',
    value: 'text-purple-950 dark:text-purple-300',
    bar: 'bg-purple-500'
  },
  sky: {
    card: 'bg-sky-50/50 dark:bg-sky-950/20 border-sky-200/80 dark:border-sky-800/60',
    label: 'text-sky-800 dark:text-sky-400',
    value: 'text-sky-950 dark:text-sky-300',
    bar: 'bg-sky-500'
  },
  slate: {
    card: 'bg-white dark:bg-[#0c0c0f] border-slate-200/90 dark:border-zinc-800',
    label: 'text-slate-500 dark:text-zinc-400',
    value: 'text-slate-900 dark:text-white',
    bar: 'bg-slate-400 dark:bg-zinc-500'
  }
};

export function KpiCard({ label, value, valueNode, sub, pct, tone = 'slate', active = false, onClick, icon: Icon }) {
  const theme = TONES[tone] || TONES.slate;
  const Comp = onClick ? 'button' : 'div';
  return (
    <Comp
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`text-left min-h-[72px] rounded-xl border p-2.5 shadow-xs flex flex-col justify-between transition-all duration-200 ${theme.card} ${
        active ? 'ring-2 ring-amber-400/80' : ''
      } ${
        onClick
          ? 'cursor-pointer hover:-translate-y-0.5 hover:shadow-md active:scale-[0.98]'
          : ''
      }`}
    >
      <div className="flex items-center justify-between gap-1">
        <span className={`text-[8.5px] sm:text-[9px] font-black uppercase tracking-wide truncate ${theme.label}`}>
          {label}
        </span>
        {Icon ? (
          <Icon className={`w-3.5 h-3.5 shrink-0 opacity-70 ${theme.label}`} />
        ) : onClick ? (
          <ArrowUpRight className={`w-3 h-3 shrink-0 opacity-50 ${theme.label}`} />
        ) : null}
      </div>
      <div className="flex items-baseline justify-between gap-1 mt-0.5">
        <span className={`text-lg sm:text-xl font-black leading-none tabular-nums ${theme.value}`}>
          {valueNode || value}
        </span>
        {sub ? (
          <span className="text-[9px] font-semibold text-slate-500 dark:text-zinc-400 truncate text-right max-w-[60%]">
            {sub}
          </span>
        ) : null}
      </div>
      {pct != null ? (
        <div className="mt-1.5 h-1 w-full rounded-full bg-black/[0.06] dark:bg-white/10 overflow-hidden">
          <div
            className={`h-full rounded-full ${theme.bar} transition-[width] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]`}
            style={{ width: `${Math.max(0, Math.min(100, Number(pct) || 0))}%` }}
          />
        </div>
      ) : (
        <div className="mt-1.5 h-1" />
      )}
    </Comp>
  );
}

/* --------------------------------------------------------------- Tools --- */
export function FilterChip({ label, onClear, tone = 'amber' }) {
  const tones = {
    amber: 'bg-amber-500/15 border-amber-400/50 text-amber-800 dark:text-amber-300',
    sky: 'bg-sky-500/15 border-sky-400/50 text-sky-800 dark:text-sky-300',
    purple: 'bg-purple-500/15 border-purple-400/50 text-purple-800 dark:text-purple-300'
  };
  return (
    <button
      type="button"
      onClick={onClear}
      className={`inline-flex items-center gap-1 h-5 pl-2 pr-1 rounded-full border text-[9px] font-bold transition active:scale-95 ${tones[tone] || tones.amber}`}
      title="Quitar filtro"
    >
      <span className="truncate max-w-[170px]">{label}</span>
      <span className="w-3.5 h-3.5 rounded-full inline-flex items-center justify-center text-[10px] leading-none bg-black/10 dark:bg-white/10">
        ×
      </span>
    </button>
  );
}
