import React, { useState } from "react";
import {
  Shield,
  Target,
  Cpu,
  AlertTriangle,
  Lock,
  Layers,
  Compass,
  Code2,
  CheckCircle2,
  GitFork,
  Move,
  FileCheck2,
  KeyRound,
  Radio,
  Sparkles,
  Terminal,
  Activity,
  Flame
} from "lucide-react";
import { motion } from "motion/react";
import KaliLogo from "./KaliLogo";

interface ChallengeItem {
  id: string;
  category: "Arsitektur" | "Intelijen" | "Forensik" | "Mobile" | "Navigasi";
  title: string;
  problem: string;
  resolution: string;
}

const CHALLENGES: ChallengeItem[] = [
  {
    id: "osint-framework-tree",
    category: "Navigasi",
    title: "Restrukturisasi Direktori Ala OSINT Framework & Dual-Mode Canvas",
    problem:
      "Dengan bertambahnya lebih dari 22 modul investigasi, tata letak tab mendatar menjadi penuh, sulit dipindai dengan cepat, dan tidak mencerminkan metodologi klasifikasi intelijen standar industri (osintframework.com).",
    resolution:
      "Merancang pohon taksonomi hierarki 8 kategori utama dengan kode notasi operasional (L) Live, (O) Offline, (D) Dork, (G) Graf/Peta, (B) Batch/CoC. Dilengkapi diagram cabang SVG bergaris kurva Bezier interaktif, pencarian modul real-time, toggle diagram/daftar, serta sidebar explorer saat berada di dalam alat kerja."
  },
  {
    id: "multi-touch-pinch",
    category: "Mobile",
    title: "Multi-Touch Pinch-to-Zoom Terjangkar pada Graf Entitas & Peta Spasial",
    problem:
      "Penyelidikan relasi node-and-edge dan peta lintasan pada perangkat ponsel Android sering terganggu karena sentuhan 2 jari mendeteksi pergeseran node individual alih-alih pembesaran kanvas, serta zoom peta diskrit yang patah-patah.",
    resolution:
      "Menerapkan pelacakan multi-pointer presisi pada pointer capture, mengunci pergeseran node saat terdeteksi lebih dari satu jari, serta menghitung pembesaran berbasis jarak Euclidean terjangkar tepat pada titik tengah jari (midpoint-anchored zoom) dengan kalkulasi fraksional Web Mercator kontinu (zoom level 2.0-16.0)."
  },
  {
    id: "standalone-censys-github",
    category: "Arsitektur",
    title: "Eksekusi Mandiri API Censys v3 & GitHub PAT Tanpa Server Perantara",
    problem:
      "Ketika infrastruktur server backend non-aktif atau mati, kueri yang bergantung pada proxy server mengalami timeout panjang (18-25 detik), sementara kunci API Censys dan GitHub 5.000 req/jam sebelumnya hanya tersimpan di backend.",
    resolution:
      "Memindahkan logika kueri Censys Platform v3 dan autentikasi token GitHub Personal Access langsung ke dalam runtime native client (CapacitorHttp). Hasil pencarian IP langsung diperkaya dengan port TLS, sertifikat, dan passive DNS, sementara limitasi pencarian GitHub meningkat dari 60 menjadi 5.000 kueri/jam tanpa perlu server luar."
  },
  {
    id: "chain-of-custody",
    category: "Forensik",
    title: "Jaminan Integritas Rantai Bukti Digital (Chain of Custody SHA-256)",
    problem:
      "Temuan intelijen yang tersebar antar modul (peta, graf, email, kebocoran) sulit dikompilasi menjadi berkas laporan yang dapat dipertanggungjawabkan keabsahan datanya di ranah hukum atau audit siber.",
    resolution:
      "Membangun generator laporan forensik otomatis yang merangkum seluruh entitas terpilih, kronologi timeline, koordinat GPS, serta menyegel dokumen dengan stempel waktu ISO dan tanda tangan kriptografis hash SHA-256 (Chain of Custody) yang siap diekspor."
  },
  {
    id: "standalone-apk",
    category: "Arsitektur",
    title: "Bypass CORS & Eksekusi Mandiri 100% di Android WebView",
    problem:
      "WebView bawaan Android memblokir permintaan lintas domain (CORS) ke puluhan endpoint OSINT publik, sementara pembungkus web standar sering gagal berjalan tanpa koneksi server perantara.",
    resolution:
      "Mengintegrasikan layer HTTP native setingkat OS melalui CapacitorHttp serta DNS-over-HTTPS (DoH Cloudflare/Google), sehingga seluruh permintaan HTTP berjalan langsung dari IP perangkat pengguna secara independen."
  },
  {
    id: "login-wall",
    category: "Intelijen",
    title: "Mitigasi Login Wall, Redirection & False Positive 80+ Platform",
    problem:
      "Banyak platform sosial modern mengalihkan crawler otomatis ke halaman login atau mengembalikan kode status HTTP 200 meskipun akun tidak terdaftar, serta rentan gagal saat pengguna memasukkan nama berspasi.",
    resolution:
      "Membangun mesin normalisasi varian handle otomatis, validasi heuristik konten OpenGraph/JSON respons, dan penandaan status jujur (Login Wall) lengkap dengan tombol pivot pencarian Google Dork terarah."
  },
  {
    id: "region-mismatch",
    category: "Intelijen",
    title: "Resolusi Kode Wilayah Kemendagri & NIK 16 Digit Offline",
    problem:
      "Dataset struktur kode wilayah kependudukan sering memiliki inkonsistensi prefiks kecamatan antara format BPS dan Kemendagri, sehingga modul NIK sering hanya menampilkan angka mentah.",
    resolution:
      "Menerapkan parsing prefiks hierarkis bertingkat (provinsi -> kabupaten/kota -> kecamatan) yang dibundel secara offline di dalam aset aplikasi, memungkinkan validasi NIK instan tanpa koneksi internet."
  },
  {
    id: "client-forensics",
    category: "Forensik",
    title: "Forensik Berkas EXIF, PDF & OCR Tanpa Mengunggah Data Sensitif",
    problem:
      "Pengunggahan foto dokumen, bukti transaksi QRIS, atau metadata file ke server pihak ketiga melanggar protokol OPSEC dan berisiko kebocoran data sensitif investigator.",
    resolution:
      "Seluruh parser metadata EXIF, pembacaan struktur PDF, optical character recognition (OCR Tesseract client-side), dan dekoder payload QRIS EMVCo dijalankan murni di memori RAM perangkat klien."
  }
];

const OBJECTIVES = [
  {
    icon: GitFork,
    title: "Standardisasi Taksonomi OSINT Framework",
    description:
      "Menyusun seluruh alur investigasi identitas, jaringan, telekomunikasi, kependudukan, hingga aset finansial ke dalam struktur pohon terarah ala osintframework.com yang sistematis dan mudah dipelajari."
  },
  {
    icon: Shield,
    title: "Kemandirian Operasional & Disiplin OPSEC",
    description:
      "Meniadakan ketergantungan pada server pihak ketiga. Bukti forensik sensitif, token kueri, dan hasil pengintaian diproses langsung di perangkat tanpa meninggalkan jejak log pada server perantara."
  },
  {
    icon: FileCheck2,
    title: "Korelasi Multi-Vektor & Rantai Bukti (CoC)",
    description:
      "Menghubungkan temuan username, email, IP, dan transaksi kripto ke dalam kanvas graf interaktif dan timeline forensik yang dapat disegel dengan hash kriptografi SHA-256 untuk audit pembuktian."
  }
];

const RECENT_MILESTONES = [
  {
    tag: "V.1.4 — Standalone & Direct API",
    title: "Injeksi API Censys v3 & GitHub PAT Langsung di Klien",
    desc: "Menghubungkan kueri IP langsung ke Censys Platform v3 API (port TLS, reverse DNS, software banner) dan menyuntikkan token GitHub PAT untuk 5.000 req/jam tanpa perantara server."
  },
  {
    tag: "V.1.3 — Navigasi & Ergonomi Visual",
    title: "Arsitektur Pohon OSINT Framework & Dual-Mode Diagram",
    desc: "Transformasi menu aplikasi menjadi diagram pohon bercabang interaktif (osintframework.com standard) dengan notasi (L)/(O)/(D)/(G)/(B) serta sidebar eksplorasi modul."
  },
  {
    tag: "V.1.2 — Multi-Touch Gestures",
    title: "Pinch-to-Zoom 2 Jari Terjangkar pada Graf & Peta",
    desc: "Penerapan gesture multi-pointer sejati untuk pembesaran/pengecilan terjangkar titik tengah jari dan pergeseran kanvas simultan pada Visual Link Graph dan Peta Spasial."
  },
  {
    tag: "V.1.1 — Forensic Integrity",
    title: "Chain of Custody Forensik SHA-256 & Batch Enrichment",
    desc: "Penyegelan berkas investigasi dengan hash kriptografi SHA-256 untuk pemenuhan rantai bukti digital serta pemindaian massal multi-target ke dalam ruang kerja taktis."
  },
  {
    tag: "V.1.0 — Branding & Identitas Taktis",
    title: "Layar Boot Naga Kali Linux & Pipeline APK Garuda Otomatis",
    desc: "Pembaruan visual boot screen dengan logo naga Kali Linux berpendar merah, serta skrip otomatisasi ikon APK Android & splash screen dari emblem Garuda JakartaSecTeam."
  }
];

export default function Developer() {
  const [selectedCategory, setSelectedCategory] = useState<string>("Semua");

  const categories = ["Semua", "Navigasi", "Mobile", "Arsitektur", "Intelijen", "Forensik"];

  const filteredChallenges =
    selectedCategory === "Semua"
      ? CHALLENGES
      : CHALLENGES.filter((item) => item.category === selectedCategory);

  return (
    <div className="max-w-5xl mx-auto space-y-12 py-6 px-4 md:px-6">
      {/* Hero Profile */}
      <section className="tactical-card space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 border-b border-cyber-border pb-6">
          <div className="flex items-center gap-5">
            <div className="size-16 sm:size-20 shrink-0 border border-cyber-red/50 bg-black overflow-hidden rounded-sm relative group">
              <img
                src="/assets/aistudio/avatars-000157159107-80sner-t240x240_0e852c7e.jpg"
                alt="WhyLaugh404"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500"
              />
              <div className="absolute inset-0 border border-cyber-red/30 pointer-events-none" />
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs text-cyber-red uppercase tracking-widest">
                  Profil Pengembang Aplikasi
                </span>
                <span className="inline-block size-2 rounded-full bg-emerald-400 animate-pulse" title="Status Aktif" />
              </div>
              <h1 className="text-3xl md:text-4xl font-bold tracking-tight text-white uppercase">
                WhyLaugh<span className="text-cyber-red">404</span>
              </h1>
              <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-gray-400 pt-1">
                <span className="text-gray-200">Software Engineer &amp; Reverse Engineer</span>
                <span aria-hidden="true" className="text-gray-600">·</span>
                <span>JakartaSecTeam</span>
              </div>
            </div>
          </div>

          <div className="font-mono text-xs text-gray-400 bg-black/80 border border-cyber-border px-4 py-3 space-y-1.5 shrink-0">
            <div className="flex items-center gap-2 text-white font-semibold">
              <KaliLogo className="size-4 text-cyber-red shrink-0" />
              <span>JST-OSINT V.1 (Suite Standalone)</span>
            </div>
            <div className="text-gray-400 text-[11px]">
              Engine: React 19 + TypeScript + Capacitor Native
            </div>
            <div className="text-emerald-400 text-[11px] flex items-center gap-1.5">
              <span className="size-1.5 rounded-full bg-emerald-400" />
              <span>100% Standalone Client (Zero Backend Lock)</span>
            </div>
          </div>
        </div>

        <p className="font-mono text-sm md:text-[15px] text-gray-300 leading-relaxed">
          Platform ini dirancang dan dibangun dari awal oleh <span className="text-white font-bold">WhyLaugh404</span> untuk mempersenjatai praktisi intelijen sumber terbuka, peneliti siber independen, dan tim pertahanan siber <span className="text-cyber-red font-semibold">JakartaSecTeam</span> dengan instrumen penelusuran mandiri berstandar tinggi. Berangkat dari filosofi transparansi teknis, aplikasi ini menolak ilusi data buatan (*anti-mock*) dan mengutamakan ketahanan operasional penuh di lapangan—dapat dijalankan langsung di perangkat Android tanpa ketergantungan server perantara yang rentan mengalami *downtime*.
        </p>

        {/* Quick Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
          <div className="bg-black/60 border border-cyber-border/80 p-3 space-y-1">
            <div className="font-mono text-xl font-bold text-white tabular-nums">22+</div>
            <div className="font-mono text-[11px] text-gray-400 uppercase tracking-wider">Modul Taktis</div>
          </div>
          <div className="bg-black/60 border border-cyber-border/80 p-3 space-y-1">
            <div className="font-mono text-xl font-bold text-cyber-red tabular-nums">8 Cabang</div>
            <div className="font-mono text-[11px] text-gray-400 uppercase tracking-wider">Pohon Framework</div>
          </div>
          <div className="bg-black/60 border border-cyber-border/80 p-3 space-y-1">
            <div className="font-mono text-xl font-bold text-emerald-400 tabular-nums">5.000/jam</div>
            <div className="font-mono text-[11px] text-gray-400 uppercase tracking-wider">Kuota GitHub PAT</div>
          </div>
          <div className="bg-black/60 border border-cyber-border/80 p-3 space-y-1">
            <div className="font-mono text-xl font-bold text-sky-400 tabular-nums">SHA-256</div>
            <div className="font-mono text-[11px] text-gray-400 uppercase tracking-wider">Rantai Bukti (CoC)</div>
          </div>
        </div>
      </section>

      {/* Rekam Jejak Evolusi Pengembangan (Milestones Terkini) */}
      <section className="space-y-6">
        <div className="flex items-center gap-3 border-b border-cyber-border pb-3">
          <Flame className="size-5 text-cyber-red shrink-0" />
          <h2 className="text-xl md:text-2xl font-bold text-white tracking-tight uppercase">
            Rekam Jejak Evolusi &amp; Pembaruan Terkini
          </h2>
        </div>

        <div className="space-y-3 font-mono">
          {RECENT_MILESTONES.map((item, idx) => (
            <motion.div
              key={item.tag}
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: idx * 0.04 }}
              className="bg-black/70 border border-cyber-border/80 hover:border-cyber-red/60 p-4 transition-colors space-y-1.5"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs">
                <span className="font-bold text-white">{item.title}</span>
                <span className="text-cyber-red text-[11px] font-semibold">{item.tag}</span>
              </div>
              <p className="text-xs text-gray-400 leading-relaxed">{item.desc}</p>
            </motion.div>
          ))}
        </div>
      </section>

      {/* Tujuan Pengembangan */}
      <section className="space-y-6">
        <div className="flex items-center gap-3 border-b border-cyber-border pb-3">
          <Compass className="size-5 text-cyber-red shrink-0" />
          <h2 className="text-xl md:text-2xl font-bold text-white tracking-tight uppercase">
            Pilar Utama Pengembangan
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {OBJECTIVES.map((obj, idx) => (
            <motion.div
              key={obj.title}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: idx * 0.05 }}
              className="tactical-card p-6 space-y-4"
            >
              <obj.icon className="size-6 text-cyber-red" />
              <h3 className="text-base font-bold text-white uppercase tracking-wide">
                {obj.title}
              </h3>
              <p className="font-mono text-xs md:text-[13px] text-gray-400 leading-relaxed">
                {obj.description}
              </p>
            </motion.div>
          ))}
        </div>
      </section>

      {/* Standar Rekayasa & Disiplin OPSEC */}
      <section className="tactical-card p-6 md:p-8 space-y-5">
        <div className="flex items-center gap-3 border-b border-cyber-border pb-4">
          <Lock className="size-5 text-cyber-red shrink-0" />
          <h2 className="text-xl font-bold text-white tracking-tight uppercase">
            Disiplin Rekayasa &amp; OPSEC Tanpa Kompromi
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 font-mono text-xs md:text-sm text-gray-300 leading-relaxed">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-white font-semibold">
              <CheckCircle2 className="size-4 text-cyber-red shrink-0" />
              <span>Integritas Fakta Lapangan (*No Mock*)</span>
            </div>
            <p className="text-gray-400">
              Sistem menolak manipulasi data buatan. Apabila platform mengembalikan status proteksi Cloudflare, *login-wall*, atau batas kueri, sistem menampilkan diagnosis teknis riil apa adanya beserta panduan pivot penyelidikan lanjutan.
            </p>
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-2 text-white font-semibold">
              <Code2 className="size-4 text-cyber-red shrink-0" />
              <span>Zero-Footprint &amp; Isolasi Sesi Lokal</span>
            </div>
            <p className="text-gray-400">
              Kunci API pribadi (Censys, GitHub PAT, Telegram) serta hasil analisis bukti tidak pernah dikirim ke pihak luar atau disimpan permanen. Saat sesi aplikasi ditutup, memori sementara dibersihkan secara tuntas.
            </p>
          </div>
        </div>
      </section>

      {/* Kesulitan & Tantangan Teknis Riil */}
      <section className="space-y-6 pb-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-cyber-border pb-4">
          <div className="flex items-center gap-3">
            <AlertTriangle className="size-5 text-cyber-red shrink-0" />
            <h2 className="text-xl md:text-2xl font-bold text-white tracking-tight uppercase">
              Tantangan Rekayasa &amp; Solusi Teknis
            </h2>
          </div>

          <div className="flex flex-wrap gap-2">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`min-h-[38px] px-3.5 py-2 font-mono text-[11px] uppercase tracking-wider border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedCategory === cat
                    ? "bg-cyber-red text-black border-cyber-red font-bold"
                    : "bg-black/60 text-gray-300 border-cyber-border hover:text-white hover:border-gray-500"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-4">
          {filteredChallenges.map((item, idx) => (
            <motion.article
              key={item.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: idx * 0.04 }}
              className="bg-cyber-card/80 border border-cyber-border p-6 space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-cyber-border/70 pb-3">
                <h3 className="text-base md:text-lg font-bold text-white tracking-tight">
                  {String(idx + 1).padStart(2, "0")}. {item.title}
                </h3>
                <span className="font-mono text-xs text-cyber-red whitespace-nowrap shrink-0 font-bold">
                  {item.category}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 font-mono text-xs md:text-[13px] leading-relaxed">
                <div className="space-y-1.5">
                  <div className="text-gray-400 uppercase tracking-wider text-[11px]">
                    Kendala / Masalah Lapangan
                  </div>
                  <p className="text-gray-300">{item.problem}</p>
                </div>

                <div className="space-y-1.5">
                  <div className="text-cyber-red uppercase tracking-wider text-[11px]">
                    Solusi Rekayasa Pengembang
                  </div>
                  <p className="text-gray-200">{item.resolution}</p>
                </div>
              </div>
            </motion.article>
          ))}
        </div>
      </section>

      {/* Penutup */}
      <footer className="text-center pt-6 pb-4 border-t border-cyber-border space-y-2 font-mono">
        <div className="flex items-center justify-center gap-2 text-xs text-gray-400">
          <Cpu className="size-4 text-cyber-red" />
          <span>
            Arsitektur &amp; Rekayasa Sistem oleh <span className="text-white font-bold">WhyLaugh404</span> untuk riset operasional pertahanan siber <span className="text-cyber-red font-semibold">JakartaSecTeam</span>
          </span>
        </div>
      </footer>
    </div>
  );
}
