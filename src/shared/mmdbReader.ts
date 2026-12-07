export interface MmdbMetadata {
  nodeCount: number;
  recordSize: number;
  ipVersion: number;
  databaseType: string;
  languages: string[];
  binaryFormatMajorVersion: number;
  binaryFormatMinorVersion: number;
  buildEpoch: number;
}

const METADATA_START_MARKER = [
  0xab, 0xcd, 0xef, 0x4d, 0x61, 0x78, 0x4d, 0x69, 0x6e, 0x64, 0x2e, 0x63, 0x6f, 0x6d
]; // \xab\xcd\xefMaxMind.com

const DATA_SECTION_SEPARATOR_SIZE = 16;
const textDecoder = new TextDecoder("utf-8");

export function parseIpv4Bytes(ip: string): Uint8Array | null {
  const parts = ip.trim().split(".");
  if (parts.length !== 4) return null;
  const out = new Uint8Array(4);
  for (let i = 0; i < 4; i++) {
    if (!/^\d{1,3}$/.test(parts[i])) return null;
    const n = Number(parts[i]);
    if (n < 0 || n > 255) return null;
    out[i] = n;
  }
  return out;
}

export function parseIpv6Bytes(ip: string): Uint8Array | null {
  const clean = ip.trim().split("%")[0];
  if (!clean.includes(":")) return null;
  const halves = clean.split("::");
  if (halves.length > 2) return null;

  const parseSegmentList = (seg: string): number[] | null => {
    if (!seg) return [];
    const items = seg.split(":");
    const words: number[] = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.includes(".")) {
        if (i !== items.length - 1) return null;
        const v4 = parseIpv4Bytes(item);
        if (!v4) return null;
        words.push((v4[0] << 8) | v4[1], (v4[2] << 8) | v4[3]);
      } else {
        if (!/^[0-9a-fA-F]{1,4}$/.test(item)) return null;
        words.push(parseInt(item, 16));
      }
    }
    return words;
  };

  const left = parseSegmentList(halves[0]);
  if (!left) return null;

  let fullWords: number[];
  if (halves.length === 2) {
    const right = parseSegmentList(halves[1]);
    if (!right) return null;
    const missing = 8 - (left.length + right.length);
    if (missing < 0) return null;
    fullWords = [...left, ...new Array(missing).fill(0), ...right];
  } else {
    if (left.length !== 8) return null;
    fullWords = left;
  }

  const out = new Uint8Array(16);
  for (let i = 0; i < 8; i++) {
    out[i * 2] = (fullWords[i] >> 8) & 0xff;
    out[i * 2 + 1] = fullWords[i] & 0xff;
  }
  return out;
}

export function ipToBytes(ip: string): { version: 4 | 6; bytes: Uint8Array } | null {
  const v4 = parseIpv4Bytes(ip);
  if (v4) return { version: 4, bytes: v4 };
  const v6 = parseIpv6Bytes(ip);
  if (v6) return { version: 6, bytes: v6 };
  return null;
}

export class MmdbReader {
  private readonly bytes: Uint8Array;
  private readonly view: DataView;
  public readonly metadata: MmdbMetadata;
  private readonly searchTreeSize: number;
  private readonly dataSectionStart: number;
  private readonly nodeByteSize: number;
  private ipv4StartNode: number | null = null;

  constructor(buffer: Uint8Array) {
    this.bytes = buffer;
    this.view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);

    const metaOffset = this.findMetadataStart();
    if (metaOffset < 0) {
      throw new Error("Invalid MMDB buffer: metadata marker not found");
    }

    const { value: metaRaw } = this.decodeValue(metaOffset, 0);
    if (!metaRaw || typeof metaRaw !== "object") {
      throw new Error("Invalid MMDB metadata object");
    }

    const metaObj = metaRaw as Record<string, any>;
    this.metadata = {
      nodeCount: Number(metaObj.node_count || 0),
      recordSize: Number(metaObj.record_size || 24),
      ipVersion: Number(metaObj.ip_version || 4),
      databaseType: String(metaObj.database_type || ""),
      languages: Array.isArray(metaObj.languages) ? metaObj.languages.map(String) : [],
      binaryFormatMajorVersion: Number(metaObj.binary_format_major_version || 2),
      binaryFormatMinorVersion: Number(metaObj.binary_format_minor_version || 0),
      buildEpoch: Number(metaObj.build_epoch || 0)
    };

    this.nodeByteSize = (this.metadata.recordSize * 2) / 8;
    this.searchTreeSize = this.nodeByteSize * this.metadata.nodeCount;
    this.dataSectionStart = this.searchTreeSize + DATA_SECTION_SEPARATOR_SIZE;
  }

  private findMetadataStart(): number {
    const markerLen = METADATA_START_MARKER.length;
    const minStart = Math.max(0, this.bytes.length - 131072);
    for (let i = this.bytes.length - markerLen; i >= minStart; i--) {
      let match = true;
      for (let j = 0; j < markerLen; j++) {
        if (this.bytes[i + j] !== METADATA_START_MARKER[j]) {
          match = false;
          break;
        }
      }
      if (match) return i + markerLen;
    }
    return -1;
  }

  private readNodeRecord(nodeIndex: number, bit: number): number {
    const offset = nodeIndex * this.nodeByteSize;
    const recSize = this.metadata.recordSize;
    if (recSize === 24) {
      const base = offset + (bit === 0 ? 0 : 3);
      return (this.bytes[base] << 16) | (this.bytes[base + 1] << 8) | this.bytes[base + 2];
    }
    if (recSize === 28) {
      const mid = this.bytes[offset + 3];
      if (bit === 0) {
        return ((mid & 0xf0) << 20) | (this.bytes[offset] << 16) | (this.bytes[offset + 1] << 8) | this.bytes[offset + 2];
      }
      return ((mid & 0x0f) << 24) | (this.bytes[offset + 4] << 16) | (this.bytes[offset + 5] << 8) | this.bytes[offset + 6];
    }
    if (recSize === 32) {
      const base = offset + (bit === 0 ? 0 : 4);
      return this.view.getUint32(base, false);
    }
    throw new Error(`Unsupported MMDB recordSize: ${recSize}`);
  }

  private getIpv4StartNode(): number {
    if (this.ipv4StartNode !== null) return this.ipv4StartNode;
    if (this.metadata.ipVersion === 4) {
      this.ipv4StartNode = 0;
      return 0;
    }
    let node = 0;
    for (let i = 0; i < 96 && node < this.metadata.nodeCount; i++) {
      node = this.readNodeRecord(node, 0);
    }
    this.ipv4StartNode = node;
    return node;
  }

  public get<T = Record<string, any>>(ip: string): T | null {
    const parsed = ipToBytes(ip);
    if (!parsed) return null;

    if (parsed.version === 6 && this.metadata.ipVersion === 4) {
      return null;
    }

    let node = parsed.version === 4 ? this.getIpv4StartNode() : 0;
    const bitCount = parsed.bytes.length * 8;

    for (let i = 0; i < bitCount && node < this.metadata.nodeCount; i++) {
      const byteVal = parsed.bytes[i >> 3];
      const bit = (byteVal >> (7 - (i & 7))) & 1;
      node = this.readNodeRecord(node, bit);
    }

    if (node === this.metadata.nodeCount || node < this.metadata.nodeCount) {
      return null;
    }

    const dataOffset = node - this.metadata.nodeCount - DATA_SECTION_SEPARATOR_SIZE;
    if (dataOffset < 0 || this.dataSectionStart + dataOffset >= this.bytes.length) {
      return null;
    }

    const { value } = this.decodeValue(this.dataSectionStart + dataOffset, this.dataSectionStart);
    return (value as T) ?? null;
  }

  private readUint(offset: number, length: number): number {
    let val = 0;
    for (let i = 0; i < length; i++) {
      val = val * 256 + this.bytes[offset + i];
    }
    return val;
  }

  private readInt32(offset: number, length: number): number {
    if (length === 0) return 0;
    let val = 0;
    for (let i = 0; i < length; i++) {
      val = (val << 8) | this.bytes[offset + i];
    }
    return val | 0;
  }

  private decodeValue(offset: number, dataBaseOffset: number): { value: any; nextOffset: number } {
    let pos = offset;
    const ctrl = this.bytes[pos++];
    let type = ctrl >> 5;
    if (type === 0) {
      type = this.bytes[pos++] + 7;
    }

    if (type === 1) {
      const pointerSize = ((ctrl >> 3) & 0x3) + 1;
      const topBits = ctrl & 0x7;
      let pointer = 0;
      if (pointerSize === 1) {
        pointer = (topBits << 8) | this.bytes[pos++];
      } else if (pointerSize === 2) {
        pointer = ((topBits << 16) | (this.bytes[pos++] << 8) | this.bytes[pos++]) + 2048;
      } else if (pointerSize === 3) {
        pointer =
          ((topBits << 24) | (this.bytes[pos++] << 16) | (this.bytes[pos++] << 8) | this.bytes[pos++]) + 526336;
      } else {
        pointer = this.view.getUint32(pos, false);
        pos += 4;
      }
      const { value } = this.decodeValue(dataBaseOffset + pointer, dataBaseOffset);
      return { value, nextOffset: pos };
    }

    let size = ctrl & 0x1f;
    if (size === 29) {
      size = 29 + this.bytes[pos++];
    } else if (size === 30) {
      size = 285 + ((this.bytes[pos++] << 8) | this.bytes[pos++]);
    } else if (size === 31) {
      size = 65821 + ((this.bytes[pos++] << 16) | (this.bytes[pos++] << 8) | this.bytes[pos++]);
    }

    switch (type) {
      case 2: {
        const slice = this.bytes.subarray(pos, pos + size);
        return { value: textDecoder.decode(slice), nextOffset: pos + size };
      }
      case 3: {
        const val = this.view.getFloat64(pos, false);
        return { value: val, nextOffset: pos + 8 };
      }
      case 4: {
        const slice = this.bytes.subarray(pos, pos + size);
        return { value: slice, nextOffset: pos + size };
      }
      case 5:
      case 6: {
        return { value: this.readUint(pos, size), nextOffset: pos + size };
      }
      case 7: {
        const obj: Record<string, any> = {};
        for (let i = 0; i < size; i++) {
          const keyRes = this.decodeValue(pos, dataBaseOffset);
          pos = keyRes.nextOffset;
          const valRes = this.decodeValue(pos, dataBaseOffset);
          pos = valRes.nextOffset;
          obj[String(keyRes.value)] = valRes.value;
        }
        return { value: obj, nextOffset: pos };
      }
      case 8: {
        return { value: this.readInt32(pos, size), nextOffset: pos + size };
      }
      case 9:
      case 10: {
        let big = 0n;
        for (let i = 0; i < size; i++) {
          big = (big << 8n) | BigInt(this.bytes[pos + i]);
        }
        return { value: big <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(big) : big.toString(), nextOffset: pos + size };
      }
      case 11: {
        const arr: any[] = [];
        for (let i = 0; i < size; i++) {
          const item = this.decodeValue(pos, dataBaseOffset);
          pos = item.nextOffset;
          arr.push(item.value);
        }
        return { value: arr, nextOffset: pos };
      }
      case 14: {
        return { value: size !== 0, nextOffset: pos };
      }
      case 15: {
        const val = this.view.getFloat32(pos, false);
        return { value: val, nextOffset: pos + 4 };
      }
      default:
        return { value: null, nextOffset: pos + size };
    }
  }
}
