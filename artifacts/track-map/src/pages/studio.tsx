import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import WaveSurfer from 'wavesurfer.js';
import RegionsPlugin from 'wavesurfer.js/dist/plugins/regions.esm.js';
import {
  AudioLines,
  BarChart3,
  CornerDownRight,
  Diamond,
  Download,
  FileJson,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  Pause,
  Play,
  Rows3,
  Sparkles,
  SkipBack,
  SkipForward,
  Table2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Slider } from '@/components/ui/slider';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useToast } from '@/hooks/use-toast';
import { EventForm, type Draft } from '@/components/event-form';
import { EventTable } from '@/components/event-table';
import { Timeline } from '@/components/timeline';
import {
  CATEGORY_COLORS,
  DEFAULT_PREFS,
  type TrackEvent,
  type TrackProject,
  type ViewPrefs,
  buildLanes,
  download,
  emptyProject,
  fmt,
  hexA,
  loadStored,
  sanitizeProject,
  saveStored,
  slug,
  toCSV,
  uid,
} from '@/lib/track';
import { synthDemo } from '@/lib/demo';
import { renderChartPNG } from '@/lib/export-png';

type Regions = ReturnType<typeof RegionsPlugin.create>;
const AUDIO_RE = /\.(wav|mp3|flac|ogg|m4a|aac|webm)$/i;
const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5];

export default function Studio() {
  const { toast } = useToast();
  const initial = useMemo(loadStored, []);
  const [project, setProject] = useState<TrackProject>(initial.project);
  const [prefs, setPrefsState] = useState<ViewPrefs>(initial.prefs);
  const setPrefs = useCallback((p: Partial<ViewPrefs>) => setPrefsState((o) => ({ ...o, ...p })), []);

  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [loadedName, setLoadedName] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [cur, setCur] = useState(0);
  const [pendingIn, setPendingIn] = useState<number | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [loopId, setLoopId] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState<TrackEvent | null>(null);
  const [confirmRestart, setConfirmRestart] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);

  const waveRef = useRef<HTMLDivElement>(null);
  const wsRef = useRef<WaveSurfer | null>(null);
  const regionsRef = useRef<Regions | null>(null);
  const blockRef = useRef<{ id: string; start: number; end: number; loop: boolean } | null>(null);
  const audioInput = useRef<HTMLInputElement>(null);
  const jsonInput = useRef<HTMLInputElement>(null);
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;

  const duration = project.duration;
  const events = project.events;

  // persistence
  useEffect(() => saveStored(project, prefs), [project, prefs]);

  const updateProject = useCallback((fn: (p: TrackProject) => TrackProject) => {
    setProject((p) => ({ ...fn(p), updatedAt: new Date().toISOString() }));
  }, []);

  const openDraft = useCallback((d: Partial<Draft>) => {
    setDraft({ name: '', category: 'Other', start: 0, end: 0, notes: '', point: false, ...d });
  }, []);

  // WaveSurfer lifecycle
  useEffect(() => {
    if (!audioUrl || !waveRef.current) return;
    const regions = RegionsPlugin.create();
    const ws = WaveSurfer.create({
      container: waveRef.current,
      url: audioUrl,
      height: 140,
      waveColor: '#3A4655',
      progressColor: '#FF7A26',
      cursorColor: '#FFE2CC',
      cursorWidth: 2,
      barWidth: 2,
      barGap: 1,
      barRadius: 1,
      normalize: true,
      minPxPerSec: prefsRef.current.zoom,
      plugins: [regions],
    });
    wsRef.current = ws;
    regionsRef.current = regions;
    setReady(false);
    setCur(0);

    ws.on('ready', (d) => {
      setReady(true);
      ws.setPlaybackRate(prefsRef.current.speed, true);
      setProject((p) => ({ ...p, duration: d }));
    });
    ws.on('timeupdate', (t) => {
      setCur(t);
      const b = blockRef.current;
      if (b && b.end > b.start && t >= b.end - 0.015) {
        if (b.loop) ws.setTime(b.start);
        else {
          ws.pause();
          ws.setTime(b.end);
          blockRef.current = null;
          setPlayingId(null);
        }
      }
    });
    ws.on('play', () => setPlaying(true));
    ws.on('pause', () => setPlaying(false));
    ws.on('finish', () => {
      blockRef.current = null;
      setPlayingId(null);
    });
    ws.on('interaction', () => {
      blockRef.current = null;
      setPlayingId(null);
    });
    ws.on('error', () =>
      toast({ title: 'Could not decode audio', description: 'Try a WAV, MP3, FLAC, OGG or M4A file.', variant: 'destructive' }),
    );

    regions.enableDragSelection({ color: 'rgba(255,122,38,0.16)' });
    regions.on('region-created', (r) => {
      if (r.id.startsWith('ev-') || r.id === 'pending-in') return;
      const s = r.start;
      const e = r.end;
      r.remove();
      if (e - s < 0.05) return;
      setDraft({ name: '', category: 'Other', start: s, end: e, notes: '', point: false });
    });
    regions.on('region-update', (r) => {
      if (!r.id.startsWith('ev-')) return;
      const s = Math.max(0, r.start);
      const e = Math.max(s, r.end);
      setProject((p) => ({
        ...p,
        updatedAt: new Date().toISOString(),
        events: p.events.map((ev) =>
          ev.id === r.id ? { ...ev, startTime: s, endTime: ev.endTime === ev.startTime ? s : e } : ev,
        ),
      }));
    });
    regions.on('region-clicked', (r, e) => {
      if (!r.id.startsWith('ev-')) return;
      e.stopPropagation();
      blockRef.current = null;
      setPlayingId(null);
      ws.setTime(r.start);
    });

    return () => {
      ws.destroy();
      wsRef.current = null;
      regionsRef.current = null;
      setReady(false);
      setPlaying(false);
    };
  }, [audioUrl, toast]);

  // sync event regions
  useEffect(() => {
    const regions = regionsRef.current;
    if (!regions || !ready) return;
    const existing = new Map(regions.getRegions().map((r) => [r.id, r]));
    const live = new Set<string>();
    for (const ev of events) {
      live.add(ev.id);
      const color = hexA(CATEGORY_COLORS[ev.category], ev.endTime > ev.startTime ? 0.2 : 0.95);
      const point = ev.endTime <= ev.startTime;
      const r = existing.get(ev.id);
      const isPointRegion = r ? r.end === r.start : false;
      if (r && isPointRegion === point) {
        const changed =
          Math.abs(r.start - ev.startTime) > 1e-4 ||
          (!point && Math.abs(r.end - ev.endTime) > 1e-4) ||
          (r.color as string) !== color;
        if (changed)
          r.setOptions(point ? { start: ev.startTime, color } : { start: ev.startTime, end: ev.endTime, color });
        if ((r.content?.textContent ?? '') !== ev.name) r.setContent(ev.name);
      } else {
        r?.remove();
        regions.addRegion({
          id: ev.id,
          start: ev.startTime,
          ...(point ? {} : { end: ev.endTime }),
          color,
          content: ev.name,
          drag: true,
          resize: !point,
        });
      }
    }
    for (const [id, r] of existing) if (id.startsWith('ev-') && !live.has(id)) r.remove();
  }, [events, ready]);

  // pending in-point region
  useEffect(() => {
    const regions = regionsRef.current;
    if (!regions || !ready) return;
    regions.getRegions().find((r) => r.id === 'pending-in')?.remove();
    if (pendingIn !== null)
      regions.addRegion({ id: 'pending-in', start: pendingIn, color: '#FF7A26', content: 'IN', drag: false, resize: false });
  }, [pendingIn, ready]);

  useEffect(() => {
    if (ready) wsRef.current?.zoom(prefs.zoom);
  }, [prefs.zoom, ready]);
  useEffect(() => {
    if (ready) wsRef.current?.setPlaybackRate(prefs.speed, true);
  }, [prefs.speed, ready]);

  // transport
  const now = () => wsRef.current?.getCurrentTime() ?? cur;
  const togglePlay = () => {
    if (!ready) return;
    blockRef.current = null;
    setPlayingId(null);
    void wsRef.current?.playPause();
  };
  const skip = (d: number) => {
    if (!ready || !wsRef.current) return;
    wsRef.current.setTime(Math.max(0, Math.min(duration, now() + d)));
  };
  const seekTo = (t: number) => {
    if (!ready || !wsRef.current) return;
    blockRef.current = null;
    setPlayingId(null);
    wsRef.current.setTime(t);
    setCur(t);
  };

  const markIn = () => {
    if (!ready) return;
    setPendingIn(now());
  };
  const markOut = () => {
    if (!ready) return;
    const t = now();
    const a = pendingIn ?? (draft && !draft.id ? draft.start : 0);
    const s = Math.min(a, t);
    const e = Math.max(a, t);
    setPendingIn(null);
    setDraft((d) =>
      d && !d.id ? { ...d, start: s, end: e, point: false } : { name: '', category: 'Other', start: s, end: e, notes: '', point: false },
    );
  };
  const addMarker = () => {
    if (!ready) return;
    const t = now();
    setDraft((d) => (d && !d.id ? { ...d, start: t, end: t, point: true } : { name: '', category: 'Other', start: t, end: t, notes: '', point: true }));
  };

  const playBlock = (ev: TrackEvent) => {
    const ws = wsRef.current;
    if (!ws || !ready) return;
    if (playingId === ev.id && playing) {
      ws.pause();
      blockRef.current = null;
      setPlayingId(null);
      return;
    }
    ws.setTime(ev.startTime);
    blockRef.current = { id: ev.id, start: ev.startTime, end: ev.endTime, loop: loopId === ev.id };
    setPlayingId(ev.id);
    void ws.play();
  };
  const toggleLoop = (ev: TrackEvent) => {
    const next = loopId === ev.id ? null : ev.id;
    setLoopId(next);
    if (next) {
      const ws = wsRef.current;
      if (ws && ready) {
        blockRef.current = { id: ev.id, start: ev.startTime, end: ev.endTime, loop: true };
        setPlayingId(ev.id);
        const t = ws.getCurrentTime();
        if (t < ev.startTime || t > ev.endTime) ws.setTime(ev.startTime);
        void ws.play();
      }
    } else if (blockRef.current?.id === ev.id) blockRef.current.loop = false;
  };
  // keep block bounds fresh if region dragged while looping
  useEffect(() => {
    const b = blockRef.current;
    if (!b) return;
    const ev = events.find((e) => e.id === b.id);
    if (ev) {
      b.start = ev.startTime;
      b.end = ev.endTime;
    } else {
      blockRef.current = null;
      setPlayingId(null);
    }
  }, [events]);

  const saveDraft = () => {
    if (!draft || !draft.name.trim()) return;
    const s = Math.max(0, Math.min(draft.start, draft.point ? draft.start : draft.end));
    const e = draft.point ? s : Math.max(draft.start, draft.end);
    const ev: TrackEvent = {
      id: draft.id ?? uid(),
      name: draft.name.trim(),
      category: draft.category,
      startTime: s,
      endTime: duration > 0 ? Math.min(e, duration) : e,
      notes: draft.notes,
    };
    updateProject((p) => ({
      ...p,
      events: draft.id ? p.events.map((x) => (x.id === ev.id ? ev : x)) : [...p.events, ev],
    }));
    toast({ title: draft.id ? 'Event updated' : 'Event logged', description: `${ev.name} · ${fmt(ev.startTime)}` });
    setDraft(null);
  };
  const editEvent = (ev: TrackEvent) =>
    setDraft({
      id: ev.id,
      name: ev.name,
      category: ev.category,
      start: ev.startTime,
      end: ev.endTime,
      notes: ev.notes,
      point: ev.endTime === ev.startTime,
    });
  const deleteEvent = (ev: TrackEvent) => {
    updateProject((p) => ({ ...p, events: p.events.filter((x) => x.id !== ev.id) }));
    if (draft?.id === ev.id) setDraft(null);
    if (loopId === ev.id) setLoopId(null);
    setConfirmDel(null);
    toast({ title: 'Event deleted', description: ev.name });
  };

  // files
  const loadAudio = (file: File) => {
    if (!AUDIO_RE.test(file.name) && !file.type.startsWith('audio/')) {
      toast({ title: 'Unsupported file', description: 'Drop a WAV, MP3, FLAC, OGG or M4A file.', variant: 'destructive' });
      return;
    }
    const base = file.name.replace(/\.[^.]+$/, '');
    const mismatch = project.events.length > 0 && project.audioFileName && project.audioFileName !== file.name;
    const fresh = mismatch
      ? window.confirm(
          `This map was charted against "${project.audioFileName}".\n\nOK: start a new map for "${file.name}".\nCancel: keep the current events with this audio.`,
        )
      : false;
    if (audioUrl?.startsWith('blob:')) URL.revokeObjectURL(audioUrl);
    setPendingIn(null);
    setDraft(null);
    setLoopId(null);
    updateProject((p) => {
      const base0 = fresh ? emptyProject() : p;
      return { ...base0, audioFileName: file.name, trackTitle: fresh || !p.trackTitle ? base : p.trackTitle };
    });
    setLoadedName(file.name);
    setAudioUrl(URL.createObjectURL(file));
  };

  const loadJSON = async (file: File) => {
    try {
      const proj = sanitizeProject(JSON.parse(await file.text()));
      if (!proj) throw new Error('bad');
      setProject(proj);
      setDraft(null);
      setPendingIn(null);
      setLoopId(null);
      if (loadedName && proj.audioFileName !== loadedName) {
        setAudioUrl(null);
        setLoadedName(null);
      } else if (audioUrl && ready && wsRef.current) {
        const d = wsRef.current.getDuration();
        setProject((p) => ({ ...p, duration: d }));
      }
      toast({ title: 'Project loaded', description: `${proj.events.length} events · ${proj.trackTitle || 'Untitled'}` });
    } catch {
      toast({ title: 'Could not read project', description: 'That file is not a valid Track Map JSON.', variant: 'destructive' });
    }
  };

  const handleFiles = (files: FileList | null) => {
    const f = files?.[0];
    if (!f) return;
    if (/\.json$/i.test(f.name) || f.type === 'application/json') void loadJSON(f);
    else loadAudio(f);
  };
  const handleFilesRef = useRef(handleFiles);
  handleFilesRef.current = handleFiles;

  const loadDemo = async () => {
    setDemoLoading(true);
    try {
      const d = await synthDemo();
      if (audioUrl?.startsWith('blob:')) URL.revokeObjectURL(audioUrl);
      setProject({
        version: 1,
        trackTitle: 'Glasshouse Sketch (Demo)',
        audioFileName: 'glasshouse-sketch-demo.wav',
        duration: d.duration,
        updatedAt: new Date().toISOString(),
        events: d.events,
      });
      setDraft(null);
      setPendingIn(null);
      setLoopId(null);
      setLoadedName('glasshouse-sketch-demo.wav');
      setAudioUrl(d.url);
      toast({ title: 'Demo track loaded', description: '28 seconds, 18 events. Press Space to listen.' });
    } catch {
      toast({ title: 'Demo synthesis failed', description: 'Your browser blocked offline audio rendering.', variant: 'destructive' });
    } finally {
      setDemoLoading(false);
    }
  };

  const exportCSV = () =>
    download(`${slug(project.trackTitle)}.csv`, new Blob([toCSV(sortEventsForExport(events), duration)], { type: 'text/csv;charset=utf-8' }));
  const exportJSON = () =>
    download(
      `${slug(project.trackTitle)}.trackmap.json`,
      new Blob([JSON.stringify({ ...project, updatedAt: new Date().toISOString() }, null, 2)], { type: 'application/json' }),
    );
  const exportPNG = async () => {
    await document.fonts?.ready;
    const blob = await renderChartPNG({
      title: project.trackTitle,
      duration,
      lanes: buildLanes(events, prefs.groupByName),
      eventCount: events.length,
    });
    if (blob) download(`${slug(project.trackTitle)}-timeline.png`, blob);
  };

  // window drag & drop
  useEffect(() => {
    let depth = 0;
    const enter = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      depth++;
      setDragOver(true);
    };
    const leave = () => {
      depth = Math.max(0, depth - 1);
      if (!depth) setDragOver(false);
    };
    const over = (e: DragEvent) => e.preventDefault();
    const drop = (e: DragEvent) => {
      e.preventDefault();
      depth = 0;
      setDragOver(false);
      handleFilesRef.current(e.dataTransfer?.files ?? null);
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragleave', leave);
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
    };
  }, []);

  // keyboard
  const keyActions = useRef({ togglePlay, skip, markIn, markOut, addMarker });
  keyActions.current = { togglePlay, skip, markIn, markOut, addMarker };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.closest('input, textarea, select, [contenteditable="true"]') || t.isContentEditable)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const a = keyActions.current;
      if (e.code === 'Space') {
        e.preventDefault();
        a.togglePlay();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        a.skip(-5);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        a.skip(5);
      } else if (e.key === 'i' || e.key === 'I') a.markIn();
      else if (e.key === 'o' || e.key === 'O') a.markOut();
      else if (e.key === 'm' || e.key === 'M') a.addMarker();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const names = useMemo(() => [...new Set(events.map((e) => e.name))].sort(), [events]);
  const hasProject = events.length > 0 || !!project.trackTitle;
  const needsAudio = !audioUrl && hasProject;

  const restartApp = () => {
    wsRef.current?.pause();
    if (audioUrl?.startsWith('blob:')) URL.revokeObjectURL(audioUrl);
    blockRef.current = null;
    setAudioUrl(null);
    setLoadedName(null);
    setReady(false);
    setPlaying(false);
    setCur(0);
    setPendingIn(null);
    setDraft(null);
    setPlayingId(null);
    setLoopId(null);
    setConfirmDel(null);
    setConfirmRestart(false);
    setProject(emptyProject());
    setPrefsState(DEFAULT_PREFS);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    toast({ title: 'Session restarted', description: 'Ready for a new track.' });
  };

  const handleBrandClick = () => {
    if (audioUrl || hasProject || draft || pendingIn !== null) {
      setConfirmRestart(true);
    } else {
      restartApp();
    }
  };
  const stats = useMemo(() => {
    const cats = new Set(events.map((e) => e.category)).size;
    return { cats, points: events.filter((e) => e.endTime === e.startTime).length };
  }, [events]);

  return (
    <div className="min-h-[100dvh] w-full">
      <input ref={audioInput} type="file" accept=".wav,.mp3,.flac,.ogg,.m4a,audio/*" hidden onChange={(e) => { handleFiles(e.target.files); e.target.value = ''; }} data-testid="input-audio-file" />
      <input ref={jsonInput} type="file" accept=".json,application/json" hidden onChange={(e) => { handleFiles(e.target.files); e.target.value = ''; }} data-testid="input-json-file" />

      {/* header */}
      <header className="sticky top-0 z-30 border-b border-border bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-3 px-4 py-2.5 lg:px-6">
          <button
            type="button"
            onClick={handleBrandClick}
            title="Restart Track Map"
            className="flex cursor-pointer items-center gap-2.5 rounded-md px-1 -ml-1 py-0.5 text-left transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            data-testid="button-restart-app"
          >
            <div className="relative flex h-7 w-7 items-center justify-center rounded-[5px] bg-primary">
              <div className="flex items-end gap-[2px]">
                {[6, 11, 8, 13].map((h, i) => <span key={i} className="w-[2.5px] rounded-[1px] bg-primary-foreground" style={{ height: h }} />)}
              </div>
            </div>
            <span className="text-[15px] font-extrabold tracking-tight">Track Map</span>
          </button>
          <a
            href="https://sleekbio.com/larslentz"
            target="_blank"
            rel="noopener noreferrer"
            className="-ml-2 rounded-sm text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            aria-label="Lars Lentz website"
          >
            by Lars Lentz
          </a>
          <div className="mx-1 hidden h-5 w-px bg-border md:block" />
          <input
            className="min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-2 py-1 text-[15px] font-semibold outline-none transition-colors placeholder:text-muted-foreground/60 hover:border-border focus:border-primary"
            placeholder="Untitled track"
            value={project.trackTitle}
            onChange={(e) => updateProject((p) => ({ ...p, trackTitle: e.target.value }))}
            data-testid="input-track-title"
          />
          <div className="flex flex-wrap items-center gap-1.5">
            <button className="tm-btn" onClick={loadDemo} disabled={demoLoading} data-testid="button-load-demo-header">
              <Sparkles className="h-3.5 w-3.5" /> {demoLoading ? 'Synthesizing...' : 'Demo'}
            </button>
            <button className="tm-btn" onClick={() => audioInput.current?.click()} data-testid="button-open-audio">
              <Upload className="h-3.5 w-3.5" /> Audio
            </button>
            <button className="tm-btn" onClick={() => jsonInput.current?.click()} data-testid="button-load-json">
              <FolderOpen className="h-3.5 w-3.5" /> Open
            </button>
            <button className="tm-btn" onClick={exportJSON} disabled={!hasProject} data-testid="button-save-json">
              <FileJson className="h-3.5 w-3.5" /> Save
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1600px] space-y-4 px-4 py-4 lg:px-6">
        {/* empty / needs-audio */}
        {!audioUrl && (
          <section
            className="tm-panel tm-rise relative overflow-hidden"
            onClick={() => audioInput.current?.click()}
            role="button"
            data-testid="dropzone-audio"
          >
            <div className="pointer-events-none absolute inset-0 opacity-[0.5]" style={{ background: 'repeating-linear-gradient(90deg, transparent 0 39px, hsl(220 14% 12%) 39px 40px)' }} />
            <div className="relative flex flex-col items-center gap-5 px-6 py-14 text-center md:py-20">
              <div className="flex h-14 items-end gap-[3px]" aria-hidden>
                {Array.from({ length: 36 }, (_, i) => (
                  <span key={i} className="w-[3px] rounded-[1px]" style={{ height: 8 + Math.abs(Math.sin(i * 0.7) * 34 + Math.sin(i * 2.3) * 12), background: i < 12 ? '#FF7A26' : '#3A4655' }} />
                ))}
              </div>
              {needsAudio ? (
                <>
                  <div>
                    <h1 className="text-2xl font-extrabold tracking-tight md:text-3xl">Re-attach the audio to listen</h1>
                    <p className="mx-auto mt-2 max-w-lg text-sm text-muted-foreground">
                      {events.length} events for <span className="text-foreground">{project.trackTitle || 'this track'}</span> are restored. Drop{' '}
                      {project.audioFileName ? <span className="tm-mono text-primary">{project.audioFileName}</span> : 'the matching audio file'} anywhere on this window for playback and waveform editing.
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <span className="tm-btn tm-btn-primary"><Upload className="h-4 w-4" /> Choose audio file</span>
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <h1 className="text-3xl font-extrabold tracking-tight md:text-[42px] md:leading-[1.05]">
                      Drop a <span className="text-primary">track</span> and <span className="text-primary">map</span> the layers.
                    </h1>
                    <p className="mx-auto mt-3 max-w-xl text-[15px] text-muted-foreground">
                      Listen, mark in and out points, and build an arrangement map of every instrument, section and texture. Audio never leaves this browser.
                    </p>
                  </div>
                  <div className="flex flex-wrap justify-center gap-2">
                    <span className="tm-btn tm-btn-primary !h-10 !px-4 !text-sm"><Upload className="h-4 w-4" /> Choose audio file</span>
                    <button
                      className="tm-btn !h-10 !px-4 !text-sm"
                      onClick={(e) => { e.stopPropagation(); void loadDemo(); }}
                      disabled={demoLoading}
                      data-testid="button-load-demo"
                    >
                      <Sparkles className="h-4 w-4" /> {demoLoading ? 'Synthesizing...' : 'Load demo track'}
                    </button>
                  </div>
                  <div className="tm-mono text-[11px] text-muted-foreground">WAV · MP3 · FLAC · OGG · M4A</div>
                </>
              )}
            </div>
          </section>
        )}

        {/* transport + waveform */}
        {audioUrl && (
          <section className="tm-panel tm-rise overflow-hidden" data-testid="panel-waveform">
            <div className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-2.5">
              <div className="flex items-center gap-1">
                <button className="tm-btn tm-icon" onClick={() => skip(-5)} disabled={!ready} title="Back 5s" data-testid="button-skip-back"><SkipBack className="h-4 w-4" /></button>
                <button className="tm-btn tm-btn-primary tm-icon !h-10 !w-10 !rounded-full" onClick={togglePlay} disabled={!ready} title="Play / Pause (Space)" data-testid="button-play-pause">
                  {playing ? <Pause className="h-4 w-4 fill-current" /> : <Play className="ml-0.5 h-4 w-4 fill-current" />}
                </button>
                <button className="tm-btn tm-icon" onClick={() => skip(5)} disabled={!ready} title="Forward 5s" data-testid="button-skip-forward"><SkipForward className="h-4 w-4" /></button>
              </div>
              <div className="tm-mono flex items-baseline gap-1.5 rounded-md border border-border bg-background px-3 py-1">
                <span className="text-xl text-primary" data-testid="text-current-time">{fmt(cur)}</span>
                <span className="text-sm text-muted-foreground">/</span>
                <span className="text-sm text-muted-foreground" data-testid="text-total-duration">{fmt(duration)}</span>
              </div>
              <div className="flex items-center gap-0.5 rounded-md border border-border p-0.5">
                {SPEEDS.map((s) => (
                  <button key={s} onClick={() => setPrefs({ speed: s })} className={`tm-mono rounded-[4px] px-1.5 py-0.5 text-[11px] transition-colors ${prefs.speed === s ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`} data-testid={`button-speed-${s}`}>
                    {s}x
                  </button>
                ))}
              </div>
              <div className="ml-auto flex items-center gap-2">
                <button className="tm-btn tm-icon !h-7 !w-7" onClick={() => setPrefs({ zoom: Math.max(0, prefs.zoom - 20) })} data-testid="button-zoom-out"><ZoomOut className="h-3.5 w-3.5" /></button>
                <Slider className="w-28 [&_[role=slider]]:h-3.5 [&_[role=slider]]:w-3.5" min={0} max={400} step={5} value={[prefs.zoom]} onValueChange={([v]) => setPrefs({ zoom: v })} data-testid="slider-zoom" />
                <button className="tm-btn tm-icon !h-7 !w-7" onClick={() => setPrefs({ zoom: Math.min(400, prefs.zoom + 20) })} data-testid="button-zoom-in"><ZoomIn className="h-3.5 w-3.5" /></button>
                <span className="tm-mono w-14 text-[10px] text-muted-foreground">{prefs.zoom ? `${prefs.zoom}px/s` : 'fit'}</span>
              </div>
            </div>
            <div className="relative bg-[hsl(222_24%_5%)] px-2 py-3">
              {!ready && (
                <div className="absolute inset-x-2 top-3 flex h-[140px] items-center gap-[3px] overflow-hidden">
                  {Array.from({ length: 160 }, (_, i) => <span key={i} className="w-[2px] shrink-0 rounded-[1px] bg-muted tm-pulse" style={{ height: 10 + Math.abs(Math.sin(i * 0.37)) * 90, animationDelay: `${(i % 20) * 40}ms` }} />)}
                </div>
              )}
              <div ref={waveRef} className="tm-wave" data-testid="waveform" />
            </div>
            <div className="flex items-center gap-2 border-t border-border px-4 py-1.5 text-[11px] text-muted-foreground">
              <AudioLines className="h-3.5 w-3.5" />
              <span className="tm-mono truncate" data-testid="text-audio-filename">{loadedName}</span>
              <span className="ml-auto hidden md:inline">Drag across the waveform to log a range. Drag or resize colored regions to retime events.</span>
            </div>
          </section>
        )}

        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="min-w-0 space-y-4">
            {/* timeline */}
            <section className="tm-panel" data-testid="panel-timeline">
              <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2.5">
                <BarChart3 className="h-4 w-4 text-primary" />
                <h2 className="text-sm font-bold">Timeline</h2>
                <span className="tm-mono text-[11px] text-muted-foreground">{events.length} events · {stats.cats} categories · {stats.points} markers</span>
                <div className="ml-auto flex items-center gap-1.5">
                  <div className="flex rounded-md border border-border p-0.5">
                    <button onClick={() => setPrefs({ groupByName: false })} className={`flex items-center gap-1 rounded-[4px] px-2 py-1 text-[11.5px] font-semibold ${!prefs.groupByName ? 'bg-secondary text-foreground' : 'text-muted-foreground'}`} data-testid="button-view-rows">
                      <Rows3 className="h-3.5 w-3.5" /> Per event
                    </button>
                    <button onClick={() => setPrefs({ groupByName: true })} className={`flex items-center gap-1 rounded-[4px] px-2 py-1 text-[11.5px] font-semibold ${prefs.groupByName ? 'bg-secondary text-foreground' : 'text-muted-foreground'}`} data-testid="button-view-grouped">
                      <Layers className="h-3.5 w-3.5" /> By instrument
                    </button>
                  </div>
                  <button className="tm-btn" onClick={exportPNG} disabled={!events.length || duration <= 0} data-testid="button-export-png">
                    <ImageIcon className="h-3.5 w-3.5" /> PNG
                  </button>
                </div>
              </div>
              <div className="px-4 py-3">
                <Timeline events={events} duration={duration} currentTime={cur} grouped={prefs.groupByName} activeId={playingId ?? draft?.id ?? null} onSeek={seekTo} onSelect={editEvent} />
              </div>
            </section>

            {/* table */}
            <section className="tm-panel" data-testid="panel-table">
              <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2.5">
                <Table2 className="h-4 w-4 text-primary" />
                <h2 className="text-sm font-bold">Arrangement</h2>
                <div className="ml-auto flex gap-1.5">
                  <button className="tm-btn" onClick={exportCSV} disabled={!events.length} data-testid="button-export-csv"><Download className="h-3.5 w-3.5" /> CSV</button>
                  <button className="tm-btn" onClick={exportJSON} disabled={!hasProject} data-testid="button-export-json"><FileJson className="h-3.5 w-3.5" /> JSON</button>
                  <button className="tm-btn" onClick={() => jsonInput.current?.click()} data-testid="button-import-json"><FolderOpen className="h-3.5 w-3.5" /> Load</button>
                </div>
              </div>
              <EventTable
                events={events}
                duration={duration}
                prefs={prefs}
                setPrefs={setPrefs}
                playingId={playingId}
                loopId={loopId}
                editingId={draft?.id ?? null}
                canPlay={ready}
                onPlay={playBlock}
                onToggleLoop={toggleLoop}
                onEdit={editEvent}
                onDelete={setConfirmDel}
              />
            </section>
          </div>

          {/* logger */}
          <aside className="space-y-4 xl:sticky xl:top-[64px] xl:self-start">
            <section className="tm-panel p-4" data-testid="panel-logger">
              <div className="mb-3 flex items-center justify-between">
                <span className="tm-label">Log while listening</span>
                {!ready && <span className="text-[11px] text-muted-foreground">Load audio to enable</span>}
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { label: 'Mark In', k: 'I', fn: markIn, icon: <CornerDownRight className="h-4 w-4" />, id: 'mark-in' },
                  { label: 'Mark Out', k: 'O', fn: markOut, icon: <CornerDownRight className="h-4 w-4 -scale-x-100" />, id: 'mark-out' },
                  { label: 'Marker', k: 'M', fn: addMarker, icon: <Diamond className="h-4 w-4" />, id: 'add-marker' },
                ].map((b) => (
                  <button key={b.id} onClick={b.fn} disabled={!ready} className="tm-btn !h-auto flex-col !gap-1 !py-2.5" data-testid={`button-${b.id}`}>
                    {b.icon}
                    <span>{b.label}</span>
                    <span className="tm-kbd">{b.k}</span>
                  </button>
                ))}
              </div>
              <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                <button
                  className="tm-btn justify-center"
                  onClick={togglePlay}
                  disabled={!ready}
                  title={playing ? 'Pause playback' : 'Start playback'}
                  data-testid="button-logger-pause"
                >
                  {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  {playing ? 'Pause' : 'Play'}
                </button>
                <button
                  className="tm-btn justify-center"
                  onClick={() => skip(-5)}
                  disabled={!ready}
                  title="Skip back 5 seconds"
                  data-testid="button-logger-skip-back"
                >
                  <SkipBack className="h-3.5 w-3.5" />
                  Back 5s
                </button>
              </div>
              <div className={`mt-3 flex items-center gap-2 rounded-md border px-3 py-2 text-[12px] transition-colors ${pendingIn !== null ? 'border-primary/60 bg-primary/10' : 'border-dashed border-border'}`} data-testid="status-pending-in">
                <span className={`h-2 w-2 rounded-full ${pendingIn !== null ? 'bg-primary tm-pulse' : 'bg-muted-foreground/30'}`} />
                {pendingIn !== null ? (
                  <>
                    <span className="font-semibold">In-point</span>
                    <span className="tm-mono text-primary">{fmt(pendingIn)}</span>
                    <span className="text-muted-foreground">→ press O</span>
                    <button className="ml-auto text-muted-foreground hover:text-foreground" onClick={() => setPendingIn(null)} data-testid="button-clear-pending"><X className="h-3.5 w-3.5" /></button>
                  </>
                ) : (
                  <span className="text-muted-foreground">No pending in-point</span>
                )}
              </div>
            </section>

            <section className="tm-panel p-4">
              {draft ? (
                <EventForm
                  key={draft.id ?? 'new'}
                  draft={draft}
                  duration={duration}
                  names={names}
                  onChange={setDraft}
                  onSave={saveDraft}
                  onCancel={() => setDraft(null)}
                  onDelete={draft.id ? () => { const ev = events.find((e) => e.id === draft.id); if (ev) setConfirmDel(ev); } : undefined}
                />
              ) : (
                <div className="space-y-3">
                  <span className="tm-label">Event</span>
                  <p className="text-[13px] text-muted-foreground">Mark an in and out point, drag on the waveform, or start from scratch.</p>
                  <button className="tm-btn w-full justify-center" onClick={() => openDraft({ start: cur, end: cur })} data-testid="button-new-event">New event at {fmt(cur)}</button>
                  <div className="space-y-1.5 border-t border-border pt-3 text-[12px] text-muted-foreground">
                    {[['Space', 'Play / pause'], ['← →', 'Skip 5 seconds'], ['I / O', 'Mark in / out'], ['M', 'Point marker']].map(([k, l]) => (
                      <div key={k} className="flex justify-between"><span>{l}</span><span className="tm-kbd">{k}</span></div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </aside>
        </div>
        <footer className="tm-mono pb-6 pt-2 text-center text-[10.5px] text-muted-foreground/70">
          Autosaved locally · {project.updatedAt ? new Date(project.updatedAt).toLocaleTimeString() : ''} · audio stays in your browser
        </footer>
      </main>

      {dragOver && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm">
          <div className="rounded-xl border-2 border-dashed border-primary px-12 py-10 text-center">
            <Upload className="mx-auto mb-3 h-8 w-8 text-primary" />
            <div className="text-lg font-bold">Drop audio or a .json project</div>
          </div>
        </div>
      )}

      <AlertDialog open={!!confirmDel} onOpenChange={(o) => !o && setConfirmDel(null)}>
        <AlertDialogContent className="border-border bg-popover">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete "{confirmDel?.name}"?</AlertDialogTitle>
            <AlertDialogDescription>
              {confirmDel && `${confirmDel.category} · ${fmt(confirmDel.startTime)} to ${fmt(confirmDel.endTime)}. This cannot be undone.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-cancel-delete">Keep</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={() => confirmDel && deleteEvent(confirmDel)} data-testid="button-confirm-delete">
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmRestart} onOpenChange={setConfirmRestart}>
        <AlertDialogContent className="border-border bg-popover">
          <AlertDialogHeader>
            <AlertDialogTitle>Restart Track Map?</AlertDialogTitle>
            <AlertDialogDescription>
              This clears the loaded audio, current events, and view settings and starts a fresh session. Save a JSON backup first if you want to keep your work.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-cancel-restart">Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={restartApp} data-testid="button-confirm-restart">
              Restart
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function sortEventsForExport(events: TrackEvent[]) {
  return [...events].sort((a, b) => a.startTime - b.startTime || a.endTime - b.endTime);
}
