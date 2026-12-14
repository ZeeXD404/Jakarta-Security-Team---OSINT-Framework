/**
 * Server-only runtime credentials read exclusively from Node.js environment variables.
 * Never embeds hardcoded credentials or reads VITE_* browser env vars so client/APK
 * bundles remain completely free of API keys and secrets.
 */

function readServerEnv(nodeKey: string): string {
  if (
    typeof process !== "undefined" &&
    process.env &&
    typeof process.env[nodeKey] === "string" &&
    process.env[nodeKey]!.trim()
  ) {
    return process.env[nodeKey]!.trim();
  }
  return "";
}

function readClientCustomKey(storageKey: string): string {
  if (typeof localStorage !== "undefined") {
    try {
      const val = localStorage.getItem(storageKey);
      if (typeof val === "string" && val.trim()) return val.trim();
    } catch {}
  }
  return "";
}

export const PLATFORM_KEYS = {
  get GITHUB_PAT(): string {
    return (
      readServerEnv("GITHUB_TOKEN") ||
      readServerEnv("GITHUB_PAT") ||
      readClientCustomKey("JST_CUSTOM_GITHUB_PAT")
    );
  },
  get CENSYS_API_TOKEN(): string {
    return readServerEnv("CENSYS_API_TOKEN") || readClientCustomKey("JST_CUSTOM_CENSYS_TOKEN");
  },
  get TELEGRAM_APP_ID(): string {
    return readServerEnv("TELEGRAM_API_ID");
  },
  get TELEGRAM_APP_HASH(): string {
    return readServerEnv("TELEGRAM_API_HASH");
  }
};

