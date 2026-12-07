import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Plus,
  Trash2,
  ExternalLink,
  RefreshCw,
  Download,
  GitBranch,
  Search,
  Sparkles,
  Link2
} from "lucide-react";
import { IntelEdge, IntelNode, IntelNodeType } from "../../types";
import {
  addManualEdge,
  addManualNode,
  ingestEmailIntel,
  ingestGaiaIntel,
  ingestIpIntel,
  ingestSocialIntel,
  removeNodeAndEdges,
  updateNodePosition
} from "../../services/investigationStore";
import {
  downloadExportFile,
  getEmailIntel,
  getIPInfo,
  getSocialIntel,
  resolveGoogleGaia
} from "../../services/osintService";

interface Props {
  nodes: IntelNode[];
  edges: IntelEdge[];
}

const NODE_COLORS: Record<IntelNodeType, { fill: string; stroke: string; label: string }> = {
  email: { fill: "#1e1b2e", stroke: "#ef4444", label: "Email" },
  username: { fill: "#13222e", stroke: "#38bdf8", label: "Username" },
  phone: { fill: "#132620", stroke: "#34d399", label: "Telepon" },
  ip: { fill: "#281b12", stroke: "#f59e0b", label: "IP Address" },
  domain: { fill: "#1b1f2e", stroke: "#818cf8", label: "Domain" },
  gaia: { fill: "#2b171b", stroke: "#fb7185", label: "GAIA ID" },
  pgp: { fill: "#162426", stroke: "#2dd4bf", label: "PGP Key" },
  wallet: { fill: "#261f12", stroke: "#facc15", label: "Crypto" },
  breach: { fill: "#301214", stroke: "#f87171", label: "Breach/Stealer" },
  location: { fill: "#122629", stroke: "#22d3ee", label: "Lokasi" },
  platform: { fill: "#1a1a1a", stroke: "#a3a3a3", label: "Akun/Org" }
};

export default function VisualLinkGraph({ nodes, edges }: Props) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filterType, setFilterType] = useState<IntelNodeType | "all">("all");
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [draggingNode, setDraggingNode] = useState<string | null>(null);
  const [panning, setPanning] = useState(false);
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(
    new Map<number, { x: number; y: number }>()
  );
  const pinchStartRef = useRef<{
    dist: number;
    midSvgX: number;
    midSvgY: number;
    startZoom: number;
    startPanX: number;
    startPanY: number;
  } | null>(null);
  const zoomPanRef = useRef({ zoom: 1, pan: { x: 0, y: 0 } });
  zoomPanRef.current = { zoom, pan };
  const pointerStartRef = useRef<{ x: number; y: number; panX: number; panY: number; nodeX: number; nodeY: number }>({
    x: 0,
    y: 0,
    panX: 0,
    panY: 0,
    nodeX: 0,
    nodeY: 0
  });

  // Seed / quick pivot input
  const [seedInput, setSeedInput] = useState("");
  const [seedKind, setSeedKind] = useState<"auto" | "email" | "username" | "ip" | "gaia">("auto");
  const [pivoting, setPivoting] = useState(false);
  const [pivotMsg, setPivotMsg] = useState<string | null>(null);

  // Manual node / edge creation
  const [showAddForm, setShowAddForm] = useState(false);
  const [manualType, setManualType] = useState<IntelNodeType>("username");
  const [manualLabel, setManualLabel] = useState("");
  const [manualRelation, setManualRelation] = useState("TERKAIT_DENGAN");
  const [connectTargetId, setConnectTargetId] = useState("");

  const visibleNodes = useMemo(() => {
    if (filterType === "all") return nodes;
    return nodes.filter((n) => n.type === filterType);
  }, [nodes, filterType]);

  const visibleIds = useMemo(() => new Set(visibleNodes.map((n) => n.id)), [visibleNodes]);
  const visibleEdges = useMemo(
    () => edges.filter((e) => visibleIds.has(e.source) && visibleIds.has(e.target)),
    [edges, visibleIds]
  );

  const selectedNode = useMemo(() => nodes.find((n) => n.id === selectedId) || null, [nodes, selectedId]);

  const selectedNeighbors = useMemo(() => {
    if (!selectedNode) return [];
    return edges
      .filter((e) => e.source === selectedNode.id || e.target === selectedNode.id)
      .map((e) => {
        const otherId = e.source === selectedNode.id ? e.target : e.source;
        const other = nodes.find((n) => n.id === otherId);
        return other ? { edge: e, node: other, direction: e.source === selectedNode.id ? "OUT" : "IN" } : null;
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [selectedNode, edges, nodes]);

  const detectKind = (val: string): "email" | "username" | "ip" | "gaia" => {
    if (seedKind !== "auto") return seedKind;
    const t = val.trim();
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t)) return "email";
    if (/^\d{18,23}$/.test(t)) return "gaia";
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(t) || t.includes(":")) return "ip";
    return "username";
  };

  const runLivePivot = async (rawValue: string, kind: "email" | "username" | "ip" | "gaia") => {
    const val = rawValue.trim();
    if (!val) return;
    setPivoting(true);
    setPivotMsg(null);
    try {
      if (kind === "email") {
        const res = await getEmailIntel(val);
        ingestEmailIntel(res);
        setPivotMsg(`Pivot Email selesai untuk ${val} — node & timeline diperbarui.`);
      } else if (kind === "username") {
        const res = await getSocialIntel(val);
        ingestSocialIntel(res);
        setPivotMsg(`Pivot Username selesai untuk @${val.replace(/^@+/, "")}.`);
      } else if (kind === "ip") {
        const res = await getIPInfo(val);
        ingestIpIntel(res);
        setPivotMsg(`Pivot IP selesai untuk ${val} (koordinat juga dikirim ke Peta).`);
      } else {
        const res = await resolveGoogleGaia(val);
        ingestGaiaIntel(res);
        setPivotMsg(`Pivot Google GAIA selesai untuk ${val}.`);
      }
    } catch (err: any) {
      setPivotMsg(err?.response?.data?.error || err?.message || "Gagal mengeksekusi pivot.");
    } finally {
      setPivoting(false);
    }
  };

  const handleSeedSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!seedInput.trim()) return;
    await runLivePivot(seedInput, detectKind(seedInput));
  };

  const handleAutoLayout = () => {
    if (nodes.length === 0) return;
    const centerX = 480;
    const centerY = 310;
    // Place root / high-degree nodes closer to center, leaves in outer rings
    const degree = new Map<string, number>();
    for (const e of edges) {
      degree.set(e.source, (degree.get(e.source) || 0) + 1);
      degree.set(e.target, (degree.get(e.target) || 0) + 1);
    }
    const sorted = [...nodes].sort((a, b) => (degree.get(b.id) || 0) - (degree.get(a.id) || 0));
    sorted.forEach((n, idx) => {
      if (idx === 0) {
        updateNodePosition(n.id, centerX, centerY);
        return;
      }
      const ring = idx <= 6 ? 1 : idx <= 18 ? 2 : 3;
      const ringRadius = ring * 135;
      const posInRing = idx <= 6 ? idx - 1 : idx <= 18 ? idx - 7 : idx - 19;
      const ringCount = ring === 1 ? Math.min(6, sorted.length - 1) : ring === 2 ? Math.min(12, sorted.length - 7) : Math.max(1, sorted.length - 19);
      const angle = (posInRing / Math.max(1, ringCount)) * Math.PI * 2 - Math.PI / 2;
      updateNodePosition(n.id, Math.round(centerX + Math.cos(angle) * ringRadius), Math.round(centerY + Math.sin(angle) * ringRadius));
    });
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const clientToSvgPoint = (clientX: number, clientY: number) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) {
      return { x: 480, y: 310, svgScale: 1 };
    }
    const svgScale = Math.max(0.1, Math.min(rect.width / 960, rect.height / 620));
    const offsetX = (rect.width - 960 * svgScale) / 2;
    const offsetY = (rect.height - 620 * svgScale) / 2;
    return {
      x: (clientX - rect.left - offsetX) / svgScale,
      y: (clientY - rect.top - offsetY) / svgScale,
      svgScale
    };
  };

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const { zoom: curZoom, pan: curPan } = zoomPanRef.current;
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      const nextZoom = Math.max(0.35, Math.min(3.0, Number((curZoom * factor).toFixed(3))));
      if (nextZoom === curZoom) return;
      const pt = clientToSvgPoint(e.clientX, e.clientY);
      const worldX = (pt.x - curPan.x) / curZoom;
      const worldY = (pt.y - curPan.y) / curZoom;
      setZoom(nextZoom);
      setPan({
        x: pt.x - worldX * nextZoom,
        y: pt.y - worldY * nextZoom
      });
    };
    el.addEventListener("wheel", handleWheel, { passive: false });
    return () => el.removeEventListener("wheel", handleWheel);
  }, [nodes.length]);

  const handleSvgPointerDownCapture = (e: React.PointerEvent<SVGSVGElement>) => {
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (activePointersRef.current.size >= 2) {
      setDraggingNode(null);
      setPanning(false);
      const pts = Array.from(activePointersRef.current.values()) as Array<{ x: number; y: number }>;
      const p1 = pts[0];
      const p2 = pts[1];
      const dist = Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y));
      const midSvg = clientToSvgPoint((p1.x + p2.x) / 2, (p1.y + p2.y) / 2);
      pinchStartRef.current = {
        dist,
        midSvgX: midSvg.x,
        midSvgY: midSvg.y,
        startZoom: zoomPanRef.current.zoom,
        startPanX: zoomPanRef.current.pan.x,
        startPanY: zoomPanRef.current.pan.y
      };
    }
  };

  const handleSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (activePointersRef.current.size >= 2) return;
    if (e.target === svgRef.current) {
      setPanning(true);
      pointerStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        panX: pan.x,
        panY: pan.y,
        nodeX: 0,
        nodeY: 0
      };
    }
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (activePointersRef.current.size >= 2 && pinchStartRef.current) {
      const pts = Array.from(activePointersRef.current.values()) as Array<{ x: number; y: number }>;
      const p1 = pts[0];
      const p2 = pts[1];
      const curDist = Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y));
      const curMid = clientToSvgPoint((p1.x + p2.x) / 2, (p1.y + p2.y) / 2);
      const st = pinchStartRef.current;
      const nextZoom = Math.max(0.35, Math.min(3.0, Number((st.startZoom * (curDist / st.dist)).toFixed(3))));
      const worldX = (st.midSvgX - st.startPanX) / st.startZoom;
      const worldY = (st.midSvgY - st.startPanY) / st.startZoom;
      setZoom(nextZoom);
      setPan({
        x: curMid.x - worldX * nextZoom,
        y: curMid.y - worldY * nextZoom
      });
      return;
    }

    const rect = svgRef.current?.getBoundingClientRect();
    const svgScale = rect ? Math.max(0.1, Math.min(rect.width / 960, rect.height / 620)) : 1;
    if (draggingNode) {
      const dx = (e.clientX - pointerStartRef.current.x) / (svgScale * zoom);
      const dy = (e.clientY - pointerStartRef.current.y) / (svgScale * zoom);
      updateNodePosition(draggingNode, Math.round(pointerStartRef.current.nodeX + dx), Math.round(pointerStartRef.current.nodeY + dy));
      return;
    }
    if (panning) {
      const dx = (e.clientX - pointerStartRef.current.x) / svgScale;
      const dy = (e.clientY - pointerStartRef.current.y) / svgScale;
      setPan({ x: pointerStartRef.current.panX + dx, y: pointerStartRef.current.panY + dy });
    }
  };

  const handleSvgPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchStartRef.current = null;
    }
    if (activePointersRef.current.size === 1) {
      const [remaining] = Array.from(activePointersRef.current.values()) as Array<{ x: number; y: number }>;
      pointerStartRef.current = {
        x: remaining.x,
        y: remaining.y,
        panX: zoomPanRef.current.pan.x,
        panY: zoomPanRef.current.pan.y,
        nodeX: 0,
        nodeY: 0
      };
      setDraggingNode(null);
      return;
    }
    setDraggingNode(null);
    setPanning(false);
  };

  const handleManualAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualLabel.trim()) return;
    const created = addManualNode({
      type: manualType,
      label: manualLabel.trim(),
      connectToNodeId: selectedNode?.id,
      relation: manualRelation.trim() || "TERKAIT_DENGAN"
    });
    setSelectedId(created.id);
    setManualLabel("");
    setShowAddForm(false);
  };

  const handleConnectExisting = () => {
    if (!selectedNode || !connectTargetId || selectedNode.id === connectTargetId) return;
    addManualEdge(selectedNode.id, connectTargetId, manualRelation.trim() || "TERHUBUNG_KE");
    setConnectTargetId("");
  };

  const exportGraphSvg = () => {
    if (!svgRef.current) return;
    const serializer = new XMLSerializer();
    const rawSvg = serializer.serializeToString(svgRef.current);
    downloadExportFile(`jst-graph-${Date.now()}.svg`, rawSvg, "image/svg+xml");
  };

  const exportGraphJson = () => {
    downloadExportFile(
      `jst-graph-${Date.now()}.json`,
      JSON.stringify({ exportedAt: new Date().toISOString(), nodes, edges }, null, 2),
      "application/json"
    );
  };

  return (
    <div className="space-y-5">
      {/* Live Seed & Pivot Bar */}
      <form onSubmit={handleSeedSubmit} className="tactical-card p-4 space-y-3">
        <div className="flex flex-col lg:flex-row gap-3">
          <select
            value={seedKind}
            onChange={(e) => setSeedKind(e.target.value as any)}
            aria-label="Tipe Seed Pivot"
            className="tactical-input lg:w-44 py-2.5 text-xs"
          >
            <option value="auto">Deteksi Otomatis</option>
            <option value="email">Target Email</option>
            <option value="username">Target Username</option>
            <option value="ip">Alamat IP</option>
            <option value="gaia">Google GAIA ID</option>
          </select>
          <input
            type="text"
            value={seedInput}
            onChange={(e) => setSeedInput(e.target.value)}
            placeholder="Masukkan Email, Username, IP, atau 21-digit GAIA ID untuk langsung membangun graf..."
            className="tactical-input flex-1 py-2.5 text-xs"
          />
          <button
            type="submit"
            disabled={pivoting || !seedInput.trim()}
            className="tactical-btn min-h-[42px] px-5 py-2.5 whitespace-nowrap shrink-0"
          >
            {pivoting ? <RefreshCw className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
            {pivoting ? "PIVOTING..." : "BANGUN GRAF LIVE"}
          </button>
        </div>

        {pivotMsg && (
          <div className="font-mono text-xs text-cyan-300 bg-cyan-500/10 border border-cyan-500/30 px-3 py-2">
            {pivotMsg}
          </div>
        )}
      </form>

      {/* Toolbar & Node Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-black/60 border border-cyber-border p-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setFilterType("all")}
            className={`px-2.5 py-1.5 font-mono text-[11px] uppercase border transition-colors cursor-pointer ${
              filterType === "all"
                ? "bg-cyber-red text-black border-cyber-red font-bold"
                : "border-cyber-border text-gray-300 hover:text-white"
            }`}
          >
            Semua ({nodes.length})
          </button>
          {(Object.keys(NODE_COLORS) as IntelNodeType[]).map((t) => {
            const count = nodes.filter((n) => n.type === t).length;
            if (count === 0) return null;
            return (
              <button
                key={t}
                type="button"
                onClick={() => setFilterType(t)}
                className={`px-2.5 py-1.5 font-mono text-[11px] uppercase border transition-colors cursor-pointer ${
                  filterType === t
                    ? "bg-white text-black border-white font-bold"
                    : "border-cyber-border text-gray-300 hover:text-white"
                }`}
              >
                {NODE_COLORS[t].label} ({count})
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="min-h-[36px] px-3 py-1.5 border border-cyber-border bg-black text-gray-200 hover:border-cyber-red hover:text-cyber-red flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="size-3.5" /> Tambah Node
          </button>
          <button
            type="button"
            onClick={handleAutoLayout}
            className="min-h-[36px] px-3 py-1.5 border border-cyber-border bg-black text-gray-200 hover:border-cyber-red hover:text-cyber-red flex items-center gap-1.5 cursor-pointer"
          >
            <GitBranch className="size-3.5" /> Auto-Layout
          </button>
          <button
            type="button"
            onClick={exportGraphJson}
            disabled={nodes.length === 0}
            className="min-h-[36px] px-3 py-1.5 border border-cyber-border bg-black text-gray-200 hover:border-cyber-red hover:text-cyber-red disabled:opacity-40 flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="size-3.5" /> JSON
          </button>
          <button
            type="button"
            onClick={exportGraphSvg}
            disabled={nodes.length === 0}
            className="min-h-[36px] px-3 py-1.5 border border-cyber-border bg-black text-gray-200 hover:border-cyber-red hover:text-cyber-red disabled:opacity-40 flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="size-3.5" /> SVG
          </button>
        </div>
      </div>

      {/* Add Manual Node Panel */}
      {showAddForm && (
        <form onSubmit={handleManualAdd} className="tactical-card p-4 grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block font-mono text-[11px] text-gray-400 uppercase mb-1">Tipe Entitas</label>
            <select
              value={manualType}
              onChange={(e) => setManualType(e.target.value as IntelNodeType)}
              className="tactical-input py-2 text-xs"
            >
              {(Object.keys(NODE_COLORS) as IntelNodeType[]).map((t) => (
                <option key={t} value={t}>
                  {NODE_COLORS[t].label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-mono text-[11px] text-gray-400 uppercase mb-1">Nilai / Label Entitas</label>
            <input
              type="text"
              value={manualLabel}
              onChange={(e) => setManualLabel(e.target.value)}
              placeholder="Contoh: target@domain.com"
              className="tactical-input py-2 text-xs"
            />
          </div>
          <div>
            <label className="block font-mono text-[11px] text-gray-400 uppercase mb-1">
              {selectedNode ? `Relasi dari "${selectedNode.label.slice(0, 18)}"` : "Label Relasi Opsional"}
            </label>
            <input
              type="text"
              value={manualRelation}
              onChange={(e) => setManualRelation(e.target.value)}
              placeholder="OWNS / LINKED_TO"
              className="tactical-input py-2 text-xs"
            />
          </div>
          <button type="submit" disabled={!manualLabel.trim()} className="tactical-btn min-h-[40px] py-2 text-xs">
            Simpan Node
          </button>
        </form>
      )}

      {/* Main Graph Viewport + Inspector Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-8 relative border border-cyber-border bg-[#070708] overflow-hidden min-h-[520px] flex flex-col">
          {/* Canvas Controls Overlay */}
          <div className="absolute top-3 right-3 z-20 flex items-center gap-1 bg-black/85 border border-cyber-border p-1 font-mono text-xs">
            <button
              type="button"
              onClick={() => {
                const nextZoom = Math.min(3.0, Number((zoom + 0.25).toFixed(2)));
                const worldX = (480 - pan.x) / zoom;
                const worldY = (310 - pan.y) / zoom;
                setZoom(nextZoom);
                setPan({ x: 480 - worldX * nextZoom, y: 310 - worldY * nextZoom });
              }}
              aria-label="Perbesar Graf"
              className="p-2 text-gray-300 hover:text-white cursor-pointer"
            >
              <ZoomIn className="size-4" />
            </button>
            <span className="px-2 text-[11px] text-gray-400 tabular-nums">{Math.round(zoom * 100)}%</span>
            <button
              type="button"
              onClick={() => {
                const nextZoom = Math.max(0.35, Number((zoom - 0.25).toFixed(2)));
                const worldX = (480 - pan.x) / zoom;
                const worldY = (310 - pan.y) / zoom;
                setZoom(nextZoom);
                setPan({ x: 480 - worldX * nextZoom, y: 310 - worldY * nextZoom });
              }}
              aria-label="Perkecil Graf"
              className="p-2 text-gray-300 hover:text-white cursor-pointer"
            >
              <ZoomOut className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
              aria-label="Reset Posisi Graf"
              className="p-2 text-gray-300 hover:text-white cursor-pointer"
            >
              <RotateCcw className="size-4" />
            </button>
          </div>

          {nodes.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center font-mono space-y-3">
              <GitBranch className="size-10 text-cyber-red/50" />
              <p className="text-sm text-white uppercase tracking-wider">Graf Entitas Masih Kosong</p>
              <p className="text-xs text-gray-400 max-w-md leading-relaxed">
                Masukkan Email, Username, IP, atau GAIA ID di kolom atas — atau klik tombol{" "}
                <strong className="text-gray-200">&quot;Kirim ke Graf &amp; Peta&quot;</strong> di menu Lacak Email, Intel
                Sosmed, atau Lacak IP untuk memvisualisasikan keterkaitan target.
              </p>
            </div>
          ) : (
            <svg
              ref={svgRef}
              viewBox="0 0 960 620"
              className="w-full h-[540px] touch-none select-none cursor-grab active:cursor-grabbing"
              onPointerDownCapture={handleSvgPointerDownCapture}
              onPointerDown={handleSvgPointerDown}
              onPointerMove={handleSvgPointerMove}
              onPointerUp={handleSvgPointerUp}
              onPointerCancel={handleSvgPointerUp}
              onPointerLeave={handleSvgPointerUp}
            >
              <defs>
                <pattern id="jst-grid" width="32" height="32" patternUnits="userSpaceOnUse">
                  <path d="M 32 0 L 0 0 0 32" fill="none" stroke="rgba(255,255,255,0.04)" strokeWidth="1" />
                </pattern>
                <marker id="jst-arrow" viewBox="0 0 10 10" refX="26" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="rgba(239,68,68,0.65)" />
                </marker>
              </defs>

              <rect width="960" height="620" fill="url(#jst-grid)" pointerEvents="none" />

              <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
                {/* Edges */}
                {(() => {
                  const visibleNodeMap = new Map<string, IntelNode>(visibleNodes.map((n) => [n.id, n]));
                  return visibleEdges.map((edge) => {
                    const src = visibleNodeMap.get(edge.source);
                    const dst = visibleNodeMap.get(edge.target);
                    if (!src || !dst) return null;
                  const isHighlighted = selectedNode && (selectedNode.id === src.id || selectedNode.id === dst.id);
                  const midX = (src.x + dst.x) / 2;
                  const midY = (src.y + dst.y) / 2;
                  return (
                    <g key={edge.id}>
                      <line
                        x1={src.x}
                        y1={src.y}
                        x2={dst.x}
                        y2={dst.y}
                        stroke={isHighlighted ? "#ef4444" : "rgba(163,163,163,0.35)"}
                        strokeWidth={isHighlighted ? 2 : 1.2}
                        markerEnd="url(#jst-arrow)"
                      />
                      <text
                        x={midX}
                        y={midY - 4}
                        textAnchor="middle"
                        fill={isHighlighted ? "#fca5a5" : "#737373"}
                        fontSize="8.5"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {edge.relation}
                      </text>
                    </g>
                  );
                  });
                })()}

                {/* Nodes */}
                {visibleNodes.map((node) => {
                  const style = NODE_COLORS[node.type] || NODE_COLORS.platform;
                  const isSel = selectedId === node.id;
                  const shortLabel = node.label.length > 22 ? `${node.label.slice(0, 20)}..` : node.label;
                  return (
                    <g
                      key={node.id}
                      transform={`translate(${node.x}, ${node.y})`}
                      className="cursor-pointer"
                      onPointerDown={(e) => {
                        if (activePointersRef.current.size >= 2) return;
                        e.stopPropagation();
                        setSelectedId(node.id);
                        setDraggingNode(node.id);
                        pointerStartRef.current = {
                          x: e.clientX,
                          y: e.clientY,
                          panX: pan.x,
                          panY: pan.y,
                          nodeX: node.x,
                          nodeY: node.y
                        };
                      }}
                    >
                      {isSel && <circle r={29} fill="none" stroke="#ffffff" strokeWidth={1.5} strokeDasharray="3 3" />}
                      <circle r={21} fill={style.fill} stroke={style.stroke} strokeWidth={isSel ? 2.5 : 1.8} />
                      <text
                        y={4}
                        textAnchor="middle"
                        fill="#ffffff"
                        fontSize="9"
                        fontWeight="bold"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {node.type.slice(0, 3).toUpperCase()}
                      </text>
                      <rect
                        x={-68}
                        y={25}
                        width={136}
                        height={18}
                        rx={2}
                        fill="rgba(10,10,10,0.88)"
                        stroke="rgba(38,38,38,0.9)"
                      />
                      <text
                        y={37}
                        textAnchor="middle"
                        fill="#fafafa"
                        fontSize="9.5"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {shortLabel}
                      </text>
                    </g>
                  );
                })}
              </g>
            </svg>
          )}

          {/* Legend */}
          <div className="border-t border-cyber-border bg-black/80 px-3 py-2 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px] text-gray-400">
            <span>Drag node untuk atur posisi · Klik node untuk Pivot Live · Total: {visibleNodes.length} node, {visibleEdges.length} relasi</span>
          </div>
        </div>

        {/* Right Node Inspector */}
        <div className="lg:col-span-4 tactical-card p-5 space-y-4 flex flex-col">
          <div className="flex items-center justify-between border-b border-cyber-border pb-3">
            <h3 className="font-mono text-sm text-white uppercase tracking-wider">Inspektor &amp; Pivot Node</h3>
            {selectedNode && (
              <button
                type="button"
                onClick={() => {
                  removeNodeAndEdges(selectedNode.id);
                  setSelectedId(null);
                }}
                className="text-xs font-mono text-gray-400 hover:text-cyber-red flex items-center gap-1 cursor-pointer"
                title="Hapus Node"
              >
                <Trash2 className="size-3.5" /> Hapus
              </button>
            )}
          </div>

          {!selectedNode ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center font-mono text-xs text-gray-400 py-8">
              <Search className="size-8 text-gray-600 mb-3" />
              <p>Klik salah satu node pada graf untuk melihat detail intelijen, relasi terhubung, dan mengeksekusi pivot langsung.</p>
            </div>
          ) : (
            <div className="space-y-4 font-mono text-xs flex-1 overflow-y-auto">
              <div className="bg-black/60 border border-cyber-border p-3.5 space-y-1.5">
                <div className="text-[11px] text-gray-400">
                  {NODE_COLORS[selectedNode.type].label} · Sumber: {selectedNode.source}
                </div>
                <div className="text-sm font-bold text-white break-all">{selectedNode.label}</div>
                {selectedNode.sublabel && <div className="text-gray-300">{selectedNode.sublabel}</div>}
                {selectedNode.url && (
                  <a
                    href={selectedNode.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-cyber-red hover:underline pt-1"
                  >
                    Buka Sumber <ExternalLink className="size-3.5" />
                  </a>
                )}
              </div>

              {/* Live One-Click Pivot Actions */}
              {(selectedNode.type === "email" ||
                selectedNode.type === "username" ||
                selectedNode.type === "ip" ||
                selectedNode.type === "gaia") && (
                <div className="space-y-2">
                  <div className="text-[11px] text-gray-400 uppercase tracking-wider">Eksekusi Pivot Live</div>
                  {selectedNode.type === "email" && (
                    <>
                      <button
                        type="button"
                        disabled={pivoting}
                        onClick={() => void runLivePivot(selectedNode.label, "email")}
                        className="w-full min-h-[40px] px-3 py-2 bg-cyber-red text-black font-bold uppercase text-[11px] hover:bg-white transition-colors flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <RefreshCw className={`size-3.5 ${pivoting ? "animate-spin" : ""}`} />
                        Reverse Email Lookup Mendalam
                      </button>
                      <button
                        type="button"
                        disabled={pivoting}
                        onClick={() => void runLivePivot(selectedNode.label, "gaia")}
                        className="w-full min-h-[40px] px-3 py-2 border border-cyber-border bg-black text-white hover:border-cyber-red uppercase text-[11px] transition-colors cursor-pointer"
                      >
                        Periksa Ekosistem Google &amp; Calendar
                      </button>
                    </>
                  )}
                  {selectedNode.type === "username" && (
                    <button
                      type="button"
                      disabled={pivoting}
                      onClick={() => void runLivePivot(selectedNode.label, "username")}
                      className="w-full min-h-[40px] px-3 py-2 bg-cyber-red text-black font-bold uppercase text-[11px] hover:bg-white transition-colors flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <RefreshCw className={`size-3.5 ${pivoting ? "animate-spin" : ""}`} />
                      Pivot Intel Sosmed &amp; Commit Email
                    </button>
                  )}
                  {selectedNode.type === "ip" && (
                    <button
                      type="button"
                      disabled={pivoting}
                      onClick={() => void runLivePivot(selectedNode.label, "ip")}
                      className="w-full min-h-[40px] px-3 py-2 bg-cyber-red text-black font-bold uppercase text-[11px] hover:bg-white transition-colors flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <RefreshCw className={`size-3.5 ${pivoting ? "animate-spin" : ""}`} />
                      Resolusi IP &amp; Plot ke Peta Spasial
                    </button>
                  )}
                  {selectedNode.type === "gaia" && (
                    <button
                      type="button"
                      disabled={pivoting}
                      onClick={() => void runLivePivot(selectedNode.label, "gaia")}
                      className="w-full min-h-[40px] px-3 py-2 bg-cyber-red text-black font-bold uppercase text-[11px] hover:bg-white transition-colors flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <RefreshCw className={`size-3.5 ${pivoting ? "animate-spin" : ""}`} />
                      Periksa Arsip Wayback GAIA ID
                    </button>
                  )}
                </div>
              )}

              {/* Connect to existing node */}
              {nodes.length > 1 && (
                <div className="space-y-2 border-t border-cyber-border pt-3">
                  <div className="text-[11px] text-gray-400 uppercase tracking-wider">Hubungkan ke Node Lain</div>
                  <div className="flex gap-2">
                    <select
                      value={connectTargetId}
                      onChange={(e) => setConnectTargetId(e.target.value)}
                      className="tactical-input py-2 text-xs flex-1"
                    >
                      <option value="">Pilih node tujuan...</option>
                      {nodes
                        .filter((n) => n.id !== selectedNode.id)
                        .map((n) => (
                          <option key={n.id} value={n.id}>
                            [{n.type.toUpperCase()}] {n.label}
                          </option>
                        ))}
                    </select>
                    <button
                      type="button"
                      disabled={!connectTargetId}
                      onClick={handleConnectExisting}
                      className="min-h-[38px] px-3 py-2 border border-cyber-border bg-black text-white hover:border-cyber-red disabled:opacity-40 cursor-pointer flex items-center justify-center"
                      title="Buat Relasi"
                      aria-label="Buat Relasi"
                    >
                      <Link2 className="size-4" />
                    </button>
                  </div>
                </div>
              )}

              {/* Connected Neighbors */}
              <div className="space-y-2 border-t border-cyber-border pt-3">
                <div className="text-[11px] text-gray-400 uppercase tracking-wider">
                  Relasi Terhubung ({selectedNeighbors.length})
                </div>
                {selectedNeighbors.length === 0 ? (
                  <p className="text-gray-500">Belum ada relasi keluar/masuk.</p>
                ) : (
                  <div className="space-y-1.5 max-h-56 overflow-y-auto">
                    {selectedNeighbors.map(({ edge, node, direction }) => (
                      <button
                        key={edge.id}
                        type="button"
                        onClick={() => setSelectedId(node.id)}
                        className="w-full text-left p-2.5 bg-black/50 border border-cyber-border hover:border-cyber-red/50 transition-colors cursor-pointer"
                      >
                        <div className="text-[11px] text-gray-400">
                          {direction} · {edge.relation}
                        </div>
                        <div className="text-white truncate">{node.label}</div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
