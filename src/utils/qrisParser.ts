export interface QrisTlvNode {
  tag: string;
  length: number;
  value: string;
  label: string;
  children?: QrisTlvNode[];
}

export interface QrisAcquirerInfo {
  tag: string;
  guid: string;
  institutionName: string;
  institutionType: "Bank" | "E-Wallet" | "Fintech / PJSP" | "Switching" | "Unknown";
  mpan?: string;
  iinBankName?: string;
  merchantId?: string;
  criteria?: string;
  criteriaLabel?: string;
}

export interface QrisParsedResult {
  rawPayload: string;
  isValidEmvco: boolean;
  isQrisIndonesia: boolean;
  crcValid: boolean;
  crcProvided: string | null;
  crcComputed: string | null;
  payloadFormat: string | null;
  initiationMethod: "11" | "12" | string | null;
  initiationLabel: string;
  merchantName: string | null;
  merchantCity: string | null;
  postalCode: string | null;
  countryCode: string | null;
  mcc: string | null;
  mccLabel: string;
  currencyCode: string | null;
  currencyLabel: string;
  amount: string | null;
  tipIndicator: string | null;
  tipLabel: string | null;
  nmid: string | null;
  nationalCriteria: string | null;
  nationalCriteriaLabel: string | null;
  acquirers: QrisAcquirerInfo[];
  additionalData: {
    billNumber?: string;
    mobileNumber?: string;
    storeLabel?: string;
    loyaltyNumber?: string;
    referenceLabel?: string;
    customerLabel?: string;
    terminalLabel?: string;
    purpose?: string;
    requestedData?: string;
  };
  languageTemplate?: {
    preference?: string;
    merchantNameAlt?: string;
    merchantCityAlt?: string;
  };
  tlvTree: QrisTlvNode[];
  warnings: string[];
}

const ROOT_TAG_LABELS: Record<string, string> = {
  "00": "Payload Format Indicator",
  "01": "Point of Initiation Method",
  "02": "Visa Merchant Identifier",
  "03": "Visa Merchant Identifier",
  "04": "Mastercard Merchant Identifier",
  "05": "Mastercard Merchant Identifier",
  "26": "Merchant Account Info (PJSP / Acquirer 1)",
  "27": "Merchant Account Info (PJSP / Acquirer 2)",
  "28": "Merchant Account Info (PJSP / Acquirer 3)",
  "29": "Merchant Account Info (PJSP / Acquirer 4)",
  "30": "Merchant Account Info (PJSP / Acquirer 5)",
  "40": "Merchant Account Info (Domestic Switching)",
  "51": "Merchant Account Info (National QRIS / NMID)",
  "52": "Merchant Category Code (MCC)",
  "53": "Transaction Currency",
  "54": "Transaction Amount",
  "55": "Tip or Convenience Indicator",
  "56": "Value of Convenience Fee (Fixed)",
  "57": "Value of Convenience Fee (Percentage)",
  "58": "Country Code",
  "59": "Merchant Name",
  "60": "Merchant City",
  "61": "Postal Code",
  "62": "Additional Data Field Template",
  "63": "CRC-16 Checksum",
  "64": "Merchant Information (Language Template)"
};

const ADDITIONAL_DATA_LABELS: Record<string, string> = {
  "01": "Bill Number",
  "02": "Mobile Number",
  "03": "Store Label",
  "04": "Loyalty Number",
  "05": "Reference Label",
  "06": "Customer Label",
  "07": "Terminal Label",
  "08": "Purpose of Transaction",
  "09": "Additional Consumer Data Request",
  "10": "Merchant Tax ID",
  "11": "Merchant Channel"
};

const CRITERIA_MAP: Record<string, string> = {
  UMI: "Usaha Mikro (Mikro)",
  UKE: "Usaha Kecil (Kecil)",
  UME: "Usaha Menengah (Menengah)",
  UBE: "Usaha Besar (Besar)",
  URE: "Usaha Reguler",
  BLU: "Badan Layanan Umum (BLU)",
  PSO: "Public Service Obligation (Pemerintah/Publik)"
};

// Indonesian QRIS PJSP / Bank / E-Wallet Reverse-DNS Domain Mapping
const PJSP_DOMAIN_MAP: Record<string, { name: string; type: QrisAcquirerInfo["institutionType"] }> = {
  "ID.CO.QRIS.WWW": { name: "ASPI / QRIS Nasional (NMID)", type: "Switching" },
  "ID.CO.BCA.WWW": { name: "Bank Central Asia (BCA)", type: "Bank" },
  "ID.CO.BRI.WWW": { name: "Bank Rakyat Indonesia (BRI / BRImo)", type: "Bank" },
  "ID.CO.MANDIRI.WWW": { name: "Bank Mandiri (Livin')", type: "Bank" },
  "ID.CO.BANKMANDIRI.WWW": { name: "Bank Mandiri (Livin')", type: "Bank" },
  "ID.CO.BNI.WWW": { name: "Bank Negara Indonesia (BNI)", type: "Bank" },
  "ID.CO.BTN.WWW": { name: "Bank Tabungan Negara (BTN)", type: "Bank" },
  "ID.CO.BSI.WWW": { name: "Bank Syariah Indonesia (BSI)", type: "Bank" },
  "ID.CO.BANKBSI.WWW": { name: "Bank Syariah Indonesia (BSI)", type: "Bank" },
  "ID.CO.CIMBNIAGA.WWW": { name: "CIMB Niaga (OCTO)", type: "Bank" },
  "ID.CO.PERMATABANK.WWW": { name: "Bank Permata", type: "Bank" },
  "ID.CO.PERMATA.WWW": { name: "Bank Permata", type: "Bank" },
  "ID.CO.DANAMON.WWW": { name: "Bank Danamon", type: "Bank" },
  "ID.CO.PANIN.WWW": { name: "Panin Bank", type: "Bank" },
  "ID.CO.OCBC.WWW": { name: "OCBC Indonesia", type: "Bank" },
  "ID.CO.OCBCNISP.WWW": { name: "OCBC Indonesia", type: "Bank" },
  "ID.CO.UOB.WWW": { name: "UOB Indonesia", type: "Bank" },
  "ID.CO.MAYBANK.WWW": { name: "Maybank Indonesia", type: "Bank" },
  "ID.CO.MEGA.WWW": { name: "Bank Mega", type: "Bank" },
  "ID.CO.SINARMAS.WWW": { name: "Bank Sinarmas", type: "Bank" },
  "ID.CO.NOBUBANK.WWW": { name: "Bank Nobu (Nobu National)", type: "Bank" },
  "COM.NOBUBANK.WWW": { name: "Bank Nobu", type: "Bank" },
  "ID.CO.JAGO.WWW": { name: "Bank Jago", type: "Bank" },
  "ID.CO.SEABANK.WWW": { name: "SeaBank Indonesia", type: "Bank" },
  "ID.CO.BANKNEO.WWW": { name: "Bank Neo Commerce (BNC)", type: "Bank" },
  "ID.CO.ALLOBANK.WWW": { name: "Allo Bank", type: "Bank" },
  "ID.CO.BANKDKI.WWW": { name: "Bank DKI (JakOne)", type: "Bank" },
  "ID.CO.BANKBJB.WWW": { name: "Bank BJB", type: "Bank" },
  "ID.CO.BANKJATENG.WWW": { name: "Bank Jateng", type: "Bank" },
  "ID.CO.BANKJATIM.WWW": { name: "Bank Jatim", type: "Bank" },
  "ID.CO.BPDDIY.WWW": { name: "BPD DIY", type: "Bank" },
  "ID.CO.BANKNAGARI.WWW": { name: "Bank Nagari", type: "Bank" },
  "ID.CO.BTPN.WWW": { name: "SMBC / BTPN (Jenius)", type: "Bank" },
  "COM.JENIUS.WWW": { name: "Jenius (BTPN)", type: "Bank" },
  "ID.GOPAY.WWW": { name: "GoPay (PT Dompet Anak Bangsa)", type: "E-Wallet" },
  "COM.GO-JEK.WWW": { name: "GoPay (Gojek)", type: "E-Wallet" },
  "ID.DANA.WWW": { name: "DANA (PT Espay Debit Indonesia Koe)", type: "E-Wallet" },
  "ID.CO.DANA.WWW": { name: "DANA Indonesia", type: "E-Wallet" },
  "ID.OVO.WWW": { name: "OVO (PT Visionet Internasional)", type: "E-Wallet" },
  "ID.CO.OVO.WWW": { name: "OVO Indonesia", type: "E-Wallet" },
  "ID.SHOPEEPAY.WWW": { name: "ShopeePay (AirPay)", type: "E-Wallet" },
  "COM.AIRPAY.WWW": { name: "ShopeePay / AirPay International", type: "E-Wallet" },
  "ID.CO.AIRPAY.WWW": { name: "ShopeePay Indonesia", type: "E-Wallet" },
  "ID.LINKAJA.WWW": { name: "LinkAja (Finarya)", type: "E-Wallet" },
  "ID.CO.LINKAJA.WWW": { name: "LinkAja (Finarya)", type: "E-Wallet" },
  "ID.CO.TCASH.WWW": { name: "LinkAja / TCash", type: "E-Wallet" },
  "ID.DOKU.WWW": { name: "DOKU (PT Nusa Satu Inti Artha)", type: "Fintech / PJSP" },
  "COM.DOKU.WWW": { name: "DOKU Payment", type: "Fintech / PJSP" },
  "ID.CO.XENDIT.WWW": { name: "Xendit Indonesia", type: "Fintech / PJSP" },
  "COM.XENDIT.WWW": { name: "Xendit", type: "Fintech / PJSP" },
  "ID.CO.MIDTRANS.WWW": { name: "Midtrans (GoTo Financial)", type: "Fintech / PJSP" },
  "COM.MIDTRANS.WWW": { name: "Midtrans", type: "Fintech / PJSP" },
  "ID.CO.FLIP.WWW": { name: "Flip (Fliptech)", type: "Fintech / PJSP" },
  "ID.CO.PAYFAZZ.WWW": { name: "Payfazz / Fazz", type: "Fintech / PJSP" },
  "ID.CO.BUKALAPAK.WWW": { name: "Bukalapak / BukaDoku", type: "Fintech / PJSP" },
  "ID.CO.TOKOPEDIA.WWW": { name: "Tokopedia", type: "Fintech / PJSP" },
  "ID.CO.KREDIVO.WWW": { name: "Kredivo", type: "Fintech / PJSP" },
  "ID.CO.AKULAKU.WWW": { name: "Akulaku", type: "Fintech / PJSP" },
  "ID.CO.ASTRA.WWW": { name: "AstraPay", type: "E-Wallet" },
  "ID.CO.ASTRAPAY.WWW": { name: "AstraPay", type: "E-Wallet" },
  "ID.CO.ISAKU.WWW": { name: "i.saku (Indomaret)", type: "E-Wallet" },
  "ID.CO.OTTOCASH.WWW": { name: "OttoCash / OttoPay", type: "E-Wallet" },
  "ID.CO.KASPRO.WWW": { name: "KasPro", type: "E-Wallet" },
  "ID.CO.BLUEPAY.WWW": { name: "BluePay", type: "Fintech / PJSP" },
  "ID.CO.PAYTREN.WWW": { name: "PayTren", type: "Fintech / PJSP" },
  "ID.CO.SPINPAY.WWW": { name: "MotionPay (SPIN)", type: "E-Wallet" },
  "ID.CO.MOTIONPAY.WWW": { name: "MotionPay", type: "E-Wallet" },
  "ID.CO.ARTHAJASA.WWW": { name: "Artajasa (ATM Bersama)", type: "Switching" },
  "ID.CO.JALIN.WWW": { name: "Jalin Pembayaran Nusantara", type: "Switching" },
  "ID.CO.RINTIS.WWW": { name: "Rintis Sejahtera (PRIMA)", type: "Switching" },
  "ID.CO.ALTO.WWW": { name: "ALTO Network", type: "Switching" },
  "ID.CO.GPN.WWW": { name: "Gerbang Pembayaran Nasional (GPN)", type: "Switching" }
};

// Indonesian QRIS National IIN (8-digit MPAN prefix) reference
const IIN_PREFIX_MAP: Record<string, string> = {
  "93600002": "Bank BRI",
  "93600008": "Bank Mandiri",
  "93600009": "Bank BNI",
  "93600011": "Bank Danamon",
  "93600013": "Bank Permata",
  "93600014": "Bank BCA",
  "93600016": "Maybank Indonesia",
  "93600019": "Panin Bank",
  "93600022": "CIMB Niaga",
  "93600023": "UOB Indonesia",
  "93600028": "OCBC Indonesia",
  "93600110": "Bank BJB",
  "93600111": "Bank DKI",
  "93600112": "BPD DIY",
  "93600113": "Bank Jateng",
  "93600114": "Bank Jatim",
  "93600153": "Bank Sinarmas",
  "93600200": "Bank BTN",
  "93600213": "Bank BTPN / Jenius",
  "93600426": "Bank Mega",
  "93600451": "Bank Syariah Indonesia (BSI)",
  "93600503": "Bank Nobu",
  "93600535": "SeaBank Indonesia",
  "93600542": "Bank Jago",
  "93600490": "Bank Neo Commerce (BNC)",
  "93600567": "Allo Bank",
  "93600811": "OVO",
  "93600812": "LinkAja",
  "93600814": "GoPay",
  "93600815": "DANA",
  "93600816": "ShopeePay",
  "93600822": "AstraPay",
  "93600898": "DOKU",
  "93600911": "GoPay / Midtrans",
  "93600914": "GoPay",
  "93600915": "DANA",
  "93600918": "ShopeePay"
};

const MCC_MAP: Record<string, string> = {
  "0000": "Umum / Tidak Ditentukan",
  "4111": "Transportasi Lokal / Komuter",
  "4121": "Taksi / Transportasi Online",
  "4784": "Jalan Tol & Retribusi",
  "4814": "Layanan Telekomunikasi",
  "4899": "Layanan TV Kabel / Internet",
  "5200": "Bahan Bangunan / Rumah Tangga",
  "5311": "Department Store",
  "5399": "Barang Umum / General Merchandise",
  "5411": "Toko Kelontong / Minimarket / Supermarket",
  "5441": "Toko Kue / Permen / Kacang",
  "5462": "Toko Roti / Bakery",
  "5499": "Toko Makanan & Minuman Khusus",
  "5541": "SPBU / Stasiun Pengisian Bahan Bakar",
  "5651": "Toko Pakaian Keluarga",
  "5691": "Toko Pakaian Pria & Wanita",
  "5732": "Toko Elektronik",
  "5734": "Perangkat Lunak / Komputer",
  "5811": "Katering",
  "5812": "Restoran / Rumah Makan",
  "5813": "Bar / Minuman",
  "5814": "Restoran Cepat Saji / Kafe / Kedai Kopi",
  "5912": "Apotek / Farmasi",
  "5942": "Toko Buku",
  "5945": "Toko Mainan & Hobi",
  "5977": "Toko Kosmetik",
  "5992": "Toko Bunga",
  "5999": "Retail Khusus Lainnya / UMKM Umum",
  "6012": "Lembaga Keuangan / Bank",
  "7011": "Hotel / Penginapan",
  "7230": "Salon / Pangkas Rambut",
  "7299": "Layanan Pribadi Lainnya",
  "7372": "Pemrograman Komputer / IT",
  "7399": "Layanan Bisnis / Jasa Profesional",
  "7523": "Parkir & Garasi",
  "7997": "Klub Olahraga / Gym",
  "8011": "Dokter / Klinik",
  "8062": "Rumah Sakit",
  "8211": "Sekolah Dasar & Menengah",
  "8220": "Universitas / Perguruan Tinggi",
  "8299": "Lembaga Pendidikan / Kursus",
  "8398": "Organisasi Amal / Sosial / Donasi",
  "8661": "Organisasi Keagamaan / Masjid / Rumah Ibadah",
  "8999": "Jasa Profesional Lainnya",
  "9399": "Layanan Pemerintah / Pajak / Retribusi"
};

function resolveAcquirerDomain(guidRaw: string): { name: string; type: QrisAcquirerInfo["institutionType"] } {
  const upper = guidRaw.trim().toUpperCase();
  if (PJSP_DOMAIN_MAP[upper]) return PJSP_DOMAIN_MAP[upper];

  // Fuzzy domain heuristic for unmapped Indonesian reverse DNS (e.g., ID.CO.BANKABC.WWW or COM.MERCHANT.WWW)
  const parts = upper.split(".").filter(Boolean);
  const cleaned = parts.filter((p) => !["ID", "CO", "COM", "NET", "ORG", "WWW", "QRIS", "PAY"].includes(p));
  if (cleaned.length > 0) {
    const label = cleaned.join(" ");
    if (upper.includes("BANK")) return { name: `${label} (Terdeteksi dari GUID)`, type: "Bank" };
    return { name: `${label} (${upper})`, type: "Fintech / PJSP" };
  }
  return { name: upper || "Tidak Diketahui", type: "Unknown" };
}

function resolveIinPrefix(mpan?: string): string | undefined {
  if (!mpan) return undefined;
  const digits = mpan.replace(/\D/g, "");
  if (digits.length < 8) return undefined;
  const prefix8 = digits.slice(0, 8);
  if (IIN_PREFIX_MAP[prefix8]) return `${IIN_PREFIX_MAP[prefix8]} (IIN ${prefix8})`;
  if (digits.startsWith("93600")) return `Bank / PJSP Indonesia (IIN ${prefix8})`;
  return `Prefix ${prefix8}`;
}

export function computeCrc16Ccitt(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

function parseTlvFlat(raw: string, labelMap: Record<string, string>): QrisTlvNode[] {
  const nodes: QrisTlvNode[] = [];
  let idx = 0;
  while (idx + 4 <= raw.length) {
    const tag = raw.slice(idx, idx + 2);
    const lenStr = raw.slice(idx + 2, idx + 4);
    if (!/^\d{2}$/.test(tag) || !/^\d{2}$/.test(lenStr)) {
      break;
    }
    const length = parseInt(lenStr, 10);
    const valStart = idx + 4;
    const valEnd = valStart + length;
    if (valEnd > raw.length) {
      break;
    }
    const value = raw.slice(valStart, valEnd);
    const tagNum = parseInt(tag, 10);
    let label = labelMap[tag] || `Tag ${tag}`;
    if (!labelMap[tag] && tagNum >= 26 && tagNum <= 45) {
      label = `Merchant Account Info (Tag ${tag})`;
    }
    nodes.push({ tag, length, value, label });
    idx = valEnd;
  }
  return nodes;
}

export function parseQrisPayload(input: string): QrisParsedResult {
  const raw = input.trim();
  const warnings: string[] = [];

  if (!raw) {
    throw new Error("Payload QRIS kosong.");
  }

  const rootNodes = parseTlvFlat(raw, ROOT_TAG_LABELS);
  if (rootNodes.length === 0 || rootNodes[0].tag !== "00") {
    throw new Error(
      "String bukan format standar EMVCo / QRIS (tidak diawali tag 00 Payload Format Indicator)."
    );
  }

  // Parse nested sub-tags for 26-51, 62, 64
  for (const node of rootNodes) {
    const num = parseInt(node.tag, 10);
    if (num >= 26 && num <= 51) {
      node.children = parseTlvFlat(node.value, {
        "00": "Global Unique Identifier (GUID)",
        "01": "Merchant PAN (MPAN)",
        "02": num === 51 ? "NMID (National Merchant ID)" : "Merchant ID (MID)",
        "03": "Merchant Criteria (Skala Usaha)"
      });
    } else if (node.tag === "62") {
      node.children = parseTlvFlat(node.value, ADDITIONAL_DATA_LABELS);
    } else if (node.tag === "64") {
      node.children = parseTlvFlat(node.value, {
        "00": "Language Preference",
        "01": "Merchant Name (Alternate Language)",
        "02": "Merchant City (Alternate Language)"
      });
    }
  }

  const findRoot = (tag: string) => rootNodes.find((n) => n.tag === tag)?.value ?? null;

  const payloadFormat = findRoot("00");
  const initiationMethod = findRoot("01");
  const initiationLabel =
    initiationMethod === "11"
      ? "QRIS Statis (Nominal diisi pembayar)"
      : initiationMethod === "12"
      ? "QRIS Dinamis (Nominal terkunci sistem)"
      : initiationMethod
      ? `Kode ${initiationMethod}`
      : "Tidak Tercantum";

  const mcc = findRoot("52");
  const mccLabel = mcc ? MCC_MAP[mcc] || `MCC ${mcc} (Kategori Khusus)` : "Tidak Tercantum";

  const currencyCode = findRoot("53");
  const currencyLabel =
    currencyCode === "360"
      ? "IDR (Rupiah Indonesia)"
      : currencyCode === "840"
      ? "USD (Dolar AS)"
      : currencyCode === "702"
      ? "SGD (Dolar Singapura)"
      : currencyCode || "Tidak Tercantum";

  const amount = findRoot("54");
  const tipIndicator = findRoot("55");
  const tipFixed = findRoot("56");
  const tipPct = findRoot("57");
  let tipLabel: string | null = null;
  if (tipIndicator === "01") tipLabel = "Pembayar dapat mengisi tip";
  else if (tipIndicator === "02") tipLabel = `Biaya/Tip Tetap: ${tipFixed || "-"}`;
  else if (tipIndicator === "03") tipLabel = `Biaya/Tip Persentase: ${tipPct || "-"}%`;

  const countryCode = findRoot("58");
  const merchantName = findRoot("59");
  const merchantCity = findRoot("60");
  const postalCode = findRoot("61");

  // Extract Acquirers (26-45) and National QRIS Tag 51
  const acquirers: QrisAcquirerInfo[] = [];
  let nmid: string | null = null;
  let nationalCriteria: string | null = null;

  for (const node of rootNodes) {
    const num = parseInt(node.tag, 10);
    if (num >= 26 && num <= 51 && node.children && node.children.length > 0) {
      const sub = (t: string) => node.children?.find((c) => c.tag === t)?.value;
      const guid = sub("00") || "";
      const mpan = sub("01");
      const mid = sub("02");
      const criteria = sub("03");
      const inst = resolveAcquirerDomain(guid);

      if (node.tag === "51") {
        if (mid) nmid = mid;
        if (criteria) nationalCriteria = criteria;
      }

      acquirers.push({
        tag: node.tag,
        guid,
        institutionName: inst.name,
        institutionType: inst.type,
        mpan,
        iinBankName: resolveIinPrefix(mpan),
        merchantId: mid,
        criteria,
        criteriaLabel: criteria ? CRITERIA_MAP[criteria] || criteria : undefined
      });
    }
  }

  // Additional Data (Tag 62)
  const tag62 = rootNodes.find((n) => n.tag === "62");
  const sub62 = (t: string) => tag62?.children?.find((c) => c.tag === t)?.value;
  const additionalData = {
    billNumber: sub62("01"),
    mobileNumber: sub62("02"),
    storeLabel: sub62("03"),
    loyaltyNumber: sub62("04"),
    referenceLabel: sub62("05"),
    customerLabel: sub62("06"),
    terminalLabel: sub62("07"),
    purpose: sub62("08"),
    requestedData: sub62("09")
  };

  // Language Template (Tag 64)
  const tag64 = rootNodes.find((n) => n.tag === "64");
  const sub64 = (t: string) => tag64?.children?.find((c) => c.tag === t)?.value;
  const languageTemplate = tag64
    ? {
        preference: sub64("00"),
        merchantNameAlt: sub64("01"),
        merchantCityAlt: sub64("02")
      }
    : undefined;

  // CRC Checksum Validation (Tag 63)
  const crcProvided = findRoot("63");
  let crcComputed: string | null = null;
  let crcValid = false;
  const crcIdx = raw.lastIndexOf("6304");
  if (crcIdx !== -1 && crcProvided && crcProvided.length === 4) {
    const payloadForCrc = raw.slice(0, crcIdx + 4);
    crcComputed = computeCrc16Ccitt(payloadForCrc);
    crcValid = crcComputed === crcProvided.toUpperCase();
    if (!crcValid) {
      warnings.push(
        `Checksum CRC-16 tidak cocok (tercantum ${crcProvided}, seharusnya ${crcComputed}). Kode QRIS kemungkinan telah dimodifikasi atau rusak.`
      );
    }
  } else {
    warnings.push("Tag 63 (CRC-16) tidak ditemukan atau tidak lengkap.");
  }

  const isQrisIndonesia =
    countryCode === "ID" ||
    acquirers.some((a) => a.guid.toUpperCase().includes("QRIS") || a.guid.toUpperCase().startsWith("ID."));

  if (!isQrisIndonesia) {
    warnings.push("Payload berformat EMVCo QR, namun tidak terdeteksi sebagai QRIS Indonesia (Country Code / GUID non-ID).");
  }

  return {
    rawPayload: raw,
    isValidEmvco: payloadFormat === "01",
    isQrisIndonesia,
    crcValid,
    crcProvided,
    crcComputed,
    payloadFormat,
    initiationMethod,
    initiationLabel,
    merchantName,
    merchantCity,
    postalCode,
    countryCode,
    mcc,
    mccLabel,
    currencyCode,
    currencyLabel,
    amount,
    tipIndicator,
    tipLabel,
    nmid,
    nationalCriteria,
    nationalCriteriaLabel: nationalCriteria ? CRITERIA_MAP[nationalCriteria] || nationalCriteria : null,
    acquirers,
    additionalData,
    languageTemplate,
    tlvTree: rootNodes,
    warnings
  };
}
