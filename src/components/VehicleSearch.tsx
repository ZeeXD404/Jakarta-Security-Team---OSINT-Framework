import React, { useState, useMemo } from "react";
import { Search, Loader2, Link as LinkIcon, Car, ShieldAlert, ExternalLink, Filter } from "lucide-react";
import { motion } from "motion/react";

interface RegionalSamsat {
  name: string;
  url: string;
  desc: string;
  region: string;
}

const REGIONAL_SAMSAT: RegionalSamsat[] = [
  { name: "Samsat DKI Jakarta", url: "https://samsat-pkb.jakarta.go.id/INFO_PKB", desc: "Info PKB Bapenda DKI Jakarta", region: "Jawa" },
  { name: "Samsat Jawa Barat", url: "https://bapenda.jabarprov.go.id/infopkb/", desc: "Sambara - Bapenda Jawa Barat", region: "Jawa" },
  { name: "Samsat Jawa Tengah", url: "https://bapenda.jatengprov.go.id/info-pajak-kendaraan-bermotor/", desc: "New Sakpole - Bapenda Jateng", region: "Jawa" },
  { name: "Samsat Jawa Timur", url: "https://info.dipendajatim.go.id/index.php?page=info_pkb", desc: "E-Samsat Jatim - Bapenda Jatim", region: "Jawa" },
  { name: "Samsat Banten", url: "https://infopkb.bantenprov.go.id/", desc: "Info PKB Bapenda Banten", region: "Jawa" },
  { name: "Samsat DI Yogyakarta", url: "https://infonjkp.jogjaprov.go.id/", desc: "Info NJKP & PKB DIY", region: "Jawa" },
  { name: "Samsat Aceh", url: "https://esamsat.acehprov.go.id/", desc: "E-Samsat BPKA Aceh", region: "Sumatera" },
  { name: "Samsat Sumatera Utara", url: "https://bpprd.sumutprov.go.id/", desc: "BPPRD Provinsi Sumatera Utara", region: "Sumatera" },
  { name: "Samsat Sumatera Barat", url: "https://bapenda.sumbarprov.go.id/", desc: "Bapenda Provinsi Sumatera Barat", region: "Sumatera" },
  { name: "Samsat Riau", url: "https://bapenda.riau.go.id/", desc: "Bapenda Provinsi Riau", region: "Sumatera" },
  { name: "Samsat Kepulauan Riau", url: "https://bapenda.kepriprov.go.id/", desc: "Bapenda Provinsi Kepri", region: "Sumatera" },
  { name: "Samsat Jambi", url: "https://jambisamsat.net/", desc: "E-Samsat Bapenda Provinsi Jambi", region: "Sumatera" },
  { name: "Samsat Bengkulu", url: "https://bapenda.bengkuluprov.go.id/", desc: "Bapenda Provinsi Bengkulu", region: "Sumatera" },
  { name: "Samsat Sumatera Selatan", url: "https://bapenda.sumselprov.go.id/", desc: "e-Dempo Bapenda Sumsel", region: "Sumatera" },
  { name: "Samsat Bangka Belitung", url: "https://bakuda.babelprov.go.id/", desc: "Bakuda Provinsi Kep. Babel", region: "Sumatera" },
  { name: "Samsat Lampung", url: "https://pkb.bapenda.lampungprov.go.id/", desc: "Info PKB Bapenda Lampung", region: "Sumatera" },
  { name: "Samsat Bali", url: "https://portal.bpdbali.id/infosamsat/", desc: "Samsat Bali Mobile", region: "Bali & Nusa Tenggara" },
  { name: "Samsat NTB", url: "https://esamsat.ntbprov.go.id/", desc: "E-Samsat Bappenda NTB", region: "Bali & Nusa Tenggara" },
  { name: "Samsat NTT", url: "https://bapenda.nttprov.go.id/", desc: "Bapenda Provinsi NTT", region: "Bali & Nusa Tenggara" },
  { name: "Samsat Kalimantan Barat", url: "https://bapenda.kalbarprov.go.id/", desc: "Bapenda Kalimantan Barat", region: "Kalimantan" },
  { name: "Samsat Kalimantan Tengah", url: "https://bapenda.kalteng.go.id/", desc: "Bapenda Kalimantan Tengah", region: "Kalimantan" },
  { name: "Samsat Kalimantan Selatan", url: "https://bapenda.kalselprov.go.id/", desc: "Bapenda Kalimantan Selatan", region: "Kalimantan" },
  { name: "Samsat Kalimantan Timur", url: "http://simpator.kaltimprov.go.id/", desc: "Simpator Bapenda Kaltim", region: "Kalimantan" },
  { name: "Samsat Kalimantan Utara", url: "https://bapenda.kaltaraprov.go.id/", desc: "Bapenda Kalimantan Utara", region: "Kalimantan" },
  { name: "Samsat Sulawesi Utara", url: "https://bapenda.sulutprov.go.id/", desc: "Bapenda Sulawesi Utara", region: "Sulawesi" },
  { name: "Samsat Gorontalo", url: "https://bapenda.gorontaloprov.go.id/", desc: "Bapenda Provinsi Gorontalo", region: "Sulawesi" },
  { name: "Samsat Sulawesi Tengah", url: "https://bapenda.sultengprov.go.id/", desc: "Bapenda Sulawesi Tengah", region: "Sulawesi" },
  { name: "Samsat Sulawesi Barat", url: "https://bapenda.sulbarprov.go.id/", desc: "Bapenda Sulawesi Barat", region: "Sulawesi" },
  { name: "Samsat Sulawesi Selatan", url: "https://bapenda.sulselprov.go.id/", desc: "Bapenda Sulawesi Selatan", region: "Sulawesi" },
  { name: "Samsat Sulawesi Tenggara", url: "https://bapenda.sultraprov.go.id/", desc: "Bapenda Sulawesi Tenggara", region: "Sulawesi" },
  { name: "Samsat Maluku", url: "https://bapenda.malukuprov.go.id/", desc: "Bapenda Provinsi Maluku", region: "Papua & Maluku" },
  { name: "Samsat Maluku Utara", url: "https://bapenda.malutprov.go.id/", desc: "Bapenda Provinsi Maluku Utara", region: "Papua & Maluku" },
  { name: "Samsat Papua", url: "https://bapenda.papua.go.id/", desc: "Bapenda Provinsi Papua", region: "Papua & Maluku" },
  { name: "Samsat Papua Barat", url: "https://bapenda.papuabaratprov.go.id/", desc: "Bapenda Provinsi Papua Barat", region: "Papua & Maluku" }
];

const PLATE_PREFIXES: Record<string, string> = {
  B: "DKI JAKARTA, TANGERANG, BEKASI, DEPOK",
  A: "BANTEN (SERANG, PANDEGLANG, LEBAK, CILEGON, TANGERANG EKS)",
  D: "JAWA BARAT (BANDUNG, CIMAHI, BANDUNG BARAT)",
  F: "JAWA BARAT (BOGOR, SUKABUMI, CIANJUR)",
  E: "JAWA BARAT (CIREBON, INDRAMAYU, MAJALENGKA, KUNINGAN)",
  Z: "JAWA BARAT (SUMEDANG, GARUT, TASIKMALAYA, CIAMIS, BANJAR, PANGANDARAN)",
  T: "JAWA BARAT (PURWAKARTA, KARAWANG, SUBANG)",
  H: "JAWA TENGAH (SEMARANG, SALATIGA, KENDAL, DEMAK)",
  K: "JAWA TENGAH (PATI, KUDUS, JEPARA, REMBANG, BLORA, GROBOGAN)",
  G: "JAWA TENGAH (PEKALONGAN, TEGAL, BREBES, BATANG, PEMALANG)",
  R: "JAWA TENGAH (BANYUMAS, CILACAP, PURBALINGGA, BANJARNEGARA)",
  AA: "JAWA TENGAH (MAGELANG, PURWOREJO, TEMANGGUNG, KEBUMEN, WONOSOBO)",
  AD: "JAWA TENGAH (SURAKARTA, SUKOHARJO, BOYOLALI, SRAGEN, WONOGIRI, KLATEN)",
  AB: "DI YOGYAKARTA",
  L: "JAWA TIMUR (KOTA SURABAYA)",
  W: "JAWA TIMUR (SIDOARJO, GRESIK)",
  N: "JAWA TIMUR (MALANG, PROBOLINGGO, PASURUAN, LUMAJANG, BATU)",
  P: "JAWA TIMUR (BONDOWOSO, SITUBONDO, JEMBER, BANYUWANGI)",
  AG: "JAWA TIMUR (KEDIRI, BLITAR, TULUNGAGUNG, NGANJUK, TRENGGALEK)",
  AE: "JAWA TIMUR (MADIUN, NGAWI, MAGETAN, PONOROGO, PACITAN)",
  S: "JAWA TIMUR (BOJONEGORO, TUBAN, LAMONGAN, JOMBANG, MOJOKERTO)",
  M: "JAWA TIMUR (MADURA: BANGKALAN, SAMPANG, PAMEKASAN, SUMENEP)",
  DK: "BALI",
  DR: "NTB (LOMBOK, MATARAM)",
  EA: "NTB (SUMBAWA, BIMA, DOMPU)",
  DH: "NTT (KUPANG, ROTE NDAO, TIMOR)",
  EB: "NTT (ENDE, SIKKA, FLORES, ALOR, LABUAN BAJO)",
  ED: "NTT (SUMBA BARAT, SUMBA TIMUR)",
  KB: "KALIMANTAN BARAT (PONTIANAK, SINGKAWANG, SAMBAS)",
  DA: "KALIMANTAN SELATAN (BANJARMASIN, BANJARBARU)",
  KH: "KALIMANTAN TENGAH (PALANGKARAYA, SAMPIT, PANGKALAN BUN)",
  KT: "KALIMANTAN TIMUR (SAMARINDA, BALIKPAPAN, BONTANG, KUTAI)",
  KU: "KALIMANTAN UTARA (TANJUNG SELOR, TARAKAN, NUNUKAN)",
  BL: "ACEH",
  BB: "SUMATERA UTARA (TAPANULI / PANTAI BARAT / NIAS)",
  BK: "SUMATERA UTARA (MEDAN, DELI SERDANG, BINJAI, SIANTAR)",
  BA: "SUMATERA BARAT (PADANG, BUKITTINGGI)",
  BM: "RIAU (PEKANBARU, DUMAI)",
  BH: "JAMBI",
  BD: "BENGKULU",
  BP: "KEPULAUAN RIAU (BATAM, TANJUNGPINANG, BINTAN, KARIMUN)",
  BG: "SUMATERA SELATAN (PALEMBANG, PRABUMULIH, LUBUKLINGGAU)",
  BE: "LAMPUNG (BANDAR LAMPUNG, METRO)",
  BN: "KEPULAUAN BANGKA BELITUNG",
  DB: "SULAWESI UTARA (MANADO, BITUNG, TOMOHON, MINAHASA)",
  DL: "SULAWESI UTARA (SANGIHE, TALAUD, SITARO)",
  DM: "GORONTALO",
  DN: "SULAWESI TENGAH (PALU, POSO, LUWUK)",
  DT: "SULAWESI TENGGARA (KENDARI, BAUBAU, KOLAKA)",
  DD: "SULAWESI SELATAN (MAKASSAR, GOWA, MAROS, TAKALAR)",
  DP: "SULAWESI SELATAN (PAREPARE, PALOPO, PINRANG, TORAJA)",
  DW: "SULAWESI SELATAN (BONE, SOPPENG, WAJO, SINJAI)",
  DC: "SULAWESI BARAT (MAMUJU, MAJENE, POLEWALI)",
  DE: "MALUKU (AMBON, TUAL, BURU)",
  DG: "MALUKU UTARA (TERNATE, TIDORE, HALMAHERA)",
  PA: "PAPUA (JAYAPURA, MERAUKE, TIMIKA, BIAK, NABIRE)",
  PB: "PAPUA BARAT & PAPUA BARAT DAYA (MANOKWARI, SORONG, FAKFAK)",
  RI: "KENDARAAN DINAS PEJABAT REPUBLIK INDONESIA",
  CD: "CORPS DIPLOMATIC (KEDUTAAN BESAR)",
  CC: "CORPS CONSULAR (KONSULAT)"
};

// Peta sub-yurisdiksi berdasarkan huruf pertama seri belakang (Perpol No. 7/2021)
const REGIONAL_SUFFIX_MAP: Record<string, Record<string, string>> = {
  B: {
    B: "Jakarta Barat",
    P: "Jakarta Pusat",
    S: "Jakarta Selatan",
    T: "Jakarta Timur",
    U: "Jakarta Utara",
    C: "Kota Tangerang",
    V: "Kota Tangerang (Ciledug / Serpong)",
    G: "Kabupaten Tangerang",
    N: "Kabupaten Tangerang / Tangsel",
    W: "Kota Tangerang Selatan",
    E: "Kota Depok",
    Z: "Kota Depok (Cinere)",
    K: "Kota Bekasi",
    F: "Kabupaten Bekasi"
  },
  A: {
    A: "Kota Serang", B: "Kota Serang", C: "Kota Serang", D: "Kota Serang",
    E: "Kabupaten Serang", F: "Kabupaten Serang", G: "Kabupaten Serang", H: "Kabupaten Serang", J: "Kabupaten Serang",
    K: "Kabupaten Pandeglang", L: "Kabupaten Pandeglang", M: "Kabupaten Pandeglang", N: "Kabupaten Pandeglang",
    O: "Kabupaten Lebak", P: "Kabupaten Lebak", R: "Kabupaten Lebak", S: "Kabupaten Lebak",
    T: "Kota Cilegon", U: "Kota Cilegon",
    V: "Kabupaten Tangerang (Eks/Perbatasan)", W: "Kabupaten Tangerang (Eks)", X: "Kabupaten Tangerang (Eks)"
  },
  D: {
    A: "Kota Bandung", B: "Kota Bandung", C: "Kota Bandung", D: "Kota Bandung", E: "Kota Bandung",
    F: "Kota Bandung", G: "Kota Bandung", H: "Kota Bandung", I: "Kota Bandung", J: "Kota Bandung",
    K: "Kota Bandung", L: "Kota Bandung", M: "Kota Bandung", N: "Kota Bandung", O: "Kota Bandung", P: "Kota Bandung", R: "Kota Bandung",
    S: "Kota Cimahi", T: "Kota Cimahi",
    U: "Kabupaten Bandung Barat", X: "Kabupaten Bandung Barat", Z: "Kabupaten Bandung Barat",
    V: "Kabupaten Bandung", W: "Kabupaten Bandung", Y: "Kabupaten Bandung"
  },
  F: {
    A: "Kota Bogor", B: "Kota Bogor", C: "Kota Bogor", D: "Kota Bogor", E: "Kota Bogor",
    F: "Kabupaten Bogor", G: "Kabupaten Bogor", H: "Kabupaten Bogor", J: "Kabupaten Bogor",
    K: "Kabupaten Bogor", L: "Kabupaten Bogor", M: "Kabupaten Bogor", N: "Kabupaten Bogor",
    P: "Kabupaten Bogor", R: "Kabupaten Bogor",
    S: "Kota Sukabumi", T: "Kota Sukabumi",
    Q: "Kabupaten Sukabumi", U: "Kabupaten Sukabumi", V: "Kabupaten Sukabumi",
    W: "Kabupaten Cianjur", X: "Kabupaten Cianjur", Y: "Kabupaten Cianjur", Z: "Kabupaten Cianjur"
  },
  E: {
    A: "Kota Cirebon", B: "Kota Cirebon", C: "Kota Cirebon", D: "Kota Cirebon", E: "Kota Cirebon", F: "Kota Cirebon", G: "Kota Cirebon",
    H: "Kabupaten Cirebon", J: "Kabupaten Cirebon", K: "Kabupaten Cirebon", L: "Kabupaten Cirebon", M: "Kabupaten Cirebon", N: "Kabupaten Cirebon", O: "Kabupaten Cirebon",
    P: "Kabupaten Indramayu", Q: "Kabupaten Indramayu", R: "Kabupaten Indramayu", S: "Kabupaten Indramayu", T: "Kabupaten Indramayu",
    U: "Kabupaten Majalengka", V: "Kabupaten Majalengka", W: "Kabupaten Majalengka", X: "Kabupaten Majalengka",
    Y: "Kabupaten Kuningan", Z: "Kabupaten Kuningan"
  },
  Z: {
    A: "Kota Tasikmalaya", B: "Kota Tasikmalaya", C: "Kota Tasikmalaya",
    D: "Kabupaten Garut", E: "Kabupaten Garut", F: "Kabupaten Garut", G: "Kabupaten Garut",
    H: "Kabupaten Tasikmalaya", J: "Kabupaten Tasikmalaya", K: "Kabupaten Tasikmalaya", L: "Kabupaten Tasikmalaya", M: "Kabupaten Tasikmalaya", N: "Kabupaten Tasikmalaya",
    P: "Kabupaten Sumedang", Q: "Kabupaten Sumedang", R: "Kabupaten Sumedang",
    T: "Kabupaten Ciamis", U: "Kabupaten Pangandaran", V: "Kabupaten Ciamis", W: "Kabupaten Ciamis",
    X: "Kota Banjar", Y: "Kota Banjar", Z: "Kota Banjar"
  },
  T: {
    A: "Kabupaten Purwakarta", B: "Kabupaten Purwakarta", C: "Kabupaten Purwakarta",
    D: "Kabupaten Karawang", E: "Kabupaten Karawang", F: "Kabupaten Karawang", G: "Kabupaten Karawang",
    H: "Kabupaten Karawang", J: "Kabupaten Karawang", K: "Kabupaten Karawang", L: "Kabupaten Karawang",
    M: "Kabupaten Karawang", N: "Kabupaten Karawang", P: "Kabupaten Karawang", R: "Kabupaten Karawang", S: "Kabupaten Karawang",
    T: "Kabupaten Subang", U: "Kabupaten Subang", V: "Kabupaten Subang", W: "Kabupaten Subang", X: "Kabupaten Subang", Y: "Kabupaten Subang", Z: "Kabupaten Subang"
  },
  AB: {
    A: "Kota Yogyakarta", F: "Kota Yogyakarta", H: "Kota Yogyakarta", I: "Kota Yogyakarta", P: "Kota Yogyakarta", S: "Kota Yogyakarta",
    B: "Kabupaten Bantul", G: "Kabupaten Bantul", J: "Kabupaten Bantul", K: "Kabupaten Bantul", T: "Kabupaten Bantul",
    C: "Kabupaten Kulon Progo", L: "Kabupaten Kulon Progo",
    D: "Kabupaten Gunungkidul", M: "Kabupaten Gunungkidul", W: "Kabupaten Gunungkidul",
    E: "Kabupaten Sleman", N: "Kabupaten Sleman", Q: "Kabupaten Sleman", U: "Kabupaten Sleman", Y: "Kabupaten Sleman", Z: "Kabupaten Sleman"
  },
  H: {
    A: "Kota Semarang", F: "Kota Semarang", G: "Kota Semarang", H: "Kota Semarang", P: "Kota Semarang",
    Q: "Kota Semarang", R: "Kota Semarang", S: "Kota Semarang", W: "Kota Semarang", X: "Kota Semarang", Y: "Kota Semarang", Z: "Kota Semarang",
    B: "Kabupaten Semarang", C: "Kabupaten Semarang", I: "Kabupaten Semarang", L: "Kabupaten Semarang", V: "Kabupaten Semarang",
    K: "Kota Salatiga", T: "Kota Salatiga",
    D: "Kabupaten Kendal", M: "Kabupaten Kendal", U: "Kabupaten Kendal",
    E: "Kabupaten Demak", J: "Kabupaten Demak", N: "Kabupaten Demak"
  },
  AD: {
    A: "Kota Surakarta (Solo)", H: "Kota Surakarta (Solo)", S: "Kota Surakarta (Solo)", U: "Kota Surakarta (Solo)",
    B: "Kabupaten Sukoharjo", K: "Kabupaten Sukoharjo", O: "Kabupaten Sukoharjo", T: "Kabupaten Sukoharjo",
    C: "Kabupaten Klaten", J: "Kabupaten Klaten", L: "Kabupaten Klaten", Q: "Kabupaten Klaten", V: "Kabupaten Klaten",
    D: "Kabupaten Boyolali", M: "Kabupaten Boyolali", W: "Kabupaten Boyolali",
    E: "Kabupaten Sragen", N: "Kabupaten Sragen", Y: "Kabupaten Sragen",
    F: "Kabupaten Karanganyar", P: "Kabupaten Karanganyar", Z: "Kabupaten Karanganyar",
    G: "Kabupaten Wonogiri", I: "Kabupaten Wonogiri", R: "Kabupaten Wonogiri"
  },
  AG: {
    A: "Kota Kediri", B: "Kota Kediri", C: "Kota Kediri",
    D: "Kabupaten Kediri", E: "Kabupaten Kediri", F: "Kabupaten Kediri", G: "Kabupaten Kediri", H: "Kabupaten Kediri", J: "Kabupaten Kediri",
    K: "Kabupaten Blitar", L: "Kabupaten Blitar", M: "Kabupaten Blitar", N: "Kabupaten Blitar",
    P: "Kota Blitar", Q: "Kota Blitar", R: "Kota Blitar",
    S: "Kabupaten Tulungagung", T: "Kabupaten Tulungagung",
    U: "Kabupaten Nganjuk", V: "Kabupaten Nganjuk", W: "Kabupaten Nganjuk", X: "Kabupaten Nganjuk",
    Y: "Kabupaten Trenggalek", Z: "Kabupaten Trenggalek"
  },
  W: {
    A: "Kabupaten Gresik", B: "Kabupaten Gresik", C: "Kabupaten Gresik", D: "Kabupaten Gresik",
    E: "Kabupaten Gresik", F: "Kabupaten Gresik", G: "Kabupaten Gresik", H: "Kabupaten Gresik",
    J: "Kabupaten Gresik", K: "Kabupaten Gresik", L: "Kabupaten Gresik", M: "Kabupaten Gresik",
    N: "Kabupaten Sidoarjo", P: "Kabupaten Sidoarjo", Q: "Kabupaten Sidoarjo", R: "Kabupaten Sidoarjo",
    S: "Kabupaten Sidoarjo", T: "Kabupaten Sidoarjo", U: "Kabupaten Sidoarjo", V: "Kabupaten Sidoarjo",
    W: "Kabupaten Sidoarjo", X: "Kabupaten Sidoarjo", Y: "Kabupaten Sidoarjo", Z: "Kabupaten Sidoarjo"
  },
  N: {
    A: "Kota Malang", B: "Kota Malang", C: "Kota Malang", E: "Kota Malang",
    D: "Kabupaten Malang", F: "Kabupaten Malang", G: "Kabupaten Malang", H: "Kabupaten Malang", I: "Kabupaten Malang", J: "Kabupaten Malang",
    K: "Kota Batu", L: "Kota Batu",
    M: "Kabupaten Pasuruan", N: "Kabupaten Pasuruan", O: "Kabupaten Pasuruan", T: "Kabupaten Pasuruan",
    V: "Kota Pasuruan", X: "Kota Pasuruan",
    P: "Kabupaten Probolinggo", Q: "Kabupaten Probolinggo", R: "Kota Probolinggo", S: "Kota Probolinggo",
    U: "Kabupaten Lumajang", Y: "Kabupaten Lumajang", Z: "Kabupaten Lumajang"
  },
  DK: {
    A: "Kota Denpasar", B: "Kota Denpasar", C: "Kota Denpasar", D: "Kota Denpasar", E: "Kota Denpasar", I: "Kota Denpasar", Q: "Kota Denpasar", X: "Kota Denpasar",
    F: "Kabupaten Badung", J: "Kabupaten Badung", O: "Kabupaten Badung",
    G: "Kabupaten Tabanan", K: "Kabupaten Gianyar",
    H: "Kabupaten Jembrana", W: "Kabupaten Jembrana",
    L: "Kabupaten Gianyar", M: "Kabupaten Klungkung", N: "Kabupaten Klungkung",
    P: "Kabupaten Bangli", R: "Kabupaten Bangli",
    S: "Kabupaten Karangasem", T: "Kabupaten Karangasem",
    U: "Kabupaten Buleleng", V: "Kabupaten Buleleng"
  }
};

const DIPLOMATIC_COUNTRIES: Record<string, string> = {
  "12": "Amerika Serikat",
  "13": "India",
  "14": "Prancis",
  "15": "Inggris",
  "16": "Filipina",
  "17": "Vatikan",
  "18": "Australia",
  "19": "Norwegia",
  "20": "Irak",
  "21": "Pakistan",
  "22": "Belgia",
  "23": "Myanmar",
  "24": "Uni Emirat Arab",
  "25": "Tiongkok",
  "26": "Swedia",
  "27": "Arab Saudi",
  "28": "Thailand",
  "29": "Mesir",
  "30": "Italia",
  "31": "Swiss",
  "32": "Jerman",
  "33": "Sri Lanka",
  "34": "Denmark",
  "35": "Kanada",
  "36": "Brasil",
  "37": "Rusia",
  "38": "Afghanistan",
  "40": "Jepang",
  "42": "Austria",
  "43": "Belanda",
  "44": "Malaysia",
  "45": "Selandia Baru",
  "48": "Singapura",
  "50": "Korea Selatan",
  "52": "Spanyol",
  "55": "Turki",
  "57": "Vietnam",
  "88": "Uni Eropa (EU)"
};

const RI_OFFICIALS: Record<string, string> = {
  "1": "Presiden Republik Indonesia",
  "2": "Wakil Presiden Republik Indonesia",
  "5": "Ketua MPR RI",
  "6": "Ketua DPR RI",
  "7": "Ketua DPD RI",
  "8": "Ketua Mahkamah Agung (MA)",
  "9": "Ketua Mahkamah Konstitusi (MK)",
  "10": "Ketua Badan Pemeriksa Keuangan (BPK)",
  "11": "Ketua Komisi Yudisial (KY)"
};

interface ParsedPlate {
  prefix: string;
  number: string;
  suffix: string;
  region: string;
  subJurisdiction: string | null;
  vehicleClass: string;
}

function parsePlate(input: string): ParsedPlate | null {
  const cleaned = input.trim().toUpperCase().replace(/[^A-Z0-9\s]/g, "");
  if (!cleaned) return null;

  const match = cleaned.match(/^([A-Z]{1,2})\s*(\d{1,5})\s*([A-Z]{0,3})$/);
  if (!match) {
    const prefixOnly = cleaned.split(/\s+/)[0];
    return {
      prefix: prefixOnly,
      number: "-",
      suffix: "-",
      region: PLATE_PREFIXES[prefixOnly] || "Wilayah tidak dikenali",
      subJurisdiction: null,
      vehicleClass: "Format nomor belum lengkap"
    };
  }

  const [, prefix, numStr, suffix] = match;
  const num = parseInt(numStr, 10);
  const region = PLATE_PREFIXES[prefix] || "Wilayah tidak dikenali";

  let subJurisdiction: string | null = null;
  if (prefix === "CD" || prefix === "CC") {
    const cName = DIPLOMATIC_COUNTRIES[numStr];
    if (cName) subJurisdiction = `Perwakilan: ${cName}`;
  } else if (prefix === "RI") {
    const official = RI_OFFICIALS[numStr];
    if (official) subJurisdiction = official;
  } else if (suffix && REGIONAL_SUFFIX_MAP[prefix]) {
    subJurisdiction = REGIONAL_SUFFIX_MAP[prefix][suffix[0]] || null;
  }

  let vehicleClass = "Kendaraan Pribadi / Umum";
  if (prefix === "RI" || prefix === "CD" || prefix === "CC") {
    vehicleClass = "Kendaraan Dinas / Diplomatik Khusus";
  } else if (num >= 1 && num <= 2999) {
    vehicleClass = "Mobil Penumpang (Sedan / MPV / SUV)";
  } else if (num >= 3000 && num <= 6999) {
    vehicleClass = "Sepeda Motor (Roda 2 / Roda 3)";
  } else if (num >= 7000 && num <= 7999) {
    vehicleClass = "Bus / Angkutan Penumpang Besar";
  } else if (num >= 8000 && num <= 8999) {
    vehicleClass = "Kendaraan Barang / Pickup / Truk Ringan";
  } else if (num >= 9000 && num <= 9999) {
    vehicleClass = "Truk Berat / Kendaraan Khusus";
  }

  return { prefix, number: numStr, suffix: suffix || "-", region, subJurisdiction, vehicleClass };
}

const VehicleSearch: React.FC = () => {
  const [plate, setPlate] = useState("");
  const [loading, setLoading] = useState(false);
  const [parsed, setParsed] = useState<ParsedPlate | null>(null);
  const [samsatFilter, setSamsatFilter] = useState("");

  const handleAnalyze = (value: string) => {
    setPlate(value.toUpperCase());
    setParsed(parsePlate(value));
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!plate.trim()) return;
    setLoading(true);
    setParsed(parsePlate(plate));
    setTimeout(() => setLoading(false), 350);
  };

  const filteredSamsat = useMemo(() => {
    if (!samsatFilter.trim()) return REGIONAL_SAMSAT;
    const q = samsatFilter.toLowerCase();
    return REGIONAL_SAMSAT.filter(
      (s) => s.name.toLowerCase().includes(q) || s.region.toLowerCase().includes(q) || s.desc.toLowerCase().includes(q)
    );
  }, [samsatFilter]);

  const getDorkQueries = (p: string) => [
    { label: "Google Public Mention", query: `"${p}" OR "${p.replace(/\s/g, "")}"` },
    { label: "Social Media Search", query: `"${p}" site:facebook.com OR site:instagram.com OR site:twitter.com OR site:tiktok.com` },
    { label: "Marketplace Check", query: `"${p}" site:olx.co.id OR site:facebook.com/marketplace OR site:mobil123.com` },
    { label: "News/Archive Check", query: `"${p}" site:detik.com OR site:kompas.com OR site:tribunnews.com` }
  ];

  return (
    <div className="space-y-8 sm:space-y-10">
      <div className="text-center">
        <h2 className="text-2xl sm:text-4xl font-sans uppercase tracking-[0.2em] sm:tracking-[0.3em] text-white">
          Pelacakan Plat &amp; Yurisdiksi TNKB
        </h2>
        <p className="text-[11px] sm:text-xs text-gray-400 mt-2 font-mono uppercase tracking-widest">
          Dekode Wilayah Nasional, Sub-Samsat Seri Daerah, Diplomatik CD/RI &amp; 34 Portal Samsat
        </p>
      </div>

      <form onSubmit={handleSearch} className="max-w-3xl mx-auto flex flex-col sm:flex-row gap-0 group">
        <div className="relative flex-1">
          <input
            type="text"
            value={plate}
            onChange={(e) => handleAnalyze(e.target.value)}
            placeholder="CONTOH: B 1234 SJC, D 1234 AB, CD 12..."
            className="tactical-input !pr-12 sm:border-r-0 uppercase"
          />
          <Car className="absolute right-4 top-1/2 -translate-y-1/2 size-5 text-cyber-red/20 group-focus-within:text-cyber-red/50 transition-colors" />
        </div>
        <button type="submit" disabled={loading || !plate.trim()} className="tactical-btn sm:w-48 whitespace-nowrap cursor-pointer">
          {loading ? <Loader2 className="animate-spin size-5" /> : <Search className="size-5" />}
          IDENTIFIKASI
        </button>
      </form>

      {parsed && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="max-w-5xl mx-auto grid grid-cols-1 md:grid-cols-3 gap-4"
        >
          <div className="tactical-card p-5 border-l-4 border-l-cyber-red space-y-1.5">
            <div className="text-[11px] text-cyber-red font-mono uppercase tracking-[0.2em]">Wilayah_Polda / Provinsi</div>
            <div className="text-white font-bold uppercase text-sm">{parsed.region}</div>
            <div className="text-[11px] font-mono text-gray-400">Kode Prefix: {parsed.prefix}</div>
          </div>

          <div className="tactical-card p-5 space-y-1.5">
            <div className="text-[11px] text-cyber-red font-mono uppercase tracking-[0.2em]">Sub-Yurisdiksi / Seri</div>
            <div className="text-white font-bold uppercase text-sm">
              {parsed.subJurisdiction || (parsed.suffix !== "-" ? `Seri ${parsed.suffix}` : "Menunggu Seri Huruf")}
            </div>
            <div className="text-[11px] font-mono text-gray-400 tabular-nums">
              Nomor: {parsed.number} • Seri: {parsed.suffix}
            </div>
          </div>

          <div className="tactical-card p-5 space-y-1.5">
            <div className="text-[11px] text-cyber-red font-mono uppercase tracking-[0.2em]">Estimasi_Golongan</div>
            <div className="text-white font-bold uppercase text-sm">{parsed.vehicleClass}</div>
            <div className="text-[11px] font-mono text-gray-400">Standar Penomoran Korlantas</div>
          </div>
        </motion.div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8 max-w-6xl mx-auto">
        <div className="space-y-4">
          <div className="flex flex-col gap-1">
            <h3 className="text-lg font-sans font-bold text-cyber-red flex items-center gap-2 uppercase tracking-widest leading-none">
              <ShieldAlert className="size-5" /> Digital_Footprint
            </h3>
            <p className="text-[11px] text-gray-400 uppercase font-mono tracking-wider">
              Mencari jejak plat di ruang publik (Berita, Marketplace, Sosmed)
            </p>
          </div>
          <div className="space-y-2.5">
            {plate.trim() ? (
              getDorkQueries(plate.trim()).map((q, i) => (
                <div key={i} className="tactical-card p-4 flex flex-col gap-3 group hover:border-cyber-red/50 transition-all">
                  <div className="flex justify-between items-center gap-2">
                    <span className="text-[11px] font-mono text-gray-300 uppercase">{q.label}</span>
                    <a
                      href={`https://www.google.com/search?q=${encodeURIComponent(q.query)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[36px] px-3 py-1.5 border border-cyber-red/40 bg-cyber-red/10 text-cyber-red hover:bg-cyber-red hover:text-black flex items-center gap-1.5 text-[11px] font-mono font-bold transition-colors"
                    >
                      <ExternalLink className="size-3.5" /> EKSEKUSI
                    </a>
                  </div>
                  <code className="text-xs font-mono text-gray-200 break-all bg-black/50 p-2.5 border border-cyber-border/50">
                    {q.query}
                  </code>
                </div>
              ))
            ) : (
              <div className="text-center py-12 border border-dashed border-cyber-border/60">
                <p className="text-gray-400 font-mono text-xs uppercase tracking-widest">
                  MASUKKAN_NOMOR_PLAT_UNTUK_GENERASI_OTOMATIS
                </p>
              </div>
            )}
          </div>
        </div>

        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h3 className="text-lg font-sans font-bold text-cyber-red flex items-center gap-2 uppercase tracking-widest tabular-nums">
              <LinkIcon className="size-5" /> Portal_Samsat ({filteredSamsat.length})
            </h3>
            <div className="relative sm:w-52">
              <Filter className="size-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={samsatFilter}
                onChange={(e) => setSamsatFilter(e.target.value)}
                placeholder="Cari provinsi..."
                className="w-full min-h-[38px] bg-black border border-cyber-border pl-9 pr-3 py-2 text-xs font-mono text-white focus:border-cyber-red focus:outline-none"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-2 max-h-[450px] overflow-y-auto pr-1">
            {filteredSamsat.map((s, i) => (
              <a
                key={i}
                href={s.url}
                target="_blank"
                rel="noopener noreferrer"
                className="tactical-card p-4 flex justify-between items-center hover:bg-cyber-red/5 hover:border-cyber-red transition-all group"
              >
                <div className="flex flex-col gap-1">
                  <span className="text-xs font-bold text-white uppercase tracking-wider">{s.name}</span>
                  <span className="text-[11px] text-gray-400 uppercase">
                    {s.desc} • {s.region}
                  </span>
                </div>
                <ExternalLink className="size-4 text-cyber-red group-hover:scale-110 transition-transform shrink-0" />
              </a>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export default VehicleSearch;
