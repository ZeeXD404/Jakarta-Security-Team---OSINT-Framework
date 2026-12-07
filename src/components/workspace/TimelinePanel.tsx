import React, { useMemo, useState } from "react";
import { Clock, Download, ExternalLink, Filter, Plus, Search } from "lucide-react";
import { TimelineEventItem } from "../../types";
import { addManualTimelineEvent } from "../../services/investigationStore";
import { downloadExportFile } from "../../services/osintService";

interface Props {
  events: TimelineEventItem[];
}

const CATEGORY_META: Record<TimelineEventItem["category"], { label: string; color: string }> = {
  creation: { label: "Pembuatan Akun / PGP", color: "#34d399" },
  breach: { label: "Kebocoran Data", color: "#ef4444" },
  stealer: { label: "Infostealer Log", color: "#fb7185" },
  activity: { label: "Aktivitas / Transaksi", color: "#38bdf8" },
  geolocation: { label: "Geolokasi", color: "#22d3ee" },
  metadata: { label: "Metadata EXIF/PDF", color: "#f59e0b" }
};

function formatTimelineStamp(ms: number, precision: TimelineEventItem["precision"], tz: "WIB" | "UTC"): string {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return "-";
  const shifted = tz === "WIB" ? new Date(ms + 7 * 3600 * 1000) : d;
  const iso = shifted.toISOString();
  if (precision === "year") return iso.slice(0, 4);
  if (precision === "month") return iso.slice(0, 7);
  if (precision === "day") return iso.slice(0, 10);
  return `${iso.slice(0, 10)} ${iso.slice(11, 19)} ${tz}`;
}

export default function TimelinePanel({ events }: Props) {
  const [categoryFilter, setCategoryFilter] = useState<TimelineEventItem["category"] | "all">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [tzMode, setTzMode] = useState<"WIB" | "UTC">("WIB");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("asc");
  const [showAdd, setShowAdd] = useState(false);

  const [newDate, setNewDate] = useState(() => {
    const now = new Date();
    return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  });
  const [newCategory, setNewCategory] = useState<TimelineEventItem["category"]>("activity");
  const [newTitle, setNewTitle] = useState("");
  const [newDetail, setNewDetail] = useState("");

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = events.filter((ev) => {
      if (categoryFilter !== "all" && ev.category !== categoryFilter) return false;
      if (q) {
        const hay = `${ev.title} ${ev.detail} ${ev.source} ${ev.entityLabel || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return sortOrder === "asc" ? [...list].sort((a, b) => a.sortMs - b.sortMs) : [...list].sort((a, b) => b.sortMs - a.sortMs);
  }, [events, categoryFilter, searchQuery, sortOrder]);

  const yearHistogram = useMemo(() => {
    const map = new Map<string, number>();
    for (const ev of events) {
      const yr = new Date(ev.sortMs).getUTCFullYear();
      if (!Number.isNaN(yr)) {
        const key = String(yr);
        map.set(key, (map.get(key) || 0) + 1);
      }
    }
    const entries = Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
    const maxCount = Math.max(1, ...entries.map((e) => e[1]));
    return { entries, maxCount };
  }, [events]);

  const handleAddEvent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newDate) return;
    const parsedDate = new Date(newDate);
    if (Number.isNaN(parsedDate.getTime())) return;
    addManualTimelineEvent({
      timestamp: parsedDate.toISOString(),
      category: newCategory,
      title: newTitle.trim(),
      detail: newDetail.trim() || "Catatan analis investigasi"
    });
    setNewTitle("");
    setNewDetail("");
    setShowAdd(false);
  };

  const exportMarkdown = () => {
    const lines = [
      `# Rekonstruksi Kronologi Forensik JSTeam`,
      `Diekspor: ${new Date().toISOString()} (${tzMode})`,
      `Total Event: ${filteredEvents.length}`,
      ``,
      ...filteredEvents.map(
        (ev) =>
          `- **${formatTimelineStamp(ev.sortMs, ev.precision, tzMode)}** [${CATEGORY_META[ev.category].label}] — ${ev.title} | ${ev.detail} (Sumber: ${ev.source})`
      )
    ];
    downloadExportFile(`jst-kronologi-${Date.now()}.md`, lines.join("\n"), "text/markdown");
  };

  return (
    <div className="space-y-5">
      {/* Controls Bar */}
      <div className="tactical-card p-4 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative flex-1">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter event kronologi (nama breach, domain, sumber, akun)..."
              className="tactical-input py-2.5 pl-9 text-xs"
            />
            <Search className="size-4 text-gray-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>

          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
            <button
              type="button"
              onClick={() => setTzMode((t) => (t === "WIB" ? "UTC" : "WIB"))}
              className="min-h-[38px] px-3 py-1.5 border border-cyber-border bg-black text-cyan-300 hover:border-cyber-red cursor-pointer tabular-nums"
            >
              Zona Waktu: {tzMode}
            </button>
            <button
              type="button"
              onClick={() => setSortOrder((s) => (s === "asc" ? "desc" : "asc"))}
              className="min-h-[38px] px-3 py-1.5 border border-cyber-border bg-black text-gray-200 hover:border-cyber-red cursor-pointer"
            >
              Urutan: {sortOrder === "asc" ? "Terlama -> Terbaru" : "Terbaru -> Terlama"}
            </button>
            <button
              type="button"
              onClick={() => setShowAdd((v) => !v)}
              className="min-h-[38px] px-3 py-1.5 border border-cyber-border bg-black text-gray-200 hover:border-cyber-red flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="size-3.5" /> Tambah Event
            </button>
            <button
              type="button"
              disabled={filteredEvents.length === 0}
              onClick={exportMarkdown}
              className="min-h-[38px] px-3 py-1.5 border border-cyber-border bg-black text-gray-200 hover:border-cyber-red disabled:opacity-40 flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="size-3.5" /> Export MD
            </button>
          </div>
        </div>

        {/* Category Filter Buttons */}
        <div className="flex flex-wrap items-center gap-1.5">
          <Filter className="size-3.5 text-gray-400 mr-1" />
          <button
            type="button"
            onClick={() => setCategoryFilter("all")}
            className={`px-2.5 py-1.5 font-mono text-[11px] uppercase border cursor-pointer ${
              categoryFilter === "all"
                ? "bg-cyber-red text-black border-cyber-red font-bold"
                : "border-cyber-border text-gray-300 hover:text-white"
            }`}
          >
            Semua ({events.length})
          </button>
          {(Object.keys(CATEGORY_META) as TimelineEventItem["category"][]).map((cat) => {
            const count = events.filter((e) => e.category === cat).length;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-2.5 py-1.5 font-mono text-[11px] uppercase border cursor-pointer ${
                  categoryFilter === cat
                    ? "bg-white text-black border-white font-bold"
                    : "border-cyber-border text-gray-300 hover:text-white"
                }`}
              >
                {CATEGORY_META[cat].label} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {/* Add Manual Timeline Event */}
      {showAdd && (
        <form onSubmit={handleAddEvent} className="tactical-card p-4 grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block font-mono text-[11px] text-gray-400 uppercase mb-1">Tanggal &amp; Jam</label>
            <input
              type="datetime-local"
              value={newDate}
              onChange={(e) => setNewDate(e.target.value)}
              className="tactical-input py-2 text-xs"
            />
          </div>
          <div>
            <label className="block font-mono text-[11px] text-gray-400 uppercase mb-1">Kategori</label>
            <select
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value as any)}
              className="tactical-input py-2 text-xs"
            >
              {(Object.keys(CATEGORY_META) as TimelineEventItem["category"][]).map((cat) => (
                <option key={cat} value={cat}>
                  {CATEGORY_META[cat].label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-mono text-[11px] text-gray-400 uppercase mb-1">Judul Kejadian</label>
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Misal: Domain didaftarkan"
              className="tactical-input py-2 text-xs"
            />
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={newDetail}
              onChange={(e) => setNewDetail(e.target.value)}
              placeholder="Detail singkat..."
              className="tactical-input py-2 text-xs flex-1"
            />
            <button type="submit" disabled={!newTitle.trim()} className="tactical-btn min-h-[40px] px-4 py-2 text-xs">
              Simpan
            </button>
          </div>
        </form>
      )}

      {/* Multi-Year Density Histogram */}
      {yearHistogram.entries.length > 0 && (
        <div className="tactical-card p-4 space-y-3">
          <div className="flex items-center justify-between font-mono text-xs text-gray-300">
            <span>Distribusi Kronologis per Tahun</span>
            <span className="tabular-nums text-gray-400">
              Rentang {yearHistogram.entries[0][0]} – {yearHistogram.entries[yearHistogram.entries.length - 1][0]}
            </span>
          </div>
          <div className="flex items-end gap-2 h-20 bg-black/60 border border-cyber-border p-3 overflow-x-auto">
            {yearHistogram.entries.map(([yr, count]) => {
              const pct = Math.max(14, Math.round((count / yearHistogram.maxCount) * 100));
              return (
                <div key={yr} className="flex flex-col items-center justify-end h-full min-w-[40px] flex-1 gap-1">
                  <span className="font-mono text-[11px] text-gray-400 tabular-nums">{count}</span>
                  <div style={{ height: `${pct}%` }} className="w-full max-w-[36px] bg-cyber-red/80" />
                  <span className="font-mono text-[11px] text-gray-300 tabular-nums">{yr}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Chronological Event Feed */}
      {filteredEvents.length === 0 ? (
        <div className="tactical-card p-10 text-center font-mono space-y-3">
          <Clock className="size-10 text-cyber-red/50 mx-auto" />
          <p className="text-sm text-white uppercase tracking-wider">Kronologi Forensik Belum Terisi</p>
          <p className="text-xs text-gray-400 max-w-lg mx-auto leading-relaxed">
            Jalankan Lacak Email (PGP key creation, Proton PKS, breach, infostealer), Intel Sosmed (tanggal registrasi akun &amp;
            Wayback), atau Crypto Trace lalu kirim ke workspace untuk merekonstruksi garis waktu target.
          </p>
        </div>
      ) : (
        <div className="tactical-card p-5 divide-y divide-cyber-border">
          {filteredEvents.map((ev) => {
            const meta = CATEGORY_META[ev.category];
            return (
              <div key={ev.id} className="py-4 first:pt-0 last:pb-0 flex flex-col md:flex-row md:items-start gap-3 md:gap-6">
                <div className="md:w-52 shrink-0 font-mono text-xs tabular-nums">
                  <div className="text-white font-bold">{formatTimelineStamp(ev.sortMs, ev.precision, tzMode)}</div>
                  <div className="text-[11px] mt-0.5" style={{ color: meta.color }}>
                    {meta.label}
                  </div>
                </div>
                <div className="flex-1 space-y-1 font-mono text-xs min-w-0">
                  <div className="text-sm font-bold text-white">{ev.title}</div>
                  <div className="text-gray-300 leading-relaxed break-words">{ev.detail}</div>
                  <div className="text-[11px] text-gray-400 pt-1 flex flex-wrap items-center gap-2">
                    <span>Sumber: {ev.source}</span>
                    {ev.entityLabel && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Entitas: {ev.entityLabel}</span>
                      </>
                    )}
                    {ev.url && (
                      <>
                        <span aria-hidden="true">·</span>
                        <a
                          href={ev.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-cyber-red hover:underline inline-flex items-center gap-1"
                        >
                          Lihat Bukti <ExternalLink className="size-3" />
                        </a>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
