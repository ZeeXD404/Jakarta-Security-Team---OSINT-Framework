import * as acorn from "acorn";
import crypto from "crypto";
import { transform as esbuildTransform } from "esbuild";
import type { Plugin } from "vite";

interface TextSpan {
  start: number;
  end: number;
  replacement: string;
}

function randomHexIdent(): string {
  return "_0x" + crypto.randomBytes(3).toString("hex");
}

function rc4Encrypt(keyBytes: Uint8Array, data: Uint8Array): Uint8Array {
  const s = new Uint8Array(256);
  for (let i = 0; i < 256; i++) s[i] = i;
  let j = 0;
  for (let i = 0; i < 256; i++) {
    j = (j + s[i] + keyBytes[i % keyBytes.length]) & 255;
    const tmp = s[i];
    s[i] = s[j];
    s[j] = tmp;
  }
  const out = new Uint8Array(data.length);
  let i = 0;
  j = 0;
  for (let k = 0; k < data.length; k++) {
    i = (i + 1) & 255;
    j = (j + s[i]) & 255;
    const tmp = s[i];
    s[i] = s[j];
    s[j] = tmp;
    out[k] = data[k] ^ s[(s[i] + s[j]) & 255];
  }
  return out;
}

function walkAst(
  node: any,
  parent: any,
  parentKey: string | null,
  visitor: (n: any, p: any, pk: string | null) => void
): void {
  if (!node || typeof node !== "object") return;
  if (typeof node.type === "string") {
    visitor(node, parent, parentKey);
  }
  for (const key of Object.keys(node)) {
    if (key === "start" || key === "end" || key === "loc" || key === "range") continue;
    const val = node[key];
    if (Array.isArray(val)) {
      for (let idx = 0; idx < val.length; idx++) {
        const item = val[idx];
        if (item && typeof item.type === "string") {
          walkAst(item, node, key, visitor);
        }
      }
    } else if (val && typeof val.type === "string") {
      walkAst(val, node, key, visitor);
    }
  }
}

function shouldSkipLiteral(node: any, parent: any, parentKey: string | null): boolean {
  if (!parent) return true;
  if (
    (parent.type === "ImportDeclaration" ||
      parent.type === "ExportNamedDeclaration" ||
      parent.type === "ExportAllDeclaration" ||
      parent.type === "ImportExpression") &&
    parentKey === "source"
  ) {
    return true;
  }
  if (
    parent.type === "ImportAttribute" ||
    parent.type === "ExportSpecifier" ||
    parent.type === "ImportSpecifier"
  ) {
    return true;
  }
  if (
    (parent.type === "Property" ||
      parent.type === "MethodDefinition" ||
      parent.type === "PropertyDefinition" ||
      parent.type === "AccessorProperty") &&
    parentKey === "key" &&
    !parent.computed
  ) {
    return true;
  }
  if (parent.type === "ExpressionStatement") return true;
  if (typeof node.value !== "string") return true;
  if (node.value.length < 4) return true;
  return false;
}

function findPreambleInsertionPoint(ast: any): number {
  let insertAt = 0;
  if (Array.isArray(ast.body)) {
    for (const stmt of ast.body) {
      if (
        stmt.type === "ImportDeclaration" ||
        (stmt.type === "ExpressionStatement" && typeof stmt.directive === "string")
      ) {
        if (typeof stmt.end === "number" && stmt.end > insertAt) {
          insertAt = stmt.end;
        }
      } else {
        break;
      }
    }
  }
  return insertAt;
}

function applySpans(code: string, spans: TextSpan[]): string {
  spans.sort((a, b) => a.start - b.start);
  const parts: string[] = [];
  let cursor = 0;
  for (const sp of spans) {
    if (sp.start < cursor) {
      throw new Error(`Overlapping AST span detected at ${sp.start} < ${cursor}`);
    }
    parts.push(code.slice(cursor, sp.start));
    parts.push(sp.replacement);
    cursor = sp.end;
  }
  parts.push(code.slice(cursor));
  return parts.join("");
}

async function obfuscateChunk(code: string): Promise<string> {
  const ast = acorn.parse(code, { ecmaVersion: "latest", sourceType: "module" }) as any;
  const insertAt = findPreambleInsertionPoint(ast);

  const uniqueStrings: string[] = [];
  const stringToRawIdx = new Map<string, number>();

  const registerString = (val: string): number => {
    const existing = stringToRawIdx.get(val);
    if (existing !== undefined) return existing;
    const idx = uniqueStrings.length;
    uniqueStrings.push(val);
    stringToRawIdx.set(val, idx);
    return idx;
  };

  // Pre-generate unique symbol names for this chunk
  const usedNames = new Set<string>();
  const allocName = (): string => {
    let candidate = randomHexIdent();
    while (usedNames.has(candidate) || code.includes(candidate)) {
      candidate = randomHexIdent();
    }
    usedNames.add(candidate);
    return candidate;
  };

  const fnDecode = allocName();
  const varArr = allocName();
  const varCache = allocName();
  const varKey = allocName();
  const varTd = allocName();
  const offset = 137 + crypto.randomInt(700);

  // Collect AST nodes first, then build spans after shuffling the string table
  interface PendingLiteral {
    type: "literal";
    start: number;
    end: number;
    rawIdx: number;
  }
  interface PendingTemplateNoExpr {
    type: "tpl0";
    start: number;
    end: number;
    rawIdx: number;
  }
  interface PendingTemplateSpan {
    type: "tplSpan";
    start: number;
    end: number;
    kind: "start" | "mid" | "end";
    rawIdx: number | null;
    shortLiteral: string | null;
  }
  type PendingOp = PendingLiteral | PendingTemplateNoExpr | PendingTemplateSpan;
  const pending: PendingOp[] = [];

  walkAst(ast, null, null, (node, parent, parentKey) => {
    if (node.type === "Literal") {
      if (shouldSkipLiteral(node, parent, parentKey)) return;
      const rawIdx = registerString(node.value);
      pending.push({ type: "literal", start: node.start, end: node.end, rawIdx });
      return;
    }

    if (node.type === "TemplateLiteral") {
      if (parent && parent.type === "TaggedTemplateExpression" && parentKey === "quasi") return;
      const quasis = node.quasis || [];
      const exprs = node.expressions || [];
      if (quasis.some((q: any) => q?.value?.cooked == null)) return;

      if (exprs.length === 0) {
        const text: string = quasis[0]?.value?.cooked ?? "";
        if (text.length < 4) return;
        const rawIdx = registerString(text);
        pending.push({ type: "tpl0", start: node.start, end: node.end, rawIdx });
        return;
      }

      const hasSubstantialQuasi = quasis.some((q: any) => (q?.value?.cooked?.length ?? 0) >= 3);
      if (!hasSubstantialQuasi) return;

      const encodeQuasi = (text: string): { rawIdx: number | null; shortLiteral: string | null } => {
        if (!text) return { rawIdx: null, shortLiteral: null };
        if (text.length >= 2) {
          return { rawIdx: registerString(text), shortLiteral: null };
        }
        return { rawIdx: null, shortLiteral: JSON.stringify(text) };
      };

      const q0 = encodeQuasi(quasis[0].value.cooked);
      pending.push({
        type: "tplSpan",
        start: node.start,
        end: quasis[0].end + 2,
        kind: "start",
        rawIdx: q0.rawIdx,
        shortLiteral: q0.shortLiteral
      });

      for (let k = 1; k < exprs.length; k++) {
        const qk = encodeQuasi(quasis[k].value.cooked);
        pending.push({
          type: "tplSpan",
          start: quasis[k].start - 1,
          end: quasis[k].end + 2,
          kind: "mid",
          rawIdx: qk.rawIdx,
          shortLiteral: qk.shortLiteral
        });
      }

      const qLast = encodeQuasi(quasis[quasis.length - 1].value.cooked);
      pending.push({
        type: "tplSpan",
        start: quasis[quasis.length - 1].start - 1,
        end: node.end,
        kind: "end",
        rawIdx: qLast.rawIdx,
        shortLiteral: qLast.shortLiteral
      });
    }
  });

  if (uniqueStrings.length === 0) {
    const minOnly = await esbuildTransform(code, {
      loader: "js",
      minify: true,
      legalComments: "none",
      drop: ["debugger"],
      pure: ["console.log", "console.debug", "console.info"]
    });
    return minOnly.code || code;
  }

  // Shuffle raw indices into final table slots
  const perm = Array.from({ length: uniqueStrings.length }, (_, i) => i);
  for (let i = perm.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    const tmp = perm[i];
    perm[i] = perm[j];
    perm[j] = tmp;
  }
  const rawToFinal = new Array<number>(uniqueStrings.length);
  for (let finalIdx = 0; finalIdx < perm.length; finalIdx++) {
    rawToFinal[perm[finalIdx]] = finalIdx;
  }

  // Encrypt each string at its final slot using per-chunk RC4 key
  const keyBytes = crypto.randomBytes(16);
  const keySalt = 1 + crypto.randomInt(254);
  const maskedKey = Array.from(keyBytes, (b) => b ^ keySalt);

  const encryptedTable = perm.map((rawIdx) => {
    const utf8 = Buffer.from(uniqueStrings[rawIdx], "utf8");
    const cipher = rc4Encrypt(keyBytes, utf8);
    return Buffer.from(cipher).toString("base64");
  });

  // Apply array rotation: shift right by rot at build time, rotate left by rot at runtime
  const rot = encryptedTable.length > 1 ? 1 + crypto.randomInt(encryptedTable.length - 1) : 0;
  const rotatedTable =
    rot > 0
      ? [...encryptedTable.slice(encryptedTable.length - rot), ...encryptedTable.slice(0, encryptedTable.length - rot)]
      : encryptedTable;

  const callExpr = (rawIdx: number) => `${fnDecode}(${rawToFinal[rawIdx] + offset})`;

  const spans: TextSpan[] = pending.map((op) => {
    if (op.type === "literal" || op.type === "tpl0") {
      return { start: op.start, end: op.end, replacement: `(${callExpr(op.rawIdx)})` };
    }
    const piece =
      op.rawIdx !== null ? callExpr(op.rawIdx) : op.shortLiteral !== null ? op.shortLiteral : null;
    if (op.kind === "start") {
      return {
        start: op.start,
        end: op.end,
        replacement: `(${piece ?? '""'} + String((`
      };
    }
    if (op.kind === "mid") {
      return {
        start: op.start,
        end: op.end,
        replacement: piece ? `)) + ${piece} + String((` : `)) + String((`
      };
    }
    return {
      start: op.start,
      end: op.end,
      replacement: piece ? `)) + ${piece})` : `)))`
    };
  });

  const transformedBody = applySpans(code, spans);

  const rotateSnippet =
    rot > 0
      ? `(function(_a,_n){while(_n-->0){_a.push(_a.shift());}})(${varArr},${rot});`
      : "";

  const preamble =
    `\nvar ${varArr}=${JSON.stringify(rotatedTable)};` +
    `${rotateSnippet}` +
    `var ${varCache}=[];` +
    `var ${varKey}=${JSON.stringify(maskedKey)};` +
    `var ${varTd}=typeof TextDecoder!=="undefined"?new TextDecoder():null;` +
    `function ${fnDecode}(_idx){` +
    `var _i=_idx-${offset};` +
    `if(${varCache}[_i]!==undefined)return ${varCache}[_i];` +
    `var _bin=atob(${varArr}[_i]);` +
    `var _s=new Uint8Array(256);` +
    `for(var _a=0;_a<256;_a++)_s[_a]=_a;` +
    `var _b=0;` +
    `for(var _a=0;_a<256;_a++){_b=(_b+_s[_a]+(${varKey}[_a%${varKey}.length]^${keySalt}))&255;var _t=_s[_a];_s[_a]=_s[_b];_s[_b]=_t;}` +
    `var _out=new Uint8Array(_bin.length);` +
    `var _x=0,_y=0;` +
    `for(var _k=0;_k<_bin.length;_k++){_x=(_x+1)&255;_y=(_y+_s[_x])&255;var _t2=_s[_x];_s[_x]=_s[_y];_s[_y]=_t2;_out[_k]=_bin.charCodeAt(_k)^_s[(_s[_x]+_s[_y])&255];}` +
    `var _res=${varTd}?${varTd}.decode(_out):decodeURIComponent(escape(String.fromCharCode.apply(null,Array.from(_out))));` +
    `${varCache}[_i]=_res;return _res;` +
    `}\n`;

  // Recompute insertion offset in transformedBody since imports weren't modified inside their spans
  const withPreamble =
    transformedBody.slice(0, insertAt) + preamble + transformedBody.slice(insertAt);

  const minOut = await esbuildTransform(withPreamble, {
    loader: "js",
    minify: true,
    legalComments: "none",
    drop: ["debugger"],
    pure: ["console.log", "console.debug", "console.info"]
  });

  const resultCode = minOut.code || withPreamble;
  acorn.parse(resultCode, { ecmaVersion: "latest", sourceType: "module" });
  return resultCode;
}

export function jstObfuscatorPlugin(): Plugin {
  let isBuild = false;
  return {
    name: "jst-ast-obfuscator",
    apply: "build",
    configResolved(config) {
      isBuild = config.command === "build";
    },
    async renderChunk(code, chunk) {
      if (!isBuild) return null;
      if (!chunk.fileName.endsWith(".js")) return null;
      if (chunk.fileName.includes("vendor-")) {
        const minVendor = await esbuildTransform(code, {
          loader: "js",
          minify: true,
          legalComments: "none",
          drop: ["debugger"]
        });
        return { code: minVendor.code || code, map: null };
      }
      const obfuscated = await obfuscateChunk(code);
      return { code: obfuscated, map: null };
    }
  };
}
