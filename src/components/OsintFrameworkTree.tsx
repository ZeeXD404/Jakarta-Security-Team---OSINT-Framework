import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  GitFork,
  ListTree,
  Maximize2,
  Search,
  X,
  ZoomIn,
  ZoomOut,
  ArrowUpRight
} from 'lucide-react';
import {
  FRAMEWORK_LEGEND,
  FrameworkTargetSubTab,
  FrameworkTargetTab,
  OSINT_FRAMEWORK_TREE,
  OsintTreeNode,
  collectCategoryIds,
  countLeafModules
} from '../data/osintFrameworkTree';
import { cn } from '../lib/utils';

interface SelectModulePayload {
  tab: FrameworkTargetTab;
  subTab?: FrameworkTargetSubTab;
}

interface OsintFrameworkTreeProps {
  activeTab?: FrameworkTargetTab;
  activeSubTab?: FrameworkTargetSubTab;
  onSelectModule: (payload: SelectModulePayload) => void;
}

interface PositionedNode {
  node: OsintTreeNode;
  depth: number;
  x: number;
  y: number;
  parentX?: number;
  parentY?: number;
  hasChildren: boolean;
  isExpanded: boolean;
  isMatch: boolean;
}

interface TreeLayoutResult {
  nodes: PositionedNode[];
  width: number;
  height: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

const DEPTH_X_STEP = [0, 290, 610, 900];
const ROW_STEP = 38;
const PADDING_X = 48;
const PADDING_Y = 44;

function matchesQuery(node: OsintTreeNode, q: string): boolean {
  if (!q) return false;
  const hay = [
    node.name,
    node.description,
    node.marker ? `(${node.marker})` : '',
    ...(node.keywords ?? [])
  ]
    .join(' ')
    .toLowerCase();
  return hay.includes(q);
}

function filterTreeByQuery(node: OsintTreeNode, q: string): OsintTreeNode | null {
  if (!q) return node;
  const selfMatch = matchesQuery(node, q);
  if (!node.children || node.children.length === 0) {
    return selfMatch ? node : null;
  }
  if (selfMatch) {
    return node;
  }
  const matchedChildren = node.children
    .map((c) => filterTreeByQuery(c, q))
    .filter((c): c is OsintTreeNode => c !== null);
  if (matchedChildren.length === 0) return null;
  return {
    ...node,
    children: matchedChildren
  };
}

function computeTreeLayout(
  root: OsintTreeNode,
  expandedIds: Set<string>,
  query: string
): TreeLayoutResult {
  const leafUnits = new Map<string, number>();

  function measureUnits(node: OsintTreeNode): number {
    const hasChildren = Boolean(node.children && node.children.length > 0);
    const isExpanded = hasChildren && expandedIds.has(node.id);
    if (!hasChildren || !isExpanded || !node.children) {
      leafUnits.set(node.id, 1);
      return 1;
    }
    let total = 0;
    for (const child of node.children) {
      total += measureUnits(child);
    }
    const units = Math.max(1, total);
    leafUnits.set(node.id, units);
    return units;
  }

  measureUnits(root);

  const positioned: PositionedNode[] = [];

  function assignPositions(
    node: OsintTreeNode,
    depth: number,
    startUnit: number,
    parentX?: number,
    parentY?: number
  ) {
    const units = leafUnits.get(node.id) ?? 1;
    const centerUnit = startUnit + (units - 1) / 2;
    const x = PADDING_X + (DEPTH_X_STEP[depth] ?? depth * 300);
    const y = PADDING_Y + centerUnit * ROW_STEP;
    const hasChildren = Boolean(node.children && node.children.length > 0);
    const isExpanded = hasChildren && expandedIds.has(node.id);

    positioned.push({
      node,
      depth,
      x,
      y,
      parentX,
      parentY,
      hasChildren,
      isExpanded,
      isMatch: matchesQuery(node, query)
    });

    if (isExpanded && node.children) {
      let cursor = startUnit;
      for (const child of node.children) {
        const childUnits = leafUnits.get(child.id) ?? 1;
        assignPositions(child, depth + 1, cursor, x, y);
        cursor += childUnits;
      }
    }
  }

  assignPositions(root, 0, 0);

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const item of positioned) {
    if (item.x < minX) minX = item.x;
    const estimatedLabelEnd =
      item.x + (item.depth === 0 ? 220 : item.depth === 1 ? 265 : 340);
    if (estimatedLabelEnd > maxX) maxX = estimatedLabelEnd;
    if (item.y - 24 < minY) minY = item.y - 24;
    if (item.y + 24 > maxY) maxY = item.y + 24;
  }

  if (!Number.isFinite(minX)) {
    minX = 0;
    maxX = 900;
    minY = 0;
    maxY = 500;
  }

  return {
    nodes: positioned,
    width: Math.max(760, maxX + PADDING_X),
    height: Math.max(420, maxY + PADDING_Y),
    minX: Math.max(0, minX - 24),
    maxX: maxX + PADDING_X,
    minY: Math.max(0, minY - 12),
    maxY: maxY + PADDING_Y
  };
}

function getMarkerClass(code?: string): string {
  switch (code) {
    case 'L':
      return 'text-cyber-red';
    case 'O':
      return 'text-emerald-400';
    case 'D':
      return 'text-amber-400';
    case 'G':
      return 'text-sky-400';
    case 'B':
      return 'text-violet-400';
    default:
      return 'text-gray-400';
  }
}

export default function OsintFrameworkTree({
  activeTab,
  activeSubTab,
  onSelectModule
}: OsintFrameworkTreeProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'diagram' | 'outline'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'outline' : 'diagram'
  );
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => {
    const initial = new Set<string>(['root']);
    // Default expand top 3 core intelligence categories like an active OSINT tree
    initial.add('cat-username-social');
    initial.add('cat-email-leak');
    initial.add('cat-domain-ip-url');
    return initial;
  });
  const [hoveredNode, setHoveredNode] = useState<OsintTreeNode | null>(null);

  // Diagram pan & zoom state (wheel, buttons, and two-finger pinch)
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const zoomPanRef = useRef({ zoom: 1, pan: { x: 0, y: 0 } });
  zoomPanRef.current = { zoom, pan };

  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const singleDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origPanX: number;
    origPanY: number;
  } | null>(null);
  const pinchStartRef = useRef<{
    dist: number;
    zoom: number;
    anchorWorldX: number;
    anchorWorldY: number;
  } | null>(null);
  const movedDuringPointerRef = useRef(false);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredTree = useMemo(() => {
    if (!normalizedQuery) return OSINT_FRAMEWORK_TREE;
    return (
      filterTreeByQuery(OSINT_FRAMEWORK_TREE, normalizedQuery) ?? {
        ...OSINT_FRAMEWORK_TREE,
        children: []
      }
    );
  }, [normalizedQuery]);

  const effectiveExpandedIds = useMemo(() => {
    if (!normalizedQuery) return expandedIds;
    return new Set(collectCategoryIds(filteredTree));
  }, [normalizedQuery, expandedIds, filteredTree]);

  const layout = useMemo(
    () => computeTreeLayout(filteredTree, effectiveExpandedIds, normalizedQuery),
    [filteredTree, effectiveExpandedIds, normalizedQuery]
  );

  const fitTreeToViewport = useCallback(() => {
    const el = viewportRef.current;
    if (!el) {
      setZoom(1);
      setPan({ x: 0, y: 0 });
      return;
    }
    const vw = el.clientWidth;
    const vh = el.clientHeight;
    if (vw <= 0 || vh <= 0) return;

    const contentW = Math.max(420, layout.width);
    const contentH = Math.max(300, layout.height);
    const scaleX = (vw - 24) / contentW;
    const scaleY = (vh - 24) / contentH;
    const nextZoom = Math.min(1.08, Math.max(0.42, Math.min(scaleX, scaleY)));
    const nextPanX = Math.max(8, (vw - contentW * nextZoom) / 2);
    const nextPanY = Math.max(8, (vh - contentH * nextZoom) / 2);
    setZoom(nextZoom);
    setPan({ x: nextPanX, y: nextPanY });
  }, [layout.width, layout.height]);

  useEffect(() => {
    if (viewMode !== 'diagram') return;
    const timer = window.setTimeout(() => {
      fitTreeToViewport();
    }, 30);
    return () => window.clearTimeout(timer);
  }, [viewMode, fitTreeToViewport]);

  // Non-passive wheel zoom anchored to cursor
  useEffect(() => {
    const el = viewportRef.current;
    if (!el || viewMode !== 'diagram') return;

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const localX = e.clientX - rect.left;
      const localY = e.clientY - rect.top;
      const { zoom: curZoom, pan: curPan } = zoomPanRef.current;
      const factor = e.deltaY < 0 ? 1.1 : 0.9;
      const nextZoom = Math.min(2.4, Math.max(0.35, curZoom * factor));
      const worldX = (localX - curPan.x) / curZoom;
      const worldY = (localY - curPan.y) / curZoom;
      setZoom(nextZoom);
      setPan({
        x: localX - worldX * nextZoom,
        y: localY - worldY * nextZoom
      });
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [viewMode]);

  const handleViewportPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    movedDuringPointerRef.current = false;

    if (activePointersRef.current.size === 2) {
      singleDragRef.current = null;
      const pts = Array.from(activePointersRef.current.values()) as Array<{ x: number; y: number }>;
      const rect = viewportRef.current?.getBoundingClientRect();
      if (!rect) return;
      const midX = (pts[0].x + pts[1].x) / 2 - rect.left;
      const midY = (pts[0].y + pts[1].y) / 2 - rect.top;
      const dist = Math.max(12, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const { zoom: curZoom, pan: curPan } = zoomPanRef.current;
      pinchStartRef.current = {
        dist,
        zoom: curZoom,
        anchorWorldX: (midX - curPan.x) / curZoom,
        anchorWorldY: (midY - curPan.y) / curZoom
      };
      return;
    }

    if (activePointersRef.current.size === 1) {
      // Only start canvas drag if target isn't a button
      const targetEl = e.target as HTMLElement;
      if (targetEl.closest('[data-tree-interactive="true"]')) {
        return;
      }
      singleDragRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        origPanX: zoomPanRef.current.pan.x,
        origPanY: zoomPanRef.current.pan.y
      };
    }
  };

  const handleViewportPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!activePointersRef.current.has(e.pointerId)) return;
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 2 && pinchStartRef.current) {
      const pts = Array.from(activePointersRef.current.values()) as Array<{ x: number; y: number }>;
      const rect = viewportRef.current?.getBoundingClientRect();
      if (!rect) return;
      const midX = (pts[0].x + pts[1].x) / 2 - rect.left;
      const midY = (pts[0].y + pts[1].y) / 2 - rect.top;
      const dist = Math.max(12, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const ratio = dist / pinchStartRef.current.dist;
      const nextZoom = Math.min(2.4, Math.max(0.35, pinchStartRef.current.zoom * ratio));
      movedDuringPointerRef.current = true;
      setZoom(nextZoom);
      setPan({
        x: midX - pinchStartRef.current.anchorWorldX * nextZoom,
        y: midY - pinchStartRef.current.anchorWorldY * nextZoom
      });
      return;
    }

    if (
      activePointersRef.current.size === 1 &&
      singleDragRef.current &&
      singleDragRef.current.pointerId === e.pointerId
    ) {
      const dx = e.clientX - singleDragRef.current.startX;
      const dy = e.clientY - singleDragRef.current.startY;
      if (Math.hypot(dx, dy) > 4) {
        movedDuringPointerRef.current = true;
      }
      setPan({
        x: singleDragRef.current.origPanX + dx,
        y: singleDragRef.current.origPanY + dy
      });
    }
  };

  const handleViewportPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchStartRef.current = null;
    }
    if (activePointersRef.current.size === 1) {
      const entry = activePointersRef.current.entries().next().value as
        | [number, { x: number; y: number }]
        | undefined;
      if (entry) {
        singleDragRef.current = {
          pointerId: entry[0],
          startX: entry[1].x,
          startY: entry[1].y,
          origPanX: zoomPanRef.current.pan.x,
          origPanY: zoomPanRef.current.pan.y
        };
      }
    } else if (activePointersRef.current.size === 0) {
      singleDragRef.current = null;
    }
  };

  const adjustZoomCenter = (factor: number) => {
    const el = viewportRef.current;
    const { zoom: curZoom, pan: curPan } = zoomPanRef.current;
    const nextZoom = Math.min(2.4, Math.max(0.35, curZoom * factor));
    if (!el) {
      setZoom(nextZoom);
      return;
    }
    const cx = el.clientWidth / 2;
    const cy = el.clientHeight / 2;
    const worldX = (cx - curPan.x) / curZoom;
    const worldY = (cy - curPan.y) / curZoom;
    setZoom(nextZoom);
    setPan({
      x: cx - worldX * nextZoom,
      y: cy - worldY * nextZoom
    });
  };

  const toggleCategory = (id: string) => {
    if (id === 'root') return;
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const expandAll = () => {
    setExpandedIds(new Set(collectCategoryIds(OSINT_FRAMEWORK_TREE)));
  };

  const collapseAll = () => {
    setExpandedIds(new Set(['root']));
  };

  const handleNodeClick = (node: OsintTreeNode) => {
    if (movedDuringPointerRef.current) return;
    if (node.children && node.children.length > 0) {
      toggleCategory(node.id);
      return;
    }
    if (node.tab) {
      onSelectModule({ tab: node.tab, subTab: node.subTab });
    }
  };

  const totalModules = useMemo(() => countLeafModules(OSINT_FRAMEWORK_TREE), []);
  const categoryCount = OSINT_FRAMEWORK_TREE.children?.length ?? 0;

  return (
    <div className="space-y-4">
      {/* Header & Controls Strip */}
      <div className="bg-black/80 border border-cyber-border p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <GitFork className="size-5 text-cyber-red shrink-0" />
              <h2 className="text-lg sm:text-xl font-sans font-bold tracking-wider uppercase text-white">
                JSTeam OSINT Framework
              </h2>
            </div>
            <p className="text-xs font-mono text-gray-400">
              {categoryCount} cabang kategori · {totalModules} modul aktif · Klik cabang untuk membuka sub-menu, klik modul untuk menjalankan.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Search Box */}
            <div className="relative flex-1 sm:flex-initial sm:w-64">
              <Search className="size-3.5 text-gray-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari modul atau target..."
                aria-label="Cari modul OSINT Framework"
                className="w-full min-h-[40px] pl-9 pr-8 py-2 bg-cyber-bg border border-cyber-border text-xs font-mono text-gray-100 placeholder:text-gray-500 focus:outline-none focus:border-cyber-red"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Hapus pencarian"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-white cursor-pointer"
                >
                  <X className="size-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={expandAll}
              className="min-h-[40px] px-3 py-2 bg-black border border-cyber-border hover:border-cyber-red text-xs font-mono text-gray-200 flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
            >
              <ChevronsUpDown className="size-3.5 text-cyber-red" />
              <span>Buka Semua</span>
            </button>

            <button
              type="button"
              onClick={collapseAll}
              className="min-h-[40px] px-3 py-2 bg-black border border-cyber-border hover:border-cyber-red text-xs font-mono text-gray-200 flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
            >
              <ChevronsDownUp className="size-3.5 text-gray-400" />
              <span>Tutup Semua</span>
            </button>

            <div className="flex items-center border border-cyber-border bg-black p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('diagram')}
                className={cn(
                  'min-h-[36px] px-2.5 py-1 text-xs font-mono flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors',
                  viewMode === 'diagram'
                    ? 'bg-cyber-red text-black font-bold'
                    : 'text-gray-400 hover:text-white'
                )}
              >
                <GitFork className="size-3.5" />
                <span>Diagram</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('outline')}
                className={cn(
                  'min-h-[36px] px-2.5 py-1 text-xs font-mono flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors',
                  viewMode === 'outline'
                    ? 'bg-cyber-red text-black font-bold'
                    : 'text-gray-400 hover:text-white'
                )}
              >
                <ListTree className="size-3.5" />
                <span>Daftar Pohon</span>
              </button>
            </div>
          </div>
        </div>

        {/* OSINT Framework Notation Legend */}
        <div className="pt-3 border-t border-cyber-border/70 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] font-mono text-gray-400">
          <span className="text-gray-500 uppercase tracking-wider">Legenda Notasi:</span>
          {FRAMEWORK_LEGEND.map((item) => (
            <span key={item.code} title={item.description} className="inline-flex items-center gap-1.5">
              <span className={cn('font-bold', getMarkerClass(item.code))}>{item.label.split(' ')[0]}</span>
              <span className="text-gray-300">{item.label.slice(4)}</span>
            </span>
          ))}
        </div>
      </div>

      {/* Main Tree Presentation */}
      {viewMode === 'diagram' ? (
        <div className="relative border border-cyber-border bg-[#060606] overflow-hidden">
          {/* Diagram Zoom Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-cyber-border bg-black/90 text-[11px] font-mono">
            <div className="text-gray-400 flex items-center gap-2">
              <span className="inline-block size-2.5 rounded-full bg-cyber-red border border-red-300" />
              <span>Kategori (klik buka/tutup)</span>
              <span className="text-gray-600">·</span>
              <span className="inline-block size-2.5 rounded-full bg-black border-2 border-gray-300" />
              <span>Modul (klik jalankan)</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-gray-400 tabular-nums mr-1">{Math.round(zoom * 100)}%</span>
              <button
                type="button"
                onClick={() => adjustZoomCenter(1.18)}
                aria-label="Perbesar diagram"
                className="min-h-[34px] min-w-[34px] flex items-center justify-center border border-cyber-border bg-black text-gray-200 hover:border-cyber-red cursor-pointer"
              >
                <ZoomIn className="size-3.5" />
              </button>
              <button
                type="button"
                onClick={() => adjustZoomCenter(0.84)}
                aria-label="Perkecil diagram"
                className="min-h-[34px] min-w-[34px] flex items-center justify-center border border-cyber-border bg-black text-gray-200 hover:border-cyber-red cursor-pointer"
              >
                <ZoomOut className="size-3.5" />
              </button>
              <button
                type="button"
                onClick={fitTreeToViewport}
                className="min-h-[34px] px-2.5 flex items-center gap-1 border border-cyber-border bg-black text-gray-200 hover:border-cyber-red cursor-pointer whitespace-nowrap"
              >
                <Maximize2 className="size-3" />
                <span>Fit</span>
              </button>
            </div>
          </div>

          {/* Interactive Pan/Pinch-Zoom SVG Tree Canvas */}
          <div
            ref={viewportRef}
            onPointerDown={handleViewportPointerDown}
            onPointerMove={handleViewportPointerMove}
            onPointerUp={handleViewportPointerEnd}
            onPointerCancel={handleViewportPointerEnd}
            style={{ touchAction: 'none' }}
            className="relative w-full h-[560px] sm:h-[640px] cursor-grab active:cursor-grabbing select-none overflow-hidden"
          >
            {layout.nodes.length <= 1 && normalizedQuery ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-6">
                <p className="font-mono text-sm text-gray-300">
                  Tidak ada modul yang cocok dengan "{searchQuery}".
                </p>
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="mt-3 min-h-[40px] px-4 py-2 border border-cyber-red text-cyber-red font-mono text-xs uppercase hover:bg-cyber-red hover:text-black transition-colors cursor-pointer"
                >
                  Reset Pencarian
                </button>
              </div>
            ) : (
              <svg
                className="w-full h-full block"
                aria-label="Diagram Pohon OSINT Framework"
              >
                <defs>
                  <pattern
                    id="osint-tree-grid"
                    width="32"
                    height="32"
                    patternUnits="userSpaceOnUse"
                  >
                    <path
                      d="M 32 0 L 0 0 0 32"
                      fill="none"
                      stroke="rgba(255,255,255,0.03)"
                      strokeWidth="1"
                    />
                  </pattern>
                </defs>
                <rect width="100%" height="100%" fill="url(#osint-tree-grid)" />

                <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
                  {/* Cubic Bezier Connectors (osintframework.com style) */}
                  {layout.nodes.map((item) => {
                    if (item.parentX === undefined || item.parentY === undefined) return null;
                    const midX = (item.parentX + item.x) / 2;
                    const d = `M ${item.parentX} ${item.parentY} C ${midX} ${item.parentY}, ${midX} ${item.y}, ${item.x} ${item.y}`;
                    const isActiveBranch =
                      hoveredNode?.id === item.node.id ||
                      (item.node.tab &&
                        item.node.tab === activeTab &&
                        (!item.node.subTab || item.node.subTab === activeSubTab));

                    return (
                      <path
                        key={`edge-${item.node.id}`}
                        d={d}
                        fill="none"
                        stroke={isActiveBranch ? '#ef4444' : '#3a3a3a'}
                        strokeWidth={isActiveBranch ? 2 : 1.35}
                        className="transition-colors duration-150"
                      />
                    );
                  })}

                  {/* Nodes */}
                  {layout.nodes.map((item) => {
                    const isSelected =
                      Boolean(item.node.tab) &&
                      item.node.tab === activeTab &&
                      (!item.node.subTab || item.node.subTab === activeSubTab);
                    const isHovered = hoveredNode?.id === item.node.id;
                    const childCount = item.node.children?.length ?? 0;

                    return (
                      <g
                        key={item.node.id}
                        transform={`translate(${item.x}, ${item.y})`}
                        data-tree-interactive="true"
                        onClick={() => handleNodeClick(item.node)}
                        onMouseEnter={() => setHoveredNode(item.node)}
                        onMouseLeave={() =>
                          setHoveredNode((prev) => (prev?.id === item.node.id ? null : prev))
                        }
                        className="cursor-pointer group"
                      >
                        {/* Invisible wide hit-box for comfortable touch & click */}
                        <rect
                          x={-16}
                          y={-15}
                          width={item.depth === 0 ? 225 : item.depth === 1 ? 260 : 340}
                          height={30}
                          fill="transparent"
                        />

                        {/* Node Circle: Filled for expandable categories, Hollow for leaf modules */}
                        {item.hasChildren ? (
                          <circle
                            r={item.depth === 0 ? 7.5 : 6.2}
                            fill={item.isExpanded ? '#ef4444' : '#991b1b'}
                            stroke={isHovered ? '#ffffff' : '#f87171'}
                            strokeWidth={1.6}
                          />
                        ) : (
                          <circle
                            r={5.4}
                            fill={isSelected ? '#ef4444' : '#060606'}
                            stroke={isSelected || isHovered ? '#ef4444' : '#d4d4d8'}
                            strokeWidth={1.7}
                          />
                        )}

                        {/* Label */}
                        <text
                          x={item.depth === 0 ? 15 : 13}
                          y={4}
                          className={cn(
                            'font-mono select-none transition-colors',
                            item.depth === 0
                              ? 'text-[13px] font-bold fill-white'
                              : item.hasChildren
                                ? 'text-[12px] font-semibold fill-gray-100'
                                : isSelected
                                  ? 'text-[12px] font-bold fill-cyber-red'
                                  : isHovered
                                    ? 'text-[12px] fill-white'
                                    : 'text-[12px] fill-gray-300'
                          )}
                        >
                          {item.node.name}
                          {item.hasChildren && item.depth > 0 ? ` [${childCount}]` : ''}
                          {item.node.marker ? ` (${item.node.marker})` : ''}
                        </text>
                      </g>
                    );
                  })}
                </g>
              </svg>
            )}
          </div>

          {/* Bottom Inspector Strip for Hovered / Active Node */}
          <div className="border-t border-cyber-border bg-black/95 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 min-h-[54px]">
            {hoveredNode ? (
              <>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-white truncate">
                      {hoveredNode.name}
                    </span>
                    {hoveredNode.marker && (
                      <span className={cn('font-mono text-xs font-bold', getMarkerClass(hoveredNode.marker))}>
                        ({hoveredNode.marker})
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-mono text-gray-400 truncate">
                    {hoveredNode.description}
                  </p>
                </div>
                {hoveredNode.tab && (
                  <button
                    type="button"
                    onClick={() =>
                      onSelectModule({ tab: hoveredNode.tab!, subTab: hoveredNode.subTab })
                    }
                    className="min-h-[36px] px-3 py-1.5 bg-cyber-red text-black font-mono text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer"
                  >
                    <span>Buka Modul</span>
                    <ArrowUpRight className="size-3.5" />
                  </button>
                )}
              </>
            ) : (
              <p className="text-xs font-mono text-gray-400">
                Geser kanvas atau cubit dua jari untuk memperbesar/memperkecil cabang pohon OSINT Framework.
              </p>
            )}
          </div>
        </div>
      ) : (
        /* Collapsible Tree Outline List (Ideal for mobile & structured scanning) */
        <div className="border border-cyber-border bg-black/80 p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-2 pb-2 border-b border-cyber-border/70">
            <span className="size-3 rounded-full bg-cyber-red border border-red-300 shrink-0" />
            <span className="font-mono text-sm font-bold text-white uppercase tracking-wider">
              {filteredTree.name}
            </span>
          </div>

          {!filteredTree.children || filteredTree.children.length === 0 ? (
            <div className="py-8 text-center">
              <p className="font-mono text-xs text-gray-400">
                Tidak ada modul yang cocok dengan "{searchQuery}".
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {filteredTree.children.map((category) => {
                const isExpanded = effectiveExpandedIds.has(category.id);
                return (
                  <div key={category.id} className="border border-cyber-border/70 bg-cyber-bg/70">
                    <button
                      type="button"
                      onClick={() => toggleCategory(category.id)}
                      className="w-full min-h-[46px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-white/[0.03] cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={cn(
                            'size-2.5 rounded-full shrink-0 border',
                            isExpanded
                              ? 'bg-cyber-red border-red-300'
                              : 'bg-red-950 border-red-500/60'
                          )}
                        />
                        <span className="font-mono text-xs sm:text-sm font-bold text-white truncate">
                          {category.name}
                        </span>
                        <span className="font-mono text-[11px] text-gray-400 shrink-0 tabular-nums">
                          [{category.children?.length ?? 0}]
                        </span>
                      </div>
                      {isExpanded ? (
                        <ChevronDown className="size-4 text-cyber-red shrink-0" />
                      ) : (
                        <ChevronRight className="size-4 text-gray-400 shrink-0" />
                      )}
                    </button>

                    {isExpanded && category.children && (
                      <div className="border-t border-cyber-border/50 pl-5 pr-3 py-2 space-y-1.5 relative">
                        <div className="absolute left-5 top-2 bottom-2 w-px bg-cyber-border" />
                        {category.children.map((leaf) => {
                          const isSelected =
                            Boolean(leaf.tab) &&
                            leaf.tab === activeTab &&
                            (!leaf.subTab || leaf.subTab === activeSubTab);
                          return (
                            <button
                              key={leaf.id}
                              type="button"
                              onClick={() =>
                                leaf.tab &&
                                onSelectModule({ tab: leaf.tab, subTab: leaf.subTab })
                              }
                              className={cn(
                                'w-full min-h-[44px] pl-5 pr-3 py-2 flex items-center justify-between gap-3 text-left relative cursor-pointer transition-colors border',
                                isSelected
                                  ? 'border-cyber-red bg-cyber-red/15 text-white'
                                  : 'border-transparent hover:border-cyber-border hover:bg-black/80 text-gray-200'
                              )}
                            >
                              <span className="absolute left-0 top-1/2 w-3.5 h-px bg-cyber-border" />
                              <div className="min-w-0 flex items-center gap-2.5">
                                <span
                                  className={cn(
                                    'size-2 rounded-full shrink-0 border-2',
                                    isSelected
                                      ? 'bg-cyber-red border-cyber-red'
                                      : 'bg-black border-gray-400'
                                  )}
                                />
                                <div className="min-w-0">
                                  <div className="font-mono text-xs font-semibold truncate">
                                    {leaf.name}{' '}
                                    {leaf.marker && (
                                      <span className={cn('font-bold', getMarkerClass(leaf.marker))}>
                                        ({leaf.marker})
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-[11px] font-mono text-gray-400 truncate">
                                    {leaf.description}
                                  </p>
                                </div>
                              </div>
                              <ArrowUpRight className="size-3.5 text-gray-400 shrink-0" />
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface FrameworkExplorerSidebarProps {
  activeTab: FrameworkTargetTab;
  activeSubTab?: FrameworkTargetSubTab;
  onSelectModule: (payload: SelectModulePayload) => void;
  onOpenTreeHome?: () => void;
}

export function FrameworkExplorerSidebar({
  activeTab,
  activeSubTab,
  onSelectModule,
  onOpenTreeHome
}: FrameworkExplorerSidebarProps) {
  const [expanded, setExpanded] = useState<Set<string>>(() => {
    const initial = new Set<string>();
    for (const cat of OSINT_FRAMEWORK_TREE.children ?? []) {
      const containsActive = cat.children?.some(
        (child) => child.tab === activeTab && (!child.subTab || child.subTab === activeSubTab)
      );
      if (containsActive) {
        initial.add(cat.id);
      }
    }
    return initial;
  });

  useEffect(() => {
    for (const cat of OSINT_FRAMEWORK_TREE.children ?? []) {
      const containsActive = cat.children?.some(
        (child) => child.tab === activeTab && (!child.subTab || child.subTab === activeSubTab)
      );
      if (containsActive) {
        setExpanded((prev) => {
          if (prev.has(cat.id)) return prev;
          const next = new Set(prev);
          next.add(cat.id);
          return next;
        });
      }
    }
  }, [activeTab, activeSubTab]);

  const toggle = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <aside className="bg-black/80 border border-cyber-border p-3 space-y-2">
      {onOpenTreeHome && (
        <button
          type="button"
          onClick={onOpenTreeHome}
          className="w-full min-h-[40px] px-3 py-2 border border-cyber-red/40 bg-cyber-red/10 hover:bg-cyber-red hover:text-black text-cyber-red font-mono text-xs font-bold uppercase tracking-wider flex items-center gap-2 cursor-pointer transition-colors"
        >
          <GitFork className="size-3.5 shrink-0" />
          <span>Pohon OSINT Framework</span>
        </button>
      )}

      <div className="space-y-1">
        {(OSINT_FRAMEWORK_TREE.children ?? []).map((cat) => {
          const isOpen = expanded.has(cat.id);
          const hasActiveChild = Boolean(
            cat.children?.some(
              (child) =>
                child.tab === activeTab && (!child.subTab || child.subTab === activeSubTab)
            )
          );
          return (
            <div key={cat.id} className="border border-cyber-border/50 bg-cyber-bg/60">
              <button
                type="button"
                onClick={() => toggle(cat.id)}
                className={cn(
                  'w-full min-h-[40px] px-2.5 py-2 flex items-center justify-between gap-2 text-left font-mono text-[11px] cursor-pointer transition-colors',
                  hasActiveChild ? 'text-white font-bold' : 'text-gray-300 hover:text-white'
                )}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span
                    className={cn(
                      'size-2 rounded-full shrink-0',
                      isOpen || hasActiveChild ? 'bg-cyber-red' : 'bg-red-900'
                    )}
                  />
                  <span className="truncate">{cat.name}</span>
                </span>
                {isOpen ? (
                  <ChevronDown className="size-3.5 text-cyber-red shrink-0" />
                ) : (
                  <ChevronRight className="size-3.5 text-gray-500 shrink-0" />
                )}
              </button>

              {isOpen && cat.children && (
                <div className="border-t border-cyber-border/40 pl-3.5 pr-1.5 py-1.5 space-y-1 relative">
                  <div className="absolute left-3.5 top-1.5 bottom-1.5 w-px bg-cyber-border/80" />
                  {cat.children.map((leaf) => {
                    const isSelected =
                      Boolean(leaf.tab) &&
                      leaf.tab === activeTab &&
                      (!leaf.subTab || leaf.subTab === activeSubTab);
                    return (
                      <button
                        key={leaf.id}
                        type="button"
                        onClick={() =>
                          leaf.tab && onSelectModule({ tab: leaf.tab, subTab: leaf.subTab })
                        }
                        className={cn(
                          'w-full min-h-[36px] pl-3.5 pr-2 py-1.5 flex items-center gap-2 text-left font-mono text-[11px] relative cursor-pointer transition-colors',
                          isSelected
                            ? 'bg-cyber-red text-black font-bold'
                            : 'text-gray-300 hover:text-white hover:bg-white/[0.04]'
                        )}
                      >
                        <span className="absolute left-0 top-1/2 w-2.5 h-px bg-cyber-border/80" />
                        <span
                          className={cn(
                            'size-1.5 rounded-full shrink-0 border',
                            isSelected ? 'bg-black border-black' : 'bg-black border-gray-400'
                          )}
                        />
                        <span className="truncate flex-1">{leaf.name}</span>
                        {leaf.marker && (
                          <span
                            className={cn(
                              'shrink-0 text-[10px]',
                              isSelected ? 'text-black font-bold' : getMarkerClass(leaf.marker)
                            )}
                          >
                            ({leaf.marker})
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </aside>
  );
}
