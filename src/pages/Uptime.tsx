import { useEffect, useMemo, useRef, useState } from "react";
import { Eye } from "lucide-react";
import { ViewerDetailsDialog } from "@/components/ViewerDetailsDialog";
import { apiUrl } from "@/lib/apiUrl";
import { supabase } from "@/integrations/supabase/client";
import { computeStreamHealthSmoothed } from "@/lib/streamHealth";
import { AudioIndicator, type AudioSample } from "@/components/AudioIndicator";


/** Canales ocultos en el dashboard (no tiene sentido mostrarlos aquí tampoco) */
const HIDDEN = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 19]);

const NAMES: Record<number, string> = {
  0: "Disney 7", 10: "Disney 8", 11: "FUTV URL", 12: "TIGO SRT",
  13: "TELETICA URL", 14: "TDMAS 1 URL", 15: "CANAL 6 URL", 16: "DISNEY 7 SRT",
  17: "FUTV ALTERNO", 18: "FUTV SRT", 20: "Canal 6 SRT", 21: "Teletica SRT",
  22: "FOX+ SRT", 23: "FOX SRT", 24: "FOX+ URL", 25: "FOX URL",
  26: "FOX+ ALTERNO", 27: "Canal 8 URL", 28: "Canal 2 URL", 29: "Canal 13", 30: "Disney 8 SRT",
};

/** Color por TIPO de fuente (nada de rojos: el rojo se reserva para fallos) */
const SOURCE_COLORS = {
  telecable: "#f59e0b", // ámbar
  tdmax: "#22c55e",     // verde
  srt: "#38bdf8",       // celeste
  other: "#a78bfa",     // violeta suave
} as const;

type SourceKind = keyof typeof SOURCE_COLORS;

const SOURCE_LABEL: Record<SourceKind, string> = {
  telecable: "Telecable",
  tdmax: "TDMax / Scraping",
  srt: "SRT",
  other: "Manual / Otro",
};

function sourceKind(id: number, mode: string | null): SourceKind {
  if ((NAMES[id] || "").toUpperCase().includes("SRT")) return "srt";
  if (mode && mode.startsWith("telecable")) return "telecable";
  if (id === 10 && mode === "official") return "other";
  if (mode === "scraping" || mode === "official" || mode === "tdmax") return "tdmax";
  return "other";
}

type Row = {
  id: number;
  emit_status: string | null;
  start_time: number | null;
  elapsed: number | null;
  is_emitting: boolean | null;
  source_mode: string | null;
  recovery_count: number | null;
};

type LiveStats = {
  audio?: AudioSample;
  fps?: number | null;
  drop?: number | null;
  dup?: number | null;
  q?: number | null;
  speed?: number | null;
  bitrateKbps?: number | null;
  srtRttMs?: number | null;
};

type Card = {
  audio?: AudioSample;
  id: number;
  name: string;
  color: string;
  kind: SourceKind;
  live: boolean;
  seconds: number;
  status: string;
  fps: number | null;
  drop: number | null;
  dup: number | null;
  q: number | null;
  speed: number | null;
  bitrateKbps: number | null;
  srtRttMs: number | null;
  recoveryCount: number;
  viewers: number | null;
  health: "stable" | "warning" | "critical";
};

const fmt = (total: number) => {
  const s = Math.max(0, Math.floor(total));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
};

/** Decide cuántos relojes caben según la forma y tamaño de pantalla */
function autoSlots(w: number, h: number) {
  const ratio = w / h;
  if (w < 640) return 1;                 // teléfono
  if (ratio >= 1.5 && w >= 1100) return 4; // televisor / monitor ancho
  if (ratio >= 1.5) return 2;            // pantalla ancha pequeña
  return 1;                              // cuadrado tipo tablet / marco digital
}

/** Etiqueta de estabilidad — mismo criterio que las tarjetas del Home */
function computeHealth(c: {
  key: string;
  status: string;
  fps: number | null;
  speed: number | null;
  q: number | null;
  recoveryCount: number;
}): Card["health"] {
  return computeStreamHealthSmoothed(c.key, { ...c }).level;
}


export default function Uptime() {
  const params = new URLSearchParams(window.location.search);
  const forced = Number(params.get("count") || params.get("n") || 0);
  const rotateSec = Math.max(3, Number(params.get("rotate") || 10));

  const [rows, setRows] = useState<Row[]>([]);
  const [stats, setStats] = useState<Record<string, LiveStats>>({});
  const [viewers, setViewers] = useState<Record<string, number>>({});
  const [viewerDialog, setViewerDialog] = useState<{ pid: number | string; name: string } | null>(null);
  const [now, setNow] = useState(Date.now());
  const [dims, setDims] = useState({ w: window.innerWidth, h: window.innerHeight });
  const [page, setPage] = useState(0);
  const pageRef = useRef(0);

  useEffect(() => {
    document.title = "Uptime en vivo — Emisiones";
  }, []);

  // Datos
  useEffect(() => {
    let alive = true;
    const load = async () => {
      const { data } = await supabase
        .from("emission_processes")
        .select("id, emit_status, start_time, elapsed, is_emitting, source_mode, recovery_count");
      if (alive && data) setRows(data as Row[]);
    };
    load();
    const t = setInterval(load, 5000);
    return () => { alive = false; clearInterval(t); };
  }, []);

  // Telemetría en vivo (fps / dup / drop) desde el VPS
  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const resp = await fetch(apiUrl("/api/status"));
        if (!resp.ok) return;
        const data = await resp.json();
        const procs = data?.processes as Record<string, { live?: LiveStats | null; audio?: AudioSample }> | undefined;
        if (!alive || !procs) return;
        const next: Record<string, LiveStats> = {};
        Object.entries(procs).forEach(([id, st]) => { if (st) next[id] = { ...st.live, audio: st.audio }; });
        setStats(next);
      } catch { /* /api no disponible fuera del VPS */ }
    };
    load();
    const t = setInterval(load, 3000);
    return () => { alive = false; clearInterval(t); };
  }, []);

  // Visores en vivo por canal (VPS: /api/viewers)
  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const resp = await fetch(apiUrl("/api/viewers"));
        if (!resp.ok) return;
        const ct = resp.headers.get("content-type") || "";
        if (!ct.includes("application/json")) return;
        const data = await resp.json();
        if (alive && data?.by_pid) setViewers(data.by_pid as Record<string, number>);
      } catch { /* /api no disponible fuera del VPS */ }
    };
    load();
    const t = setInterval(load, 5000);
    return () => { alive = false; clearInterval(t); };
  }, []);


  // Reloj
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  // Tamaño de pantalla
  useEffect(() => {
    const onResize = () => setDims({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const cards: Card[] = useMemo(() => {
    return rows
      .filter((r) => !HIDDEN.has(r.id) && NAMES[r.id])
      .map((r) => {
        const live = r.emit_status === "running" || r.emit_status === "starting";
        const seconds = live && r.start_time && r.start_time > 0
          ? Math.floor(now / 1000) - r.start_time
          : r.elapsed || 0;
        const kind = sourceKind(r.id, r.source_mode);
        const st = stats[String(r.id)];
        const q = st?.q ?? null;
        const speed = st?.speed ?? null;
        const recoveryCount = r.recovery_count ?? 0;
        const health = computeHealth({ key: String(r.id), status: r.emit_status || "idle", fps: st?.fps ?? null, speed, q, recoveryCount });
        return {
          id: r.id,
          audio: st?.audio,
          name: NAMES[r.id],
          color: SOURCE_COLORS[kind],
          kind,
          live,
          seconds,
          status: r.emit_status || "idle",
          fps: st?.fps ?? null,
          drop: st?.drop ?? null,
          dup: st?.dup ?? null,
          q,
          speed,
          bitrateKbps: st?.bitrateKbps ?? null,
          srtRttMs: st?.srtRttMs ?? null,
          recoveryCount,
          viewers: viewers[String(r.id)] ?? null,
          health,
        };
      })
      .filter((c) => c.live)
      .sort((a, b) => b.seconds - a.seconds);
  }, [rows, now, stats, viewers]);

  const slots = forced > 0 ? Math.min(forced, 8) : autoSlots(dims.w, dims.h);
  const pages = Math.max(1, Math.ceil(cards.length / slots));

  // Rotación
  useEffect(() => {
    if (pages <= 1) { setPage(0); pageRef.current = 0; return; }
    const t = setInterval(() => {
      pageRef.current = (pageRef.current + 1) % pages;
      setPage(pageRef.current);
    }, rotateSec * 1000);
    return () => clearInterval(t);
  }, [pages, rotateSec]);

  const visible = cards.slice(page * slots, page * slots + slots);

  const cols = slots >= 4 ? 2 : slots >= 2 ? 2 : 1;
  const rowsCount = Math.ceil(slots / cols);
  const big = slots === 1;

  return (
    <main className="min-h-screen w-full bg-background text-foreground overflow-hidden select-none">
      <div className="h-screen w-full flex flex-col p-[2vmin]">
        <header className="flex items-baseline justify-between px-[1vmin] pb-[1vmin]">
          <h1 className="text-[2.4vmin] font-semibold tracking-widest uppercase text-muted-foreground">
            Uptime en vivo
          </h1>
          <div className="flex items-center gap-[2vmin]">
            {(Object.keys(SOURCE_COLORS) as SourceKind[]).map((k) => (
              <span key={k} className="flex items-center gap-[0.8vmin] text-[1.6vmin] text-muted-foreground uppercase tracking-wider">
                <span className="rounded-full" style={{ background: SOURCE_COLORS[k], width: "1.2vmin", height: "1.2vmin" }} />
                {SOURCE_LABEL[k]}
              </span>
            ))}
            <span className="text-[2vmin] text-muted-foreground tabular-nums">
              {cards.length} activo{cards.length === 1 ? "" : "s"}
              {pages > 1 ? ` · ${page + 1}/${pages}` : ""}
            </span>
          </div>
        </header>

        {cards.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-[2vmin]">
            <span className="text-[10vmin] font-bold text-destructive">SIN SEÑALES</span>
            <span className="text-[2.5vmin] text-muted-foreground">Ningún canal está emitiendo</span>
          </div>
        ) : (
          <div
            className="flex-1 grid gap-[2vmin]"
            style={{
              gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
              gridTemplateRows: `repeat(${rowsCount}, minmax(0, 1fr))`,
            }}
          >
            {visible.map((c) => (
              <article
                key={c.id}
                className="relative rounded-[2vmin] border bg-card flex flex-col items-center justify-center overflow-hidden animate-fade-in"
                style={{ borderColor: `${c.color}55` }}
              >
                <div
                  className="absolute inset-0 opacity-[0.10]"
                  style={{ background: `radial-gradient(circle at 50% 30%, ${c.color}, transparent 70%)` }}
                />
                <button
                  type="button"
                  onClick={() => setViewerDialog({ pid: c.id, name: c.name })}
                  className="absolute top-[1.2vmin] right-[1.4vmin] z-10 flex items-center gap-[0.8vmin] rounded-full border px-[1.2vmin] py-[0.4vmin] font-mono tabular-nums hover:opacity-80 transition-opacity cursor-pointer"
                  style={{ borderColor: `${c.color}55`, color: c.color, fontSize: big ? "2.4vmin" : "1.8vmin" }}
                  title="Ver IPs que están consultando la URL ahora"
                >
                  <Eye style={{ width: big ? "2.6vmin" : "2vmin", height: big ? "2.6vmin" : "2vmin" }} />
                  <span>{c.viewers == null ? "—" : c.viewers}</span>
                </button>
                <div
                  className="absolute top-[1.2vmin] left-[1.4vmin] z-10 rounded-full px-[1.2vmin] py-[0.3vmin] font-bold uppercase tracking-wider"
                  style={{
                    fontSize: big ? "2vmin" : "1.5vmin",
                    background:
                      c.health === "stable" ? "rgba(34,197,94,0.15)" :
                      c.health === "warning" ? "rgba(245,158,11,0.15)" : "rgba(239,68,68,0.15)",
                    color:
                      c.health === "stable" ? "#22c55e" :
                      c.health === "warning" ? "#f59e0b" : "#ef4444",
                    border: `1px solid ${
                      c.health === "stable" ? "rgba(34,197,94,0.35)" :
                      c.health === "warning" ? "rgba(245,158,11,0.35)" : "rgba(239,68,68,0.35)"
                    }`,
                  }}
                  title={c.health === "stable" ? "FPS, velocidad y Q dentro de rangos saludables" : c.health === "warning" ? "Revisar: FPS bajo, velocidad fuera de rango, Q alto o recuperaciones recientes" : "Problemas: caída de frames, velocidad crítica, Q muy alto o muchas recuperaciones"}
                >
                  {c.health === "stable" ? "SANO" : c.health === "warning" ? "ATENCIÓN" : "INESTABLE"}
                </div>
                <div className="relative flex items-center gap-[1.2vmin] mb-[1vmin]">
                  <span
                    className="rounded-full animate-pulse"
                    style={{
                      background: c.color,
                      width: big ? "1.8vmin" : "1.4vmin",
                      height: big ? "1.8vmin" : "1.4vmin",
                    }}
                  />
                  <h2
                    className="font-semibold uppercase tracking-wider"
                    style={{ color: c.color, fontSize: big ? "4.5vmin" : "2.6vmin" }}
                  >
                    {c.name}
                  </h2>
                </div>
                <div
                  className="relative font-mono font-bold tabular-nums leading-none"
                  style={{ fontSize: big ? "20vmin" : "11vmin", color: c.color }}
                >
                  {fmt(c.seconds)}
                </div>
                <div
                  className="relative mt-[1.5vmin] text-muted-foreground tracking-widest uppercase"
                  style={{ fontSize: big ? "2.2vmin" : "1.6vmin" }}
                >
                  {SOURCE_LABEL[c.kind]} · {Math.floor(c.seconds / 3600)}h {Math.floor((c.seconds % 3600) / 60)}m emitiendo
                </div>
                <div
                  className="relative mt-[1.2vmin] flex items-center gap-[1.5vmin] font-mono tabular-nums"
                  style={{ fontSize: big ? "2.4vmin" : "1.8vmin" }}
                >
                  <AudioIndicator audio={c.audio} now={now} />
                  <span
                    className="rounded-[0.8vmin] px-[1.2vmin] py-[0.4vmin] border"
                    style={{
                      borderColor: `${c.color}55`,
                      color: c.fps == null ? undefined : c.fps >= 25 ? c.color : "hsl(var(--destructive))",
                    }}
                  >
                    {c.fps == null ? "FPS —" : `${c.fps.toFixed(1)} FPS`}
                  </span>
                  <span
                    className="rounded-[0.8vmin] px-[1.2vmin] py-[0.4vmin] border text-muted-foreground"
                    style={{ borderColor: `${c.color}33`, color: (c.dup ?? 0) > 0 ? c.color : undefined }}
                  >
                    DUP {c.dup ?? "—"}
                  </span>
                  <span
                    className="rounded-[0.8vmin] px-[1.2vmin] py-[0.4vmin] border"
                    style={{
                      borderColor: (c.drop ?? 0) > 0 ? "hsl(var(--destructive))" : `${c.color}33`,
                      color: (c.drop ?? 0) > 0 ? "hsl(var(--destructive))" : undefined,
                    }}
                  >
                    DROP {c.drop ?? "—"}
                  </span>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
      {viewerDialog && (
        <ViewerDetailsDialog
          open={!!viewerDialog}
          onOpenChange={(o) => { if (!o) setViewerDialog(null); }}
          pid={viewerDialog.pid}
          channelName={viewerDialog.name}
        />
      )}
    </main>
  );
}
