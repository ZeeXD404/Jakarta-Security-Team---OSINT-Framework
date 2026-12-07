import React, { useState } from "react";
import { parsePhoneNumberFromString, NumberType } from "libphonenumber-js/max";
import {
  Phone,
  Search,
  ExternalLink,
  Copy,
  Check,
  Download,
  MessageCircle,
  Send,
  Globe,
  Radio,
  Info,
  ShieldAlert,
  CheckCircle2
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { downloadExportFile } from "../services/osintService";
import { copyToClipboard } from "../utils/clipboard";

interface CarrierMatch {
  operator: string;
  brand: string;
  networkType: string;
  prefix: string;
  mnc?: string;
}

interface PhoneAnalysis {
  rawInput: string;
  digitsOnly: string;
  e164: string;
  localFormat: string;
  intlDigits: string;
  formattedDisplay: string;
  rfc3966: string;
  countryName: string;
  countryCode: string;
  isoCode: string;
  lineType: string;
  carrier: CarrierMatch | null;
  areaInfo: string | null;
  isValidLength: boolean;
  isStrictValid: boolean;
  dorks: { label: string; query: string; url: string }[];
}

const regionDisplay =
  typeof Intl !== "undefined" && typeof Intl.DisplayNames === "function"
    ? new Intl.DisplayNames(["id", "en"], { type: "region" })
    : null;

function resolveCountryName(iso?: string, callingCode?: string): string {
  if (iso) {
    try {
      const name = regionDisplay?.of(iso.toUpperCase());
      if (name) return name;
    } catch {
      // ignore
    }
    return iso.toUpperCase();
  }
  return callingCode ? `Negara (+${callingCode})` : "Internasional";
}

function formatLineTypeLabel(type?: NumberType, fallback?: string): string {
  switch (type) {
    case "MOBILE":
      return "Seluler (Mobile)";
    case "FIXED_LINE":
      return "Telepon Tetap (PSTN)";
    case "FIXED_LINE_OR_MOBILE":
      return "Seluler / Telepon Tetap";
    case "TOLL_FREE":
      return "Bebas Pulsa (Toll-Free)";
    case "PREMIUM_RATE":
      return "Layanan Premium";
    case "SHARED_COST":
      return "Layanan Berbagi Biaya / UAN";
    case "VOIP":
      return "VoIP / Virtual Number";
    case "PERSONAL_NUMBER":
      return "Nomor Pribadi";
    case "PAGER":
      return "Pager";
    case "UAN":
      return "Universal Access Number (UAN)";
    case "VOICEMAIL":
      return "Voicemail";
    default:
      return fallback || "Nomor Telepon Umum";
  }
}

const ID_MOBILE_PREFIXES: Record<string, Omit<CarrierMatch, "prefix">> = {
  // Telkomsel (510-10)
  "0811": { operator: "Telkomsel", brand: "Halo / Pascabayar", networkType: "GSM / 4G LTE / 5G", mnc: "510-10" },
  "0812": { operator: "Telkomsel", brand: "Simpati / Telkomsel Prabayar", networkType: "GSM / 4G LTE / 5G", mnc: "510-10" },
  "0813": { operator: "Telkomsel", brand: "Simpati / Telkomsel Prabayar", networkType: "GSM / 4G LTE / 5G", mnc: "510-10" },
  "0821": { operator: "Telkomsel", brand: "Simpati Freedom / Prabayar", networkType: "GSM / 4G LTE / 5G", mnc: "510-10" },
  "0822": { operator: "Telkomsel", brand: "Simpati Loop / Prabayar", networkType: "GSM / 4G LTE / 5G", mnc: "510-10" },
  "0823": { operator: "Telkomsel", brand: "Kartu AS", networkType: "GSM / 4G LTE / 5G", mnc: "510-10" },
  "0851": { operator: "Telkomsel", brand: "Kartu AS / by.U Digital", networkType: "GSM / 4G LTE / 5G", mnc: "510-10" },
  "0852": { operator: "Telkomsel", brand: "Kartu AS", networkType: "GSM / 4G LTE / 5G", mnc: "510-10" },
  "0853": { operator: "Telkomsel", brand: "Kartu AS / Nusantara", networkType: "GSM / 4G LTE / 5G", mnc: "510-10" },

  // Indosat Ooredoo Hutchison (510-01 / 510-21)
  "0814": { operator: "Indosat Ooredoo Hutchison", brand: "IM3 / Indosat M2", networkType: "GSM / 4G LTE / 5G", mnc: "510-01" },
  "0815": { operator: "Indosat Ooredoo Hutchison", brand: "Matrix / Mentari", networkType: "GSM / 4G LTE / 5G", mnc: "510-01" },
  "0816": { operator: "Indosat Ooredoo Hutchison", brand: "Mentari / Matrix", networkType: "GSM / 4G LTE / 5G", mnc: "510-01" },
  "0855": { operator: "Indosat Ooredoo Hutchison", brand: "Matrix Pascabayar", networkType: "GSM / 4G LTE / 5G", mnc: "510-01" },
  "0856": { operator: "Indosat Ooredoo Hutchison", brand: "IM3 Ooredoo", networkType: "GSM / 4G LTE / 5G", mnc: "510-01" },
  "0857": { operator: "Indosat Ooredoo Hutchison", brand: "IM3 Ooredoo", networkType: "GSM / 4G LTE / 5G", mnc: "510-01" },
  "0858": { operator: "Indosat Ooredoo Hutchison", brand: "Mentari Ooredoo", networkType: "GSM / 4G LTE / 5G", mnc: "510-01" },

  // XL Axiata (510-11)
  "0817": { operator: "XL Axiata", brand: "XL Prabayar / Prioritas", networkType: "GSM / 4G LTE / 5G", mnc: "510-11" },
  "0818": { operator: "XL Axiata", brand: "XL Prabayar / Bebas", networkType: "GSM / 4G LTE / 5G", mnc: "510-11" },
  "0819": { operator: "XL Axiata", brand: "XL Prabayar / Live.On", networkType: "GSM / 4G LTE / 5G", mnc: "510-11" },
  "0859": { operator: "XL Axiata", brand: "XL Prabayar / Prioritas", networkType: "GSM / 4G LTE / 5G", mnc: "510-11" },
  "0877": { operator: "XL Axiata", brand: "XL Prabayar", networkType: "GSM / 4G LTE / 5G", mnc: "510-11" },
  "0878": { operator: "XL Axiata", brand: "XL Prabayar", networkType: "GSM / 4G LTE / 5G", mnc: "510-11" },

  // AXIS (XL Axiata - 510-08)
  "0831": { operator: "AXIS (XL Axiata)", brand: "AXIS Prabayar", networkType: "GSM / 4G LTE", mnc: "510-08" },
  "0832": { operator: "AXIS (XL Axiata)", brand: "AXIS Prabayar", networkType: "GSM / 4G LTE", mnc: "510-08" },
  "0833": { operator: "AXIS (XL Axiata)", brand: "AXIS Prabayar", networkType: "GSM / 4G LTE", mnc: "510-08" },
  "0838": { operator: "AXIS (XL Axiata)", brand: "AXIS Prabayar", networkType: "GSM / 4G LTE", mnc: "510-08" },

  // Tri / 3 (IOH - 510-89)
  "0895": { operator: "Tri / 3 (IOH)", brand: "Tri Indonesia", networkType: "GSM / 4G LTE / 5G", mnc: "510-89" },
  "0896": { operator: "Tri / 3 (IOH)", brand: "Tri Indonesia", networkType: "GSM / 4G LTE / 5G", mnc: "510-89" },
  "0897": { operator: "Tri / 3 (IOH)", brand: "Tri Indonesia", networkType: "GSM / 4G LTE / 5G", mnc: "510-89" },
  "0898": { operator: "Tri / 3 (IOH)", brand: "Tri Indonesia", networkType: "GSM / 4G LTE / 5G", mnc: "510-89" },
  "0899": { operator: "Tri / 3 (IOH)", brand: "Tri Indonesia", networkType: "GSM / 4G LTE / 5G", mnc: "510-89" },

  // Smartfren (510-09 / 510-28)
  "0881": { operator: "Smartfren", brand: "Smartfren 4G", networkType: "4G LTE (VoLTE)", mnc: "510-09" },
  "0882": { operator: "Smartfren", brand: "Smartfren 4G", networkType: "4G LTE (VoLTE)", mnc: "510-09" },
  "0883": { operator: "Smartfren", brand: "Smartfren 4G", networkType: "4G LTE (VoLTE)", mnc: "510-09" },
  "0884": { operator: "Smartfren", brand: "Smartfren 4G", networkType: "4G LTE (VoLTE)", mnc: "510-09" },
  "0885": { operator: "Smartfren", brand: "Smartfren 4G", networkType: "4G LTE (VoLTE)", mnc: "510-09" },
  "0886": { operator: "Smartfren", brand: "Smartfren 4G", networkType: "4G LTE (VoLTE)", mnc: "510-09" },
  "0887": { operator: "Smartfren", brand: "Smartfren 4G", networkType: "4G LTE (VoLTE)", mnc: "510-09" },
  "0888": { operator: "Smartfren", brand: "Smartfren 4G", networkType: "4G LTE (VoLTE)", mnc: "510-09" },
  "0889": { operator: "Smartfren", brand: "Smartfren 4G", networkType: "4G LTE (VoLTE)", mnc: "510-09" },

  // Khusus / FWA / Satelit Kominfo
  "0828": { operator: "Net1 / Ceria (Legacy FWA)", brand: "Sampoerna Telekomunikasi", networkType: "4G LTE 450MHz / Legacy", mnc: "510-27" },
  "0868": { operator: "PSN / ACeS ByRU", brand: "Telepon Satelit ByRU", networkType: "Satellite", mnc: "510-SAT" }
};

// Sub-blok HLR 6-digit untuk identifikasi brand spesifik
const ID_SUB_PREFIXES: { prefix: string; brand: string }[] = [
  { prefix: "085154", brand: "by.U Digital (Telkomsel)" },
  { prefix: "085155", brand: "by.U Digital (Telkomsel)" },
  { prefix: "085156", brand: "by.U Digital (Telkomsel)" },
  { prefix: "085157", brand: "by.U Digital (Telkomsel)" },
  { prefix: "085158", brand: "by.U Digital (Telkomsel)" },
  { prefix: "085159", brand: "by.U Digital (Telkomsel)" },
  { prefix: "085161", brand: "by.U Digital (Telkomsel)" },
  { prefix: "085162", brand: "by.U Digital (Telkomsel)" },
  { prefix: "085163", brand: "by.U Digital (Telkomsel)" },
  { prefix: "085171", brand: "by.U Digital (Telkomsel)" },
  { prefix: "085172", brand: "by.U Digital (Telkomsel)" },
  { prefix: "085173", brand: "by.U Digital (Telkomsel)" },
  { prefix: "085174", brand: "by.U Digital (Telkomsel)" },
  { prefix: "085175", brand: "by.U Digital (Telkomsel)" },
  { prefix: "085179", brand: "by.U Digital (Telkomsel)" }
];

// Direktori Kode Area Telepon Tetap (PSTN) Kominfo Se-Indonesia
const ID_LANDLINE_CODES: Record<string, string> = {
  // Jabodetabek, Banten & Jawa Barat
  "021": "DKI Jakarta, Bekasi, Depok, Tangerang, Cibinong",
  "022": "Bandung, Cimahi, Bandung Barat, Soreang, Sumedang",
  "0231": "Cirebon, Sumber, Losari",
  "0232": "Kuningan",
  "0233": "Majalengka, Kadipaten",
  "0234": "Indramayu, Jatibarang",
  "0251": "Kota & Kabupaten Bogor",
  "0252": "Lebak / Rangkasbitung",
  "0253": "Pandeglang, Labuan",
  "0254": "Serang, Cilegon, Merak, Anyer",
  "0257": "Pasauran / Anyer Selatan",
  "0260": "Subang, Pamanukan",
  "0261": "Sumedang",
  "0262": "Garut",
  "0263": "Cianjur",
  "0264": "Purwakarta, Cikampek",
  "0265": "Tasikmalaya, Ciamis, Banjar, Pangandaran",
  "0266": "Sukabumi, Pelabuhan Ratu",
  "0267": "Karawang",
  // Jawa Tengah & DIY
  "024": "Semarang, Ungaran, Demak",
  "0271": "Surakarta (Solo), Sukoharjo, Karanganyar, Sragen",
  "0272": "Klaten",
  "0273": "Wonogiri, Purwantoro",
  "0274": "DI Yogyakarta, Sleman, Bantul, Wates, Wonosari",
  "0275": "Purworejo, Kutoarjo",
  "0276": "Boyolali",
  "0280": "Cilacap Barat (Majenang, Sidareja)",
  "0281": "Purwokerto, Banyumas, Purbalingga",
  "0282": "Cilacap, Kroya",
  "0283": "Tegal, Slawi, Brebes",
  "0284": "Pemalang, Randudongkal",
  "0285": "Pekalongan, Batang, Kajen",
  "0286": "Banjarnegara, Wonosobo",
  "0287": "Kebumen, Gombong, Karanganyar",
  "0289": "Bumiayu, Paguyangan",
  "0291": "Demak, Kudus, Jepara",
  "0292": "Grobogan, Purwodadi",
  "0293": "Magelang, Mungkid, Temanggung",
  "0294": "Kendal, Weleri",
  "0295": "Pati, Rembang, Juwana, Lasem",
  "0296": "Blora, Cepu",
  "0297": "Karimunjawa",
  "0298": "Salatiga, Ambarawa",
  // Jawa Timur
  "031": "Surabaya, Sidoarjo, Gresik, Bangkalan",
  "0321": "Mojokerto, Jombang",
  "0322": "Lamongan, Babat",
  "0323": "Sampang",
  "0324": "Pamekasan",
  "0325": "Bawean",
  "0327": "Kepulauan Kangean / Masalembu",
  "0328": "Sumenep",
  "0331": "Jember",
  "0332": "Bondowoso",
  "0333": "Banyuwangi, Genteng",
  "0334": "Lumajang",
  "0335": "Probolinggo, Kraksaan",
  "0336": "Jember Barat / Kencong",
  "0338": "Situbondo, Besuki",
  "0341": "Malang, Kepanjen, Batu",
  "0342": "Blitar, Wlingi",
  "0343": "Pasuruan, Pandaan, Bangil",
  "0351": "Madiun, Caruban, Magetan, Ngawi",
  "0352": "Ponorogo",
  "0353": "Bojonegoro",
  "0354": "Kediri, Pare",
  "0355": "Tulungagung, Trenggalek",
  "0356": "Tuban",
  "0357": "Pacitan",
  "0358": "Nganjuk, Kertosono",
  // Bali & Nusa Tenggara
  "0361": "Denpasar, Badung, Gianyar, Tabanan, Kuta, Nusa Dua",
  "0362": "Buleleng / Singaraja",
  "0363": "Karangasem / Amlapura",
  "0365": "Jembrana / Negara, Gilimanuk",
  "0366": "Klungkung, Bangli",
  "0368": "Baturiti / Bedugul",
  "0370": "Mataram, Lombok Barat, Lombok Tengah (Praya)",
  "0371": "Sumbawa Besar",
  "0372": "Sumbawa Barat / Taliwang",
  "0373": "Dompu",
  "0374": "Bima, Raba",
  "0376": "Lombok Timur / Selong",
  "0380": "Kupang, Rote Ndao, Sabu",
  "0381": "Ende",
  "0382": "Maumere / Sikka",
  "0383": "Larantuka / Flores Timur",
  "0384": "Bajawa / Ngada",
  "0385": "Labuan Bajo, Ruteng / Manggarai",
  "0386": "Alor / Kalabahi",
  "0387": "Waingapu / Sumba Timur, Waikabubak",
  "0388": "Kefamenanu / TTU, Atambua / Belu",
  "0389": "Atambua / Belu",
  // Sulawesi
  "0410": "Pangkajene Kepulauan (Pangkep)",
  "0411": "Makassar, Maros, Gowa (Sungguminasa)",
  "0413": "Bulukumba, Bantaeng",
  "0414": "Kepulauan Selayar",
  "0417": "Malino",
  "0418": "Takalar",
  "0419": "Jeneponto",
  "0420": "Enrekang",
  "0421": "Parepare, Pinrang",
  "0422": "Majene",
  "0423": "Tana Toraja (Makale), Toraja Utara (Rantepao)",
  "0426": "Mamuju",
  "0427": "Barru",
  "0428": "Polewali Mandar",
  "0430": "Amurang (Minahasa Selatan)",
  "0431": "Manado, Tomohon, Minahasa (Tondano)",
  "0432": "Kepulauan Sangihe (Tahuna)",
  "0434": "Kotamobagu / Bolaang Mongondow",
  "0435": "Gorontalo, Limboto",
  "0438": "Bitung",
  "0443": "Marisa / Pohuwato",
  "0445": "Tolitoli, Buol",
  "0451": "Palu, Donggala, Sigi",
  "0452": "Poso",
  "0453": "Tolitoli",
  "0457": "Donggala",
  "0458": "Tentena / Poso",
  "0461": "Luwuk (Banggai)",
  "0462": "Banggai Kepulauan",
  "0464": "Ampana (Tojo Una-Una)",
  "0465": "Kolonodale (Morowali Utara)",
  "0471": "Palopo, Luwu",
  "0472": "Pitumpanua / Wajo",
  "0473": "Masamba (Luwu Utara)",
  "0474": "Malili / Sorowako (Luwu Timur)",
  "0475": "Sorowako / Soroako",
  "0481": "Watampone (Bone)",
  "0482": "Sinjai",
  "0484": "Soppeng (Watansoppeng)",
  "0485": "Sengkang (Wajo)",
  "0401": "Kendari, Konawe",
  "0402": "Baubau, Buton",
  "0403": "Raha (Muna)",
  "0404": "Wakatobi (Wanci)",
  "0405": "Kolaka",
  "0408": "Unaaha / Konawe",
  // Kalimantan
  "0511": "Banjarmasin, Banjarbaru, Martapura, Marabahan",
  "0512": "Pelaihari (Tanah Laut)",
  "0513": "Kuala Kapuas, Pulang Pisau",
  "0517": "Kandangan, Barabai, Rantau, Negara",
  "0518": "Kotabaru, Batulicin",
  "0519": "Muara Teweh (Barito Utara)",
  "0522": "Ampah / Tamiang Layang",
  "0525": "Buntok (Barito Selatan)",
  "0526": "Tanjung / Tabalong, Balangan",
  "0527": "Amuntai (Hulu Sungai Utara)",
  "0528": "Puruk Cahu (Murung Raya)",
  "0531": "Sampit (Kotawaringin Timur)",
  "0532": "Pangkalan Bun (Kotawaringin Barat)",
  "0534": "Ketapang",
  "0536": "Palangka Raya, Kasongan",
  "0537": "Kuala Kurun",
  "0538": "Kuala Pembuang (Seruyan)",
  "0539": "Kuala Kuayan",
  "0541": "Samarinda, Tenggarong",
  "0542": "Balikpapan",
  "0543": "Tanah Grogot (Paser)",
  "0545": "Melak (Kutai Barat)",
  "0548": "Bontang",
  "0549": "Sangatta (Kutai Timur)",
  "0551": "Tarakan, Bunyu",
  "0552": "Tanjung Selor (Bulungan), Tana Tidung",
  "0553": "Malinau",
  "0554": "Tanjung Redeb (Berau)",
  "0556": "Nunukan",
  "0561": "Pontianak, Mempawah, Kubu Raya",
  "0562": "Singkawang, Sambas, Bengkayang",
  "0563": "Ngabang (Landak)",
  "0564": "Sanggau",
  "0565": "Sintang",
  "0567": "Putussibau (Kapuas Hulu)",
  "0568": "Nanga Pinoh (Melawi)",
  // Sumatera
  "061": "Medan, Binjai, Deli Serdang, Lubuk Pakam",
  "0620": "Pangkalan Brandan (Langkat)",
  "0621": "Tebing Tinggi, Sei Rampah",
  "0622": "Pematangsiantar, Simalungun, Perdagangan",
  "0623": "Kisaran, Tanjungbalai, Batu Bara",
  "0624": "Rantauprapat (Labuhanbatu)",
  "0625": "Parapat, Danau Toba",
  "0626": "Pangururan (Samosir)",
  "0627": "Sidikalang (Dairi), Subulussalam",
  "0628": "Kabanjahe, Berastagi (Karo)",
  "0629": "Kutacane (Aceh Tenggara)",
  "0630": "Teluk Dalam (Nias Selatan)",
  "0631": "Sibolga, Pandan",
  "0632": "Balige (Toba)",
  "0633": "Tarutung (Tapanuli Utara)",
  "0634": "Padangsidimpuan",
  "0635": "Gunung Tua (Padang Lawas Utara)",
  "0636": "Panyabungan (Mandailing Natal)",
  "0638": "Barus (Tapanuli Tengah)",
  "0639": "Gunungsitoli (Nias)",
  "0641": "Langsa, Kuala Simpang",
  "0642": "Blangkejeren (Gayo Lues)",
  "0643": "Takengon (Aceh Tengah)",
  "0644": "Bireuen",
  "0645": "Lhokseumawe, Lhoksukon",
  "0646": "Idi Rayeuk (Aceh Timur)",
  "0650": "Sinabang (Simeulue)",
  "0651": "Banda Aceh, Sabang, Jantho",
  "0652": "Sabang",
  "0653": "Sigli (Pidie)",
  "0654": "Calang (Aceh Jaya)",
  "0655": "Meulaboh (Aceh Barat)",
  "0656": "Tapaktuan (Aceh Selatan)",
  "0657": "Bakongan",
  "0658": "Singkil (Aceh Singkil)",
  "0659": "Blangpidie (Aceh Barat Daya)",
  "0711": "Palembang, Indralaya, Pangkalan Balai",
  "0712": "Kayu Agung, Prabumulih",
  "0713": "Prabumulih",
  "0714": "Sekayu (Musi Banyuasin)",
  "0715": "Belinyu (Bangka)",
  "0716": "Muntok (Bangka Barat)",
  "0717": "Pangkalpinang, Sungailiat",
  "0718": "Koba, Toboali (Bangka Selatan)",
  "0719": "Tanjung Pandan, Manggar (Belitung)",
  "0721": "Bandar Lampung, Kalianda, Metro",
  "0722": "Kota Agung (Tanggamus)",
  "0723": "Blambangan Umpu (Way Kanan)",
  "0724": "Kotabumi (Lampung Utara)",
  "0725": "Metro, Gunung Sugih",
  "0726": "Menggala (Tulang Bawang)",
  "0727": "Kalianda (Lampung Selatan)",
  "0728": "Liwa (Lampung Barat)",
  "0729": "Pringsewu",
  "0730": "Pagar Alam",
  "0731": "Lahat",
  "0732": "Curup (Rejang Lebong)",
  "0733": "Lubuklinggau",
  "0734": "Muara Enim",
  "0735": "Baturaja (OKU)",
  "0736": "Bengkulu",
  "0737": "Arga Makmur (Bengkulu Utara)",
  "0738": "Muara Aman (Lebong)",
  "0739": "Manna / Bintuhan (Bengkulu Selatan)",
  "0740": "Muara Sabak (Tanjung Jabung Timur)",
  "0741": "Jambi, Sengeti",
  "0742": "Kuala Tungkal (Tanjung Jabung Barat)",
  "0743": "Muara Bulian (Batanghari)",
  "0744": "Muara Tebo",
  "0745": "Sarolangun",
  "0746": "Bangko (Merangin)",
  "0747": "Muara Bungo",
  "0748": "Sungai Penuh / Kerinci",
  "0751": "Padang, Pariaman",
  "0752": "Bukittinggi, Payakumbuh, Padang Panjang, Batusangkar",
  "0753": "Lubuk Sikaping (Pasaman)",
  "0754": "Sawahlunto, Muaro Sijunjung",
  "0755": "Solok, Alahan Panjang",
  "0756": "Painan (Pesisir Selatan)",
  "0757": "Balai Selasa",
  "0759": "Tuapejat (Kepulauan Mentawai)",
  "0760": "Teluk Kuantan (Kuantan Singingi)",
  "0761": "Pekanbaru, Pangkalan Kerinci, Siak",
  "0762": "Bangkinang, Pasir Pengaraian",
  "0763": "Selatpanjang (Kepulauan Meranti)",
  "0764": "Siak Sri Indrapura",
  "0765": "Dumai, Duri, Bagansiapiapi",
  "0766": "Bengkalis",
  "0767": "Bagansiapiapi (Rokan Hilir)",
  "0768": "Tembilahan (Indragiri Hilir)",
  "0769": "Rengat, Air Molek (Indragiri Hulu)",
  "0771": "Tanjungpinang, Bintan",
  "0772": "Tarempa (Kepulauan Anambas)",
  "0773": "Ranai (Natuna)",
  "0776": "Dabo Singkep (Lingga)",
  "0777": "Tanjung Balai Karimun",
  "0778": "Batam",
  // Maluku & Papua
  "0901": "Timika (Mimika)",
  "0902": "Agats (Asmat)",
  "0910": "Bandaneira",
  "0911": "Ambon",
  "0913": "Namlea (Buru)",
  "0914": "Masohi (Maluku Tengah)",
  "0915": "Bula (Seram Bagian Timur)",
  "0916": "Tual, Langgur (Maluku Tenggara)",
  "0917": "Dobo (Kepulauan Aru)",
  "0918": "Saumlaki (Kepulauan Tanimbar)",
  "0921": "Ternate, Tidore, Sofifi",
  "0922": "Jailolo (Halmahera Barat)",
  "0923": "Morotai",
  "0924": "Tobelo (Halmahera Utara)",
  "0927": "Labuha (Halmahera Selatan)",
  "0929": "Sanana (Kepulauan Sula)",
  "0931": "Saparua",
  "0951": "Sorong",
  "0952": "Teminabuan (Sorong Selatan)",
  "0955": "Bintuni (Teluk Bintuni)",
  "0956": "Fakfak",
  "0957": "Kaimana",
  "0966": "Sarmi",
  "0967": "Jayapura, Sentani",
  "0969": "Wamena (Jayawijaya)",
  "0971": "Merauke",
  "0975": "Tanah Merah (Boven Digoel)",
  "0980": "Ransiki (Manokwari Selatan)",
  "0981": "Biak (Biak Numfor)",
  "0983": "Serui (Kepulauan Yapen)",
  "0984": "Nabire",
  "0985": "Nabire / Dogiyai",
  "0986": "Manokwari"
};

function analyzePhoneNumber(raw: string): PhoneAnalysis | null {
  const cleaned = raw.trim();
  const digits = cleaned.replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 16) return null;

  const parsedLib = parsePhoneNumberFromString(cleaned, "ID");
  let intlDigits = digits;
  let countryCode = "";
  let isoCode = "ID";
  let localFormat = digits;
  let e164 = `+${digits}`;
  let formattedDisplay = `+${digits}`;
  let rfc3966 = `tel:+${digits}`;
  let isStrictValid = false;
  let isValidLength = false;
  let lineType = "Nomor Internasional";

  if (parsedLib && parsedLib.countryCallingCode) {
    countryCode = parsedLib.countryCallingCode;
    isoCode = parsedLib.country || "ID";
    e164 = parsedLib.number;
    intlDigits = e164.replace(/^\+/, "");
    const national = parsedLib.formatNational();
    localFormat = isoCode === "ID" ? `0${parsedLib.nationalNumber}` : String(parsedLib.nationalNumber);
    formattedDisplay = parsedLib.formatInternational();
    rfc3966 = parsedLib.getURI();
    isStrictValid = parsedLib.isValid();
    isValidLength = parsedLib.isPossible();
    lineType = formatLineTypeLabel(parsedLib.getType(), national ? "Nomor Terdaftar" : undefined);
  } else {
    if (digits.startsWith("0")) {
      countryCode = "62";
      isoCode = "ID";
      localFormat = digits;
      intlDigits = `62${digits.slice(1)}`;
    } else if (digits.startsWith("62")) {
      countryCode = "62";
      isoCode = "ID";
      localFormat = `0${digits.slice(2)}`;
      intlDigits = digits;
    } else if (digits.startsWith("8") && digits.length >= 9 && digits.length <= 13) {
      countryCode = "62";
      isoCode = "ID";
      localFormat = `0${digits}`;
      intlDigits = `62${digits}`;
    } else {
      countryCode = digits.slice(0, 2);
      isoCode = "";
    }
    e164 = `+${intlDigits}`;
    formattedDisplay = e164;
    rfc3966 = `tel:${e164}`;
    isValidLength =
      countryCode === "62" ? localFormat.length >= 9 && localFormat.length <= 14 : intlDigits.length >= 8 && intlDigits.length <= 15;
  }

  const countryName = resolveCountryName(isoCode, countryCode);
  let carrier: CarrierMatch | null = null;
  let areaInfo: string | null = null;

  if (countryCode === "62") {
    if (localFormat.startsWith("0800") || localFormat.startsWith("0804") || localFormat.startsWith("0807") || localFormat.startsWith("0809")) {
      lineType = "Bebas Pulsa / UAN / Premium";
    } else if (localFormat.startsWith("08")) {
      const prefix4 = localFormat.slice(0, 4);
      const match = ID_MOBILE_PREFIXES[prefix4];
      if (match) {
        const subMatch = ID_SUB_PREFIXES.find((s) => localFormat.startsWith(s.prefix));
        carrier = {
          ...match,
          brand: subMatch ? subMatch.brand : match.brand,
          prefix: subMatch ? subMatch.prefix : prefix4
        };
        lineType = "Seluler (Mobile)";
      } else {
        lineType = "Seluler (Prefix Tidak Terdaftar)";
      }
    } else {
      const matchedArea = Object.keys(ID_LANDLINE_CODES)
        .sort((a, b) => b.length - a.length)
        .find((code) => localFormat.startsWith(code));
      if (matchedArea) {
        areaInfo = `${matchedArea} — ${ID_LANDLINE_CODES[matchedArea]}`;
        lineType = "Telepon Tetap (PSTN / Kantor)";
      }
    }
  }

  const variants =
    countryCode === "62"
      ? `"${localFormat}" OR "${e164}" OR "${intlDigits}"`
      : `"${e164}" OR "${intlDigits}"`;

  const dorks = [
    {
      label: "Jejak Umum Web",
      query: variants,
      url: `https://www.google.com/search?q=${encodeURIComponent(variants)}`
    },
    {
      label: "Media Sosial & Forum",
      query: `(${variants}) (site:facebook.com OR site:instagram.com OR site:x.com OR site:tiktok.com OR site:linkedin.com)`,
      url: `https://www.google.com/search?q=${encodeURIComponent(
        `(${variants}) (site:facebook.com OR site:instagram.com OR site:x.com OR site:tiktok.com OR site:linkedin.com)`
      )}`
    },
    {
      label: "Marketplace / Iklan",
      query: `(${variants}) (site:tokopedia.com OR site:shopee.co.id OR site:olx.co.id OR site:bukalapak.com)`,
      url: `https://www.google.com/search?q=${encodeURIComponent(
        `(${variants}) (site:tokopedia.com OR site:shopee.co.id OR site:olx.co.id OR site:bukalapak.com)`
      )}`
    },
    {
      label: "Dokumen & PDF Publik",
      query: `(${variants}) (filetype:pdf OR filetype:xlsx OR filetype:docx OR filetype:csv)`,
      url: `https://www.google.com/search?q=${encodeURIComponent(
        `(${variants}) (filetype:pdf OR filetype:xlsx OR filetype:docx OR filetype:csv)`
      )}`
    }
  ];

  return {
    rawInput: raw,
    digitsOnly: digits,
    e164,
    localFormat,
    intlDigits,
    formattedDisplay,
    rfc3966,
    countryName,
    countryCode,
    isoCode: (isoCode || "id").toLowerCase(),
    lineType,
    carrier,
    areaInfo,
    isValidLength,
    isStrictValid,
    dorks
  };
}

export default function PhoneSearch() {
  const [input, setInput] = useState("");
  const [result, setResult] = useState<PhoneAnalysis | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const handleAnalyze = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsed = analyzePhoneNumber(input);
    if (!parsed) {
      setResult(null);
      setError("FORMAT NOMOR TIDAK VALID. MASUKKAN 7–16 DIGIT (CONTOH: 081234567890 ATAU +6281234567890).");
      return;
    }
    setResult(parsed);
  };

  const copyText = async (key: string, text: string) => {
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1500);
    }
  };

  const handleExport = () => {
    if (!result) return;
    downloadExportFile(
      `phone_osint_${result.intlDigits}.json`,
      JSON.stringify(result, null, 2),
      "application/json"
    );
  };

  return (
    <div className="space-y-8 sm:space-y-10">
      <div className="text-center">
        <h2 className="text-2xl sm:text-4xl font-sans uppercase tracking-[0.2em] sm:tracking-[0.25em] text-white">
          Lacak Nomor HP
        </h2>
        <p className="text-xs text-gray-400 mt-2 font-mono uppercase tracking-widest">
          ITU Libphonenumber Global, HLR/MNC Prefix &amp; 200+ Area PSTN Indonesia
        </p>
      </div>

      <form onSubmit={handleAnalyze} className="max-w-3xl mx-auto flex flex-col sm:flex-row gap-0 group">
        <div className="relative flex-1">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="MASUKKAN NOMOR (0812..., 021..., +65..., +1...)..."
            className="tactical-input sm:border-r-0 pr-10"
          />
          <Phone className="absolute right-4 top-1/2 -translate-y-1/2 size-5 text-cyber-red/30 group-focus-within:text-cyber-red/70 transition-colors pointer-events-none" />
        </div>
        <button type="submit" disabled={!input.trim()} className="tactical-btn sm:w-48 whitespace-nowrap">
          <Search className="size-5" />
          ANALISIS
        </button>
      </form>

      <AnimatePresence>
        {error && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="max-w-3xl mx-auto p-4 bg-cyber-red/10 border border-cyber-red text-cyber-red text-center font-mono text-xs uppercase flex items-center justify-center gap-2"
          >
            <ShieldAlert className="size-4 shrink-0" />
            {error}
          </motion.div>
        )}

        {result && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="max-w-5xl mx-auto space-y-6"
          >
            {/* Header & Formats */}
            <div className="tactical-card p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-cyber-border pb-4">
                <div>
                  <div className="text-[11px] font-mono text-gray-400 uppercase">Target_Formatted</div>
                  <div className="text-xl sm:text-2xl font-mono font-bold text-white tracking-wider tabular-nums">
                    {result.formattedDisplay}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`px-3 py-1.5 text-[11px] font-mono uppercase border flex items-center gap-1.5 ${
                      result.isStrictValid
                        ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-400"
                        : result.isValidLength
                        ? "border-cyan-500/40 bg-cyan-500/10 text-cyan-300"
                        : "border-yellow-500/40 bg-yellow-500/10 text-yellow-400"
                    }`}
                  >
                    {result.isStrictValid ? <CheckCircle2 className="size-3.5" /> : null}
                    {result.isStrictValid
                      ? "VALID ITU STANDAR"
                      : result.isValidLength
                      ? "PANJANG MUNGKIN VALID"
                      : "TIDAK STANDAR"}
                  </span>
                  <button
                    type="button"
                    onClick={handleExport}
                    className="min-h-[38px] px-4 py-2 bg-cyber-red/10 border border-cyber-red/40 hover:bg-cyber-red hover:text-black text-cyber-red font-mono text-[11px] uppercase tracking-wider flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Download className="size-3.5" /> EXPORT_JSON
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 font-mono text-xs tabular-nums">
                {[
                  { key: "e164", label: "FORMAT E.164", val: result.e164 },
                  { key: "local", label: "FORMAT LOKAL", val: result.localFormat },
                  { key: "rfc", label: "URI RFC3966", val: result.rfc3966 }
                ].map((item) => (
                  <div
                    key={item.key}
                    className="bg-black/40 border border-cyber-border/60 p-3.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-[11px] text-gray-400 uppercase">{item.label}</div>
                      <div className="text-white mt-0.5 truncate">{item.val}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void copyText(item.key, item.val)}
                      className="p-2 border border-cyber-border text-gray-300 hover:text-cyber-red hover:border-cyber-red transition-colors shrink-0 cursor-pointer"
                      title="Salin"
                    >
                      {copiedKey === item.key ? <Check className="size-4 text-emerald-400" /> : <Copy className="size-4" />}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Carrier & Direct Messaging */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="tactical-card p-5 sm:p-6 space-y-4">
                <h3 className="text-xs font-bold text-cyber-red flex items-center gap-2 uppercase tracking-widest font-mono">
                  <Radio className="size-4" /> Identifikasi_Operator_&_Wilayah
                </h3>
                <div className="space-y-3 font-mono text-xs tabular-nums">
                  <div className="bg-black/30 p-3 border border-cyber-border/50 flex justify-between gap-3">
                    <span className="text-gray-400">NEGARA / ISO</span>
                    <span className="text-white uppercase text-right">
                      {result.countryName} (+{result.countryCode || "?"}) [{result.isoCode.toUpperCase()}]
                    </span>
                  </div>
                  <div className="bg-black/30 p-3 border border-cyber-border/50 flex justify-between gap-3">
                    <span className="text-gray-400">TIPE SALURAN</span>
                    <span className="text-white uppercase text-right">{result.lineType}</span>
                  </div>
                  {result.carrier && (
                    <>
                      <div className="bg-black/30 p-3 border border-cyber-border/50 flex justify-between gap-3">
                        <span className="text-gray-400">OPERATOR ASAL (HLR)</span>
                        <span className="text-cyber-red font-bold uppercase text-right">
                          {result.carrier.operator} {result.carrier.mnc ? `(${result.carrier.mnc})` : ""}
                        </span>
                      </div>
                      <div className="bg-black/30 p-3 border border-cyber-border/50 flex justify-between gap-3">
                        <span className="text-gray-400">KARTU / BRAND</span>
                        <span className="text-white uppercase text-right">{result.carrier.brand}</span>
                      </div>
                      <div className="bg-black/30 p-3 border border-cyber-border/50 flex justify-between gap-3">
                        <span className="text-gray-400">TEKNOLOGI JARINGAN</span>
                        <span className="text-gray-200 uppercase text-right">{result.carrier.networkType}</span>
                      </div>
                    </>
                  )}
                  {result.areaInfo && (
                    <div className="bg-black/30 p-3 border border-cyber-border/50">
                      <div className="text-[11px] text-gray-400 uppercase">ZONA KODE AREA PSTN</div>
                      <div className="text-white mt-0.5">{result.areaInfo}</div>
                    </div>
                  )}
                </div>
              </div>

              <div className="tactical-card p-5 sm:p-6 space-y-4">
                <h3 className="text-xs font-bold text-cyber-red flex items-center gap-2 uppercase tracking-widest font-mono">
                  <Globe className="size-4" /> Verifikasi_Akun_&_Pivot_OSINT
                </h3>
                <div className="grid grid-cols-1 gap-3 font-mono text-xs">
                  <a
                    href={`https://wa.me/${result.intlDigits}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[44px] p-3.5 bg-emerald-500/10 border border-emerald-500/30 hover:border-emerald-400 text-emerald-300 flex items-center justify-between transition-colors"
                  >
                    <span className="flex items-center gap-2">
                      <MessageCircle className="size-4" /> CEK AKUN WHATSAPP (wa.me)
                    </span>
                    <ExternalLink className="size-4" />
                  </a>

                  <a
                    href={`https://t.me/+${result.intlDigits}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[44px] p-3.5 bg-sky-500/10 border border-sky-500/30 hover:border-sky-400 text-sky-300 flex items-center justify-between transition-colors"
                  >
                    <span className="flex items-center gap-2">
                      <Send className="size-4" /> CEK AKUN TELEGRAM (t.me/+)
                    </span>
                    <ExternalLink className="size-4" />
                  </a>

                  <a
                    href={`https://www.truecaller.com/search/${result.isoCode}/${encodeURIComponent(result.localFormat)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[44px] p-3.5 bg-blue-500/10 border border-blue-500/30 hover:border-blue-400 text-blue-300 flex items-center justify-between transition-colors"
                  >
                    <span className="flex items-center gap-2">
                      <Search className="size-4" /> CARI DI TRUECALLER WEB
                    </span>
                    <ExternalLink className="size-4" />
                  </a>
                </div>
              </div>
            </div>

            {/* Google Dorks */}
            <div className="tactical-card p-5 sm:p-6 space-y-4">
              <h3 className="text-xs font-bold text-cyber-red uppercase tracking-widest font-mono">
                Pencarian_Jejak_Publik (Google Dorks)
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 font-mono text-xs">
                {result.dorks.map((dork) => (
                  <a
                    key={dork.label}
                    href={dork.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-3.5 bg-black/40 border border-cyber-border hover:border-cyber-red/60 transition-colors flex items-center justify-between gap-3 group"
                  >
                    <div className="min-w-0">
                      <div className="text-white font-bold uppercase group-hover:text-cyber-red transition-colors">
                        {dork.label}
                      </div>
                      <div className="text-[11px] text-gray-400 truncate mt-0.5">{dork.query}</div>
                    </div>
                    <ExternalLink className="size-4 text-gray-400 group-hover:text-cyber-red shrink-0" />
                  </a>
                ))}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="max-w-4xl mx-auto tactical-card p-4 bg-yellow-500/5 border-yellow-500/30 flex gap-4 items-start">
        <Info className="size-5 text-yellow-400 shrink-0 mt-0.5" />
        <p className="text-[11px] text-yellow-300/90 font-mono uppercase font-semibold leading-relaxed">
          CATATAN: VALIDASI MENGGUNAKAN ENGINE OFFLINE LIBPHONENUMBER ITU-T + BLOK PREFIX HLR/MNC KOMINFO DAN 200+
          KODE AREA PSTN NASIONAL.
        </p>
      </div>
    </div>
  );
}
