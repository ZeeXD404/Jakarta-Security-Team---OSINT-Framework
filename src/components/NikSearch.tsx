import React, { useState } from "react";
import {
  Search,
  Loader2,
  Fingerprint,
  MapPin,
  Calendar,
  User,
  Info,
  Download,
  Sparkles,
  Hash,
  CheckCircle2,
  AlertTriangle
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { downloadExportFile, getNikRegion } from "../services/osintService";

interface NikData {
  nik: string;
  provCode: string;
  cityCode: string;
  distCode: string;
  serialCode: string;
  province: string;
  city: string;
  district: string;
  villages: string[];
  regionSource: string;
  dob: string;
  birthDay: string;
  zodiac: string;
  generation: string;
  gender: string;
  age: number;
  isValid: boolean;
}

const PROVINCES: Record<string, string> = {
  "11": "ACEH",
  "12": "SUMATERA UTARA",
  "13": "SUMATERA BARAT",
  "14": "RIAU",
  "15": "JAMBI",
  "16": "SUMATERA SELATAN",
  "17": "BENGKULU",
  "18": "LAMPUNG",
  "19": "KEPULAUAN BANGKA BELITUNG",
  "21": "KEPULAUAN RIAU",
  "31": "DKI JAKARTA",
  "32": "JAWA BARAT",
  "33": "JAWA TENGAH",
  "34": "DAERAH ISTIMEWA YOGYAKARTA",
  "35": "JAWA TIMUR",
  "36": "BANTEN",
  "51": "BALI",
  "52": "NUSA TENGGARA BARAT",
  "53": "NUSA TENGGARA TIMUR",
  "61": "KALIMANTAN BARAT",
  "62": "KALIMANTAN TENGAH",
  "63": "KALIMANTAN SELATAN",
  "64": "KALIMANTAN TIMUR",
  "65": "KALIMANTAN UTARA",
  "71": "SULAWESI UTARA",
  "72": "SULAWESI TENGAH",
  "73": "SULAWESI SELATAN",
  "74": "SULAWESI TENGGARA",
  "75": "GORONTALO",
  "76": "SULAWESI BARAT",
  "81": "MALUKU",
  "82": "MALUKU UTARA",
  "91": "PAPUA",
  "92": "PAPUA BARAT",
  "93": "PAPUA SELATAN",
  "94": "PAPUA TENGAH",
  "95": "PAPUA PEGUNUNGAN",
  "96": "PAPUA BARAT DAYA"
};

function getZodiac(day: number, month: number): string {
  const signs: [number, number, string][] = [
    [1, 19, "CAPRICORN"],
    [2, 18, "AQUARIUS"],
    [3, 20, "PISCES"],
    [4, 19, "ARIES"],
    [5, 20, "TAURUS"],
    [6, 20, "GEMINI"],
    [7, 22, "CANCER"],
    [8, 22, "LEO"],
    [9, 22, "VIRGO"],
    [10, 22, "LIBRA"],
    [11, 21, "SCORPIO"],
    [12, 21, "SAGITTARIUS"],
    [12, 31, "CAPRICORN"]
  ];
  for (const [m, maxDay, label] of signs) {
    if (month === m && day <= maxDay) return label;
    if (month < m) return label;
  }
  return "CAPRICORN";
}

function getGeneration(year: number): string {
  if (year >= 2013) return "GEN ALPHA";
  if (year >= 1997) return "GEN Z";
  if (year >= 1981) return "MILENIAL (GEN Y)";
  if (year >= 1965) return "GEN X";
  if (year >= 1946) return "BABY BOOMER";
  return "SILENT GENERATION";
}

const NikSearch: React.FC = () => {
  const [nik, setNik] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<NikData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const analyzeNik = async (input: string) => {
    setError(null);
    if (!/^\d{16}$/.test(input)) {
      setError("NIK HARUS 16 DIGIT ANGKA");
      setLoading(false);
      return;
    }

    try {
      const provCode = input.substring(0, 2);
      const cityCodeStr = input.substring(2, 4);
      const distCodeStr = input.substring(4, 6);
      const serialCode = input.substring(12, 16);

      let day = parseInt(input.substring(6, 8), 10);
      const monthNum = parseInt(input.substring(8, 10), 10);
      const year = parseInt(input.substring(10, 12), 10);

      const gender = day > 40 ? "PEREMPUAN" : "LAKI-LAKI";
      if (day > 40) day -= 40;

      const today = new Date();
      const currentYear = today.getFullYear() % 100;
      const fullYear = year <= currentYear ? 2000 + year : 1900 + year;

      const birthDate = new Date(fullYear, monthNum - 1, day);
      if (
        Number.isNaN(birthDate.getTime()) ||
        birthDate.getFullYear() !== fullYear ||
        birthDate.getMonth() !== monthNum - 1 ||
        birthDate.getDate() !== day
      ) {
        setError("FORMAT TANGGAL LAHIR PADA NIK TIDAK VALID");
        setLoading(false);
        return;
      }

      let age = today.getFullYear() - fullYear;
      const monthDiff = today.getMonth() - (monthNum - 1);
      if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < day)) {
        age--;
      }

      let provinceName = PROVINCES[provCode] || `PROVINSI [${provCode}]`;
      let cityName = `KAB/KOTA [${provCode}.${cityCodeStr}]`;
      let districtName = `KECAMATAN [${provCode}.${cityCodeStr}.${distCodeStr}]`;
      let villages: string[] = [];
      let regionSource = "lokal";

      try {
        const region = await getNikRegion(provCode, cityCodeStr, distCodeStr);
        if (region.provName) provinceName = region.provName.toUpperCase();
        if (region.cityName) cityName = region.cityName.toUpperCase();
        if (region.distName) districtName = region.distName.toUpperCase();
        if (Array.isArray(region.villages)) villages = region.villages;
        regionSource = region.source || "lokal";
      } catch {
        // Keep local fallback labels if API is unreachable
      }

      setResult({
        nik: input,
        provCode,
        cityCode: cityCodeStr,
        distCode: distCodeStr,
        serialCode,
        province: provinceName,
        city: cityName,
        district: districtName,
        villages,
        regionSource,
        dob: birthDate.toLocaleDateString("id-ID", {
          day: "numeric",
          month: "long",
          year: "numeric"
        }),
        birthDay: birthDate.toLocaleDateString("id-ID", { weekday: "long" }).toUpperCase(),
        zodiac: getZodiac(day, monthNum),
        generation: getGeneration(fullYear),
        gender,
        age: Math.max(0, age),
        isValid: true
      });
    } catch {
      setError("FORMAT NIK TIDAK VALID");
    } finally {
      setLoading(false);
    }
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setResult(null);
    analyzeNik(nik);
  };

  const handleExport = () => {
    if (!result) return;
    downloadExportFile(
      `nik_${result.nik.slice(0, 6)}xxxxxx.json`,
      JSON.stringify(result, null, 2),
      "application/json"
    );
  };

  return (
    <div className="space-y-8 sm:space-y-10">
      <div className="text-center">
        <h2 className="text-2xl sm:text-4xl font-sans uppercase tracking-[0.2em] sm:tracking-[0.25em] text-white">
          NIK Analyzer
        </h2>
        <p className="text-xs text-gray-400 mt-2 font-mono uppercase tracking-widest">
          Kemendagri Wilayah &amp; Demographic Extraction Engine
        </p>
      </div>

      <form onSubmit={handleSearch} className="max-w-3xl mx-auto flex flex-col sm:flex-row gap-0 group">
        <div className="relative flex-1">
          <input
            type="text"
            maxLength={16}
            value={nik}
            onChange={(e) => setNik(e.target.value.replace(/\D/g, ""))}
            placeholder="MASUKKAN 16 DIGIT NIK..."
            className="tactical-input sm:border-r-0 pr-10"
          />
          <Fingerprint className="absolute right-4 top-1/2 -translate-y-1/2 size-5 text-cyber-red/30 group-focus-within:text-cyber-red/70 transition-colors pointer-events-none" />
        </div>
        <button type="submit" disabled={loading || nik.length !== 16} className="tactical-btn sm:w-48 whitespace-nowrap">
          {loading ? <Loader2 className="animate-spin size-5" /> : <Search className="size-5" />}
          EKSTRAKSI
        </button>
      </form>

      <AnimatePresence>
        {error && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="max-w-3xl mx-auto p-4 bg-cyber-red/10 border border-cyber-red text-cyber-red text-center font-mono text-xs uppercase"
          >
            {error}
          </motion.div>
        )}

        {result && (
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            className="max-w-4xl mx-auto space-y-6"
          >
            {/* Top summary & export bar */}
            <div className="tactical-card p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 border-cyber-red/30">
              <div className="flex flex-wrap items-center gap-2.5 font-mono text-xs tabular-nums">
                <span className="text-gray-400">STRUKTUR:</span>
                <span className="px-2.5 py-1 bg-black/50 border border-cyber-border text-white">
                  {result.provCode}.{result.cityCode}.{result.distCode}
                </span>
                <span className="px-2.5 py-1 bg-black/50 border border-cyber-border text-cyber-red">
                  {result.nik.substring(6, 12)}
                </span>
                <span className="px-2.5 py-1 bg-black/50 border border-cyber-border text-gray-200">
                  #{result.serialCode}
                </span>
              </div>
              <button
                type="button"
                onClick={handleExport}
                className="min-h-[38px] px-4 py-2 bg-cyber-red/10 border border-cyber-red/40 hover:bg-cyber-red hover:text-black text-cyber-red font-mono text-[11px] uppercase tracking-wider flex items-center gap-2 transition-colors cursor-pointer"
              >
                <Download className="size-3.5" /> EXPORT_JSON
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Identity Card */}
              <div className="tactical-card p-5 sm:p-6 space-y-5 relative overflow-hidden">
                <div className="absolute top-0 right-0 p-2 opacity-10 pointer-events-none">
                  <Fingerprint className="size-24 text-cyber-red" />
                </div>

                <div className="flex items-center gap-4 border-b border-cyber-border pb-4">
                  <div
                    className={`p-3 rounded-sm border ${
                      result.gender === "LAKI-LAKI"
                        ? "bg-blue-500/15 border-blue-500/40 text-blue-400"
                        : "bg-pink-500/15 border-pink-500/40 text-pink-400"
                    }`}
                  >
                    <User className="size-6" />
                  </div>
                  <div>
                    <div className="text-[11px] text-gray-400 font-mono uppercase">Jenis_Kelamin</div>
                    <div className="text-white font-bold tracking-widest">{result.gender}</div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4 tabular-nums">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-[11px] text-gray-400 font-mono uppercase">
                      <Calendar className="size-3.5 text-cyber-red" /> Tgl_Lahir
                    </div>
                    <div className="text-white text-sm font-bold uppercase">{result.dob}</div>
                    <div className="text-[11px] font-mono text-gray-400">HARI {result.birthDay}</div>
                  </div>
                  <div className="space-y-1 text-right">
                    <div className="text-[11px] text-gray-400 font-mono uppercase">Estimasi_Usia</div>
                    <div className="text-white text-sm font-bold uppercase">{result.age} TAHUN</div>
                    <div className="text-[11px] font-mono text-cyber-red">{result.generation}</div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-3 border-t border-cyber-border/50 font-mono tabular-nums">
                  <div className="bg-black/30 p-3 border border-cyber-border/40">
                    <div className="text-[11px] text-gray-400 uppercase flex items-center gap-1.5">
                      <Sparkles className="size-3.5 text-cyber-red" /> Zodiak
                    </div>
                    <div className="text-xs text-white mt-1">{result.zodiac}</div>
                  </div>
                  <div className="bg-black/30 p-3 border border-cyber-border/40">
                    <div className="text-[11px] text-gray-400 uppercase flex items-center gap-1.5">
                      <Hash className="size-3.5 text-cyber-red" /> No_Urut_Reg
                    </div>
                    <div className="text-xs text-white mt-1">{result.serialCode}</div>
                  </div>
                </div>
              </div>

              {/* Region Card */}
              <div className="tactical-card p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold text-cyber-red flex items-center gap-2 uppercase tracking-widest">
                    <MapPin className="size-4" /> Yurisdiksi_Wilayah
                  </h3>
                  <span className="text-[11px] font-mono uppercase px-2.5 py-1 border border-cyber-border bg-black/40 flex items-center gap-1.5 text-gray-200">
                    {result.regionSource === "kemendagri-offline" ||
                    result.regionSource === "kemendagri" ||
                    result.regionSource === "emsifa" ? (
                      <CheckCircle2 className="size-3.5 text-emerald-400" />
                    ) : (
                      <AlertTriangle className="size-3.5 text-yellow-400" />
                    )}
                    SUMBER: {result.regionSource}
                  </span>
                </div>

                <div className="space-y-3 font-mono tabular-nums">
                  <div className="bg-black/30 p-3 border border-cyber-border/50 flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[11px] text-gray-400 uppercase">Provinsi</div>
                      <div className="text-xs text-white uppercase mt-0.5">{result.province}</div>
                    </div>
                    <span className="text-xs text-cyber-red/90">{result.provCode}</span>
                  </div>
                  <div className="bg-black/30 p-3 border border-cyber-border/50 flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[11px] text-gray-400 uppercase">Kabupaten / Kota</div>
                      <div className="text-xs text-white uppercase mt-0.5">{result.city}</div>
                    </div>
                    <span className="text-xs text-cyber-red/90">
                      {result.provCode}.{result.cityCode}
                    </span>
                  </div>
                  <div className="bg-black/30 p-3 border border-cyber-border/50 flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[11px] text-gray-400 uppercase">Kecamatan</div>
                      <div className="text-xs text-white uppercase mt-0.5">{result.district}</div>
                    </div>
                    <span className="text-xs text-cyber-red/90">
                      {result.provCode}.{result.cityCode}.{result.distCode}
                    </span>
                  </div>
                  {result.villages.length > 0 && (
                    <div className="bg-black/30 p-3 border border-cyber-border/50 space-y-2">
                      <div className="flex items-center justify-between text-[11px] text-gray-400 uppercase">
                        <span>Kelurahan / Desa Terdaftar</span>
                        <span className="text-emerald-400">{result.villages.length} WILAYAH</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                        {result.villages.map((kel, idx) => (
                          <span
                            key={`${kel}-${idx}`}
                            className="px-2 py-0.5 bg-black/70 border border-cyber-border text-[11px] text-gray-200 uppercase"
                          >
                            {kel}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="max-w-4xl mx-auto tactical-card p-4 bg-yellow-500/5 border-yellow-500/30 flex gap-4 items-start">
        <Info className="size-5 text-yellow-400 shrink-0 mt-0.5" />
        <p className="text-[11px] text-yellow-300/90 font-mono uppercase font-semibold leading-relaxed">
          DISCLAIMER: ANALISIS INI HANYA BERDASARKAN DEKODE FORMULA KODE WILAYAH KEMENDAGRI &amp; TANGGAL LAHIR NIK.
          SISTEM TIDAK MENGAKSES DATABASE DUKCAPIL ATAU MENYIMPAN DATA PRIBADI. KODE WILAYAH PEMEKARAN LAMA DAPAT
          MENGALAMI PERUBAHAN NAMA.
        </p>
      </div>
    </div>
  );
};

export default NikSearch;
