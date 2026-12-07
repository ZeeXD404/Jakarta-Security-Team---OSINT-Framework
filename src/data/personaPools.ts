import { OpsecChecklistState, SockPuppetPersona } from "../types";

export interface RegionProfile {
  id: string;
  label: string;
  country: string;
  city: string;
  postalArea: string;
  timezone: string;
  utcOffset: string;
  locale: string;
  keyboardLayout: string;
  activeWindow: string;
  languagePool: "id" | "intl";
  suggestedUserAgent: string;
}

export interface ProfessionProfile {
  id: string;
  title: string;
  workplaceContext: string;
  typicalHours: string;
  bioTemplate: string;
}

export interface ToneProfile {
  id: string;
  label: string;
  description: string;
  bioJoiner: string;
}

export const REGION_PROFILES: RegionProfile[] = [
  {
    id: "jaksel",
    label: "Jakarta Selatan (ID)",
    country: "Indonesia",
    city: "Jakarta Selatan",
    postalArea: "12190",
    timezone: "Asia/Jakarta",
    utcOffset: "UTC+07:00",
    locale: "id-ID",
    keyboardLayout: "QWERTY (ID / EN-US)",
    activeWindow: "19:30 - 23:45 WIB",
    languagePool: "id",
    suggestedUserAgent: "Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36"
  },
  {
    id: "jakpus",
    label: "Jakarta Pusat (ID)",
    country: "Indonesia",
    city: "Jakarta Pusat",
    postalArea: "10310",
    timezone: "Asia/Jakarta",
    utcOffset: "UTC+07:00",
    locale: "id-ID",
    keyboardLayout: "QWERTY (ID)",
    activeWindow: "18:00 - 22:30 WIB",
    languagePool: "id",
    suggestedUserAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36"
  },
  {
    id: "bandung",
    label: "Bandung (ID)",
    country: "Indonesia",
    city: "Bandung",
    postalArea: "40132",
    timezone: "Asia/Jakarta",
    utcOffset: "UTC+07:00",
    locale: "id-ID",
    keyboardLayout: "QWERTY (ID / EN-US)",
    activeWindow: "20:00 - 00:30 WIB",
    languagePool: "id",
    suggestedUserAgent: "Mozilla/5.0 (Linux; Android 13; 22101316G) AppleWebKit/537.36 Chrome/125.0.0.0 Mobile Safari/537.36"
  },
  {
    id: "surabaya",
    label: "Surabaya (ID)",
    country: "Indonesia",
    city: "Surabaya",
    postalArea: "60265",
    timezone: "Asia/Jakarta",
    utcOffset: "UTC+07:00",
    locale: "id-ID",
    keyboardLayout: "QWERTY (ID)",
    activeWindow: "19:00 - 23:00 WIB",
    languagePool: "id",
    suggestedUserAgent: "Mozilla/5.0 (Linux; Android 14; CPH2551) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36"
  },
  {
    id: "yogyakarta",
    label: "Yogyakarta (ID)",
    country: "Indonesia",
    city: "Yogyakarta",
    postalArea: "55281",
    timezone: "Asia/Jakarta",
    utcOffset: "UTC+07:00",
    locale: "id-ID",
    keyboardLayout: "QWERTY (ID / EN-US)",
    activeWindow: "20:30 - 01:00 WIB",
    languagePool: "id",
    suggestedUserAgent: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36"
  },
  {
    id: "semarang",
    label: "Semarang (ID)",
    country: "Indonesia",
    city: "Semarang",
    postalArea: "50241",
    timezone: "Asia/Jakarta",
    utcOffset: "UTC+07:00",
    locale: "id-ID",
    keyboardLayout: "QWERTY (ID)",
    activeWindow: "19:00 - 22:45 WIB",
    languagePool: "id",
    suggestedUserAgent: "Mozilla/5.0 (Linux; Android 13; V2242) AppleWebKit/537.36 Chrome/124.0.0.0 Mobile Safari/537.36"
  },
  {
    id: "malang",
    label: "Malang (ID)",
    country: "Indonesia",
    city: "Malang",
    postalArea: "65145",
    timezone: "Asia/Jakarta",
    utcOffset: "UTC+07:00",
    locale: "id-ID",
    keyboardLayout: "QWERTY (ID / EN-US)",
    activeWindow: "20:00 - 23:55 WIB",
    languagePool: "id",
    suggestedUserAgent: "Mozilla/5.0 (Linux; Android 14; M2102J20SG) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36"
  },
  {
    id: "medan",
    label: "Medan (ID)",
    country: "Indonesia",
    city: "Medan",
    postalArea: "20152",
    timezone: "Asia/Jakarta",
    utcOffset: "UTC+07:00",
    locale: "id-ID",
    keyboardLayout: "QWERTY (ID)",
    activeWindow: "19:30 - 23:15 WIB",
    languagePool: "id",
    suggestedUserAgent: "Mozilla/5.0 (Linux; Android 13; SM-A346E) AppleWebKit/537.36 Chrome/125.0.0.0 Mobile Safari/537.36"
  },
  {
    id: "palembang",
    label: "Palembang (ID)",
    country: "Indonesia",
    city: "Palembang",
    postalArea: "30137",
    timezone: "Asia/Jakarta",
    utcOffset: "UTC+07:00",
    locale: "id-ID",
    keyboardLayout: "QWERTY (ID)",
    activeWindow: "19:00 - 22:30 WIB",
    languagePool: "id",
    suggestedUserAgent: "Mozilla/5.0 (Linux; Android 13; RMX3630) AppleWebKit/537.36 Chrome/124.0.0.0 Mobile Safari/537.36"
  },
  {
    id: "makassar",
    label: "Makassar (ID)",
    country: "Indonesia",
    city: "Makassar",
    postalArea: "90222",
    timezone: "Asia/Makassar",
    utcOffset: "UTC+08:00",
    locale: "id-ID",
    keyboardLayout: "QWERTY (ID)",
    activeWindow: "20:00 - 23:30 WITA",
    languagePool: "id",
    suggestedUserAgent: "Mozilla/5.0 (Linux; Android 14; SM-S911B) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36"
  },
  {
    id: "denpasar",
    label: "Denpasar (ID)",
    country: "Indonesia",
    city: "Denpasar",
    postalArea: "80234",
    timezone: "Asia/Makassar",
    utcOffset: "UTC+08:00",
    locale: "id-ID",
    keyboardLayout: "QWERTY (ID / EN-US)",
    activeWindow: "18:30 - 23:00 WITA",
    languagePool: "id",
    suggestedUserAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36"
  },
  {
    id: "balikpapan",
    label: "Balikpapan (ID)",
    country: "Indonesia",
    city: "Balikpapan",
    postalArea: "76114",
    timezone: "Asia/Makassar",
    utcOffset: "UTC+08:00",
    locale: "id-ID",
    keyboardLayout: "QWERTY (ID)",
    activeWindow: "19:30 - 23:00 WITA",
    languagePool: "id",
    suggestedUserAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36"
  },
  {
    id: "pekanbaru",
    label: "Pekanbaru (ID)",
    country: "Indonesia",
    city: "Pekanbaru",
    postalArea: "28116",
    timezone: "Asia/Jakarta",
    utcOffset: "UTC+07:00",
    locale: "id-ID",
    keyboardLayout: "QWERTY (ID)",
    activeWindow: "19:30 - 23:15 WIB",
    languagePool: "id",
    suggestedUserAgent: "Mozilla/5.0 (Linux; Android 14; CPH2477) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36"
  },
  {
    id: "batam",
    label: "Batam (ID)",
    country: "Indonesia",
    city: "Batam",
    postalArea: "29432",
    timezone: "Asia/Jakarta",
    utcOffset: "UTC+07:00",
    locale: "id-ID",
    keyboardLayout: "QWERTY (ID / EN-US)",
    activeWindow: "20:00 - 23:45 WIB",
    languagePool: "id",
    suggestedUserAgent: "Mozilla/5.0 (Linux; Android 13; SM-A536E) AppleWebKit/537.36 Chrome/125.0.0.0 Mobile Safari/537.36"
  },
  {
    id: "padang",
    label: "Padang (ID)",
    country: "Indonesia",
    city: "Padang",
    postalArea: "25115",
    timezone: "Asia/Jakarta",
    utcOffset: "UTC+07:00",
    locale: "id-ID",
    keyboardLayout: "QWERTY (ID)",
    activeWindow: "19:00 - 22:45 WIB",
    languagePool: "id",
    suggestedUserAgent: "Mozilla/5.0 (Linux; Android 13; M2101K6G) AppleWebKit/537.36 Chrome/125.0.0.0 Mobile Safari/537.36"
  },
  {
    id: "bandarlampung",
    label: "Bandar Lampung (ID)",
    country: "Indonesia",
    city: "Bandar Lampung",
    postalArea: "35118",
    timezone: "Asia/Jakarta",
    utcOffset: "UTC+07:00",
    locale: "id-ID",
    keyboardLayout: "QWERTY (ID)",
    activeWindow: "19:30 - 23:00 WIB",
    languagePool: "id",
    suggestedUserAgent: "Mozilla/5.0 (Linux; Android 14; 23053RN02Y) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36"
  },
  {
    id: "pontianak",
    label: "Pontianak (ID)",
    country: "Indonesia",
    city: "Pontianak",
    postalArea: "78117",
    timezone: "Asia/Pontianak",
    utcOffset: "UTC+07:00",
    locale: "id-ID",
    keyboardLayout: "QWERTY (ID)",
    activeWindow: "19:30 - 23:00 WIB",
    languagePool: "id",
    suggestedUserAgent: "Mozilla/5.0 (Linux; Android 13; V2207) AppleWebKit/537.36 Chrome/125.0.0.0 Mobile Safari/537.36"
  },
  {
    id: "banjarmasin",
    label: "Banjarmasin (ID)",
    country: "Indonesia",
    city: "Banjarmasin",
    postalArea: "70114",
    timezone: "Asia/Makassar",
    utcOffset: "UTC+08:00",
    locale: "id-ID",
    keyboardLayout: "QWERTY (ID)",
    activeWindow: "19:30 - 23:15 WITA",
    languagePool: "id",
    suggestedUserAgent: "Mozilla/5.0 (Linux; Android 14; RMX3840) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36"
  },
  {
    id: "manado",
    label: "Manado (ID)",
    country: "Indonesia",
    city: "Manado",
    postalArea: "95114",
    timezone: "Asia/Makassar",
    utcOffset: "UTC+08:00",
    locale: "id-ID",
    keyboardLayout: "QWERTY (ID)",
    activeWindow: "20:00 - 23:30 WITA",
    languagePool: "id",
    suggestedUserAgent: "Mozilla/5.0 (Linux; Android 13; SM-S901E) AppleWebKit/537.36 Chrome/125.0.0.0 Mobile Safari/537.36"
  },
  {
    id: "jayapura",
    label: "Jayapura (ID)",
    country: "Indonesia",
    city: "Jayapura",
    postalArea: "99111",
    timezone: "Asia/Jayapura",
    utcOffset: "UTC+09:00",
    locale: "id-ID",
    keyboardLayout: "QWERTY (ID)",
    activeWindow: "19:00 - 22:30 WIT",
    languagePool: "id",
    suggestedUserAgent: "Mozilla/5.0 (Linux; Android 14; SM-A556E) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36"
  },
  {
    id: "singapore",
    label: "Singapore (SG)",
    country: "Singapore",
    city: "Singapore",
    postalArea: "048583",
    timezone: "Asia/Singapore",
    utcOffset: "UTC+08:00",
    locale: "en-SG",
    keyboardLayout: "QWERTY (EN-US)",
    activeWindow: "09:00 - 18:30 SGT",
    languagePool: "intl",
    suggestedUserAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36"
  },
  {
    id: "kualalumpur",
    label: "Kuala Lumpur (MY)",
    country: "Malaysia",
    city: "Kuala Lumpur",
    postalArea: "50450",
    timezone: "Asia/Kuala_Lumpur",
    utcOffset: "UTC+08:00",
    locale: "en-MY",
    keyboardLayout: "QWERTY (EN-US / MS)",
    activeWindow: "20:00 - 23:45 MYT",
    languagePool: "intl",
    suggestedUserAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36"
  },
  {
    id: "tokyo",
    label: "Tokyo (JP)",
    country: "Japan",
    city: "Tokyo",
    postalArea: "150-0002",
    timezone: "Asia/Tokyo",
    utcOffset: "UTC+09:00",
    locale: "en-US",
    keyboardLayout: "QWERTY (EN-US / JP)",
    activeWindow: "21:00 - 01:00 JST",
    languagePool: "intl",
    suggestedUserAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.5 Mobile/15E148 Safari/604.1"
  },
  {
    id: "london",
    label: "London (UK)",
    country: "United Kingdom",
    city: "London",
    postalArea: "EC2A 4BX",
    timezone: "Europe/London",
    utcOffset: "UTC+01:00",
    locale: "en-GB",
    keyboardLayout: "QWERTY (EN-GB)",
    activeWindow: "17:30 - 22:30 BST",
    languagePool: "intl",
    suggestedUserAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:127.0) Gecko/20100101 Firefox/127.0"
  },
  {
    id: "amsterdam",
    label: "Amsterdam (NL)",
    country: "Netherlands",
    city: "Amsterdam",
    postalArea: "1012 JS",
    timezone: "Europe/Amsterdam",
    utcOffset: "UTC+02:00",
    locale: "en-NL",
    keyboardLayout: "QWERTY (EN-US Intl)",
    activeWindow: "18:00 - 23:00 CEST",
    languagePool: "intl",
    suggestedUserAgent: "Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:127.0) Gecko/20100101 Firefox/127.0"
  },
  {
    id: "berlin",
    label: "Berlin (DE)",
    country: "Germany",
    city: "Berlin",
    postalArea: "10117",
    timezone: "Europe/Berlin",
    utcOffset: "UTC+02:00",
    locale: "en-DE",
    keyboardLayout: "QWERTY (EN-US / DE)",
    activeWindow: "19:00 - 23:30 CEST",
    languagePool: "intl",
    suggestedUserAgent: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36"
  },
  {
    id: "newyork",
    label: "New York (US)",
    country: "United States",
    city: "New York",
    postalArea: "10013",
    timezone: "America/New_York",
    utcOffset: "UTC-04:00",
    locale: "en-US",
    keyboardLayout: "QWERTY (EN-US)",
    activeWindow: "19:00 - 23:50 EDT",
    languagePool: "intl",
    suggestedUserAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36"
  },
  {
    id: "sydney",
    label: "Sydney (AU)",
    country: "Australia",
    city: "Sydney",
    postalArea: "2000",
    timezone: "Australia/Sydney",
    utcOffset: "UTC+10:00",
    locale: "en-AU",
    keyboardLayout: "QWERTY (EN-AU)",
    activeWindow: "18:30 - 22:30 AEST",
    languagePool: "intl",
    suggestedUserAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36"
  }
];

export const ID_MALE_FIRST_NAMES: string[] = [
  "Bagas", "Dimas", "Raka", "Fajar", "Ilham", "Naufal", "Reza", "Kevin", "Farhan", "Bayu",
  "Arif", "Galih", "Rizky", "Aditya", "Yoga", "Bima", "Satria", "Taufik", "Hendra", "Dika",
  "Irfan", "Rendi", "Akbar", "Gilang", "Vino", "Alif", "Zaki", "Danang", "Pandu", "Teguh",
  "Yusuf", "Maulana", "Kurnia", "Rafly", "Guntur", "Wahyu", "Nanda", "Bintang", "Haris", "Pratama"
];

export const ID_FEMALE_FIRST_NAMES: string[] = [
  "Nadia", "Putri", "Aulia", "Salsa", "Rani", "Dina", "Tiara", "Laras", "Intan", "Maya",
  "Citra", "Wulan", "Vina", "Kezia", "Nabila", "Anisa", "Salma", "Tari", "Amel", "Bella",
  "Dewi", "Sinta", "Gita", "Syifa", "Hana", "Kirana", "Melati", "Novi", "Ratna", "Sekar",
  "Farah", "Lestari", "Tasya", "Yulia", "Puspita", "Mutiara", "Kartika", "Nisa", "Sari", "Fitri"
];

export const ID_LAST_NAMES: string[] = [
  "Prasetyo", "Wijaya", "Santoso", "Saputra", "Hidayat", "Nugroho", "Kusuma", "Ramadhan", "Siregar", "Hakim",
  "Mahendra", "Setiawan", "Wibowo", "Utomo", "Permana", "Firmansyah", "Gunawan", "Susanto", "Purnama", "Suryadi",
  "Lubis", "Tanjung", "Nasution", "Fadilah", "Hartono", "Subekti", "Kurniawan", "Lesmana", "Baskoro", "Adriansyah",
  "Mulyadi", "Pangestu", "Handayani", "Lestari", "Maharani", "Puspitasari", "Rahmawati", "Anggraini", "Octaviani", "Sari"
];

export const INTL_MALE_FIRST_NAMES: string[] = [
  "Ethan", "Liam", "Noah", "Lucas", "Mason", "Owen", "Caleb", "Julian", "Nathan", "Dylan",
  "Adrian", "Evan", "Isaac", "Victor", "Marcus", "Daniel", "Felix", "Oscar", "Simon", "Arthur",
  "Rowan", "Miles", "Jasper", "Elliot", "Gabriel", "Henry", "Tobias", "leon", "Nolan", "Wesley"
].map((n) => n.charAt(0).toUpperCase() + n.slice(1));

export const INTL_FEMALE_FIRST_NAMES: string[] = [
  "Clara", "Hannah", "Elena", "Sophie", "Maya", "Nora", "Iris", "Audrey", "Chloe", "Lydia",
  "Tessa", "Naomi", "Rachel", "Evelyn", "Stella", "Mila", "Grace", "Lauren", "Camille", "Freya",
  "Phoebe", "Sienna", "Hazel", "Valerie", "Beatrice", "Alice", "Miriam", "Kendra", "Sabrina", "Claire"
];

export const INTL_LAST_NAMES: string[] = [
  "Mercer", "Bennett", "Keller", "Vance", "Hayes", "Foster", "Brooks", "henderson", "Wallace", "Coleman",
  "Sato", "Tanaka", "Lim", "Tan", "Fischer", "Weber", "Meyer", "Bakker", "DeVries", "Crawford",
  "harper", "Sterling", "Monroe", "Gallagher", "Sullivan", "Carter", "Reynolds", "Park", "Cho", "Grant"
].map((n) => n.charAt(0).toUpperCase() + n.slice(1));

export const PROFESSIONS: ProfessionProfile[] = [
  { id: "sysadmin", title: "Junior SysAdmin", workplaceContext: "Perusahaan Hosting Regional", typicalHours: "Shift Malam / Fleksibel", bioTemplate: "Mengurus server Linux harian & troubleshooting jaringan" },
  { id: "frontend", title: "Pengembang Frontend Lepas", workplaceContext: "Agensi Produk Digital", typicalHours: "Remote Fleksibel", bioTemplate: "Bikin antarmuka web ringan & komponen UI harian" },
  { id: "data-analyst", title: "Analis Data Operasional", workplaceContext: "Logistik & Distribusi", typicalHours: "09:00 - 17:30", bioTemplate: "Keseharian berkutat dengan spreadsheet, SQL, dan visualisasi data" },
  { id: "photographer", title: "Fotografer Komersial & Produk", workplaceContext: "Studio Mandiri", typicalHours: "Proyek Akhir Pekan", bioTemplate: "Motret produk UMKM dan dokumentasi acara kecil" },
  { id: "network-tech", title: "Teknisi Jaringan & Fiber", workplaceContext: "ISP Lokal", typicalHours: "Lapangan Pagi - Sore", bioTemplate: "Ngulik routing Mikrotik, fiber optik, dan homelab rumahan" },
  { id: "qa-tester", title: "QA Software Tester", workplaceContext: "Startup Fintech", typicalHours: "09:30 - 18:00", bioTemplate: "Kerjaan nyari bug aplikasi sebelum rilis ke produksi" },
  { id: "ui-designer", title: "Desainer UI/UX", workplaceContext: "Studio Desain Independen", typicalHours: "10:00 - 19:00", bioTemplate: "Eksplorasi sistem desain, tipografi, dan alur produk" },
  { id: "content-writer", title: "Penulis Konten & SEO", workplaceContext: "Media Niche Teknologi", typicalHours: "Fleksibel", bioTemplate: "Nulis artikel teknologi, review gadget, dan riset kata kunci" },
  { id: "cs-student", title: "Mahasiswa Teknik Informatika", workplaceContext: "Kampus Negeri", typicalHours: "Malam & Akhir Pekan", bioTemplate: "Mahasiswa tingkat akhir sambil ngoprek proyek sampingan" },
  { id: "umkm-seller", title: "Pengelola Toko Online UMKM", workplaceContext: "E-Commerce Mandiri", typicalHours: "10:00 - 21:00", bioTemplate: "Urus stok barang, marketplace, dan riset tren pasar" },
  { id: "video-editor", title: "Editor Video Lepas", workplaceContext: "Kreator & Agensi", typicalHours: "Malam Hari", bioTemplate: "Potong timeline, color grading ringan, dan motion graphics" },
  { id: "barista", title: "Barista & Roaster Rumahan", workplaceContext: "Kedai Kopi Lokal", typicalHours: "Shift Pagi / Sore", bioTemplate: "Seduh manual setiap hari, catat profil sangrai kopi" },
  { id: "finance-jr", title: "Staf Audit & Rekonsiliasi", workplaceContext: "Kantor Konsultan", typicalHours: "08:30 - 17:30", bioTemplate: "Rekonsiliasi laporan bulanan dan otomasi excel" },
  { id: "gadget-repair", title: "Teknisi Servis Laptop & Ponsel", workplaceContext: "Bengkel Elektronik", typicalHours: "10:00 - 20:00", bioTemplate: "Bongkar pasang hardware, diagnosa board, dan upgrade part" },
  { id: "archivist", title: "Kurator Arsip & Dokumentasi", workplaceContext: "Komunitas Sejarah", typicalHours: "Fleksibel", bioTemplate: "Digitalisasi arsip cetak lama, foto kota, dan peta lawas" },
  { id: "math-tutor", title: "Pengajar Privat Matematika", workplaceContext: "Bimbingan Independen", typicalHours: "Sore - Malam", bioTemplate: "Mengajar persiapan ujian sambil belajar pemrograman dasar" },
  { id: "supply-chain", title: "Koordinator Rantai Pasok", workplaceContext: "Gudang Ekspedisi", typicalHours: "08:00 - 17:00", bioTemplate: "Pantau rute pengiriman dan manajemen inventaris harian" },
  { id: "soc-jr", title: "Peneliti Keamanan Independen", workplaceContext: "Bug Bounty & Riset", typicalHours: "Malam Hari", bioTemplate: "Belajar hardening sistem, CTF akhir pekan, dan audit konfigurasi" },
  { id: "architect-jr", title: "Arsitek Lanskap Junior", workplaceContext: "Biro Desain", typicalHours: "09:00 - 18:00", bioTemplate: "Sketsa ruang hijau urban dan rendering 3D ringan" },
  { id: "sound-tech", title: "Teknisi Audio & Podcast", workplaceContext: "Studio Rekaman Kecil", typicalHours: "Sore - Malam", bioTemplate: "Mixing audio podcast, akustik ruang, dan koleksi synth" },
  { id: "librarian", title: "Staf Perpustakaan Digital", workplaceContext: "Institusi Pendidikan", typicalHours: "08:00 - 16:00", bioTemplate: "Katalogisasi metadata buku dan indeks literatur terbuka" },
  { id: "indie-game", title: "Pengembang Game Indie", workplaceContext: "Proyek Solo", typicalHours: "Malam & Akhir Pekan", bioTemplate: "Bikin prototipe game 2D pixel art pakai engine ringan" },
  { id: "social-admin", title: "Admin Komunitas & Moderator", workplaceContext: "Forum Hobi", typicalHours: "Malam Hari", bioTemplate: "Bantu moderasi diskusi komunitas dan arsip FAQ" },
  { id: "translator", title: "Penerjemah Dokumen Teknis", workplaceContext: "Freelance", typicalHours: "Fleksibel", bioTemplate: "Alih bahasa manual perangkat lunak EN-ID dan subtitling" },
  { id: "urban-mapper", title: "Kontributor Peta Terbuka", workplaceContext: "Komunitas OpenStreetMap", typicalHours: "Akhir Pekan", bioTemplate: "Pemetaan jalur sepeda, fasilitas umum, dan jalan lokal" }
];

export const INTERESTS: string[] = [
  "Fotografi analog 35mm", "Kopi manual brew V60", "Rakit keyboard mekanik", "Bersepeda gravel pagi",
  "Open-source Linux desktop", "Koleksi piringan hitam", "Desain tipografi minimalis", "Kuliner kaki lima malam",
  "Pendakian jalur pendek", "Game strategi turn-based", "Perangkat keras retro 90an", "Film dokumenter independen",
  "Literasi privasi digital", "Otomotif klasik 90an", "Sketsa arsitektur kota", "Astronomi pengamatan langit",
  "Elektronika mikrokontroler", "Radio amatir & SDR", "Lari jarak menengah", "Arsip majalah teknologi lama",
  "Desain poster cetak", "Self-hosting homelab", "Buku fiksi ilmiah klasik", "Audio IEM & DAC portabel",
  "Konservasi tanaman hias", "Pemetaan OpenStreetMap", "Kuliner nusantara autentik", "Simulasi penerbangan",
  "Kaligrafi & pena tinta", "Otomasi skrip shell", "Fotografi jalanan malam", "Sejarah transportasi kereta",
  "Musik lo-fi & ambient", "Permainan papan (boardgame)", "Perakitan PC SFF (mini-ITX)", "Memasak masakan rumahan",
  "Analisis cuaca & citra satelit", "Catur cepat online", "Woodworking skala kecil", "Eksperimen font monospace"
];

export const COMMUNICATION_TONES: ToneProfile[] = [
  { id: "casual-short", label: "Kasual Ringkas", description: "Kalimat pendek, tidak kaku, minim emoji, gaya pengguna aktif harian.", bioJoiner: "·" },
  { id: "pro-neutral", label: "Profesional Netral", description: "Bahasa rapi dan sopan, cocok untuk LinkedIn, GitHub, atau forum kerja.", bioJoiner: "|" },
  { id: "tech-concise", label: "Teknis To-the-Point", description: "Fokus istilah teknis singkat, jarang basa-basi, cocok untuk GitHub/Reddit.", bioJoiner: "/" },
  { id: "creative-visual", label: "Kreatif & Visual", description: "Nada santai ekspresif, cocok untuk portofolio, Instagram, atau komunitas hobi.", bioJoiner: "—" },
  { id: "quiet-observer", label: "Pengamat Pasif (Lurker)", description: "Bio sangat minim agar tidak memancing perhatian saat memantau forum.", bioJoiner: "·" },
  { id: "academic", label: "Akademis Terstruktur", description: "Gaya diskusi berbasis referensi dan data, cocok untuk riset terbuka.", bioJoiner: ";" },
  { id: "marketplace", label: "Transaksional / Jual-Beli", description: "Gaya komunikasi pembeli/penjual wajar untuk verifikasi platform niaga.", bioJoiner: "•" },
  { id: "community-regular", label: "Anggota Komunitas Aktif", description: "Ramah dan membantu, cocok untuk membangun kepercayaan di grup hobi.", bioJoiner: "|" }
];

export const USERNAME_STYLE_OPTIONS = [
  { id: "auto", label: "Campuran Alami (8 Pola)" },
  { id: "dotted", label: "Titik & Garis Bawah (nama.akhir)" },
  { id: "compact", label: "Gabung Angka Tahun (nama98)" },
  { id: "abstract", label: "Alias Non-Nama (pseudonim)" }
] as const;

const ALIAS_PREFIXES = [
  "kopi", "nadi", "garis", "aksara", "ruang", "senja", "sinyal", "kabut", "jejak", "titik",
  "karsa", "darat", "loka", "delta", "orbit", "pixel", "kinetik", "echo", "frame", "node"
];

const ALIAS_SUFFIXES = [
  "malam", "harian", "ruang", "lab", "studio", "catatan", "log", "arsip", "works", "id",
  "desk", "note", "port", "field", "grid", "track", "base", "craft", "view", "post"
];

export const DEFAULT_OPSEC_CHECKLIST: OpsecChecklistState = {
  dedicatedBrowserProfile: false,
  vpnExitMatchedRegion: false,
  timezoneAligned: false,
  localeKeyboardAligned: false,
  activeHoursDisciplined: false,
  avatarMetadataStripped: false,
  avatarHashShifted: false,
  uniqueEmailIsolated: false,
  uniquePasswordStored: false,
  totp2faEnabled: false,
  zeroCrossPosting: false,
  noPersonalRecoveryLinks: false
};

export const OPSEC_CHECKLIST_ITEMS: {
  key: keyof OpsecChecklistState;
  phase: "Lingkungan" | "Media & Profil" | "Kredensial" | "Perilaku";
  label: string;
  hint: string;
}[] = [
  {
    key: "dedicatedBrowserProfile",
    phase: "Lingkungan",
    label: "Gunakan profil browser / container terpisah khusus persona ini",
    hint: "Jangan pernah membuka akun target pada sesi browser yang berisi cookie akun pribadi atau persona lain."
  },
  {
    key: "vpnExitMatchedRegion",
    phase: "Lingkungan",
    label: "Exit node VPN / proxy sesuai kota atau negara persona",
    hint: "Hindari login memakai IP asli atau negara yang bertolak belakang dengan profil kota."
  },
  {
    key: "timezoneAligned",
    phase: "Lingkungan",
    label: "Timezone sistem/browser diselaraskan dengan zona waktu persona",
    hint: "Platform sering membaca Intl.DateTimeFormat().resolvedOptions().timeZone lewat JavaScript."
  },
  {
    key: "localeKeyboardAligned",
    phase: "Lingkungan",
    label: "Bahasa browser (Accept-Language) & layout ketikan konsisten",
    hint: "Pastikan header bahasa sesuai region agar tidak memicu anomaly flag."
  },
  {
    key: "avatarMetadataStripped",
    phase: "Media & Profil",
    label: "Seluruh metadata EXIF/GPS foto profil telah dibersihkan",
    hint: "Gunakan modul Cek Metadata untuk menghapus model kamera, timestamp, dan koordinat."
  },
  {
    key: "avatarHashShifted",
    phase: "Media & Profil",
    label: "Foto profil telah di-re-encode/crop ulang (hash & dimensi unik)",
    hint: "Mencegah pencarian balik (reverse image search) atau pelacakan perceptual hash."
  },
  {
    key: "uniqueEmailIsolated",
    phase: "Kredensial",
    label: "Menggunakan burner email terisolasi yang tidak terhubung ke persona lain",
    hint: "Satu persona wajib memiliki satu alamat email registrasi yang unik."
  },
  {
    key: "uniquePasswordStored",
    phase: "Kredensial",
    label: "Password acak unik disimpan di Vault terenkripsi (tanpa reuse)",
    hint: "Jangan pernah memakai pola password yang sama antar akun sock puppet."
  },
  {
    key: "totp2faEnabled",
    phase: "Kredensial",
    label: "2FA berbasis TOTP aktif & secret tersimpan terpisah",
    hint: "Hindari verifikasi SMS nomor pribadi; gunakan generator TOTP di dalam Vault."
  },
  {
    key: "activeHoursDisciplined",
    phase: "Perilaku",
    label: "Aktivitas online mengikuti jendela jam aktif wajar persona",
    hint: "Pola waktu posting yang melompat drastis bisa mengungkap zona waktu asli operator."
  },
  {
    key: "zeroCrossPosting",
    phase: "Perilaku",
    label: "Tidak ada interaksi, follow, atau repost antara sesama akun persona tim",
    hint: "Grafik interaksi sosial antar-sock-puppet memudahkan analis lawan memetakan klaster."
  },
  {
    key: "noPersonalRecoveryLinks",
    phase: "Perilaku",
    label: "Nol nomor pribadi, email pemulihan asli, atau kontak tersinkronisasi",
    hint: "Matikan fitur sinkronisasi kontak HP saat masuk aplikasi sosial dengan akun riset."
  }
];

export const POOL_STATISTICS = (() => {
  const namesTotal =
    ID_MALE_FIRST_NAMES.length +
    ID_FEMALE_FIRST_NAMES.length +
    ID_LAST_NAMES.length +
    INTL_MALE_FIRST_NAMES.length +
    INTL_FEMALE_FIRST_NAMES.length +
    INTL_LAST_NAMES.length;
  const aliasTotal = ALIAS_PREFIXES.length + ALIAS_SUFFIXES.length;
  const totalCuratedOptions =
    REGION_PROFILES.length +
    namesTotal +
    PROFESSIONS.length +
    INTERESTS.length +
    COMMUNICATION_TONES.length +
    aliasTotal +
    USERNAME_STYLE_OPTIONS.length;

  return {
    regions: REGION_PROFILES.length,
    names: namesTotal,
    professions: PROFESSIONS.length,
    interests: INTERESTS.length,
    tones: COMMUNICATION_TONES.length,
    aliasTokens: aliasTotal,
    totalCuratedOptions
  };
})();

function secureRandInt(max: number): number {
  if (max <= 1) return 0;
  const buf = new Uint32Array(1);
  const limit = Math.floor(0xffffffff / max) * max;
  let val = 0;
  do {
    crypto.getRandomValues(buf);
    val = buf[0];
  } while (val >= limit);
  return val % max;
}

function pick<T>(arr: readonly T[]): T {
  return arr[secureRandInt(arr.length)];
}

function pickMultiple<T>(arr: readonly T[], count: number): T[] {
  const copy = [...arr];
  const out: T[] = [];
  while (out.length < count && copy.length > 0) {
    const idx = secureRandInt(copy.length);
    out.push(copy.splice(idx, 1)[0]);
  }
  return out;
}

export interface PersonaGeneratorConfig {
  regionId: string;
  gender: "Acak" | "Pria" | "Wanita";
  ageRange: "19-24" | "25-32" | "33-42" | "43-55";
  professionId: string;
  toneId: string;
  usernameStyle: "auto" | "dotted" | "compact" | "abstract";
  pinnedInterest?: string;
}

export function generateAdvancedPersona(config: PersonaGeneratorConfig): SockPuppetPersona {
  const region =
    config.regionId === "random"
      ? pick(REGION_PROFILES)
      : REGION_PROFILES.find((r) => r.id === config.regionId) || pick(REGION_PROFILES);

  const gender: "Pria" | "Wanita" =
    config.gender === "Acak" ? (secureRandInt(2) === 0 ? "Pria" : "Wanita") : config.gender;

  const isId = region.languagePool === "id";
  const firstName = isId
    ? pick(gender === "Pria" ? ID_MALE_FIRST_NAMES : ID_FEMALE_FIRST_NAMES)
    : pick(gender === "Pria" ? INTL_MALE_FIRST_NAMES : INTL_FEMALE_FIRST_NAMES);
  const lastName = isId ? pick(ID_LAST_NAMES) : pick(INTL_LAST_NAMES);
  const fullName = `${firstName} ${lastName}`;

  const [minAge, maxAge] = config.ageRange.split("-").map(Number);
  const age = minAge + secureRandInt(maxAge - minAge + 1);
  const currentYear = new Date().getFullYear();
  const birthYear = currentYear - age;
  const birthMonth = secureRandInt(12) + 1;
  const birthDay = secureRandInt(28) + 1;
  const birthDate = `${birthYear}-${String(birthMonth).padStart(2, "0")}-${String(birthDay).padStart(2, "0")}`;
  const yrShort = String(birthYear).slice(-2);

  const profession =
    config.professionId === "random"
      ? pick(PROFESSIONS)
      : PROFESSIONS.find((p) => p.id === config.professionId) || pick(PROFESSIONS);

  const tone =
    config.toneId === "random"
      ? pick(COMMUNICATION_TONES)
      : COMMUNICATION_TONES.find((t) => t.id === config.toneId) || pick(COMMUNICATION_TONES);

  const chosenInterests = config.pinnedInterest && config.pinnedInterest !== "random"
    ? [config.pinnedInterest, ...pickMultiple(INTERESTS.filter((i) => i !== config.pinnedInterest), 2)]
    : pickMultiple(INTERESTS, 3);

  const f = firstName.toLowerCase().replace(/[^a-z0-9]/g, "");
  const l = lastName.toLowerCase().replace(/[^a-z0-9]/g, "");
  const fInit = f.slice(0, 1);
  const lInit = l.slice(0, 1);
  const rand2 = String(10 + secureRandInt(89));
  const aliasA = pick(ALIAS_PREFIXES);
  const aliasB = pick(ALIAS_SUFFIXES);

  const dottedHandles = [
    `${f}.${l}`,
    `${f}_${l}`,
    `${f}.${l}${yrShort}`,
    `${fInit}.${l}_${rand2}`,
    `${l}_${f}`,
    `${f}.${lInit}${yrShort}`,
    `${f}_${aliasB}`,
    `${f}.${aliasA}`
  ];
  const compactHandles = [
    `${f}${l}`,
    `${f}${l}${yrShort}`,
    `${fInit}${l}${rand2}`,
    `${f}${yrShort}${lInit}`,
    `${l}${f}${rand2}`,
    `${f}${l.slice(0, 3)}${yrShort}`,
    `${f}${aliasB}`,
    `${aliasA}${f}${yrShort}`
  ];
  const abstractHandles = [
    `${aliasA}.${aliasB}`,
    `${aliasA}_${aliasB}${yrShort}`,
    `${aliasA}${aliasB}${rand2}`,
    `${aliasB}.${fInit}${rand2}`,
    `${aliasA}.${l.slice(0, 4)}`,
    `catatan.${aliasA}${yrShort}`,
    `${aliasA}_${f.slice(0, 3)}`,
    `${aliasB}_${rand2}`
  ];

  let usernameCandidates: string[];
  if (config.usernameStyle === "dotted") {
    usernameCandidates = dottedHandles;
  } else if (config.usernameStyle === "compact") {
    usernameCandidates = compactHandles;
  } else if (config.usernameStyle === "abstract") {
    usernameCandidates = abstractHandles;
  } else {
    usernameCandidates = Array.from(
      new Set([
        dottedHandles[0],
        dottedHandles[1],
        compactHandles[1],
        compactHandles[2],
        dottedHandles[3],
        abstractHandles[0],
        abstractHandles[2],
        compactHandles[4]
      ])
    );
  }

  let bio = "";
  if (tone.id === "quiet-observer") {
    bio = `${region.city} ${tone.bioJoiner} ${chosenInterests[0]}`;
  } else if (tone.id === "pro-neutral") {
    bio = `${profession.title} di ${region.city} ${tone.bioJoiner} Minat: ${chosenInterests.slice(0, 2).join(", ")}`;
  } else if (tone.id === "tech-concise") {
    bio = `${profession.title} · ${chosenInterests[0]} · ${chosenInterests[1]} (${region.city})`;
  } else {
    bio = `${profession.bioTemplate}. Berbasis di ${region.city} ${tone.bioJoiner} Suka ${chosenInterests[0].toLowerCase()} & ${chosenInterests[1].toLowerCase()}.`;
  }

  const codenameBytes = new Uint8Array(3);
  crypto.getRandomValues(codenameBytes);
  const codenameHex = Array.from(codenameBytes, (b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();

  return {
    id: `persona-${Date.now()}-${codenameHex}`,
    codename: `OP-${codenameHex}`,
    fullName,
    firstName,
    lastName,
    gender,
    age,
    birthDate,
    regionLabel: region.label,
    country: region.country,
    city: region.city,
    postalArea: region.postalArea,
    timezone: region.timezone,
    utcOffset: region.utcOffset,
    locale: region.locale,
    keyboardLayout: region.keyboardLayout,
    activeWindow: region.activeWindow,
    suggestedUserAgent: region.suggestedUserAgent,
    profession: profession.title,
    workplaceContext: `${profession.workplaceContext} (${profession.typicalHours})`,
    interests: chosenInterests,
    toneStyle: `${tone.label} — ${tone.description}`,
    bio,
    backstoryNote: `Lahir ${birthDate} (${age} th), domisili ${region.city} (${region.postalArea}). Bekerja sebagai ${profession.title.toLowerCase()} dengan jadwal ${profession.typicalHours.toLowerCase()}. Pola aktivitas konsisten pada jendela ${region.activeWindow}.`,
    usernameCandidates: Array.from(new Set(usernameCandidates)).slice(0, 8),
    assignedPlatforms: [],
    opsecChecklist: { ...DEFAULT_OPSEC_CHECKLIST },
    createdAt: new Date().toISOString()
  };
}
