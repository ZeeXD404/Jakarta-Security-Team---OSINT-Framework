import * as acorn from "acorn";
import crypto from "crypto";
import { transform as esbuildTransform } from "esbuild";
import type { Plugin } from "vite";

interface TextSpan {
  start: number;
  end: number;
  replacement: string;
}

const CUSTOM_B64_POOL =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

const SAFE_HOT_SKIP_PROPS = new Set<string>([
  "__proto__",
  "constructor",
  "prototype",
  "toString",
  "valueOf",
  "hasOwnProperty",
  "isPrototypeOf",
  "length",
  "push",
  "pop",
  "shift",
  "unshift",
  "slice",
  "splice",
  "split",
  "join",
  "map",
  "filter",
  "reduce",
  "forEach",
  "find",
  "findIndex",
  "some",
  "every",
  "indexOf",
  "lastIndexOf",
  "includes",
  "replace",
  "replaceAll",
  "match",
  "trim",
  "startsWith",
  "endsWith",
  "toLowerCase",
  "toUpperCase",
  "charCodeAt",
  "charAt",
  "fromCharCode",
  "then",
  "catch",
  "finally",
  "resolve",
  "reject",
  "apply",
  "call",
  "bind",
  // Hot React/JSX/SVG layout properties (contain zero sensitive API/business secrets)
  "className",
  "children",
  "style",
  "onClick",
  "onChange",
  "onSubmit",
  "disabled",
  "title",
  "value",
  "label",
  "placeholder",
  "width",
  "height",
  "viewBox",
  "xmlns",
  "stroke",
  "strokeWidth",
  "strokeLinecap",
  "strokeLinejoin",
  "fill",
  "points",
  "opacity",
  "animate",
  "initial",
  "exit",
  "transition",
  "variants"
]);

const SENSITIVE_SHORT_PROPS = new Set<string>([
  "key",
  "url",
  "uri",
  "api",
  "auth",
  "host",
  "body",
  "code",
  "hash",
  "salt",
  "step",
  "sign",
  "data",
  "meta",
  "path",
  "port",
  "user",
  "pass",
  "uid",
  "gid",
  "role",
  "sha1",
  "gh",
  "cs",
  "tgId"
]);

function randomHexIdent(): string {
  return "_0x" + crypto.randomBytes(3).toString("hex");
}

function createShuffledAlphabet(): string {
  const chars = CUSTOM_B64_POOL.split("");
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join("");
}

function encodeCustomBase64(bytes: Uint8Array, alphabet: string): string {
  let out = "";
  const len = bytes.length;
  for (let i = 0; i < len; i += 3) {
    const b0 = bytes[i];
    const has1 = i + 1 < len;
    const has2 = i + 2 < len;
    const b1 = has1 ? bytes[i + 1] : 0;
    const b2 = has2 ? bytes[i + 2] : 0;

    out += alphabet[b0 >> 2];
    out += alphabet[((b0 & 3) << 4) | (b1 >> 4)];
    if (has1) {
      out += alphabet[((b1 & 15) << 2) | (b2 >> 6)];
    }
    if (has2) {
      out += alphabet[b2 & 63];
    }
  }
  return out;
}

function encryptSlotBytes(
  keyBytes: Uint8Array,
  data: Uint8Array,
  slotIdx: number,
  rollInit: number,
  rollSalt: number
): Uint8Array {
  const s = new Uint8Array(256);
  for (let i = 0; i < 256; i++) s[i] = i;
  let j = 0;
  for (let i = 0; i < 256; i++) {
    const kMix = keyBytes[i % keyBytes.length] ^ (((slotIdx + 1) * (i + 7)) & 255);
    j = (j + s[i] + kMix) & 255;
    const tmp = s[i];
    s[i] = s[j];
    s[j] = tmp;
  }

  const out = new Uint8Array(data.length);
  let i = 0;
  j = 0;
  let roll = (slotIdx * 37 + rollInit) & 255;
  for (let k = 0; k < data.length; k++) {
    i = (i + 1) & 255;
    j = (j + s[i]) & 255;
    const tmp = s[i];
    s[i] = s[j];
    s[j] = tmp;
    const ks = s[(s[i] + s[j]) & 255];
    const cipherByte = (data[k] ^ ks ^ roll) & 255;
    out[k] = cipherByte;
    roll = (roll + cipherByte + rollSalt) & 255;
  }
  return out;
}

function maskPositiveInt(value: number): string {
  const bound = value <= 0x7fff ? 0x7fff : 0x7fffffff;
  const m = crypto.randomInt(0x100, bound);
  const x = value ^ m;
  return `(${x}^${m})`;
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

function shouldSkipStringLiteral(node: any, parent: any, parentKey: string | null): boolean {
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
  if (node.value.length < 2) return true;
  return false;
}

function shouldSkipNumberLiteral(
  node: any,
  parent: any,
  parentKey: string | null,
  code: string
): boolean {
  if (!parent) return true;
  if (typeof node.value !== "number") return true;
  if (!Number.isInteger(node.value) || node.value < 10 || node.value > 0x7fffffff) {
    return true;
  }
  const inByteArray =
    parent.type === "ArrayExpression" &&
    Array.isArray(parent.elements) &&
    parent.elements.length >= 6 &&
    parent.elements.length <= 256;
  if (!inByteArray && node.value < 1000) {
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
  if (code[node.end] === ".") {
    return true;
  }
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

async function obfuscateChunk(rawCode: string): Promise<string> {
  // Pass 1: Fast native optimize & mangle module bindings before AST encryption
  const preMin = await esbuildTransform(rawCode, {
    loader: "js",
    format: "esm",
    minify: true,
    legalComments: "none",
    drop: ["debugger"],
    pure: ["console.debug", "console.info"]
  });

  const code = preMin.code || rawCode;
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
  const varAlpha = allocName();
  const varTd = allocName();
  const varS0 = allocName();
  const varS1 = allocName();
  const varS2 = allocName();

  type PendingOp =
    | { type: "literal"; start: number; end: number; rawIdx: number }
    | { type: "number"; start: number; end: number; num: number }
    | { type: "propKey"; start: number; end: number; rawIdx: number; shorthandVal: string | null }
    | { type: "member"; start: number; end: number; rawIdx: number; optional: boolean }
    | { type: "tpl0"; start: number; end: number; rawIdx: number }
    | {
        type: "tplSpan";
        start: number;
        end: number;
        kind: "start" | "mid" | "end";
        rawIdx: number | null;
        shortLiteral: string | null;
      };

  const pending: PendingOp[] = [];

  walkAst(ast, null, null, (node, parent, parentKey) => {
    if (node.type === "Literal") {
      if (typeof node.value === "string") {
        if (shouldSkipStringLiteral(node, parent, parentKey)) return;
        const rawIdx = registerString(node.value);
        pending.push({ type: "literal", start: node.start, end: node.end, rawIdx });
        return;
      }
      if (!shouldSkipNumberLiteral(node, parent, parentKey, code)) {
        pending.push({ type: "number", start: node.start, end: node.end, num: node.value });
      }
      return;
    }

    if (
      node.type === "Property" &&
      parent?.type === "ObjectExpression" &&
      !node.computed &&
      node.kind === "init" &&
      !node.method
    ) {
      let keyName: string | null = null;
      if (node.key?.type === "Identifier") {
        keyName = node.key.name;
      } else if (node.key?.type === "Literal" && typeof node.key.value === "string") {
        keyName = node.key.value;
      }
      if (
        keyName &&
        keyName.length >= 2 &&
        !SAFE_HOT_SKIP_PROPS.has(keyName)
      ) {
        if (node.shorthand && node.value?.type === "Identifier") {
          const rawIdx = registerString(keyName);
          pending.push({
            type: "propKey",
            start: node.start,
            end: node.end,
            rawIdx,
            shorthandVal: node.value.name
          });
          return;
        }
        if (!node.shorthand) {
          const rawIdx = registerString(keyName);
          pending.push({
            type: "propKey",
            start: node.key.start,
            end: node.key.end,
            rawIdx,
            shorthandVal: null
          });
          return;
        }
      }
      return;
    }

    if (
      node.type === "MemberExpression" &&
      !node.computed &&
      node.property?.type === "Identifier" &&
      node.object?.type !== "MetaProperty" &&
      node.object?.type !== "Super"
    ) {
      const propName: string = node.property.name;
      if (
        !SAFE_HOT_SKIP_PROPS.has(propName) &&
        (propName.length >= 5 || SENSITIVE_SHORT_PROPS.has(propName))
      ) {
        const gap = code.slice(node.object.end, node.property.start);
        const token = node.optional ? "?." : ".";
        const tokIdx = gap.lastIndexOf(token);
        if (tokIdx !== -1) {
          const spanStart = node.object.end + tokIdx;
          if (spanStart >= node.object.end && spanStart < node.end) {
            const rawIdx = registerString(propName);
            pending.push({
              type: "member",
              start: spanStart,
              end: node.end,
              rawIdx,
              optional: Boolean(node.optional)
            });
            return;
          }
        }
      }
      return;
    }

    if (node.type === "TemplateLiteral") {
      if (parent && parent.type === "TaggedTemplateExpression" && parentKey === "quasi") return;
      const quasis = node.quasis || [];
      const exprs = node.expressions || [];
      if (quasis.some((q: any) => q?.value?.cooked == null)) return;

      if (exprs.length === 0) {
        const text: string = quasis[0]?.value?.cooked ?? "";
        if (text.length < 2) return;
        const rawIdx = registerString(text);
        pending.push({ type: "tpl0", start: node.start, end: node.end, rawIdx });
        return;
      }

      const hasSubstantialQuasi = quasis.some((q: any) => (q?.value?.cooked?.length ?? 0) >= 2);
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
    // Even without strings, apply number masking if present
    if (pending.length === 0) {
      return code;
    }
    const numSpans: TextSpan[] = pending
      .filter((op): op is Extract<PendingOp, { type: "number" }> => op.type === "number")
      .map((op) => ({ start: op.start, end: op.end, replacement: maskPositiveInt(op.num) }));
    const numBody = applySpans(code, numSpans);
    const outNoStr = await esbuildTransform(numBody, {
      loader: "js",
      format: "esm",
      minifyWhitespace: true,
      minifyIdentifiers: true,
      minifySyntax: false,
      legalComments: "none"
    });
    const res = outNoStr.code || numBody;
    acorn.parse(res, { ecmaVersion: "latest", sourceType: "module" });
    return res;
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

  // Multi-shard 24-byte key + shuffled custom Base64 alphabet + rolling RC4
  const keyBytes = crypto.randomBytes(24);
  const shard1 = crypto.randomBytes(24);
  const shard2 = crypto.randomBytes(24);
  const salt0 = 1 + crypto.randomInt(254);
  const salt1 = 1 + crypto.randomInt(254);
  const salt2 = 3 + crypto.randomInt(250);
  const shard0 = Array.from(
    keyBytes,
    (b, idx) => (b ^ salt0 ^ ((shard1[idx] + salt1) & 255) ^ ((shard2[idx] * salt2) & 255)) & 255
  );

  const customAlpha = createShuffledAlphabet();
  const rollInit = 1 + crypto.randomInt(254);
  const rollSalt = 1 + crypto.randomInt(254);

  const encryptedTable = perm.map((rawIdx, finalIdx) => {
    const utf8 = Buffer.from(uniqueStrings[rawIdx], "utf8");
    const cipher = encryptSlotBytes(keyBytes, utf8, finalIdx, rollInit, rollSalt);
    return encodeCustomBase64(cipher, customAlpha);
  });

  const rot = encryptedTable.length > 1 ? 1 + crypto.randomInt(encryptedTable.length - 1) : 0;
  const rotatedTable =
    rot > 0
      ? [
          ...encryptedTable.slice(encryptedTable.length - rot),
          ...encryptedTable.slice(0, encryptedTable.length - rot)
        ]
      : encryptedTable;

  const idxXor = crypto.randomInt(0x1200, 0x6fff);
  const idxBias = crypto.randomInt(0x100, 0x9ff);
  const opaqueSeed = crypto.randomInt(10, 5000);

  const callExpr = (rawIdx: number): string => {
    const finalIdx = rawToFinal[rawIdx];
    const encodedArg = (finalIdx ^ idxXor) + idxBias;
    return `${fnDecode}(${maskPositiveInt(encodedArg)})`;
  };

  const spans: TextSpan[] = pending.map((op) => {
    if (op.type === "number") {
      return { start: op.start, end: op.end, replacement: maskPositiveInt(op.num) };
    }
    if (op.type === "literal" || op.type === "tpl0") {
      return { start: op.start, end: op.end, replacement: `(${callExpr(op.rawIdx)})` };
    }
    if (op.type === "propKey") {
      if (op.shorthandVal !== null) {
        return {
          start: op.start,
          end: op.end,
          replacement: `[${callExpr(op.rawIdx)}]:${op.shorthandVal}`
        };
      }
      return {
        start: op.start,
        end: op.end,
        replacement: `[${callExpr(op.rawIdx)}]`
      };
    }
    if (op.type === "member") {
      return {
        start: op.start,
        end: op.end,
        replacement: op.optional ? `?.[${callExpr(op.rawIdx)}]` : `[${callExpr(op.rawIdx)}]`
      };
    }
    const piece =
      op.rawIdx !== null ? callExpr(op.rawIdx) : op.shortLiteral !== null ? op.shortLiteral : null;
    if (op.kind === "start") {
      return {
        start: op.start,
        end: op.end,
        replacement: `(${piece ?? '""'}+String((`
      };
    }
    if (op.kind === "mid") {
      return {
        start: op.start,
        end: op.end,
        replacement: piece ? `))+${piece}+String((` : `))+String((`
      };
    }
    return {
      start: op.start,
      end: op.end,
      replacement: piece ? `))+${piece})` : `)))`
    };
  });

  const transformedBody = applySpans(code, spans);

  const rotateSnippet =
    rot > 0
      ? `(function(_a,_n){while(_n-->0){_a.push(_a.shift());}})(${varArr},${maskPositiveInt(rot)});`
      : "";

  const encodedAlpha = Buffer.from(customAlpha, "utf8")
    .toString("latin1")
    .split("")
    .map((c) => c.charCodeAt(0) ^ salt0);

  const preamble =
    `\nvar ${varArr}=${JSON.stringify(rotatedTable)};` +
    `${rotateSnippet}` +
    `var ${varCache}=[];` +
    `var ${varS0}=${JSON.stringify(shard0)};` +
    `var ${varS1}=${JSON.stringify(Array.from(shard1))};` +
    `var ${varS2}=${JSON.stringify(Array.from(shard2))};` +
    `var ${varKey}=(function(_a,_b,_c){var _k=new Uint8Array(24);for(var _q=0;_q<24;_q++){_k[_q]=(_a[_q]^${maskPositiveInt(salt0)}^((_b[_q]+${maskPositiveInt(salt1)})&255)^((_c[_q]*${maskPositiveInt(salt2)})&255))&255;}return _k;})(${varS0},${varS1},${varS2});` +
    `var ${varAlpha}=(function(_p){var _m=new Int16Array(128);for(var _z=0;_z<128;_z++)_m[_z]=-1;for(var _z=0;_z<_p.length;_z++){_m[_p[_z]^${maskPositiveInt(salt0)}]=_z;}return _m;})(${JSON.stringify(encodedAlpha)});` +
    `var ${varTd}=typeof TextDecoder!=="undefined"?new TextDecoder():null;` +
    `function ${fnDecode}(_arg){` +
    `var _op=(${maskPositiveInt(opaqueSeed)}*${maskPositiveInt(opaqueSeed)}+${maskPositiveInt(opaqueSeed)})&1;` +
    `var _i=_op?((_arg^${maskPositiveInt(0x5a3c)})&255):((_arg-${maskPositiveInt(idxBias)})^${maskPositiveInt(idxXor)});` +
    `if(${varCache}[_i]!==undefined)return ${varCache}[_i];` +
    `var _st=${varArr}[_i];` +
    `var _bl=(_st.length*3)>>2;` +
    `var _bin=new Uint8Array(_bl);` +
    `var _p=0,_q=0;` +
    `while(_p<_st.length){` +
    `var _c0=${varAlpha}[_st.charCodeAt(_p++)];` +
    `var _c1=${varAlpha}[_st.charCodeAt(_p++)];` +
    `_bin[_q++]=((_c0<<2)|(_c1>>4))&255;` +
    `if(_p<_st.length){var _c2=${varAlpha}[_st.charCodeAt(_p++)];_bin[_q++]=(((_c1&15)<<4)|(_c2>>2))&255;` +
    `if(_p<_st.length){var _c3=${varAlpha}[_st.charCodeAt(_p++)];_bin[_q++]=(((_c2&3)<<6)|_c3)&255;}}` +
    `}` +
    `var _s=new Uint8Array(256);` +
    `for(var _a=0;_a<256;_a++)_s[_a]=_a;` +
    `var _b=0;` +
    `for(var _a=0;_a<256;_a++){_b=(_b+_s[_a]+(${varKey}[_a%24]^(((_i+1)*(_a+7))&255)))&255;var _t=_s[_a];_s[_a]=_s[_b];_s[_b]=_t;}` +
    `var _out=new Uint8Array(_bl);` +
    `var _x=0,_y=0,_r=(_i*37+${maskPositiveInt(rollInit)})&255;` +
    `for(var _k=0;_k<_bl;_k++){_x=(_x+1)&255;_y=(_y+_s[_x])&255;var _t2=_s[_x];_s[_x]=_s[_y];_s[_y]=_t2;var _cb=_bin[_k];_out[_k]=_cb^_s[(_s[_x]+_s[_y])&255]^_r;_r=(_r+_cb+${maskPositiveInt(rollSalt)})&255;}` +
    `var _res=${varTd}?${varTd}.decode(_out):decodeURIComponent(escape(String.fromCharCode.apply(null,Array.from(_out))));` +
    `${varCache}[_i]=_res;return _res;` +
    `}\n`;

  const withPreamble =
    transformedBody.slice(0, insertAt) + preamble + transformedBody.slice(insertAt);

  // Pass 3: Compact whitespace & mangle identifiers without syntax folding (preserves XOR masks & opaque predicates)
  const finalMin = await esbuildTransform(withPreamble, {
    loader: "js",
    format: "esm",
    minifyWhitespace: true,
    minifyIdentifiers: true,
    minifySyntax: false,
    legalComments: "none"
  });

  const resultCode = finalMin.code || withPreamble;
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
          format: "esm",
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
