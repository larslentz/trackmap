import { useEffect, useRef, useState } from 'react';
import { Check, Trash2, X } from 'lucide-react';
import { CATEGORIES, CATEGORY_COLORS, type EventCategory, fmt, hexA, parseTime } from '@/lib/track';

export interface Draft {
  id?: string;
  name: string;
  category: EventCategory;
  start: number;
  end: number;
  notes: string;
  point: boolean;
}

function TimeInput({ value, onChange, testId, disabled }: { value: number; onChange: (v: number) => void; testId: string; disabled?: boolean }) {
  const [text, setText] = useState(fmt(value));
  const [bad, setBad] = useState(false);
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(fmt(value));
  }, [value]);
  return (
    <input
      className="tm-input tm-mono text-center"
      style={bad ? { borderColor: 'hsl(var(--destructive))' } : undefined}
      value={text}
      disabled={disabled}
      data-testid={testId}
      onFocus={() => (focused.current = true)}
      onChange={(e) => {
        setText(e.target.value);
        const v = parseTime(e.target.value);
        setBad(v === null);
        if (v !== null) onChange(v);
      }}
      onBlur={() => {
        focused.current = false;
        setBad(false);
        setText(fmt(value));
      }}
    />
  );
}

interface Props {
  draft: Draft;
  duration: number;
  names: string[];
  onChange: (d: Draft) => void;
  onSave: () => void;
  onCancel: () => void;
  onDelete?: () => void;
}

export function EventForm({ draft, duration, names, onChange, onSave, onCancel, onDelete }: Props) {
  const nameRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    nameRef.current?.focus();
  }, [draft.id]);
  const set = (p: Partial<Draft>) => onChange({ ...draft, ...p });
  const s = Math.min(draft.start, draft.point ? draft.start : draft.end);
  const e = draft.point ? s : Math.max(draft.start, draft.end);
  const dur = e - s;
  const p = duration > 0 ? (dur / duration) * 100 : 0;

  return (
    <form
      className="tm-rise space-y-4"
      onSubmit={(ev) => {
        ev.preventDefault();
        onSave();
      }}
      onKeyDown={(ev) => {
        if (ev.key === 'Escape') onCancel();
      }}
      data-testid="form-event"
    >
      <div className="flex items-center justify-between">
        <span className="tm-label">{draft.id ? 'Edit event' : 'New event'}</span>
        <button type="button" onClick={onCancel} className="text-muted-foreground hover:text-foreground" data-testid="button-cancel-event">
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="space-y-1.5">
        <label className="text-[11px] font-semibold text-muted-foreground">Event / Instrument</label>
        <input
          ref={nameRef}
          className="tm-input"
          list="tm-names"
          placeholder="e.g. Rhodes, Chorus 2, Vinyl crackle"
          value={draft.name}
          onChange={(ev) => set({ name: ev.target.value })}
          data-testid="input-event-name"
        />
        <datalist id="tm-names">
          {names.map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>
      </div>
      <div className="space-y-1.5">
        <label className="text-[11px] font-semibold text-muted-foreground">Category</label>
        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((c) => {
            const on = draft.category === c;
            const col = CATEGORY_COLORS[c];
            return (
              <button
                type="button"
                key={c}
                onClick={() => set({ category: c })}
                className="flex items-center gap-1.5 rounded-[4px] border px-2 py-1 text-[11.5px] font-semibold transition-colors"
                style={{
                  borderColor: on ? col : 'hsl(var(--input))',
                  background: on ? hexA(col, 0.18) : 'transparent',
                  color: on ? col : 'hsl(var(--muted-foreground))',
                }}
                data-testid={`button-category-${c}`}
              >
                <span className="h-2 w-2 rounded-[2px]" style={{ background: col }} />
                {c}
              </button>
            );
          })}
        </div>
      </div>
      <div className="flex items-center justify-between rounded-md border border-border bg-background/60 px-3 py-2">
        <div>
          <div className="text-[12.5px] font-semibold">Point marker</div>
          <div className="text-[11px] text-muted-foreground">Single moment, zero duration</div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={draft.point}
          onClick={() => set({ point: !draft.point, end: !draft.point ? draft.start : Math.max(draft.end, draft.start) })}
          className={`relative h-5 w-9 rounded-full transition-colors ${draft.point ? 'bg-primary' : 'bg-input'}`}
          data-testid="switch-point-marker"
        >
          <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-foreground transition-transform ${draft.point ? 'translate-x-[18px]' : 'translate-x-0.5'}`} />
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1.5">
          <label className="text-[11px] font-semibold text-muted-foreground">Start</label>
          <TimeInput value={draft.start} onChange={(v) => set({ start: v, end: draft.point ? v : draft.end })} testId="input-start-time" />
        </div>
        <div className="space-y-1.5">
          <label className="text-[11px] font-semibold text-muted-foreground">End</label>
          <TimeInput value={draft.point ? draft.start : draft.end} onChange={(v) => set({ end: v })} testId="input-end-time" disabled={draft.point} />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 rounded-md border border-dashed border-border px-3 py-2">
        <div>
          <div className="tm-label !text-[9px]">Duration</div>
          <div className="tm-mono text-sm" data-testid="text-draft-duration">{fmt(dur)}</div>
        </div>
        <div>
          <div className="tm-label !text-[9px]">Of track</div>
          <div className="tm-mono text-sm" data-testid="text-draft-percent">{p.toFixed(1)}%</div>
        </div>
      </div>
      <div className="space-y-1.5">
        <label className="text-[11px] font-semibold text-muted-foreground">Notes</label>
        <textarea
          className="tm-input min-h-[72px] resize-y py-2"
          placeholder="Voicing, processing, panning, feel..."
          value={draft.notes}
          onChange={(ev) => set({ notes: ev.target.value })}
          data-testid="input-event-notes"
        />
      </div>
      <div className="flex gap-2">
        <button type="submit" className="tm-btn tm-btn-primary flex-1 justify-center" disabled={!draft.name.trim()} data-testid="button-save-event">
          <Check className="h-4 w-4" /> {draft.id ? 'Update event' : 'Save event'}
        </button>
        {onDelete && (
          <button type="button" className="tm-btn tm-icon hover:!border-destructive hover:!text-destructive" onClick={onDelete} data-testid="button-delete-draft">
            <Trash2 className="h-4 w-4" />
          </button>
        )}
      </div>
    </form>
  );
}
