import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  MapPin,
  ZoomIn,
  ZoomOut,
  Compass,
  Navigation,
  Search,
  RefreshCw,
  Download,
  ExternalLink,
  Plus
} from "lucide-react";
import { GeoLocationPoint } from "../../types";
import { ingestIpIntel, upsertGeoPoint } from "../../services/investigationStore";
import { downloadExportFile, geocodeLocation, getIPInfo } from "../../services/osintService";

interface Props {
  locations: GeoLocationPoint[];
}

const TILE_SIZE = 256;
const VIEW_W = 860;
const VIEW_H = 500;

function lonToWorldX(lon: number, zoom: number): number {
  return ((lon + 180) / 360) * TILE_SIZE * Math.pow(2, zoom);
}

function latToWorldY(lat: number, zoom: number): number {
  const clamped = Math.max(-85.0511, Math.min(85.0511, lat));
  const rad = (clamped * Math.PI) / 180;
  const n = Math.log(Math.tan(Math.PI / 4 + rad / 2));
  return ((1 - n / Math.PI) / 2) * TILE_SIZE * Math.pow(2, zoom);
}

function worldXToLon(worldX: number, zoom: number): number {
  return (worldX / (TILE_SIZE * Math.pow(2, zoom))) * 360 - 180;
}

function worldYToLat(worldY: number, zoom: number): number {
  const n = Math.PI - (2 * Math.PI * worldY) / (TILE_SIZE * Math.pow(2, zoom));
  return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
}

function haversineKm(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const R = 6371;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLon = ((bLon - aLon) * Math.PI) / 180;
  const s1 =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((aLat * Math.PI) / 180) * Math.cos((bLat * Math.PI) / 180) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(s1), Math.sqrt(1 - s1));
}

const CATEGORY_COLOR: Record<GeoLocationPoint["category"], { color: string; label: string }> = {
  ip: { color: "#f59e0b", label: "IP Geo" },
  exif: { color: "#ef4444", label: "EXIF GPS" },
  profile: { color: "#38bdf8", label: "Profil/Kota" },
  calendar: { color: "#a78bfa", label: "Kalender" },
  manual: { color: "#34d399", label: "Manual" }
};

export default function GeospatialMapPanel({ locations }: Props) {
  // Default center: Indonesia archipelago
  const [center, setCenter] = useState<{ lat: number; lon: number }>({ lat: -2.5, lon: 117.0 });
  const [zoom, setZoom] = useState<number>(4);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showTrajectory, setShowTrajectory] = useState(true);
  const [tileMode, setTileMode] = useState<"dark" | "osm" | "satellite">("dark");

  const [queryInput, setQueryInput] = useState("");
  const [queryType, setQueryType] = useState<"place" | "ip" | "coords">("place");
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const dragRef = useRef<{ active: boolean; startX: number; startY: number; startWorldX: number; startWorldY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    startWorldX: 0,
    startWorldY: 0
  });
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(
    new Map<number, { x: number; y: number }>()
  );
  const pinchRef = useRef<{
    startDist: number;
    startZoom: number;
    anchorLat: number;
    anchorLon: number;
  } | null>(null);
  const mapStateRef = useRef({ center, zoom });
  mapStateRef.current = { center, zoom };
  const containerRef = useRef<HTMLDivElement | null>(null);

  const clientToViewPoint = (clientX: number, clientY: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) {
      return { vx: VIEW_W / 2, vy: VIEW_H / 2, scaleX: 1, scaleY: 1 };
    }
    return {
      vx: ((clientX - rect.left) / rect.width) * VIEW_W,
      vy: ((clientY - rect.top) / rect.height) * VIEW_H,
      scaleX: VIEW_W / rect.width,
      scaleY: VIEW_H / rect.height
    };
  };

  const applyAnchoredZoom = (anchorLat: number, anchorLon: number, anchorVx: number, anchorVy: number, rawNextZoom: number) => {
    const nextZoom = Math.max(2, Math.min(16, Number(rawNextZoom.toFixed(3))));
    const maxWorld = TILE_SIZE * Math.pow(2, nextZoom);
    const nextCenterWorldX = lonToWorldX(anchorLon, nextZoom) + VIEW_W / 2 - anchorVx;
    const nextCenterWorldY = latToWorldY(anchorLat, nextZoom) + VIEW_H / 2 - anchorVy;
    const clampedY = Math.max(0, Math.min(maxWorld, nextCenterWorldY));
    const rawLon = worldXToLon(nextCenterWorldX, nextZoom);
    const wrappedLon = ((((rawLon + 180) % 360) + 360) % 360) - 180;
    setZoom(nextZoom);
    setCenter({ lat: worldYToLat(clampedY, nextZoom), lon: wrappedLon });
  };

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const { center: curCenter, zoom: curZoom } = mapStateRef.current;
      const step = e.ctrlKey ? -e.deltaY * 0.012 : e.deltaY < 0 ? 0.35 : -0.35;
      const nextZoom = Math.max(2, Math.min(16, Number((curZoom + step).toFixed(3))));
      if (nextZoom === curZoom) return;
      const { vx, vy } = clientToViewPoint(e.clientX, e.clientY);
      const cwX = lonToWorldX(curCenter.lon, curZoom);
      const cwY = latToWorldY(curCenter.lat, curZoom);
      const anchorLon = worldXToLon(cwX - VIEW_W / 2 + vx, curZoom);
      const anchorLat = worldYToLat(cwY - VIEW_H / 2 + vy, curZoom);
      applyAnchoredZoom(anchorLat, anchorLon, vx, vy, nextZoom);
    };
    el.addEventListener("wheel", handleWheel, { passive: false });
    return () => el.removeEventListener("wheel", handleWheel);
  }, []);

  const centerWorld = useMemo(
    () => ({
      x: lonToWorldX(center.lon, zoom),
      y: latToWorldY(center.lat, zoom)
    }),
    [center, zoom]
  );

  const tileZoom = Math.max(2, Math.min(16, Math.floor(zoom)));
  const tileScale = Math.pow(2, zoom - tileZoom);
  const scaledTileSize = TILE_SIZE * tileScale;

  const visibleTiles = useMemo(() => {
    const numTiles = Math.pow(2, tileZoom);
    const minWorldX = centerWorld.x - VIEW_W / 2;
    const maxWorldX = centerWorld.x + VIEW_W / 2;
    const minWorldY = centerWorld.y - VIEW_H / 2;
    const maxWorldY = centerWorld.y + VIEW_H / 2;

    const minTx = Math.floor(minWorldX / scaledTileSize);
    const maxTx = Math.floor(maxWorldX / scaledTileSize);
    const minTy = Math.max(0, Math.floor(minWorldY / scaledTileSize));
    const maxTy = Math.min(numTiles - 1, Math.floor(maxWorldY / scaledTileSize));

    const tiles: { key: string; url: string; overlayUrl?: string; left: number; top: number; size: number }[] = [];
    for (let ty = minTy; ty <= maxTy; ty++) {
      for (let tx = minTx; tx <= maxTx; tx++) {
        const wrappedTx = ((tx % numTiles) + numTiles) % numTiles;
        const left = tx * scaledTileSize - minWorldX;
        const top = ty * scaledTileSize - minWorldY;
        const url =
          tileMode === "dark"
            ? `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/${tileZoom}/${ty}/${wrappedTx}`
            : tileMode === "satellite"
            ? `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${tileZoom}/${ty}/${wrappedTx}`
            : `https://tile.openstreetmap.org/${tileZoom}/${wrappedTx}/${ty}.png`;
        const overlayUrl =
          tileMode === "dark"
            ? `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/${tileZoom}/${ty}/${wrappedTx}`
            : undefined;
        tiles.push({ key: `${tileMode}-${tileZoom}-${tx}-${ty}`, url, overlayUrl, left, top, size: scaledTileSize + 0.6 });
      }
    }
    return tiles;
  }, [centerWorld, tileZoom, scaledTileSize, tileMode]);

  const plottedMarkers = useMemo(() => {
    const minWorldX = centerWorld.x - VIEW_W / 2;
    const minWorldY = centerWorld.y - VIEW_H / 2;
    return locations.map((loc, idx) => ({
      loc,
      idx,
      px: lonToWorldX(loc.lon, zoom) - minWorldX,
      py: latToWorldY(loc.lat, zoom) - minWorldY
    }));
  }, [locations, centerWorld, zoom]);

  const totalDistanceKm = useMemo(() => {
    if (locations.length < 2) return 0;
    let total = 0;
    for (let i = 1; i < locations.length; i++) {
      total += haversineKm(locations[i - 1].lat, locations[i - 1].lon, locations[i].lat, locations[i].lon);
    }
    return total;
  }, [locations]);

  const selectedLocation = useMemo(
    () => locations.find((l) => l.id === selectedId) || locations[locations.length - 1] || null,
    [locations, selectedId]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button")) return;
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size >= 2) {
      dragRef.current.active = false;
      const pts = Array.from(activePointersRef.current.values()) as Array<{ x: number; y: number }>;
      const p1 = pts[0];
      const p2 = pts[1];
      const startDist = Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y));
      const { vx, vy } = clientToViewPoint((p1.x + p2.x) / 2, (p1.y + p2.y) / 2);
      const { center: curCenter, zoom: curZoom } = mapStateRef.current;
      const cwX = lonToWorldX(curCenter.lon, curZoom);
      const cwY = latToWorldY(curCenter.lat, curZoom);
      pinchRef.current = {
        startDist,
        startZoom: curZoom,
        anchorLon: worldXToLon(cwX - VIEW_W / 2 + vx, curZoom),
        anchorLat: worldYToLat(cwY - VIEW_H / 2 + vy, curZoom)
      };
      return;
    }

    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      startWorldX: centerWorld.x,
      startWorldY: centerWorld.y
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (activePointersRef.current.size >= 2 && pinchRef.current) {
      const pts = Array.from(activePointersRef.current.values()) as Array<{ x: number; y: number }>;
      const p1 = pts[0];
      const p2 = pts[1];
      const curDist = Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y));
      const { vx, vy } = clientToViewPoint((p1.x + p2.x) / 2, (p1.y + p2.y) / 2);
      const st = pinchRef.current;
      const nextZoom = st.startZoom + Math.log2(curDist / st.startDist);
      applyAnchoredZoom(st.anchorLat, st.anchorLon, vx, vy, nextZoom);
      return;
    }

    if (!dragRef.current.active) return;
    const rect = containerRef.current?.getBoundingClientRect();
    const scaleX = rect ? VIEW_W / rect.width : 1;
    const scaleY = rect ? VIEW_H / rect.height : 1;
    const dx = (e.clientX - dragRef.current.startX) * scaleX;
    const dy = (e.clientY - dragRef.current.startY) * scaleY;
    const nextWorldX = dragRef.current.startWorldX - dx;
    const nextWorldY = dragRef.current.startWorldY - dy;
    const maxWorld = TILE_SIZE * Math.pow(2, zoom);
    const clampedY = Math.max(0, Math.min(maxWorld, nextWorldY));
    const rawLon = worldXToLon(nextWorldX, zoom);
    const wrappedLon = ((((rawLon + 180) % 360) + 360) % 360) - 180;
    setCenter({ lat: worldYToLat(clampedY, zoom), lon: wrappedLon });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchRef.current = null;
    }
    if (activePointersRef.current.size === 1) {
      const [remaining] = Array.from(activePointersRef.current.values()) as Array<{ x: number; y: number }>;
      const { center: curCenter, zoom: curZoom } = mapStateRef.current;
      dragRef.current = {
        active: true,
        startX: remaining.x,
        startY: remaining.y,
        startWorldX: lonToWorldX(curCenter.lon, curZoom),
        startWorldY: latToWorldY(curCenter.lat, curZoom)
      };
      return;
    }
    dragRef.current.active = false;
  };

  const handlePlotQuery = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = queryInput.trim();
    if (!q) return;
    setLoading(true);
    setStatusMsg(null);
    try {
      if (queryType === "coords") {
        const parts = q.split(/[\s,;]+/).map(Number);
        if (
          parts.length < 2 ||
          !Number.isFinite(parts[0]) ||
          !Number.isFinite(parts[1]) ||
          Math.abs(parts[0]) > 90 ||
          Math.abs(parts[1]) > 180
        ) {
          throw new Error("Koordinat harus valid: latitude (-90..90) dan longitude (-180..180). Contoh: -6.2088, 106.8456");
        }
        upsertGeoPoint({
          label: `Koordinat (${parts[0].toFixed(4)}, ${parts[1].toFixed(4)})`,
          category: "manual",
          lat: parts[0],
          lon: parts[1],
          timestamp: new Date().toISOString(),
          source: "Input Koordinat Manual"
        });
        setCenter({ lat: parts[0], lon: parts[1] });
        setZoom(11);
        setStatusMsg("Koordinat manual berhasil di-plot ke peta.");
      } else if (queryType === "ip") {
        const ipRes = await getIPInfo(q);
        ingestIpIntel(ipRes);
        const validIpCoords =
          typeof ipRes.latitude === "number" &&
          typeof ipRes.longitude === "number" &&
          Number.isFinite(ipRes.latitude) &&
          Number.isFinite(ipRes.longitude) &&
          Math.abs(ipRes.latitude) <= 90 &&
          Math.abs(ipRes.longitude) <= 180 &&
          !(ipRes.latitude === 0 && ipRes.longitude === 0);
        if (validIpCoords) {
          setCenter({ lat: ipRes.latitude!, lon: ipRes.longitude! });
          setZoom(10);
          setStatusMsg(`IP ${ipRes.ip} terpetakan di ${ipRes.city || "?"}, ${ipRes.country_name || "?"}.`);
        } else {
          setStatusMsg("IP berhasil diresolusi, namun koordinat tidak tersedia.");
        }
      } else {
        const hits = await geocodeLocation(q);
        if (hits.length === 0) {
          throw new Error(`Lokasi "${q}" tidak ditemukan pada indeks OpenStreetMap.`);
        }
        const top = hits[0];
        upsertGeoPoint({
          label: q,
          category: "profile",
          lat: top.lat,
          lon: top.lon,
          city: top.displayName.split(",")[0]?.trim(),
          country: top.displayName.split(",").pop()?.trim(),
          timestamp: new Date().toISOString(),
          source: "OSM Nominatim Geocoder",
          detail: top.displayName
        });
        setCenter({ lat: top.lat, lon: top.lon });
        setZoom(11);
        setStatusMsg(`Terpetakan: ${top.displayName}`);
      }
      setQueryInput("");
    } catch (err: any) {
      setStatusMsg(err?.response?.data?.error || err?.message || "Gagal memetakan lokasi.");
    } finally {
      setLoading(false);
    }
  };

  const fitAllPoints = () => {
    if (locations.length === 0) {
      setCenter({ lat: -2.5, lon: 117.0 });
      setZoom(4);
      return;
    }
    const avgLat = locations.reduce((acc, l) => acc + l.lat, 0) / locations.length;
    const avgLon = locations.reduce((acc, l) => acc + l.lon, 0) / locations.length;
    setCenter({ lat: avgLat, lon: avgLon });
    setZoom(locations.length === 1 ? 10 : 5);
  };

  return (
    <div className="space-y-5">
      {/* Plot / Geocode Input Bar */}
      <form onSubmit={handlePlotQuery} className="tactical-card p-4 space-y-3">
        <div className="flex flex-col lg:flex-row gap-3">
          <select
            value={queryType}
            onChange={(e) => setQueryType(e.target.value as any)}
            aria-label="Metode Plot Lokasi"
            className="tactical-input lg:w-48 py-2.5 text-xs"
          >
            <option value="place">Cari Kota / Alamat (OSM)</option>
            <option value="ip">Plot dari Alamat IP</option>
            <option value="coords">Koordinat Lat, Lon</option>
          </select>
          <input
            type="text"
            value={queryInput}
            onChange={(e) => setQueryInput(e.target.value)}
            placeholder={
              queryType === "coords"
                ? "Contoh: -6.2088, 106.8456"
                : queryType === "ip"
                ? "Contoh: 103.147.22.10"
                : "Nama kota/lokasi dari profil target (misal: Bandung, Indonesia)..."
            }
            className="tactical-input flex-1 py-2.5 text-xs"
          />
          <button
            type="submit"
            disabled={loading || !queryInput.trim()}
            className="tactical-btn min-h-[42px] px-5 py-2.5 whitespace-nowrap shrink-0"
          >
            {loading ? <RefreshCw className="size-4 animate-spin" /> : <Plus className="size-4" />}
            PLOT KE PETA
          </button>
        </div>
        {statusMsg && (
          <div className="font-mono text-xs text-cyan-300 bg-cyan-500/10 border border-cyan-500/30 px-3 py-2">
            {statusMsg}
          </div>
        )}
      </form>

      {/* Map Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-black/60 border border-cyber-border p-3 font-mono text-xs">
        <div className="flex flex-wrap items-center gap-4 text-gray-300 tabular-nums">
          <span>{locations.length} Titik Lokasi</span>
          {locations.length >= 2 && (
            <span>Total Jarak Lintasan: {totalDistanceKm.toFixed(1)} km</span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <button
            type="button"
            onClick={() => setShowTrajectory((v) => !v)}
            className={`min-h-[36px] px-3 py-1.5 border cursor-pointer ${
              showTrajectory ? "border-cyber-red bg-cyber-red/15 text-cyber-red" : "border-cyber-border text-gray-300"
            }`}
          >
            Garis Lintasan: {showTrajectory ? "ON" : "OFF"}
          </button>
          <button
            type="button"
            onClick={() =>
              setTileMode((m) => (m === "dark" ? "osm" : m === "osm" ? "satellite" : "dark"))
            }
            className="min-h-[36px] px-3 py-1.5 border border-cyber-border bg-black text-gray-200 hover:border-cyber-red cursor-pointer"
          >
            Layer: {tileMode === "dark" ? "Tactical Dark" : tileMode === "osm" ? "OSM Standard" : "Satelit"}
          </button>
          <button
            type="button"
            onClick={fitAllPoints}
            className="min-h-[36px] px-3 py-1.5 border border-cyber-border bg-black text-gray-200 hover:border-cyber-red flex items-center gap-1.5 cursor-pointer"
          >
            <Compass className="size-3.5" /> Fokus Semua
          </button>
          <button
            type="button"
            disabled={locations.length === 0}
            onClick={() =>
              downloadExportFile(
                `jst-geospatial-${Date.now()}.json`,
                JSON.stringify({ exportedAt: new Date().toISOString(), locations }, null, 2),
                "application/json"
              )
            }
            className="min-h-[36px] px-3 py-1.5 border border-cyber-border bg-black text-gray-200 hover:border-cyber-red disabled:opacity-40 flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="size-3.5" /> GeoJSON
          </button>
        </div>
      </div>

      {/* Map Viewport & Point List */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-8 relative border border-cyber-border bg-[#080a0d] overflow-hidden">
          {/* Zoom Overlay */}
          <div className="absolute top-3 right-3 z-20 flex items-center gap-1 bg-black/85 border border-cyber-border p-1 font-mono text-xs">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(16, Math.floor(z) + 1))}
              aria-label="Zoom In Peta"
              className="p-2 text-gray-200 hover:text-white cursor-pointer"
            >
              <ZoomIn className="size-4" />
            </button>
            <span className="px-2 text-[11px] text-gray-400 tabular-nums">
              Z{Number.isInteger(zoom) ? zoom : zoom.toFixed(1)}
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(2, Math.ceil(z) - 1))}
              aria-label="Zoom Out Peta"
              className="p-2 text-gray-200 hover:text-white cursor-pointer"
            >
              <ZoomOut className="size-4" />
            </button>
          </div>

          {/* Interactive Slippy Map Canvas */}
          <div
            ref={containerRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onPointerLeave={handlePointerUp}
            className="relative w-full aspect-[860/500] touch-none select-none cursor-grab active:cursor-grabbing overflow-hidden bg-[#0a0c10]"
          >
            {/* Fallback SVG coordinate graticule */}
            <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} className="absolute inset-0 w-full h-full pointer-events-none">
              <defs>
                <pattern id="map-graticule" width="64" height="64" patternUnits="userSpaceOnUse">
                  <path d="M 64 0 L 0 0 0 64" fill="none" stroke="rgba(239,68,68,0.08)" strokeWidth="1" />
                </pattern>
              </defs>
              <rect width={VIEW_W} height={VIEW_H} fill="url(#map-graticule)" />
            </svg>

            {/* Real Web Mercator Tile Layer */}
            <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} className="absolute inset-0 w-full h-full">
              {visibleTiles.map((tile) => (
                <React.Fragment key={tile.key}>
                  <image
                    href={tile.url}
                    x={tile.left}
                    y={tile.top}
                    width={tile.size}
                    height={tile.size}
                    preserveAspectRatio="none"
                  />
                  {tile.overlayUrl && (
                    <image
                      href={tile.overlayUrl}
                      x={tile.left}
                      y={tile.top}
                      width={tile.size}
                      height={tile.size}
                      preserveAspectRatio="none"
                    />
                  )}
                </React.Fragment>
              ))}

              {/* Trajectory Polyline */}
              {showTrajectory && plottedMarkers.length >= 2 && (
                <polyline
                  fill="none"
                  stroke="#ef4444"
                  strokeWidth="2"
                  strokeDasharray="6 4"
                  points={plottedMarkers.map((m) => `${m.px},${m.py}`).join(" ")}
                />
              )}

              {/* Markers */}
              {plottedMarkers.map(({ loc, idx, px, py }) => {
                if (px < -40 || px > VIEW_W + 40 || py < -40 || py > VIEW_H + 40) return null;
                const cat = CATEGORY_COLOR[loc.category];
                const isSel = selectedLocation?.id === loc.id;
                return (
                  <g
                    key={loc.id}
                    transform={`translate(${px}, ${py})`}
                    className="cursor-pointer"
                    onClick={() => setSelectedId(loc.id)}
                  >
                    {isSel && <circle r={24} fill="rgba(239,68,68,0.16)" stroke={cat.color} strokeWidth={1.5} />}
                    <circle r={11} fill="#0a0a0a" stroke={cat.color} strokeWidth={2.2} />
                    <text
                      y={3.5}
                      textAnchor="middle"
                      fill="#ffffff"
                      fontSize="9"
                      fontWeight="bold"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {idx + 1}
                    </text>
                  </g>
                );
              })}
            </svg>

            {/* Selected Floating Callout */}
            {selectedLocation && (
              <div className="absolute bottom-3 left-3 right-3 sm:right-auto sm:max-w-sm bg-black/90 border border-cyber-border p-3 font-mono text-xs z-20 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-cyber-red font-bold uppercase">{selectedLocation.label}</span>
                  <span className="text-[11px] text-gray-400">{CATEGORY_COLOR[selectedLocation.category].label}</span>
                </div>
                <div className="text-[11px] text-gray-300 tabular-nums">
                  {selectedLocation.lat.toFixed(5)}, {selectedLocation.lon.toFixed(5)} · {selectedLocation.source}
                </div>
                {selectedLocation.detail && <div className="text-[11px] text-gray-400 truncate">{selectedLocation.detail}</div>}
                <a
                  href={`https://www.google.com/maps?q=${selectedLocation.lat},${selectedLocation.lon}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] text-cyan-300 hover:underline pt-0.5"
                >
                  Buka Google Maps <ExternalLink className="size-3" />
                </a>
              </div>
            )}
          </div>

          <div className="border-t border-cyber-border bg-black/80 px-3 py-2 flex justify-between font-mono text-[11px] text-gray-400 tabular-nums">
            <span>Pusat Peta: {center.lat.toFixed(4)}, {center.lon.toFixed(4)}</span>
            <span>Esri Dark / Satelit &amp; OpenStreetMap Web Mercator</span>
          </div>
        </div>

        {/* Location List Sidebar */}
        <div className="lg:col-span-4 tactical-card p-5 space-y-4 flex flex-col">
          <div className="flex items-center justify-between border-b border-cyber-border pb-3">
            <h3 className="font-mono text-sm text-white uppercase tracking-wider flex items-center gap-2">
              <Navigation className="size-4 text-cyber-red" /> Jejak Titik Spasial
            </h3>
          </div>

          {locations.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center font-mono text-xs text-gray-400 py-8">
              <MapPin className="size-8 text-gray-600 mb-3" />
              <p>Belum ada koordinat di peta. Gunakan form di atas untuk geocode nama kota/IP, atau kirim hasil dari Lacak IP dan Cek Metadata EXIF.</p>
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
              {locations.map((loc, idx) => {
                const cat = CATEGORY_COLOR[loc.category];
                const isSel = selectedLocation?.id === loc.id;
                return (
                  <button
                    key={loc.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(loc.id);
                      setCenter({ lat: loc.lat, lon: loc.lon });
                      setZoom(11);
                    }}
                    className={`w-full text-left p-3 border transition-colors font-mono text-xs cursor-pointer ${
                      isSel
                        ? "border-cyber-red bg-cyber-red/10"
                        : "border-cyber-border bg-black/50 hover:border-cyber-red/50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-white truncate">
                        {idx + 1}. {loc.label}
                      </span>
                      <span className="text-[11px] shrink-0" style={{ color: cat.color }}>
                        {cat.label}
                      </span>
                    </div>
                    <div className="text-[11px] text-gray-400 tabular-nums mt-1">
                      {loc.lat.toFixed(4)}, {loc.lon.toFixed(4)}
                    </div>
                    {loc.detail && <div className="text-[11px] text-gray-400 truncate mt-0.5">{loc.detail}</div>}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
