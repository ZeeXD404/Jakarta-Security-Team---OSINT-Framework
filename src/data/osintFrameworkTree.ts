export type FrameworkTargetTab =
  | 'username'
  | 'social'
  | 'email'
  | 'probers'
  | 'batch'
  | 'workspace'
  | 'report'
  | 'phone'
  | 'url'
  | 'qris'
  | 'crypto'
  | 'leak'
  | 'ip'
  | 'network'
  | 'metadata'
  | 'hash'
  | 'dorker'
  | 'vehicle'
  | 'nik'
  | 'sockpuppet'
  | 'about'
  | 'developer'
  | 'drive';

export type WorkspaceSubTab = 'graph' | 'map' | 'timeline' | 'gaia';
export type ProberSubTab = 'telegram' | 'lifestyle';
export type FrameworkTargetSubTab = WorkspaceSubTab | ProberSubTab;

export type FrameworkLegendCode = 'L' | 'O' | 'D' | 'G' | 'B';

export interface FrameworkLegendItem {
  code: FrameworkLegendCode;
  label: string;
  description: string;
}

export interface OsintTreeNode {
  id: string;
  name: string;
  description: string;
  tab?: FrameworkTargetTab;
  subTab?: FrameworkTargetSubTab;
  marker?: FrameworkLegendCode;
  keywords?: string[];
  children?: OsintTreeNode[];
}

export const FRAMEWORK_LEGEND: FrameworkLegendItem[] = [
  {
    code: 'L',
    label: '(L) Live Probe',
    description: 'Melakukan kueri langsung ke API / layanan target secara real-time'
  },
  {
    code: 'O',
    label: '(O) Offline / Lokal',
    description: 'Diproses lokal di browser/server tanpa mengirim data sensitif keluar'
  },
  {
    code: 'D',
    label: '(D) Google Dork',
    description: 'Menyusun operator pencarian lanjutan & indeks mesin pencari'
  },
  {
    code: 'G',
    label: '(G) Graf & Spasial',
    description: 'Visualisasi relasi entitas, peta lintasan, dan kronologi investigasi'
  },
  {
    code: 'B',
    label: '(B) Batch & CoC',
    description: 'Pemrosesan target massal dan pelaporan Chain-of-Custody SHA-256'
  }
];

export const OSINT_FRAMEWORK_TREE: OsintTreeNode = {
  id: 'root',
  name: 'JSTeam OSINT Framework',
  description: 'Direktori terstruktur modul intelijen sumber terbuka, forensik digital, dan korelasi entitas.',
  children: [
    {
      id: 'cat-username-social',
      name: 'Username & Identitas Sosial',
      description: 'Pelacakan jejak akun publik, korelasi handle lintas platform, dan forensik Telegram.',
      keywords: ['username', 'handle', 'sosmed', 'telegram', 'bot', 'channel', 'akun'],
      children: [
        {
          id: 'mod-username',
          name: 'Username Scanner (80+ Platform)',
          description: 'Deteksi keberadaan handle across GitHub, Reddit, GitLab, forum, dan repositori.',
          tab: 'username',
          marker: 'L',
          keywords: ['username', 'handle', 'alias', 'cek username', 'enumerasi']
        },
        {
          id: 'mod-social',
          name: 'Intel Sosmed & Behavioral',
          description: 'Profil lintas platform, aktivitas jam aktif, tautan bio, dan ekstraksi identitas.',
          tab: 'social',
          marker: 'L',
          keywords: ['sosmed', 'social', 'profil', 'aktivitas', 'behavioral']
        },
        {
          id: 'mod-probers-telegram',
          name: 'Telegram Forensics (Bot, ID, Channel)',
          description: 'Resolusi ID MTProto/Bot API, metadata grup/channel, dan status akun publik.',
          tab: 'probers',
          subTab: 'telegram',
          marker: 'L',
          keywords: ['telegram', 'mtproto', 'channel', 'grup', 'bot', 'probers']
        }
      ]
    },
    {
      id: 'cat-email-leak',
      name: 'Alamat Email & Kebocoran',
      description: 'Validasi kepemilikan akun via recovery/lupa password, cek breach, dan jejak developer.',
      keywords: ['email', 'breach', 'leak', 'kebocoran', 'infostealer', 'password', 'gravatar', 'github'],
      children: [
        {
          id: 'mod-email',
          name: 'Lacak & Forensik Email',
          description: 'MX/SPF/DMARC, Gravatar, GitHub commit mail, dan probe registrasi layanan.',
          tab: 'email',
          marker: 'L',
          keywords: ['email', 'gmail', 'recovery', 'lacak email', 'smtp', 'mx']
        },
        {
          id: 'mod-leak',
          name: 'Audit Kebocoran Data & Infostealer',
          description: 'Pengecekan eksposur kredensial breach, stealer logs, dan domain terkompromi.',
          tab: 'leak',
          marker: 'L',
          keywords: ['leak', 'breach', 'kebocoran', 'hibp', 'infostealer', 'password']
        },
        {
          id: 'mod-probers-lifestyle',
          name: 'Developer & Lifestyle Probers',
          description: 'Pelacakan aktivitas GitHub commits, NPM/PyPI, Spotify, Steam, dan layanan digital.',
          tab: 'probers',
          subTab: 'lifestyle',
          marker: 'L',
          keywords: ['developer', 'lifestyle', 'github', 'spotify', 'steam', 'probers']
        }
      ]
    },
    {
      id: 'cat-domain-ip-url',
      name: 'Domain, IP & URL',
      description: 'Pemetaan infrastruktur jaringan, DNS, sertifikat SSL, geolokasi IP, dan phishing.',
      keywords: ['domain', 'ip', 'dns', 'ssl', 'whois', 'url', 'phishing', 'censys', 'subdomain'],
      children: [
        {
          id: 'mod-network',
          name: 'Arsitektur Domain, DNS & SSL',
          description: 'WHOIS, record DNS lengkap, sertifikat CT-Logs, subdomain, dan HTTP headers.',
          tab: 'network',
          marker: 'L',
          keywords: ['domain', 'dns', 'whois', 'ssl', 'subdomain', 'info domain']
        },
        {
          id: 'mod-ip',
          name: 'Intel Geografis IP & Censys',
          description: 'ASN, koordinat lokasi IP, port terbuka, layanan host, dan reputasi ancaman.',
          tab: 'ip',
          marker: 'L',
          keywords: ['ip', 'censys', 'asn', 'geolokasi', 'port', 'lacak ip']
        },
        {
          id: 'mod-url',
          name: 'Inspektor URL & Deteksi Phishing',
          description: 'Unshorten tautan, rantai redirect, inspeksi header aman, dan skor phishing.',
          tab: 'url',
          marker: 'L',
          keywords: ['url', 'link', 'phishing', 'redirect', 'cek url']
        }
      ]
    },
    {
      id: 'cat-phone-id-vehicle',
      name: 'Telepon, Kependudukan & Kendaraan',
      description: 'Identifikasi nomor seluler, E-Wallet/rekening terkait, struktur NIK, dan kode plat kendaraan.',
      keywords: ['hp', 'telepon', 'whatsapp', 'ewallet', 'nik', 'ktp', 'plat', 'kendaraan', 'nopol'],
      children: [
        {
          id: 'mod-phone',
          name: 'Lacak Nomor HP & E-Wallet/Bank',
          description: 'Operator, wilayah HLR, integrasi WhatsApp/Telegram, dan identifikasi dompet digital.',
          tab: 'phone',
          marker: 'L',
          keywords: ['hp', 'nomor', 'telepon', 'ewallet', 'dana', 'ovo', 'gopay', 'lacak hp']
        },
        {
          id: 'mod-nik',
          name: 'Analisis NIK Kemendagri',
          description: 'Dekode 16 digit NIK: provinsi, kabupaten/kota, kecamatan, tanggal lahir, dan gender.',
          tab: 'nik',
          marker: 'O',
          keywords: ['nik', 'ktp', 'dukcapil', 'kemendagri', 'analisis nik']
        },
        {
          id: 'mod-vehicle',
          name: 'Pelacakan Plat Nomor Kendaraan',
          description: 'Identifikasi kode wilayah TNKB/Samsat, sub-wilayah, dan tautan cek pajak resmi.',
          tab: 'vehicle',
          marker: 'O',
          keywords: ['plat', 'kendaraan', 'nopol', 'tnkb', 'samsat', 'pelacakan plat']
        }
      ]
    },
    {
      id: 'cat-files-finance-crypto',
      name: 'Dokumen, Gambar, QRIS & Kripto',
      description: 'Forensik berkas EXIF/PDF, dekode payload QRIS EMVCo, lacak blockchain, dan analisis hash.',
      keywords: ['metadata', 'exif', 'pdf', 'ocr', 'qris', 'crypto', 'btc', 'eth', 'hash', 'token'],
      children: [
        {
          id: 'mod-metadata',
          name: 'Forensik Metadata EXIF, PDF & OCR',
          description: 'Ekstraksi GPS kamera, serial perangkat, penulis PDF, dan OCR teks dari gambar.',
          tab: 'metadata',
          marker: 'O',
          keywords: ['metadata', 'exif', 'gps', 'pdf', 'ocr', 'gambar', 'cek metadata']
        },
        {
          id: 'mod-qris',
          name: 'Pelacakan QRIS (EMVCo/ASPI)',
          description: 'Parsing Tag-Length-Value QRIS untuk merchant ID, NMID, kota, dan penyedia PJSP.',
          tab: 'qris',
          marker: 'O',
          keywords: ['qris', 'emvco', 'nmid', 'merchant', 'lacak qris']
        },
        {
          id: 'mod-crypto',
          name: 'Pelacakan Aset Kripto (BTC/ETH)',
          description: 'Audit saldo address, riwayat transaksi on-chain, dan klaster alamat kripto.',
          tab: 'crypto',
          marker: 'L',
          keywords: ['crypto', 'bitcoin', 'ethereum', 'wallet', 'blockchain', 'crypto trace']
        },
        {
          id: 'mod-hash',
          name: 'Hash & Token Lab (100K Audit)',
          description: 'Identifikasi tipe hash, dekode JWT/Base64/Hex, dan audit kekuatan kredensial.',
          tab: 'hash',
          marker: 'O',
          keywords: ['hash', 'jwt', 'token', 'md5', 'sha256', 'hash lab']
        }
      ]
    },
    {
      id: 'cat-search-opsec',
      name: 'Pencarian Lanjut & OPSEC',
      description: 'Penyusunan query Google Dork terarah dan manajemen identitas penyamaran investigasi.',
      keywords: ['dork', 'google dork', 'opsec', 'sock puppet', 'persona', '2fa', 'burner'],
      children: [
        {
          id: 'mod-dorker',
          name: 'Google Dork Generator',
          description: 'Kumpulan template operator site:, filetype:, inurl:, intitle: untuk riset pasif.',
          tab: 'dorker',
          marker: 'D',
          keywords: ['dork', 'google dork', 'filetype', 'inurl', 'pencarian']
        },
        {
          id: 'mod-sockpuppet',
          name: 'Sock Puppet Lab (Persona, Burner & 2FA)',
          description: 'Generator persona investigasi, kredensial uji lokal, dan autentikator TOTP 2FA.',
          tab: 'sockpuppet',
          marker: 'O',
          keywords: ['sock puppet', 'persona', 'opsec', '2fa', 'totp', 'burner']
        }
      ]
    },
    {
      id: 'cat-correlation-report',
      name: 'Analisis Korelasi, Batch & Laporan',
      description: 'Hubungkan seluruh temuan ke graf relasi, peta spasial, timeline, dan laporan CoC.',
      keywords: ['graf', 'graph', 'peta', 'map', 'timeline', 'gaia', 'batch', 'laporan', 'coc', 'sha256'],
      children: [
        {
          id: 'mod-batch',
          name: 'Bulk Target Batch Enrichment',
          description: 'Eksekusi pemindaian serentak multi-target dengan agregasi otomatis ke workspace.',
          tab: 'batch',
          marker: 'B',
          keywords: ['batch', 'bulk', 'massal', 'enrichment']
        },
        {
          id: 'mod-workspace-graph',
          name: 'Graf Keterkaitan Entitas',
          description: 'Kanvas relasi node-and-edge interaktif dengan zoom dua jari dan filter tipe entitas.',
          tab: 'workspace',
          subTab: 'graph',
          marker: 'G',
          keywords: ['graf', 'graph', 'relasi', 'link analysis', 'node']
        },
        {
          id: 'mod-workspace-map',
          name: 'Peta Spasial & Lintasan',
          description: 'Pemetaan titik koordinat IP, EXIF, dan jejak lokasi dengan kontrol pinch-to-zoom.',
          tab: 'workspace',
          subTab: 'map',
          marker: 'G',
          keywords: ['peta', 'map', 'spasial', 'koordinat', 'geolokasi']
        },
        {
          id: 'mod-workspace-timeline',
          name: 'Kronologi Forensik Timeline',
          description: 'Urutan kronologis peristiwa akun, commit, kebocoran data, dan log forensik.',
          tab: 'workspace',
          subTab: 'timeline',
          marker: 'G',
          keywords: ['timeline', 'kronologi', 'waktu', 'forensik']
        },
        {
          id: 'mod-workspace-gaia',
          name: 'Google GAIA ID Profiler',
          description: 'Korelasi ID akun Google GAIA, layanan terhubung, dan jejak publik terkait.',
          tab: 'workspace',
          subTab: 'gaia',
          marker: 'G',
          keywords: ['gaia', 'google', 'id', 'profiler']
        },
        {
          id: 'mod-report',
          name: 'Laporan Forensik CoC (SHA-256)',
          description: 'Ekspor laporan investigasi terstruktur beserta hash integritas Chain-of-Custody.',
          tab: 'report',
          marker: 'B',
          keywords: ['laporan', 'report', 'coc', 'chain of custody', 'sha256']
        }
      ]
    },
    {
      id: 'cat-platform-info',
      name: 'Informasi Platform',
      description: 'Dokumentasi arsitektur JSTeam, kapabilitas sistem, dan profil pengembang.',
      keywords: ['tentang', 'about', 'pengembang', 'developer', 'dokumentasi'],
      children: [
        {
          id: 'mod-about',
          name: 'Tentang JSTeam',
          description: 'Ringkasan arsitektur sistem, etika OSINT, dan catatan penggunaan.',
          tab: 'about',
          keywords: ['tentang', 'about', 'jsteam']
        },
        {
          id: 'mod-developer',
          name: 'Tentang Pengembang',
          description: 'Informasi tim pengembang Jakarta Sec Team dan kontak resmi.',
          tab: 'developer',
          keywords: ['pengembang', 'developer', 'jakarta sec team']
        },
        {
          id: 'mod-drive-backup',
          name: 'Backup Google Drive (.ZIP)',
          description: 'Kemas seluruh source code, proyek Android, dan database offline ke ZIP lalu push ke Google Drive.',
          tab: 'drive',
          marker: 'B',
          keywords: ['google drive', 'drive', 'zip', 'backup', 'export', 'database']
        }
      ]
    }
  ]
};

export function collectCategoryIds(node: OsintTreeNode = OSINT_FRAMEWORK_TREE): string[] {
  const ids: string[] = [];
  if (node.children && node.children.length > 0) {
    ids.push(node.id);
    for (const child of node.children) {
      ids.push(...collectCategoryIds(child));
    }
  }
  return ids;
}

export function countLeafModules(node: OsintTreeNode = OSINT_FRAMEWORK_TREE): number {
  if (!node.children || node.children.length === 0) {
    return node.tab ? 1 : 0;
  }
  return node.children.reduce((acc, child) => acc + countLeafModules(child), 0);
}

export function findTreePathForTarget(
  tab: FrameworkTargetTab,
  subTab?: FrameworkTargetSubTab
): OsintTreeNode[] {
  function dfs(current: OsintTreeNode, trail: OsintTreeNode[]): OsintTreeNode[] | null {
    const nextTrail = [...trail, current];
    if (current.tab === tab) {
      if (!subTab || current.subTab === subTab) {
        return nextTrail;
      }
    }
    if (current.children) {
      for (const child of current.children) {
        const found = dfs(child, nextTrail);
        if (found) return found;
      }
    }
    return null;
  }

  const exact = dfs(OSINT_FRAMEWORK_TREE, []);
  if (exact) return exact;

  // Fallback by tab only if subTab didn't match specifically
  function dfsTabOnly(current: OsintTreeNode, trail: OsintTreeNode[]): OsintTreeNode[] | null {
    const nextTrail = [...trail, current];
    if (current.tab === tab) return nextTrail;
    if (current.children) {
      for (const child of current.children) {
        const found = dfsTabOnly(child, nextTrail);
        if (found) return found;
      }
    }
    return null;
  }

  return dfsTabOnly(OSINT_FRAMEWORK_TREE, []) ?? [OSINT_FRAMEWORK_TREE];
}
