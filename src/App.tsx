/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Info,
  Menu,
  X,
  Cpu,
  UserCheck,
  Volume2,
  VolumeX,
  GitBranch,
  GitFork,
  Layers,
  FileCheck2,
  ChevronRight,
  PanelLeftClose,
  PanelLeftOpen,
  ArrowLeft,
  HardDrive
} from 'lucide-react';
import KaliLogo from './components/KaliLogo';
import { tacticalAudio } from './utils/tacticalAudio';
import UsernameSearch from './components/UsernameSearch';
import IPSearch from './components/IPSearch';
import NetworkTools from './components/NetworkTools';
import MetadataSearch from './components/MetadataSearch';
import GoogleDorker from './components/GoogleDorker';
import VehicleSearch from './components/VehicleSearch';
import NikSearch from './components/NikSearch';
import SocialIntelligence from './components/SocialIntelligence';
import EmailSearch from './components/EmailSearch';
import PhoneSearch from './components/PhoneSearch';
import HashTools from './components/HashTools';
import UrlInspector from './components/UrlInspector';
import CryptoTracer from './components/CryptoTracer';
import LeakChecker from './components/LeakChecker';
import About from './components/About';
import Developer from './components/Developer';
import SockPuppetLab from './components/SockPuppetLab';
import QrisTracer from './components/QrisTracer';
import IntelWorkspace from './components/IntelWorkspace';
import DeepProbers from './components/DeepProbers';
import BatchEnrichment from './components/BatchEnrichment';
import ForensicReportGenerator from './components/ForensicReportGenerator';
import GoogleDriveBackup from './components/GoogleDriveBackup';
import OsintFrameworkTree, { FrameworkExplorerSidebar } from './components/OsintFrameworkTree';
import {
  FrameworkTargetSubTab,
  FrameworkTargetTab,
  ProberSubTab,
  WorkspaceSubTab,
  findTreePathForTarget
} from './data/osintFrameworkTree';
import { cn } from './lib/utils';

type Tab = 'framework' | FrameworkTargetTab;

export default function App() {
  const [activeTab, setActiveTab] = useState<Tab>('framework');
  const [workspaceSubTab, setWorkspaceSubTab] = useState<WorkspaceSubTab>('graph');
  const [proberSubTab, setProberSubTab] = useState<ProberSubTab>('telegram');
  const [mountedTabs, setMountedTabs] = useState<FrameworkTargetTab[]>([]);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [booting, setBooting] = useState(true);
  const [bootReady, setBootReady] = useState(false);
  const [isAudioPlaying, setIsAudioPlaying] = useState(false);

  const openWorkspace = (subTab: WorkspaceSubTab = 'graph') => {
    setWorkspaceSubTab(subTab);
    setActiveTab('workspace');
  };

  const handleSelectModule = ({
    tab,
    subTab
  }: {
    tab: FrameworkTargetTab;
    subTab?: FrameworkTargetSubTab;
  }) => {
    if (tab === 'workspace' && (subTab === 'graph' || subTab === 'map' || subTab === 'timeline' || subTab === 'gaia')) {
      setWorkspaceSubTab(subTab);
    } else if (tab === 'probers' && (subTab === 'telegram' || subTab === 'lifestyle')) {
      setProberSubTab(subTab);
    }
    setActiveTab(tab);
    setIsMenuOpen(false);
  };

  useEffect(() => {
    if (activeTab === 'framework') return;
    setMountedTabs((prev) => (prev.includes(activeTab) ? prev : [...prev, activeTab]));
  }, [activeTab]);

  useEffect(() => {
    const unsubscribe = tacticalAudio.subscribe((playing) => {
      setIsAudioPlaying(playing);
    });

    const timer = setTimeout(() => {
      setBootReady(true);
    }, 1200);

    const handleBeforeUnload = () => {
      localStorage.clear();
      sessionStorage.clear();
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      clearTimeout(timer);
      unsubscribe();
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, []);

  const activeSubTab: FrameworkTargetSubTab | undefined =
    activeTab === 'workspace'
      ? workspaceSubTab
      : activeTab === 'probers'
        ? proberSubTab
        : undefined;

  const breadcrumbPath = useMemo(() => {
    if (activeTab === 'framework') return [];
    return findTreePathForTarget(activeTab, activeSubTab);
  }, [activeTab, activeSubTab]);

  if (booting) {
    return (
      <div className="fixed inset-0 bg-cyber-bg flex flex-col items-center justify-center p-6 z-50">
        <div className="relative mb-6">
          <div className="absolute -inset-6 bg-cyber-red/20 rounded-full blur-2xl animate-pulse" />
          <motion.div
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            className="text-cyber-red relative flex items-center justify-center"
          >
            <KaliLogo className="size-20 animate-pulse drop-shadow-[0_0_18px_rgba(239,68,68,0.7)] text-cyber-red" />
          </motion.div>
        </div>

        <div className="font-mono text-cyber-red text-sm flex flex-col items-center max-w-md w-full text-center">
          <p className="animate-pulse tracking-[0.35em] font-bold text-xs sm:text-sm">
            INISIASI_PROTOKOL_GARUDA...
          </p>
          <div className="w-64 h-[2px] bg-cyber-border my-6 overflow-hidden relative">
            <motion.div
              className="h-full bg-cyber-red shadow-[0_0_12px_#ef4444]"
              initial={{ width: 0 }}
              animate={{ width: '100%' }}
              transition={{ duration: 1.2, ease: 'easeInOut' }}
            />
          </div>

          <AnimatePresence>
            {bootReady ? (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3 }}
                className="flex items-center justify-center w-full"
              >
                <button
                  type="button"
                  onClick={() => {
                    tacticalAudio.start();
                    setBooting(false);
                  }}
                  className="w-full sm:w-auto min-w-[220px] px-8 py-3.5 bg-cyber-red text-black font-mono font-bold text-sm tracking-[0.25em] uppercase hover:bg-white hover:text-black transition-all shadow-[0_0_30px_rgba(239,68,68,0.5)] flex items-center justify-center gap-2 cursor-pointer active:scale-95 rounded-sm border border-cyber-red"
                >
                  <span>MASUK</span>
                </button>
              </motion.div>
            ) : (
              <p className="text-[11px] text-gray-400 font-mono tracking-widest">
                MEMPERSIAPKAN SISTEM...
              </p>
            )}
          </AnimatePresence>
        </div>
      </div>
    );
  }

  const headerQuickLinks: Array<{
    id: Tab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'framework', label: 'OSINT Framework', icon: GitFork },
    { id: 'workspace', label: 'Graf & Peta', icon: GitBranch },
    { id: 'batch', label: 'Batch Enrich', icon: Layers },
    { id: 'report', label: 'Laporan CoC', icon: FileCheck2 },
    { id: 'about', label: 'Tentang', icon: Info },
    { id: 'developer', label: 'Pengembang', icon: UserCheck },
    { id: 'drive', label: 'GitHub / Drive', icon: HardDrive }
  ];

  return (
    <div className="min-h-screen bg-cyber-bg flex flex-col selection:bg-cyber-red selection:text-white">
      {/* Header */}
      <header className="border-b border-cyber-border bg-black/95 backdrop-blur-xl sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-20 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => {
              setActiveTab('framework');
              setIsMenuOpen(false);
            }}
            className="flex items-center gap-3 sm:gap-4 shrink-0 cursor-pointer text-left"
          >
            <div className="relative group">
              <div className="absolute -inset-2 bg-cyber-red/20 rounded-full blur-xl group-hover:bg-cyber-red/40 transition-all duration-700" />
              <div className="size-11 sm:size-12 bg-black border border-cyber-red/30 rounded-full overflow-hidden flex items-center justify-center relative">
                <img
                  src="https://i.pinimg.com/736x/3e/e8/65/3ee8658d8afa81d9048a46e2771fb9fc.jpg"
                  alt="Garuda"
                  referrerPolicy="no-referrer"
                  className="size-14 object-cover scale-150 hover:scale-[1.7] transition-transform duration-500"
                  onError={(e) => {
                    (e.target as HTMLImageElement).src =
                      'https://api.dicebear.com/7.x/identicon/svg?seed=Garuda&backgroundColor=000000&fontColor=ef4444';
                  }}
                />
              </div>
            </div>
            <h1 className="text-xl sm:text-2xl font-sans font-bold uppercase tracking-[0.2em] sm:tracking-[0.25em] text-white">
              JS<span className="text-cyber-red">TEAM</span>
            </h1>
          </button>

          {/* Clean Concise Desktop Navigation */}
          <nav
            aria-label="Navigasi Utama"
            className="hidden lg:flex items-center gap-1 bg-black/60 border border-cyber-border p-1"
          >
            {headerQuickLinks.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id === 'workspace') {
                      openWorkspace(workspaceSubTab);
                    } else {
                      setActiveTab(item.id);
                    }
                  }}
                  className={cn(
                    'min-h-[40px] px-3 py-2 text-[11px] font-mono tracking-wider uppercase transition-colors flex items-center gap-2 relative z-10 shrink-0 cursor-pointer',
                    isActive ? 'text-black font-bold' : 'text-gray-400 hover:text-white'
                  )}
                >
                  {isActive && (
                    <motion.div
                      layoutId="activeHeaderTab"
                      className="absolute inset-0 bg-cyber-red"
                      transition={{ type: 'spring', bounce: 0, duration: 0.3 }}
                    />
                  )}
                  <item.icon
                    className={cn(
                      'size-3.5 relative z-10',
                      isActive ? 'text-black' : 'text-cyber-red/80'
                    )}
                  />
                  <span className="relative z-10 whitespace-nowrap">{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            {/* Mobile Direct Drive ZIP Shortcut */}
            <button
              type="button"
              onClick={() => {
                setActiveTab('drive');
                setIsMenuOpen(false);
              }}
              aria-label="Drive ZIP Backup"
              className={cn(
                'lg:hidden min-h-[40px] px-2.5 py-2 text-[11px] font-mono tracking-wider uppercase transition-all flex items-center gap-1.5 border cursor-pointer rounded-sm',
                activeTab === 'drive'
                  ? 'border-cyber-red bg-cyber-red text-black font-bold'
                  : 'border-cyber-border text-gray-200 hover:text-white hover:border-cyber-red bg-black/60'
              )}
            >
              <HardDrive className={cn('size-3.5', activeTab === 'drive' ? 'text-black' : 'text-cyber-red')} />
              <span>Drive ZIP</span>
            </button>

            {/* Tactical BGM Controller */}
            <button
              type="button"
              onClick={() => tacticalAudio.toggle()}
              aria-label={isAudioPlaying ? 'Mute Background Audio' : 'Aktifkan Background Audio'}
              title={isAudioPlaying ? 'Mute Audio Taktis' : 'Nyalakan Audio Taktis'}
              className={cn(
                'min-h-[40px] px-3 py-2 text-[11px] font-mono tracking-widest uppercase transition-all duration-300 flex items-center gap-2 border cursor-pointer rounded-sm',
                isAudioPlaying
                  ? 'border-cyber-red bg-cyber-red/15 text-cyber-red shadow-[0_0_18px_rgba(239,68,68,0.3)]'
                  : 'border-cyber-border text-gray-400 hover:text-white hover:border-cyber-red/40 bg-black/60'
              )}
            >
              {isAudioPlaying ? (
                <>
                  <Volume2 className="size-4 text-cyber-red animate-pulse" />
                  <span className="hidden sm:inline">BGM</span>
                  <span className="flex items-end gap-0.5 h-3">
                    <span className="w-0.5 h-full bg-cyber-red animate-[pulse_0.6s_ease-in-out_infinite]" />
                    <span className="w-0.5 h-2 bg-cyber-red animate-[pulse_0.9s_ease-in-out_infinite_0.2s]" />
                    <span className="w-0.5 h-2.5 bg-cyber-red animate-[pulse_0.75s_ease-in-out_infinite_0.4s]" />
                  </span>
                </>
              ) : (
                <>
                  <VolumeX className="size-4 text-gray-500" />
                  <span className="hidden sm:inline">BGM OFF</span>
                </>
              )}
            </button>

            <div className="flex items-center lg:hidden">
              <button
                type="button"
                aria-label={isMenuOpen ? 'Tutup Menu' : 'Buka Menu'}
                className="text-cyber-red min-h-[40px] min-w-[40px] flex items-center justify-center border border-cyber-border hover:bg-cyber-red/10 cursor-pointer rounded-sm"
                onClick={() => setIsMenuOpen(!isMenuOpen)}
              >
                {isMenuOpen ? <X className="size-5" /> : <Menu className="size-5" />}
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Mobile OSINT Framework Tree Drawer */}
      <AnimatePresence>
        {isMenuOpen && (
          <motion.nav
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 20 }}
            className="lg:hidden fixed inset-0 top-20 bg-black/95 backdrop-blur-lg z-30 p-4 overflow-y-auto pb-12"
          >
            <FrameworkExplorerSidebar
              activeTab={activeTab === 'framework' ? 'username' : activeTab}
              activeSubTab={activeSubTab}
              onSelectModule={handleSelectModule}
              onOpenTreeHome={() => {
                setActiveTab('framework');
                setIsMenuOpen(false);
              }}
            />
          </motion.nav>
        )}
      </AnimatePresence>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl mx-auto w-full px-4 sm:px-6 py-6 sm:py-8">
        {/* Interactive OSINT Framework Tree View */}
        {activeTab === 'framework' ? (
          <OsintFrameworkTree
            activeTab={mountedTabs[mountedTabs.length - 1]}
            activeSubTab={activeSubTab}
            onSelectModule={handleSelectModule}
          />
        ) : (
          <div className="space-y-4">
            {/* Breadcrumb & Sidebar Toggle Strip */}
            <div className="bg-black/80 border border-cyber-border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0 flex-wrap font-mono text-xs">
                <button
                  type="button"
                  onClick={() => setActiveTab('framework')}
                  className="min-h-[36px] px-2.5 py-1.5 border border-cyber-border hover:border-cyber-red bg-cyber-bg text-gray-200 hover:text-white flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
                >
                  <ArrowLeft className="size-3.5 text-cyber-red" />
                  <span>Pohon Framework</span>
                </button>
                <div className="flex items-center gap-1.5 text-gray-400 min-w-0 flex-wrap">
                  {breadcrumbPath.map((node, idx) => (
                    <React.Fragment key={node.id}>
                      {idx > 0 && <ChevronRight className="size-3.5 text-gray-600 shrink-0" />}
                      <span
                        className={cn(
                          'truncate',
                          idx === breadcrumbPath.length - 1
                            ? 'text-white font-bold'
                            : 'text-gray-400'
                        )}
                      >
                        {node.name}
                      </span>
                    </React.Fragment>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsSidebarOpen((prev) => !prev)}
                className="hidden lg:flex min-h-[36px] px-3 py-1.5 border border-cyber-border hover:border-cyber-red bg-black text-gray-300 hover:text-white items-center gap-2 font-mono text-xs whitespace-nowrap cursor-pointer transition-colors"
              >
                {isSidebarOpen ? (
                  <>
                    <PanelLeftClose className="size-3.5 text-cyber-red" />
                    <span>Sembunyikan Pohon</span>
                  </>
                ) : (
                  <>
                    <PanelLeftOpen className="size-3.5 text-cyber-red" />
                    <span>Tampilkan Pohon</span>
                  </>
                )}
              </button>
            </div>

            {/* Docked OSINT Framework Tree Sidebar + Active Module */}
            <div className="flex flex-col lg:flex-row items-start gap-5">
              {isSidebarOpen && (
                <div className="hidden lg:block w-72 shrink-0 sticky top-24 max-h-[calc(100vh-7rem)] overflow-y-auto">
                  <FrameworkExplorerSidebar
                    activeTab={activeTab}
                    activeSubTab={activeSubTab}
                    onSelectModule={handleSelectModule}
                    onOpenTreeHome={() => setActiveTab('framework')}
                  />
                </div>
              )}

              <div className="flex-1 min-w-0 w-full">
                {mountedTabs.map((tabId) => (
                  <div key={tabId} className={activeTab === tabId ? 'block' : 'hidden'}>
                    {tabId === 'username' && <UsernameSearch />}
                    {tabId === 'social' && <SocialIntelligence onOpenWorkspace={openWorkspace} />}
                    {tabId === 'email' && <EmailSearch onOpenWorkspace={openWorkspace} />}
                    {tabId === 'probers' && (
                      <DeepProbers
                        initialSubTab={proberSubTab}
                        onOpenWorkspace={openWorkspace}
                      />
                    )}
                    {tabId === 'batch' && <BatchEnrichment onOpenWorkspace={openWorkspace} />}
                    {tabId === 'workspace' && (
                      <IntelWorkspace
                        initialSubTab={workspaceSubTab}
                        onOpenReport={() => setActiveTab('report')}
                      />
                    )}
                    {tabId === 'report' && (
                      <ForensicReportGenerator onOpenWorkspace={openWorkspace} />
                    )}
                    {tabId === 'phone' && <PhoneSearch />}
                    {tabId === 'url' && <UrlInspector />}
                    {tabId === 'qris' && <QrisTracer />}
                    {tabId === 'crypto' && <CryptoTracer onOpenWorkspace={openWorkspace} />}
                    {tabId === 'leak' && <LeakChecker />}
                    {tabId === 'ip' && <IPSearch onOpenWorkspace={openWorkspace} />}
                    {tabId === 'network' && <NetworkTools />}
                    {tabId === 'metadata' && <MetadataSearch onOpenWorkspace={openWorkspace} />}
                    {tabId === 'hash' && <HashTools />}
                    {tabId === 'dorker' && <GoogleDorker />}
                    {tabId === 'vehicle' && <VehicleSearch />}
                    {tabId === 'nik' && <NikSearch />}
                    {tabId === 'sockpuppet' && <SockPuppetLab />}
                    {tabId === 'about' && <About />}
                    {tabId === 'developer' && <Developer />}
                    {tabId === 'drive' && <GoogleDriveBackup />}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-cyber-border py-6 px-6 bg-black/60">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row justify-between items-center gap-3">
          <span className="font-mono text-xs text-gray-400 tracking-widest uppercase">
            JAKARTA SEC TEAM
          </span>
          <p className="font-mono text-[11px] text-gray-400 uppercase tracking-[0.3em] text-center">
            JST-OSINT V.1
          </p>
        </div>
      </footer>
    </div>
  );
}
