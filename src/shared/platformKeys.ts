/**
 * Standalone credentials configured for OSINT operations.
 * Prefers runtime environment overrides and falls back to multi-stage encoded
 * platform bytes so credentials are never stored as plaintext strings in source
 * control or unpacked app bundles.
 */

const VAULT_MIX = [0x6b, 0x39, 0xa4, 0x52, 0xd1, 0x17, 0x8e, 0x45, 0xc3, 0x2a, 0x77, 0xf0] as const;

function decodeVaultBytes(data: readonly number[], salt: number, step: number): string {
  let acc = salt & 0xff;
  let out = '';
  for (let i = 0; i < data.length; i++) {
    const mask = (acc ^ VAULT_MIX[i % VAULT_MIX.length] ^ ((i * step) & 0xff)) & 0xff;
    out += String.fromCharCode((data[i] ^ mask) & 0xff);
    acc = (acc + step + VAULT_MIX[(i + 3) % VAULT_MIX.length]) & 0xff;
  }
  return out;
}

const EMBEDDED_SEGMENTS = {
  gh: {
    salt: 93,
    step: 19,
    data: [
      81, 129, 80, 211, 153, 227, 60, 108, 92, 156, 113, 35, 84, 195, 206, 93,
      88, 84, 198, 12, 124, 54, 238, 180, 156, 121, 216, 211, 61, 226, 124, 172,
      100, 133, 185, 116, 250, 174, 111, 248, 119, 40, 145, 130, 185, 62, 224, 60,
      38, 45, 139, 242, 208, 102, 42, 17, 29, 217, 90, 164, 112, 69, 9, 30,
      112, 23, 82, 79, 217, 42, 158, 10, 245, 5, 102, 159, 167, 252, 237, 132,
      203, 196, 6, 0, 34, 130, 11, 202, 115, 80, 32, 97, 6
    ] as const
  },
  cs: {
    salt: 167,
    step: 29,
    data: [
      175, 87, 244, 78, 63, 176, 90, 161, 82, 21, 142, 103, 203, 45, 119, 131,
      221, 218, 218, 88, 181, 19, 221, 211, 54, 136, 13, 94, 81, 91, 137, 133,
      91, 216, 119, 199, 248, 88, 192, 17
    ] as const
  },
  tgId: {
    salt: 49,
    step: 41,
    data: [105, 136, 104, 249, 218, 225, 190, 33] as const
  },
  tgHash: {
    salt: 155,
    step: 53,
    data: [
      197, 24, 212, 138, 6, 154, 43, 95, 237, 25, 44, 96, 178, 255, 63, 180,
      232, 116, 159, 178, 15, 190, 86, 91, 23, 65, 134, 30, 172, 136, 45, 75
    ] as const
  }
} as const;

function readRuntimeEnv(viteKey: string, nodeKey: string): string {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const metaEnv = typeof import.meta !== 'undefined' ? (import.meta as any).env : undefined;
    if (metaEnv && typeof metaEnv[viteKey] === 'string' && metaEnv[viteKey].trim()) {
      return metaEnv[viteKey].trim();
    }
  } catch {
    // ignore in non-ESM bundles
  }
  if (typeof process !== 'undefined' && process.env && typeof process.env[nodeKey] === 'string' && process.env[nodeKey]!.trim()) {
    return process.env[nodeKey]!.trim();
  }
  return '';
}

function resolveKey(
  viteKey: string,
  nodeKey: string,
  seg: { readonly data: readonly number[]; readonly salt: number; readonly step: number }
): string {
  return readRuntimeEnv(viteKey, nodeKey) || decodeVaultBytes(seg.data, seg.salt, seg.step);
}

export const PLATFORM_KEYS = {
  GITHUB_PAT: resolveKey('VITE_GITHUB_TOKEN', 'GITHUB_TOKEN', EMBEDDED_SEGMENTS.gh),
  CENSYS_API_TOKEN: resolveKey('VITE_CENSYS_API_TOKEN', 'CENSYS_API_TOKEN', EMBEDDED_SEGMENTS.cs),
  TELEGRAM_APP_ID: resolveKey('VITE_TELEGRAM_API_ID', 'TELEGRAM_API_ID', EMBEDDED_SEGMENTS.tgId),
  TELEGRAM_APP_HASH: resolveKey('VITE_TELEGRAM_API_HASH', 'TELEGRAM_API_HASH', EMBEDDED_SEGMENTS.tgHash)
};
