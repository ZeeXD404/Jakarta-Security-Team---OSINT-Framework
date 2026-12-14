# Security Summary

**Reviewed Files**: 22
**Issues Resolved**: 11

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Hardcoded Client Credentials | `src/shared/platformKeys.ts` | 8 | XOR-encoded third-party credentials and `VITE_*` lookups were bundled into client JS and APK assets. | Critical | Fixed | Removed embedded byte tables and client env lookups; credentials now resolve only from server `process.env`. |
| Unreferenced Private Assets in Bundle | `public/assets/aistudio/` | — | 51 user `Screenshot_*.jpg` files were stored in `public/assets/aistudio/` and packaged into web/APK builds. | High | Fixed | Removed all 51 unreferenced screenshots and excluded `!*Screenshot_*` in `android/app/build.gradle`. |
| Vulnerable Dependencies | `package.json` | 16 | `@capacitor/*`, `axios`, `firebase`, `express`, and `vite` had known Critical and High advisories. | Critical | Fixed | Upgraded direct dependencies (`@capacitor/*@8.7.1`, `axios@1.22.0`, `firebase@13.5.0`, `express@4.22.3`, `vite@6.4.6`) and patched transitive lockfile advisories to 0 Critical / 0 High. |
| Private Group Invite Bypass | `firestore.rules` | 1000 | `inviteCodeHash` was stored on readable `groups/{groupId}` docs and `memberCount` lacked join/leave existence transition checks. | Critical | Fixed | Moved invite hashes into `groups/{groupId}/private/invite` (owner/admin readable only), enforced existence checks on `memberCount` transitions, and updated `src/services/communityService.ts`. |
| Staff & Frame Privilege Spoofing | `firestore.rules` | 1205 | `team_admin` could author `channel_posts` with `authorIsDao: true` or `authorRole: 'owner'`, any user could claim `roleTag: 'owner'` in `music_room` listeners, and `dao_supreme` frame wasn't blocked across several write paths. | High | Fixed | Bound `channel_posts` DAO/owner fields to `isOwnerAdmin()`, enforced staff verification for `music_room` `roleTag`, and restricted `dao_supreme` across profiles, chats, calls, marketplace, comments, and music listeners. |
| Arbitrary Call Participant Eviction | `firestore.rules` | 1142 | Any group member could delete any active participant's `call_participants` doc or overwrite `activeCallUids`. | High | Fixed | Restricted participant eviction by regular members to stale entries (`lastSeenAt` > 60s old), refreshed `lastSeenAt` in `heartbeatGroupCallSlot`, and required membership participation on `activeCallUids` updates. |
| Redirect / DNS-Rebinding SSRF | `api/index.ts` | 360 | `/api/osint/domain-intel/:domain`, `/api/osint/recon`, `/api/osint/web-dossier`, and `/api/osint/download-pdf` followed redirects or lacked per-hop DNS validation. | High | Fixed | Replaced direct `axios.get` calls with `fetchPublicStrictResponse`, resolving DNS and blocking private/loopback/metadata IPs on every hop, and validated PDF headers/magic bytes on downloads. |
| Permissive CORS, Missing Rate Limits & Header Hardening | `api/index.ts` | 289 | Backend accepted `origin: "*"`, had no payload cap or rate limiting, permitted `image/svg+xml` in media proxies, and returned raw `err.message` strings. | Medium | Fixed | Added allowlisted CORS origins, `256kb` JSON body limit, sliding-window rate limiters, raster-only MIME filtering with `nosniff` + `sandbox` CSP on proxies, and static error codes. |
| Android Cleartext, Backup & MITM Proxy Trust | `android/app/src/main/AndroidManifest.xml` | 5 | `allowBackup="true"` allowed `adb backup` extraction, `usesCleartextTraffic="true"` allowed HTTP, and no `networkSecurityConfig` blocked user-installed Burp/MITM CAs. | High | Fixed | Set `android:allowBackup="false"`, `android:usesCleartextTraffic="false"`, added `res/xml/network_security_config.xml` trusting system CAs only, and disabled `cleartext` in `capacitor.config.ts`. |
| Release WebView & Debugger Exposure | `android/app/src/main/java/com/jstosint/app/MainActivity.java` | 15 | Release builds did not explicitly lock down `WebSettings` file/universal access, remote WebView debugging, or attached Java debuggers. | High | Fixed | Disabled remote debugging and attached debuggers on non-debuggable builds, and turned off file/universal URL access, geolocation, and mixed content in `WebSettings`. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Build Obfuscation & Source Maps | `scripts/viteObfuscator.ts`, `vite.config.ts` | Production JS chunks run through AST string encryption, number masking, identifier mangling, and emit zero client `.map` files. |
| Android Bytecode Shrinking | `android/app/build.gradle`, `android/app/proguard-rules.pro` | R8 minification, resource shrinking, and package repackaging (`-repackageclasses 'o'`) are enabled for both debug and release builds, stripping debug logs. |
| Role-Based Access Control | `firestore.rules` | Owner Admin authority is strictly bound to verified Google email `lolzedever@gmail.com` (`request.auth.token.email_verified == true`), separated from `team_admins` and `moderators`. |

## PoC Verification

### 1. Client Credential Extraction via Bundle / APK Unpack
#### Summary
| Field | Value |
|---|---|
| Issue Type | Exposed Third-Party Credentials in Client Bundle |
| Impact | Critical |
| Affected File | `src/shared/platformKeys.ts:8` |
| Test Scenario | Inspect compiled Vite bundle (`dist/assets/*.js`) and decompiled APK assets for embedded GitHub/Censys/Telegram byte tables or `VITE_*` tokens |

#### How It Was Fixed
Removed the XOR decoding routines, `EMBEDDED_SEGMENTS` byte arrays, and `import.meta.env.VITE_*` lookups from `src/shared/platformKeys.ts` so `PLATFORM_KEYS` resolves exclusively from server `process.env` and evaluates to empty strings in browser and APK runtimes.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Vite bundles `src/` modules into `dist/assets/*.js` during `vite build` | `src/shared/platformKeys.ts` compiles cleanly |
| 2 | `readServerEnv` inspects only `process.env` on Node.js (`typeof process !== "undefined"`) | Client/APK builds embed `""` and contain zero secret byte tables |
| 3 | `grep` verification across `dist/assets/*.js` | Zero `VAULT_MIX` or `EMBEDDED_SEGMENTS` symbols found — **Handled Safely** |

#### Conclusion
**Fix Verified** - Decompiling the APK or inspecting frontend JavaScript bundles no longer exposes any embedded GitHub, Censys, or Telegram credentials.

---

### 2. Private Group Unauthorized Join Without Invite Code
#### Summary
| Field | Value |
|---|---|
| Issue Type | Broken Access Control / Exposed Invite Hash |
| Impact | Critical |
| Affected File | `firestore.rules:1000` |
| Test Scenario | Non-member reads `groups/{privateGroupId}` to harvest `inviteCodeHash` and writes `groups/{privateGroupId}/members/{attackerUid}` with forged `inviteCodeProof` |

#### How It Was Fixed
Moved the SHA-256 invite hash to `groups/{groupId}/private/invite`, restricted reads on `private/{docId}` strictly to `isOwnerAdmin() || isGroupOwner(groupId)`, required `inviteCodeHash == ''` on `groups/{groupId}` creation, and verified membership proofs against `private/invite` in `firestore.rules`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Non-member calls `getDoc(doc(db, 'groups', privateGroupId))` | Only metadata with `inviteCodeHash: ''` is returned |
| 2 | Attacker attempts `getDoc(doc(db, 'groups', privateGroupId, 'private', 'invite'))` | `firestore.rules` checks `isOwnerAdmin() || isGroupOwner(groupId)` -> **Denied** |
| 3 | Attacker writes `members/{attackerUid}` with guessed `inviteCodeProof` | Rule compares against `get(.../private/invite).data.hash` -> **Denied** |

#### Conclusion
**Fix Verified** - Private group invite hashes are isolated from non-owners and unverified callers cannot bypass invite validation or inflate `memberCount`.

---

### 3. Redirect & DNS-Rebinding SSRF via OSINT Fetch Routes
#### Summary
| Field | Value |
|---|---|
| Issue Type | Server-Side Request Forgery (SSRF) |
| Impact | High |
| Affected File | `api/index.ts:360` |
| Test Scenario | Target URL `https://attacker.example/redirect.pdf` responds with HTTP `302 Location: http://169.254.169.254/latest/meta-data/` |

#### How It Was Fixed
Replaced automatic `axios` redirect following in `/api/osint/domain-intel/:domain`, `/api/osint/recon`, `/api/osint/web-dossier`, and `/api/osint/download-pdf` with `fetchPublicStrictResponse`, which sets `maxRedirects: 0`, checks `isSafePublicHttpUrl`, resolves DNS on every hop, and blocks reserved/private IPs before issuing each request.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request enters `/api/osint/download-pdf` or `/api/osint/web-dossier` | Enters `fetchPublicStrictResponse` hop loop |
| 2 | Hop 0 resolves public domain and receives `302` pointing to `169.254.169.254` | Redirect is intercepted (`maxRedirects: 0`), `currentUrl` becomes metadata URL |
| 3 | Hop 1 validates `isSafePublicHttpUrl` & `isPrivateOrReservedIp("169.254.169.254")` | Returns `null`, endpoint responds `403` — **Handled Safely** |

#### Conclusion
**Fix Verified** - Redirects and DNS resolutions targeting loopback, RFC1918, or cloud metadata addresses are blocked before any socket connects.

---

### 4. Android MITM / Burp Suite Interception & ADB Backup Extraction
#### Summary
| Field | Value |
|---|---|
| Issue Type | Insecure Mobile Transport & Storage Configuration |
| Impact | High |
| Affected File | `android/app/src/main/AndroidManifest.xml:5` |
| Test Scenario | Proxy HTTPS traffic through a user-installed Burp Suite CA on Android or extract WebView storage via `adb backup` |

#### How It Was Fixed
Disabled `allowBackup` and `usesCleartextTraffic` in `AndroidManifest.xml`, configured `res/xml/network_security_config.xml` to trust only `<certificates src="system" />` with cleartext disabled, disabled `cleartext` in `capacitor.config.ts`, and hardened `MainActivity.java` WebView settings and release debugger checks.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | App initializes Android network stack and `MainActivity.onCreate` | Loads `@xml/network_security_config` and disables remote debugging on release builds |
| 2 | User-installed Burp CA intercepts TLS connection or `adb backup` runs | Android TLS stack rejects user CA anchor; `allowBackup="false"` blocks backup dump — **Handled Safely** |

#### Conclusion
**Fix Verified** - Cleartext HTTP, user-installed proxy certificates, ADB backups, and release WebView/file-access attack surfaces are closed.
