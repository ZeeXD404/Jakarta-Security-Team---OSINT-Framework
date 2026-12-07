/**
 * Standalone credentials configured for OSINT operations.
 * Reads from runtime environment variables (Vite client env or Node process.env)
 * without hardcoding secrets in source control.
 */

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
  if (typeof process !== 'undefined' && process.env && typeof process.env[nodeKey] === 'string') {
    return process.env[nodeKey]!.trim();
  }
  return '';
}

export const PLATFORM_KEYS = {
  GITHUB_PAT: readRuntimeEnv('VITE_GITHUB_TOKEN', 'GITHUB_TOKEN'),
  CENSYS_API_TOKEN: readRuntimeEnv('VITE_CENSYS_API_TOKEN', 'CENSYS_API_TOKEN'),
  TELEGRAM_APP_ID: readRuntimeEnv('VITE_TELEGRAM_API_ID', 'TELEGRAM_API_ID'),
  TELEGRAM_APP_HASH: readRuntimeEnv('VITE_TELEGRAM_API_HASH', 'TELEGRAM_API_HASH')
};
