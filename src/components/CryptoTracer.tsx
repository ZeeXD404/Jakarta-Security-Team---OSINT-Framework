import React, { useState, useEffect } from "react";
import {
  Wallet,
  Search,
  Loader2,
  ShieldAlert,
  ExternalLink,
  Download,
  ArrowDownLeft,
  ArrowUpRight,
  Coins,
  Copy,
  Check,
  Activity,
  ShieldCheck,
  KeyRound,
  Cpu,
  GitBranch
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { traceCryptoWallet, downloadExportFile } from "../services/osintService";
import { ingestCryptoIntel } from "../services/investigationStore";
import { CryptoWalletResult } from "../types";
import { copyToClipboard } from "../utils/clipboard";
import { loadCryptoIntelDb, type CryptoIntelDataset, type CryptoLabelInfo } from "../services/offlineDbLoader";

interface Props {
  onOpenWorkspace?: (subTab?: "graph" | "map" | "timeline" | "gaia") => void;
}

export default function CryptoTracer({ onOpenWorkspace }: Props) {
  const [address, setAddress] = useState("");
  const [chain, setChain] = useState<"auto" | "btc" | "eth" | "trx" | "sol">("auto");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CryptoWalletResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [synced, setSynced] = useState(false);
  const [cryptoDb, setCryptoDb] = useState<CryptoIntelDataset | null>(null);

  // Offline BIP-39 & EVM 4-byte inspector
  const [showOfflineTools, setShowOfflineTools] = useState(false);
  const [bip39Input, setBip39Input] = useState("");
  const [selectorInput, setSelectorInput] = useState("");

  useEffect(() => {
    loadCryptoIntelDb().then((db) => {
      if (db) setCryptoDb(db);
    });
  }, []);

  const handleTrace = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = address.trim();
    if (!clean) return;

    setLoading(true);
    setError(null);
    setResult(null);
    setSynced(false);

    try {
      const data = await traceCryptoWallet(clean, chain);
      setResult(data);
    } catch (err: any) {
      setError(err.response?.data?.error || err.message || "Gagal melacak alamat blockchain.");
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!result) return;
    const ok = await copyToClipboard(result.address);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }
  };

  const handleExport = () => {
    if (!result) return;
    const attribution = lookupLabel(result.address);
    downloadExportFile(
      `crypto_${result.chain.toLowerCase()}_${result.address.slice(0, 10)}.json`,
      JSON.stringify({ timestamp: new Date().toISOString(), attribution, ...result }, null, 2),
      "application/json"
    );
  };

  const lookupLabel = (addr: string): CryptoLabelInfo | null => {
    if (!cryptoDb || !addr) return null;
    return cryptoDb.knownLabels[addr] || cryptoDb.knownLabelsLower[addr.toLowerCase()] || null;
  };

  const resultLabel = result ? lookupLabel(result.address) : null;

  // Analyze BIP-39 words offline
  const bip39Tokens = bip39Input
    .trim()
    .toLowerCase()
    .split(/[\s,;]+/)
    .filter(Boolean);
  const bip39Analysis =
    bip39Tokens.length > 0 && cryptoDb
      ? bip39Tokens.map((word) => ({
          word,
          valid: cryptoDb.bip39Set.has(word),
          index: cryptoDb.bip39Set.has(word) ? cryptoDb.bip39Words.indexOf(word) + 1 : -1
        }))
      : [];
  const validBip39Count = bip39Analysis.filter((x) => x.valid).length;

  // Analyze EVM 4-byte calldata selector offline
  const cleanHex = selectorInput.trim().toLowerCase();
  const selectorPrefix = cleanHex.startsWith("0x") ? cleanHex.slice(0, 10) : cleanHex.length >= 8 ? `0x${cleanHex.slice(0, 8)}` : "";
  const matchedSelector = cryptoDb && selectorPrefix.length === 10 ? cryptoDb.evmSelectors[selectorPrefix] || null : null;

  return (
    <div className="space-y-8 sm:space-y-10">
      <div className="text-center">
        <h2 className="text-2xl sm:text-4xl font-sans uppercase tracking-[0.2em] sm:tracking-[0.25em] text-white">
          Crypto Wallet Tracer
        </h2>
        <p className="text-xs text-gray-400 mt-2 font-mono uppercase tracking-widest">
          On-Chain Balance, Sanctions/Exchange Attribution &amp; Offline BIP-39 / 4-Byte Inspector
        </p>
      </div>

      <form onSubmit={handleTrace} className="max-w-4xl mx-auto space-y-3">
        <div className="flex flex-col sm:flex-row gap-0 group">
          <select
            value={chain}
            onChange={(e) => setChain(e.target.value as any)}
            className="bg-black border border-cyber-border sm:border-r-0 px-4 py-3.5 sm:py-4 font-mono text-xs text-cyber-red uppercase focus:outline-none focus:border-cyber-red"
          >
            <option value="auto">AUTO-DETEKSI</option>
            <option value="btc">BITCOIN (BTC)</option>
            <option value="eth">ETHEREUM (ETH)</option>
            <option value="trx">TRON / USDT (TRX)</option>
            <option value="sol">SOLANA (SOL)</option>
          </select>
          <div className="relative flex-1">
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="MASUKKAN ALAMAT WALLET (bc1..., 0x..., T..., Solana)..."
              className="tactical-input sm:border-r-0 pr-10"
            />
            <Wallet className="absolute right-4 top-1/2 -translate-y-1/2 size-5 text-cyber-red/30 group-focus-within:text-cyber-red/70 transition-colors pointer-events-none" />
          </div>
          <button type="submit" disabled={loading || !address.trim()} className="tactical-btn sm:w-48 whitespace-nowrap">
            {loading ? <Loader2 className="animate-spin size-5" /> : <Search className="size-5" />}
            LACAK
          </button>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setShowOfflineTools((s) => !s)}
            className="px-3.5 py-2 border border-cyber-border bg-black/60 hover:border-cyber-red text-gray-300 hover:text-white font-mono text-[11px] uppercase flex items-center gap-2 transition-colors cursor-pointer"
          >
            <KeyRound className="size-3.5 text-cyber-red" />
            {showOfflineTools ? "TUTUP INSPEKTOR BIP-39 & EVM 4-BYTE" : "INSPEKTOR OFFLINE BIP-39 & EVM 4-BYTE"}
          </button>
        </div>
      </form>

      {showOfflineTools && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="max-w-4xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-6"
        >
          <div className="tactical-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-mono font-bold text-cyber-red uppercase tracking-widest flex items-center gap-2">
                <KeyRound className="size-4" /> VALIDATOR BIP-39 ({cryptoDb?.bip39Words.length || 2048} KATA)
              </h3>
              {bip39Tokens.length > 0 && (
                <span className="font-mono text-[11px] text-gray-300 tabular-nums">
                  {validBip39Count}/{bip39Tokens.length} VALID
                </span>
              )}
            </div>
            <textarea
              rows={2}
              value={bip39Input}
              onChange={(e) => setBip39Input(e.target.value)}
              placeholder="Tempel 12/24 kata seed atau fragmen kata untuk cek keabsahan kamus BIP-39..."
              className="w-full bg-black/60 border border-cyber-border p-3 font-mono text-xs text-white placeholder:text-gray-500 focus:outline-none focus:border-cyber-red"
            />
            {bip39Analysis.length > 0 && (
              <div className="flex flex-wrap gap-1.5 font-mono text-[11px]">
                {bip39Analysis.map((item, idx) => (
                  <span
                    key={`${item.word}-${idx}`}
                    className={`px-2 py-0.5 border ${
                      item.valid
                        ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                        : "border-red-500/40 bg-red-500/10 text-red-400"
                    }`}
                  >
                    {item.word} {item.valid ? `#${item.index}` : "(INVALID)"}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="tactical-card p-5 space-y-3">
            <h3 className="text-xs font-mono font-bold text-cyber-red uppercase tracking-widest flex items-center gap-2">
              <Cpu className="size-4" /> DEKODER EVM 4-BYTE CALLDATA
            </h3>
            <input
              type="text"
              value={selectorInput}
              onChange={(e) => setSelectorInput(e.target.value)}
              placeholder="Contoh: 0xa9059cbb... (tx input hex)"
              className="w-full bg-black/60 border border-cyber-border p-3 font-mono text-xs text-white placeholder:text-gray-500 focus:outline-none focus:border-cyber-red"
            />
            {selectorPrefix.length === 10 && (
              <div className="p-3 bg-black/40 border border-cyber-border/70 font-mono text-xs">
                <div className="text-[11px] text-gray-400 uppercase">Method Selector: {selectorPrefix}</div>
                <div className={matchedSelector ? "text-emerald-400 font-bold mt-1" : "text-gray-400 mt-1"}>
                  {matchedSelector || "Selector tidak ada di database 4-byte standar lokal."}
                </div>
              </div>
            )}
          </div>
        </motion.div>
      )}

      <AnimatePresence>
        {error && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="max-w-4xl mx-auto p-4 bg-cyber-red/10 border border-cyber-red text-cyber-red text-center font-mono text-xs uppercase flex items-center justify-center gap-2"
          >
            <ShieldAlert className="size-4 shrink-0" />
            {error}
          </motion.div>
        )}

        {result && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="max-w-6xl mx-auto space-y-6"
          >
            {resultLabel && (
              <div
                className={`p-4 border font-mono text-xs flex flex-wrap items-center justify-between gap-3 ${
                  resultLabel.risk === "HIGH"
                    ? "border-red-500 bg-red-500/15 text-red-200"
                    : resultLabel.risk === "MEDIUM"
                    ? "border-amber-500/60 bg-amber-500/10 text-amber-200"
                    : "border-cyan-500/50 bg-cyan-500/10 text-cyan-200"
                }`}
              >
                <div className="flex items-center gap-2.5">
                  {resultLabel.risk === "HIGH" ? (
                    <ShieldAlert className="size-5 text-red-400 shrink-0" />
                  ) : (
                    <ShieldCheck className="size-5 text-cyan-400 shrink-0" />
                  )}
                  <div>
                    <span className="uppercase font-bold mr-2">ATRIBUSI ENTITAS DIKENAL:</span>
                    <span className="text-white font-bold">{resultLabel.name}</span>
                  </div>
                </div>
                <div className="flex items-center gap-2 text-[11px] uppercase">
                  <span className="px-2.5 py-0.5 border border-current">{resultLabel.category}</span>
                  <span className="px-2.5 py-0.5 border border-current font-bold">RISK: {resultLabel.risk}</span>
                </div>
              </div>
            )}

            {/* Wallet Summary */}
            <div className="tactical-card p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-cyber-border pb-4">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] uppercase">
                    <span className="px-2.5 py-0.5 bg-cyber-red text-black font-bold">{result.chain}</span>
                    <span className="text-gray-300">{result.network}</span>
                    <span className="text-cyber-red">• {result.walletType}</span>
                    {result.ensName && <span className="text-emerald-400">• ENS: {result.ensName}</span>}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm sm:text-base text-white break-all">{result.address}</span>
                    <button
                      type="button"
                      onClick={() => void handleCopy()}
                      className="p-2 border border-cyber-border bg-black text-gray-300 hover:text-cyber-red hover:border-cyber-red shrink-0 cursor-pointer"
                      title="Salin Alamat"
                    >
                      {copied ? <Check className="size-4 text-emerald-400" /> : <Copy className="size-4" />}
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      ingestCryptoIntel(result);
                      setSynced(true);
                    }}
                    className={`min-h-[38px] px-3.5 py-2 border font-mono text-[11px] uppercase flex items-center gap-1.5 transition-colors cursor-pointer ${
                      synced
                        ? "border-emerald-500/60 bg-emerald-500/10 text-emerald-300"
                        : "border-cyber-red/50 bg-cyber-red/10 text-cyber-red hover:bg-cyber-red hover:text-black"
                    }`}
                  >
                    <GitBranch className="size-3.5" /> {synced ? "Tersinkron ke Graf" : "Kirim ke Graf"}
                  </button>
                  {onOpenWorkspace && (
                    <button
                      type="button"
                      onClick={() => {
                        ingestCryptoIntel(result);
                        setSynced(true);
                        onOpenWorkspace("graph");
                      }}
                      className="min-h-[38px] px-3.5 py-2 border border-cyber-border bg-black text-cyan-300 hover:border-cyan-400 font-mono text-[11px] uppercase flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      Buka Graf <ExternalLink className="size-3.5" />
                    </button>
                  )}
                  <a
                    href={result.explorerUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[38px] px-4 py-2 border border-cyber-border bg-black text-gray-200 hover:border-cyber-red hover:text-cyber-red font-mono text-[11px] uppercase flex items-center gap-1.5 transition-colors"
                  >
                    EXPLORER <ExternalLink className="size-3.5" />
                  </a>
                  <button
                    type="button"
                    onClick={handleExport}
                    className="min-h-[38px] px-4 py-2 bg-cyber-red/10 border border-cyber-red/40 hover:bg-cyber-red hover:text-black text-cyber-red font-mono text-[11px] uppercase flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Download className="size-3.5" /> EXPORT_JSON
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 font-mono tabular-nums">
                <div className="bg-black/40 p-4 border border-cyber-border/60">
                  <div className="text-[11px] text-gray-400 uppercase">Saldo_Saat_Ini</div>
                  <div className="text-lg font-bold text-emerald-400 mt-1">{result.balance}</div>
                </div>
                <div className="bg-black/40 p-4 border border-cyber-border/60">
                  <div className="text-[11px] text-gray-400 uppercase">Total_Transaksi</div>
                  <div className="text-lg font-bold text-white mt-1">{result.txCount} TX</div>
                </div>
                {result.totalReceived && (
                  <div className="bg-black/40 p-4 border border-cyber-border/60">
                    <div className="text-[11px] text-gray-400 uppercase">Total_Masuk</div>
                    <div className="text-sm font-bold text-gray-200 mt-1">{result.totalReceived}</div>
                  </div>
                )}
                {result.totalSent && (
                  <div className="bg-black/40 p-4 border border-cyber-border/60">
                    <div className="text-[11px] text-gray-400 uppercase">Total_Keluar</div>
                    <div className="text-sm font-bold text-gray-200 mt-1">{result.totalSent}</div>
                  </div>
                )}
              </div>
            </div>

            {/* TRC-20 / Token Balances */}
            {(result.tokens?.length ?? 0) > 0 && (
              <div className="tactical-card p-5 sm:p-6 space-y-4">
                <h3 className="text-xs font-mono font-bold text-cyber-red uppercase tracking-widest flex items-center gap-2">
                  <Coins className="size-4" /> Aset_Token_Terkait ({result.tokens.length})
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 font-mono text-xs tabular-nums">
                  {(result.tokens || []).map((tok, i) => (
                    <div key={i} className="p-3 bg-black/40 border border-cyber-border/60">
                      <div className="text-[11px] text-gray-400 uppercase truncate">{tok.name}</div>
                      <div className="text-white font-bold mt-1">
                        {tok.balance} {tok.symbol}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Recent Transactions */}
            <div className="tactical-card p-5 sm:p-6 space-y-4">
              <h3 className="text-xs font-mono font-bold text-cyber-red uppercase tracking-widest flex items-center gap-2">
                <Activity className="size-4" /> Riwayat_Transaksi_Terbaru ({result.recentTxs?.length ?? 0})
              </h3>
              {(result.recentTxs?.length ?? 0) > 0 ? (
                <div className="space-y-2.5 font-mono text-xs tabular-nums">
                  {(result.recentTxs || []).map((tx) => {
                    const parsedDate = tx.timestamp ? new Date(tx.timestamp) : null;
                    const dateLabel = parsedDate && !Number.isNaN(parsedDate.getTime())
                      ? parsedDate.toLocaleString("id-ID")
                      : "Pending / Unknown time";
                    return (
                    <a
                      key={tx.hash}
                      href={tx.explorerUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-3.5 bg-black/40 border border-cyber-border/60 hover:border-cyber-red/50 flex flex-wrap items-center justify-between gap-3 transition-colors group"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        {tx.direction === "IN" ? (
                          <ArrowDownLeft className="size-4 text-emerald-400 shrink-0" />
                        ) : (
                          <ArrowUpRight className="size-4 text-cyber-red shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div className="text-white truncate max-w-xs sm:max-w-md group-hover:text-cyber-red transition-colors">
                            {tx.hash}
                          </div>
                          <div className="text-[11px] text-gray-400">
                            {dateLabel} •{" "}
                            {tx.confirmed ? "TERKONFIRMASI" : "BELUM TERKONFIRMASI"}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <span
                          className={`font-bold ${
                            tx.direction === "IN" ? "text-emerald-400" : tx.direction === "OUT" ? "text-cyber-red" : "text-gray-200"
                          }`}
                        >
                          {tx.direction === "IN" ? "+" : tx.direction === "OUT" ? "-" : ""}
                          {tx.amount}
                        </span>
                        <ExternalLink className="size-3.5 text-gray-400 group-hover:text-cyber-red" />
                      </div>
                    </a>
                    );
                  })}
                </div>
              ) : (
                <div className="p-6 bg-black/30 border border-cyber-border text-center font-mono text-xs text-gray-400">
                  Belum ada riwayat transaksi publik yang tercatat pada alamat ini.
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
