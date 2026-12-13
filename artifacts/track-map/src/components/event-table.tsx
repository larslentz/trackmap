import { ArrowDown, ArrowUp, Pencil, Play, Repeat, Square, Trash2 } from 'lucide-react';
import { CATEGORIES, CATEGORY_COLORS, type TrackEvent, type ViewPrefs, fmt, hexA, pct, sortEvents } from '@/lib/track';

interface Props {
  events: TrackEvent[];
  duration: number;
  prefs: ViewPrefs;
  setPrefs: (p: Partial<ViewPrefs>) => void;
  playingId: string | null;
  loopId: string | null;
  editingId: string | null;
  canPlay: boolean;
  onPlay: (ev: TrackEvent) => void;
  onToggleLoop: (ev: TrackEvent) => void;
  onEdit: (ev: TrackEvent) => void;
  onDelete: (ev: TrackEvent) => void;
}

export function CategoryBadge({ c }: { c: TrackEvent['category'] }) {
  const col = CATEGORY_COLORS[c];
  return (
    <span
      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-[3px] border px-1.5 py-0.5 text-[11px] font-semibold"
      style={{ color: col, borderColor: hexA(col, 0.4), background: hexA(col, 0.1) }}
    >
      <span className="h-1.5 w-1.5 rounded-[1px]" style={{ background: col }} />
      {c}
    </span>
  );
}

export function EventTable(p: Props) {
  const { events, duration, prefs } = p;
  const counts = new Map<string, number>();
  events.forEach((e) => counts.set(e.category, (counts.get(e.category) ?? 0) + 1));
  const rows = sortEvents(
    prefs.filter === 'All' ? events : events.filter((e) => e.category === prefs.filter),
    prefs.sortKey,
    prefs.sortDir,
  );

  const SortHead = ({ k, children, className = '' }: { k: ViewPrefs['sortKey']; children: string; className?: string }) => {
    const on = prefs.sortKey === k;
    return (
      <th className={`px-3 py-2 ${className}`}>
        <button
          className={`inline-flex items-center gap-1 tm-label hover:text-foreground ${on ? '!text-primary' : ''}`}
          onClick={() => p.setPrefs(on ? { sortDir: prefs.sortDir === 'asc' ? 'desc' : 'asc' } : { sortKey: k, sortDir: 'asc' })}
          data-testid={`button-sort-${k}`}
        >
          {children}
          {on && (prefs.sortDir === 'asc' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
        </button>
      </th>
    );
  };

  return (
    <div>
      <div className="flex flex-wrap gap-1.5 border-b border-border px-4 py-3">
        {(['All', ...CATEGORIES] as const).map((c) => {
          const n = c === 'All' ? events.length : counts.get(c) ?? 0;
          const on = prefs.filter === c;
          const col = c === 'All' ? '#E9E2CF' : CATEGORY_COLORS[c];
          return (
            <button
              key={c}
              onClick={() => p.setPrefs({ filter: c })}
              disabled={n === 0 && c !== 'All'}
              className="flex items-center gap-1.5 rounded-[4px] border px-2 py-1 text-[11.5px] font-semibold transition-colors disabled:opacity-30"
              style={{
                borderColor: on ? col : 'hsl(var(--border))',
                background: on ? hexA(col, 0.14) : 'transparent',
                color: on ? col : 'hsl(var(--muted-foreground))',
              }}
              data-testid={`filter-${c}`}
            >
              {c !== 'All' && <span className="h-1.5 w-1.5 rounded-[1px]" style={{ background: col }} />}
              {c}
              <span className="tm-mono text-[10px] opacity-70">{n}</span>
            </button>
          );
        })}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[860px] text-[13px]">
          <thead>
            <tr className="border-b border-border text-left">
              <th className="px-3 py-2 pl-4 tm-label">Event</th>
              <SortHead k="category">Category</SortHead>
              <SortHead k="start">Start</SortHead>
              <th className="px-3 py-2 tm-label">End</th>
              <SortHead k="duration">Duration</SortHead>
              <th className="px-3 py-2 tm-label">Notes</th>
              <th className="px-3 py-2 pr-4 text-right tm-label">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-12 text-center text-sm text-muted-foreground" data-testid="table-empty">
                  {events.length ? 'No events in this category.' : 'Nothing logged yet. Press I to mark an in-point while listening.'}
                </td>
              </tr>
            )}
            {rows.map((ev) => {
              const playing = p.playingId === ev.id;
              const looping = p.loopId === ev.id;
              const point = ev.endTime === ev.startTime;
              return (
                <tr
                  key={ev.id}
                  className={`group border-b border-border/50 transition-colors hover:bg-white/[0.025] ${playing || p.editingId === ev.id ? 'bg-primary/[0.07]' : ''}`}
                  data-testid={`row-event-${ev.id}`}
                >
                  <td className="relative px-3 py-2 pl-4 font-semibold">
                    {playing && <span className="absolute inset-y-1 left-0 w-[3px] rounded-r bg-primary tm-pulse" />}
                    {ev.name}
                  </td>
                  <td className="px-3 py-2"><CategoryBadge c={ev.category} /></td>
                  <td className="tm-mono px-3 py-2">{fmt(ev.startTime)}</td>
                  <td className="tm-mono px-3 py-2 text-muted-foreground">{point ? '—' : fmt(ev.endTime)}</td>
                  <td className="tm-mono px-3 py-2">
                    {point ? (
                      <span className="text-muted-foreground">marker</span>
                    ) : (
                      <>
                        {fmt(ev.endTime - ev.startTime)}
                        <span className="ml-2 text-[11px] text-muted-foreground">{pct(ev, duration).toFixed(1)}%</span>
                      </>
                    )}
                  </td>
                  <td className="max-w-[260px] truncate px-3 py-2 text-muted-foreground" title={ev.notes}>{ev.notes}</td>
                  <td className="px-3 py-2 pr-4">
                    <div className="flex justify-end gap-1">
                      <button className={`tm-btn tm-icon !h-7 !w-7 ${playing ? '!border-primary !text-primary' : ''}`} disabled={!p.canPlay} onClick={() => p.onPlay(ev)} title="Play block" data-testid={`button-play-${ev.id}`}>
                        {playing ? <Square className="h-3 w-3 fill-current" /> : <Play className="h-3.5 w-3.5 fill-current" />}
                      </button>
                      <button className={`tm-btn tm-icon !h-7 !w-7 ${looping ? '!border-primary !bg-primary/15 !text-primary' : ''}`} disabled={!p.canPlay || point} onClick={() => p.onToggleLoop(ev)} title="Loop block" data-testid={`button-loop-${ev.id}`}>
                        <Repeat className="h-3.5 w-3.5" />
                      </button>
                      <button className="tm-btn tm-icon !h-7 !w-7" onClick={() => p.onEdit(ev)} title="Edit" data-testid={`button-edit-${ev.id}`}>
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button className="tm-btn tm-icon !h-7 !w-7 hover:!border-destructive hover:!text-destructive" onClick={() => p.onDelete(ev)} title="Delete" data-testid={`button-delete-${ev.id}`}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
