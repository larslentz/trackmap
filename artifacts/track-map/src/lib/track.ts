export const CATEGORIES = [
  'Structure',
  'Drums',
  'Bass',
  'Piano',
  'Synth/Pad',
  'Field Recording',
  'FX',
  'Other',
] as const;
export type EventCategory = (typeof CATEGORIES)[number];

export const CATEGORY_COLORS: Record<EventCategory, string> = {
  Structure: '#E9E2CF',
  Drums: '#FF5B4F',
  Bass: '#3EA6FF',
  Piano: '#F6B83C',
  'Synth/Pad': '#B47CFF',
  'Field Recording': '#45D69A',
  FX: '#FF6BB8',
  Other: '#8EA2B7',
};

export function hexA(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

export interface TrackEvent {
  id: string;
  name: string;
  category: EventCategory;
  startTime: number;
  endTime: number;
  notes: string;
}

export interface TrackProject {
  version: 1;
  trackTitle: string;
  audioFileName: string | null;
  duration: number;
  updatedAt: string;
  events: TrackEvent[];
}

export interface ViewPrefs {
  zoom: number;
  groupByName: boolean;
  sortKey: 'start' | 'category' | 'duration';
  sortDir: 'asc' | 'desc';
  filter: EventCategory | 'All';
  speed: number;
}

export const DEFAULT_PREFS: ViewPrefs = {
  zoom: 0,
  groupByName: false,
  sortKey: 'start',
  sortDir: 'asc',
  filter: 'All',
  speed: 1,
};

export const emptyProject = (): TrackProject => ({
  version: 1,
  trackTitle: '',
  audioFileName: null,
  duration: 0,
  updatedAt: new Date().toISOString(),
  events: [],
});

export const uid = () => 'ev-' + Math.random().toString(36).slice(2, 10);

export function fmt(sec: number) {
  if (!isFinite(sec) || sec < 0) sec = 0;
  const tenths = Math.round(sec * 10);
  const m = Math.floor(tenths / 600);
  const s = (tenths % 600) / 10;
  return `${String(m).padStart(2, '0')}:${s.toFixed(1).padStart(4, '0')}`;
}

export function parseTime(str: string): number | null {
  const t = str.trim();
  if (!t) return null;
  if (/^\d+(\.\d+)?$/.test(t)) return parseFloat(t);
  const m = t.match(/^(\d+):(\d{1,2}(?:\.\d+)?)$/);
  if (!m) return null;
  const s = parseFloat(m[2]);
  if (s >= 60) return null;
  return parseInt(m[1], 10) * 60 + s;
}

export const pct = (ev: TrackEvent, dur: number) =>
  dur > 0 ? ((ev.endTime - ev.startTime) / dur) * 100 : 0;

function isCategory(c: unknown): c is EventCategory {
  return typeof c === 'string' && (CATEGORIES as readonly string[]).includes(c);
}

export function sanitizeProject(raw: unknown): TrackProject | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r.events)) return null;
  const events: TrackEvent[] = [];
  for (const e of r.events as Record<string, unknown>[]) {
    if (!e || typeof e !== 'object') continue;
    const a = Number(e.startTime);
    const b = Number(e.endTime ?? e.startTime);
    if (!isFinite(a)) continue;
    const s = Math.max(0, Math.min(a, isFinite(b) ? b : a));
    events.push({
      id: typeof e.id === 'string' ? e.id : uid(),
      name: String(e.name ?? 'Untitled'),
      category: isCategory(e.category) ? e.category : 'Other',
      startTime: s,
      endTime: Math.max(a, isFinite(b) ? b : a),
      notes: String(e.notes ?? ''),
    });
  }
  return {
    version: 1,
    trackTitle: String(r.trackTitle ?? ''),
    audioFileName: typeof r.audioFileName === 'string' ? r.audioFileName : null,
    duration: Math.max(0, Number(r.duration) || 0),
    updatedAt: String(r.updatedAt ?? new Date().toISOString()),
    events,
  };
}

const KEY = 'track-map:project:v1';
const PKEY = 'track-map:prefs:v1';

export function loadStored(): { project: TrackProject; prefs: ViewPrefs } {
  let project = emptyProject();
  let prefs = DEFAULT_PREFS;
  try {
    const p = sanitizeProject(JSON.parse(localStorage.getItem(KEY) || 'null'));
    if (p) project = p;
    const v = JSON.parse(localStorage.getItem(PKEY) || 'null');
    if (v && typeof v === 'object') prefs = { ...DEFAULT_PREFS, ...v };
  } catch {
    /* ignore */
  }
  return { project, prefs };
}

export function saveStored(project: TrackProject, prefs: ViewPrefs) {
  try {
    localStorage.setItem(KEY, JSON.stringify(project));
    localStorage.setItem(PKEY, JSON.stringify(prefs));
  } catch {
    /* quota */
  }
}

export function download(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const slug = (s: string) =>
  (s || 'track-map').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'track-map';

const csvCell = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

export function toCSV(events: TrackEvent[], dur: number) {
  const rows = [['Event', 'Category', 'Start', 'End', 'Duration', 'Percent of Track', 'Notes']];
  for (const e of events)
    rows.push([
      e.name,
      e.category,
      fmt(e.startTime),
      fmt(e.endTime),
      fmt(e.endTime - e.startTime),
      pct(e, dur).toFixed(1) + '%',
      e.notes,
    ]);
  return rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

export function sortEvents(events: TrackEvent[], key: ViewPrefs['sortKey'], dir: ViewPrefs['sortDir']) {
  const m = dir === 'asc' ? 1 : -1;
  return [...events].sort((a, b) => {
    let d = 0;
    if (key === 'category') d = CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category);
    else if (key === 'duration') d = a.endTime - a.startTime - (b.endTime - b.startTime);
    if (d === 0) d = a.startTime - b.startTime;
    return d * m || a.name.localeCompare(b.name);
  });
}

export interface Lane {
  key: string;
  label: string;
  category: EventCategory;
  events: TrackEvent[];
}

export function buildLanes(events: TrackEvent[], group: boolean): Lane[] {
  const sorted = sortEvents(events, 'start', 'asc');
  if (!group)
    return sorted.map((e) => ({ key: e.id, label: e.name, category: e.category, events: [e] }));
  const map = new Map<string, Lane>();
  for (const e of sorted) {
    const k = e.name.trim().toLowerCase();
    const l = map.get(k);
    if (l) l.events.push(e);
    else map.set(k, { key: k, label: e.name, category: e.category, events: [e] });
  }
  return [...map.values()];
}

export function niceStep(dur: number, target = 10) {
  const steps = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600];
  return steps.find((s) => dur / s <= target) ?? 900;
}
