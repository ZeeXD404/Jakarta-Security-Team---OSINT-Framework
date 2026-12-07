import React, { useEffect, useState } from "react";
import { GitBranch, MapPin, Clock, Fingerprint, Download, Trash2, FileCheck2 } from "lucide-react";
import {
  clearInvestigationCase,
  getInvestigationState,
  InvestigationState,
  subscribeInvestigation
} from "../services/investigationStore";
import { downloadExportFile } from "../services/osintService";
import VisualLinkGraph from "./workspace/VisualLinkGraph";
import GeospatialMapPanel from "./workspace/GeospatialMapPanel";
import TimelinePanel from "./workspace/TimelinePanel";
import GoogleGaiaPanel from "./workspace/GoogleGaiaPanel";

type SubTab = "graph" | "map" | "timeline" | "gaia";

interface Props {
  initialSubTab?: SubTab;
  onOpenReport?: () => void;
}

export default function IntelWorkspace({ initialSubTab = "graph", onOpenReport }: Props) {
  const [subTab, setSubTab] = useState<SubTab>(initialSubTab);
  const [caseState, setCaseState] = useState<InvestigationState>(() => getInvestigationState());

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  useEffect(() => {
    return subscribeInvestigation((next) => setCaseState(next));
  }, []);

  const handleExportAll = () => {
    downloadExportFile(
      `jst-case-dossier-${Date.now()}.json`,
      JSON.stringify({ exportedAt: new Date().toISOString(), ...caseState }, null, 2),
      "application/json"
    );
  };

  const navItems: { id: SubTab; label: string; count?: number; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: "graph", label: "01. Visual Link Graph", count: caseState.nodes.length, icon: GitBranch },
    { id: "map", label: "02. Peta Geospasial", count: caseState.locations.length, icon: MapPin },
    { id: "timeline", label: "03. Kronologi Forensik", count: caseState.timeline.length, icon: Clock },
    { id: "gaia", label: "04. Google GAIA Forensik", icon: Fingerprint }
  ];

  return (
    <div className="space-y-6 sm:space-y-8 max-w-6xl mx-auto">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-cyber-border pb-5">
        <div>
          <h2 className="text-2xl sm:text-4xl font-sans uppercase tracking-[0.2em] text-white">
            Workspace Korelasi Intelijen
          </h2>
          <p className="text-xs text-gray-400 mt-2 font-mono uppercase tracking-widest">
            Graf Entitas Interaktif · Pemetaan Geospasial · Rekonstruksi Kronologi · Forensik Google GAIA
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] shrink-0">
          {onOpenReport && (
            <button
              type="button"
              onClick={onOpenReport}
              className="min-h-[38px] px-4 py-2 border border-cyber-red bg-cyber-red/15 text-cyber-red hover:bg-cyber-red hover:text-black uppercase flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
            >
              <FileCheck2 className="size-3.5" /> Buat Laporan CoC
            </button>
          )}
          <button
            type="button"
            onClick={handleExportAll}
            disabled={
              caseState.nodes.length === 0 &&
              caseState.locations.length === 0 &&
              caseState.timeline.length === 0
            }
            className="min-h-[38px] px-4 py-2 border border-cyber-border bg-black text-gray-200 hover:border-cyber-red hover:text-cyber-red disabled:opacity-40 uppercase flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="size-3.5" /> Export Case Dossier
          </button>
          <button
            type="button"
            onClick={clearInvestigationCase}
            disabled={
              caseState.nodes.length === 0 &&
              caseState.locations.length === 0 &&
              caseState.timeline.length === 0
            }
            className="min-h-[38px] px-4 py-2 border border-cyber-border bg-black text-gray-400 hover:border-red-500 hover:text-red-400 disabled:opacity-40 uppercase flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Trash2 className="size-3.5" /> Bersihkan Kasus
          </button>
        </div>
      </div>

      {/* Segmented Sub-Navigation */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 bg-black/70 border border-cyber-border p-1.5">
        {navItems.map((item) => {
          const active = subTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSubTab(item.id)}
              className={`min-h-[44px] px-3 py-2.5 font-mono text-xs uppercase flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                active
                  ? "bg-cyber-red text-black font-bold"
                  : "bg-transparent text-gray-300 hover:text-white hover:bg-white/5"
              }`}
            >
              <span className="flex items-center gap-2 truncate">
                <item.icon className="size-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {typeof item.count === "number" && (
                <span
                  className={`font-mono text-[11px] tabular-nums shrink-0 ${
                    active ? "text-black/80" : "text-gray-400"
                  }`}
                >
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Active View */}
      {subTab === "graph" && <VisualLinkGraph nodes={caseState.nodes} edges={caseState.edges} />}
      {subTab === "map" && <GeospatialMapPanel locations={caseState.locations} />}
      {subTab === "timeline" && <TimelinePanel events={caseState.timeline} />}
      {subTab === "gaia" && <GoogleGaiaPanel onSynced={() => setSubTab("graph")} />}
    </div>
  );
}
