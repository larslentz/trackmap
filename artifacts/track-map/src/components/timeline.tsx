import { useMemo, useRef, useState } from 'react';
import { CATEGORY_COLORS, type TrackEvent, buildLanes, fmt, hexA, niceStep, pct } from '@/lib/track';

interface Props {
  events: TrackEvent[];
  duration: number;
  currentTime: number;
  grouped: boolean;
  activeId: string | null;
  onSeek: (t: number) => void;
  onSelect: (ev: TrackEvent) => void;
}

const ROW = 28;

export function Timeline({ events, duration, currentTime, grouped, activeId, onSeek, onSelect }: Props) {
  const lanes = useMemo(() => buildLanes(events, grouped), [events, grouped]);
  const areaRef = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<{ ev: TrackEvent; x: number; y: number } | null>(null);
  const step = niceStep(duration, 10);
  const ticks: number[] = [];
  if (duration > 0) for (let t = 0; t <= duration + 0.001; t += step) ticks.push(t);
  const P = (t: number) => (duration > 0 ? (t / duration) * 100 : 0);

  const seekFromEvent = (e: React.MouseEvent) => {
    const r = areaRef.current?.getBoundingClientRect();
    if (!r || duration <= 0) return;
    onSeek(Math.max(0, Math.min(duration, ((e.clientX - r.left) / r.width) * duration)));
  };

  if (!events.length || duration <= 0)
    return (
      <div className="flex h-40 flex-col items-center justify-center gap-2 text-center" data-testid="timeline-empty">
        <div className="flex gap-1 opacity-60">
          {[38, 64, 22, 50].map((w, i) => (
            <div key={i} className="h-1.5 rounded-sm bg-muted-foreground/30" style={{ width: w }} />
          ))}
        </div>
        <p className="text-sm text-muted-foreground">Logged events will chart here as lanes against time.</p>
      </div>
    );

  return (
    <div className="relative select-none" data-testid="timeline-chart">
      <div className="flex">
        <div className="w-40 shrink-0 sm:w-48" />
        <div className="relative h-6 flex-1">
          {ticks.map((t) => (
            <span
              key={t}
              className="tm-mono absolute top-1 -translate-x-1/2 text-[10px] text-muted-foreground"
              style={{ left: `${P(t)}%` }}
            >
              {fmt(t).replace(/\.0$/, '')}
            </span>
          ))}
        </div>
      </div>
      <div className="flex">
        <div className="w-40 shrink-0 sm:w-48">
          {lanes.map((l) => (
            <div
              key={l.key}
              className="flex items-center gap-2 border-b border-border/40 pr-3 text-[12.5px] font-semibold"
              style={{ height: ROW }}
            >
              <span className="h-3.5 w-[3px] shrink-0 rounded-sm" style={{ background: CATEGORY_COLORS[l.category] }} />
              <span className="truncate">{l.label}</span>
              {l.events.length > 1 && (
                <span className="tm-mono ml-auto text-[10px] text-muted-foreground">x{l.events.length}</span>
              )}
            </div>
          ))}
        </div>
        <div
          ref={areaRef}
          className="relative flex-1 cursor-crosshair overflow-hidden"
          onClick={seekFromEvent}
          data-testid="timeline-area"
        >
          {ticks.map((t) => (
            <div key={t} className="absolute inset-y-0 w-px bg-border/50" style={{ left: `${P(t)}%` }} />
          ))}
          {lanes.map((l, i) => (
            <div
              key={l.key}
              className={`relative border-b border-border/40 ${i % 2 ? '' : 'bg-white/[0.015]'}`}
              style={{ height: ROW }}
            >
              {l.events.map((ev) => {
                const col = CATEGORY_COLORS[ev.category];
                const point = ev.endTime - ev.startTime <= 0;
                const active = activeId === ev.id;
                const common = {
                  onClick: (e: React.MouseEvent) => {
                    e.stopPropagation();
                    onSeek(ev.startTime);
                    onSelect(ev);
                  },
                  onMouseMove: (e: React.MouseEvent) => setTip({ ev, x: e.clientX, y: e.clientY }),
                  onMouseLeave: () => setTip(null),
                  'data-testid': `bar-event-${ev.id}`,
                };
                if (point)
                  return (
                    <button
                      key={ev.id}
                      {...common}
                      className="absolute top-1/2 z-10 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rotate-45 border border-background transition-transform hover:scale-125"
                      style={{ left: `${P(ev.startTime)}%`, background: col }}
                    />
                  );
                return (
                  <button
                    key={ev.id}
                    {...common}
                    className="absolute top-[5px] bottom-[5px] overflow-hidden rounded-[3px] border text-left transition-[filter] hover:brightness-125"
                    style={{
                      left: `${P(ev.startTime)}%`,
                      width: `max(3px, ${P(ev.endTime - ev.startTime)}%)`,
                      background: hexA(col, active ? 0.5 : 0.26),
                      borderColor: hexA(col, 0.85),
                      boxShadow: `inset 3px 0 0 ${col}`,
                    }}
                  >
                    <span className="block truncate pl-2 pr-1 text-[10.5px] font-semibold leading-[16px] text-foreground/95">
                      {ev.name}
                    </span>
                  </button>
                );
              })}
            </div>
          ))}
          <div
            className="pointer-events-none absolute inset-y-0 z-20 w-px bg-primary"
            style={{ left: `${P(currentTime)}%` }}
            data-testid="timeline-playhead"
          >
            <div className="absolute -left-[4px] -top-0.5 h-2 w-[9px] rounded-b-sm bg-primary" />
          </div>
        </div>
      </div>
      {tip && (
        <div
          className="pointer-events-none fixed z-50 w-64 rounded-md border border-popover-border bg-popover p-3 text-xs shadow-2xl"
          style={{ left: Math.min(tip.x + 14, window.innerWidth - 270), top: tip.y + 14 }}
        >
          <div className="mb-1 flex items-center gap-2">
            <span className="h-2 w-2 rounded-sm" style={{ background: CATEGORY_COLORS[tip.ev.category] }} />
            <span className="font-bold text-[13px]">{tip.ev.name}</span>
          </div>
          <div className="mb-2 text-[11px] text-muted-foreground">{tip.ev.category}</div>
          <div className="tm-mono grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px]">
            <span className="text-muted-foreground">Start</span>
            <span>{fmt(tip.ev.startTime)}</span>
            <span className="text-muted-foreground">End</span>
            <span>{fmt(tip.ev.endTime)}</span>
            <span className="text-muted-foreground">Duration</span>
            <span>{fmt(tip.ev.endTime - tip.ev.startTime)}</span>
            <span className="text-muted-foreground">Of track</span>
            <span>{pct(tip.ev, duration).toFixed(1)}%</span>
          </div>
          {tip.ev.notes && <p className="mt-2 border-t border-border pt-2 text-[11.5px] text-foreground/80">{tip.ev.notes}</p>}
        </div>
      )}
    </div>
  );
}
