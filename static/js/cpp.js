/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* cpp.js - a C / Arduino C++ subset compiler for the Circuit Lab microcontrollers.
   Source -> preprocessor (#define with arguments, #if/#ifdef, #include) -> tokens -> AST -> statically typed
   JavaScript generator code. Every expression has a C type, so integer widths, signedness, promotions and
   overflow behave like the real compiler for the chosen board (int is 16 bits and double is 32 bits on the
   ATmega328P; char is unsigned on ARM). Every statement charges CPU time on the board's simulated clock.
   Supported: all C operators, integer/float types, <stdint.h> types, pointers (into arrays, to variables, to
   structs), references, arrays (any dimension), structs and classes (fields, methods, constructors with
   initialiser lists, single inheritance), enums, typedef, function overloading and default arguments, function
   pointers and captureless/capturing lambdas, static locals, switch, do/while, new for single objects/arrays,
   the Arduino String class. Libraries are in cpplib.js. Not simulated: templates/STL, unions, goto, bit-fields,
   pointer casts that reinterpret memory. */
var FS = (typeof FS !== "undefined") ? FS : {};
(function (FS) {
  "use strict";
  class CErr extends Error { constructor(msg, line) { super(`line ${line}: error: ${msg}`); this.pyMsg = this.message; this.line = line; } }
  const err = (msg, line) => { throw new CErr(msg, line || 0); };

  /* ================================================================ lexer */
  const PUNCT = ["<<=", ">>=", "...", "->", "++", "--", "<<", ">>", "<=", ">=", "==", "!=", "&&", "||", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=", "::", "##", "+", "-", "*", "/", "%", "<", ">", "=", "!", "~", "&", "|", "^", "?", ":", ";", ",", ".", "(", ")", "[", "]", "{", "}", "#"];
  const ESC = { n: 10, t: 9, r: 13, "0": 0, "\\": 92, "'": 39, '"': 34, a: 7, b: 8, f: 12, v: 11, "?": 63 };
  function lexLine(s, line, out) { let i = 0; const n = s.length;
    while (i < n) { const ch = s[i];
      if (ch === " " || ch === "\t" || ch === "\r" || ch === "\f" || ch === "\v") { i++; continue; }
      if (/[A-Za-z_]/.test(ch)) { let j = i + 1; while (j < n && /\w/.test(s[j])) j++; out.push({ t: "id", v: s.slice(i, j), line }); i = j; continue; }
      if (/[0-9]/.test(ch) || (ch === "." && /[0-9]/.test(s[i + 1] || ""))) { const m = /^(0[xX][0-9a-fA-F']+|0[bB][01']+|(?:\d[\d']*\.?[\d']*(?:[eE][-+]?\d+)?|\.\d+(?:[eE][-+]?\d+)?))([uUlLfF]*)/.exec(s.slice(i));
        if (!m) err(`invalid number`, line); const body = m[1].replace(/'/g, ""), suf = m[2].toLowerCase(); let v, fl = false;
        if (/^0x/i.test(body)) v = parseInt(body, 16); else if (/^0b/i.test(body)) v = parseInt(body.slice(2), 2); else if (/[.e]/i.test(body) && !/^0x/i.test(body)) { v = parseFloat(body); fl = true; } else if (/^0\d+$/.test(body)) v = parseInt(body, 8); else v = Number(body);
        if (suf.includes("f") && !fl && !/^0x/i.test(body)) err(`invalid suffix "${m[2]}" on integer constant`, line);
        out.push({ t: "num", v, fl, f32: fl && suf.includes("f"), uns: suf.includes("u"), lng: (suf.match(/l/g) || []).length, dec: !/^0[xXbB0-9]/.test(body) || body === "0" || fl, line }); i += m[0].length; continue; }
      if (ch === "'" || ch === '"' || ((ch === "L" || ch === "u") && (s[i + 1] === '"' || s[i + 1] === "'"))) { if (ch !== "'" && ch !== '"') i++; const q = s[i]; let j = i + 1, b = [];
        for (;;) { if (j >= n) err(q === '"' ? "missing terminating \" character" : "missing terminating ' character", line); const c = s[j]; if (c === q) { j++; break; }
          if (c === "\\") { const e = s[j + 1]; if (e === "x") { const hm = /^[0-9a-fA-F]+/.exec(s.slice(j + 2)); b.push(parseInt(hm[0], 16) & 255); j += 2 + hm[0].length; continue; } if (/[0-7]/.test(e)) { const om = /^[0-7]{1,3}/.exec(s.slice(j + 1)); b.push(parseInt(om[0], 8) & 255); j += 1 + om[0].length; continue; } if (ESC[e] == null) err(`unknown escape sequence '\\${e}'`, line); b.push(ESC[e]); j += 2; continue; }
          const cp = c.codePointAt(0); if (cp < 128) b.push(cp); else for (const x of new TextEncoder().encode(String.fromCodePoint(cp))) b.push(x); j += cp > 0xffff ? 2 : 1; }
        if (q === "'") { if (b.length !== 1) { if (!b.length) err("empty character constant", line); } out.push({ t: "chr", v: b.length === 1 ? b[0] : b.reduce((a, x) => (a << 8) | x, 0), line }); } else out.push({ t: "str", v: b, line }); i = j; continue; }
      const p = PUNCT.find((o) => s.startsWith(o, i)); if (p) { out.push({ t: "op", v: p, line }); i += p.length; continue; }
      err(`stray '${ch}' in program`, line); }
  }
  /* ================================================================ preprocessor */
  function stripComments(src) { let out = "", i = 0; const n = src.length; let q = null;
    while (i < n) { const c = src[i];
      if (q) { out += c; if (c === "\\" && i + 1 < n) { out += src[i + 1]; i += 2; continue; } if (c === q || c === "\n") q = null; i++; continue; }
      if (c === '"' || c === "'") { q = c; out += c; i++; continue; }
      if (c === "/" && src[i + 1] === "/") { while (i < n && src[i] !== "\n") i++; continue; }
      if (c === "/" && src[i + 1] === "*") { i += 2; while (i < n && !(src[i] === "*" && src[i + 1] === "/")) { if (src[i] === "\n") out += "\n"; i++; } i += 2; out += " "; continue; }
      out += c; i++; } return out; }
  function preprocess(src, predefined) {
    const macros = new Map(), includes = new Set(); const toks = [];
    const define = (text, line) => { const t = []; lexLine(text, line, t); if (!t.length || t[0].t !== "id") err("macro names must be identifiers", line); const name = t[0].v; let params = null, body;
      // function-like only if '(' follows the name with no space
      const after = text.slice(text.indexOf(name) + name.length); if (after[0] === "(") { params = []; let k = 2; while (k < t.length && !(t[k].t === "op" && t[k].v === ")")) { if (t[k].t === "id") params.push(t[k].v); else if (t[k].v === "...") params.push("__VA_ARGS__"); k++; } body = t.slice(k + 1); } else body = t.slice(1);
      macros.set(name, { params, body }); };
    for (const d of predefined) define(d, 0);
    const lines = stripComments(src.replace(/\r\n?/g, "\n")).replace(/\\\n/g, " \u0000").split("\n");
    const stack = []; const active = () => stack.every((s) => s.on);
    const evalIf = (text, line) => { const t = []; lexLine(text, line, t); const t2 = []; for (let k = 0; k < t.length; k++) { if (t[k].t === "id" && t[k].v === "defined") { let nm; if (t[k + 1] && t[k + 1].v === "(") { nm = t[k + 2].v; k += 3; } else { nm = t[k + 1].v; k++; } t2.push({ t: "num", v: macros.has(nm) ? 1 : 0, line }); } else t2.push(t[k]); }
      const ex = expand(t2, macros); let js = ""; for (const x of ex) { if (x.t === "num") js += " " + x.v; else if (x.t === "chr") js += " " + x.v; else if (x.t === "id") js += x.v === "true" ? " 1" : " 0"; else if (x.t === "op" && /^(\|\||&&|[-+*\/%<>=!~&|^?:()]|<<|>>|<=|>=|==|!=)$/.test(x.v)) js += " " + x.v; else err("invalid #if expression", line); }
      try { return !!Function(`"use strict"; return (${js.replace(/(\d+)\s*\/\s*(\d+)/g, "Math.trunc($1/$2)") || 0});`)(); } catch (e) { err("invalid #if expression", line); } };
    lines.forEach((raw, li) => { const line = li + 1 + (raw.match(/\u0000/g) || []).length * 0; const s = raw.replace(/\u0000/g, ""); const m = /^\s*#\s*(\w*)\s*(.*)$/.exec(s);
      if (m) { const d = m[1], rest = m[2].trim();
        if (d === "if") { stack.push({ on: active() && evalIf(rest, line), done: false, par: active() }); stack[stack.length - 1].done = stack[stack.length - 1].on; return; }
        if (d === "ifdef" || d === "ifndef") { const nm = rest.split(/\s/)[0]; const on = active() && (macros.has(nm) === (d === "ifdef")); stack.push({ on, done: on, par: active() }); return; }
        if (d === "elif") { const top = stack[stack.length - 1]; if (!top) err("#elif without #if", line); if (top.done) top.on = false; else { top.on = top.par && evalIf(rest, line); top.done = top.on; } return; }
        if (d === "else") { const top = stack[stack.length - 1]; if (!top) err("#else without #if", line); top.on = top.par && !top.done; top.done = true; return; }
        if (d === "endif") { if (!stack.length) err("#endif without #if", line); stack.pop(); return; }
        if (!active()) return;
        if (d === "define") { define(rest, line); return; } if (d === "undef") { macros.delete(rest.split(/\s/)[0]); return; }
        if (d === "include") { const im = /^[<"]([^>"]+)[>"]/.exec(rest); if (!im) err("#include expects \"FILENAME\" or <FILENAME>", line); includes.add(im[1].toLowerCase()); return; }
        if (d === "error") err(`#error ${rest}`, line); if (d === "pragma" || d === "warning" || d === "line" || d === "") return; err(`invalid preprocessing directive #${d}`, line); }
      if (!active()) return; lexLine(s, line, toks); });
    if (stack.length) err("unterminated #if", lines.length);
    return { toks: expand(toks, macros), includes, macros };
  }
  function expand(toks, macros) { const out = []; let i = 0;
    const subst = (m, args, line, hide) => { const res = []; const body = m.body;
      for (let k = 0; k < body.length; k++) { const b = body[k];
        if (b.t === "op" && b.v === "#" && body[k + 1] && body[k + 1].t === "id" && m.params.includes(body[k + 1].v)) { const a = args[m.params.indexOf(body[k + 1].v)]; res.push({ t: "str", v: Array.from(new TextEncoder().encode(a.map(tokText).join(" "))), line }); k++; continue; }
        if (b.t === "op" && b.v === "##") { const prev = res.pop(); const nx = body[++k]; let nt = nx && nx.t === "id" && m.params.includes(nx.v) ? args[m.params.indexOf(nx.v)] : [nx]; const txt = tokText(prev) + (nt[0] ? tokText(nt[0]) : ""); const t2 = []; lexLine(txt, line, t2); res.push(...t2, ...nt.slice(1)); continue; }
        if (b.t === "id" && m.params && m.params.includes(b.v)) { res.push(...expand(args[m.params.indexOf(b.v)], macros).map((x) => Object.assign({}, x, { line }))); continue; }
        res.push(Object.assign({}, b, { line, hide: new Set([...(b.hide || []), ...hide]) })); } return res; };
    while (i < toks.length) { const t = toks[i];
      if (t.t === "id" && macros.has(t.v) && !(t.hide && t.hide.has(t.v))) { const m = macros.get(t.v); const hide = new Set([...(t.hide || []), t.v]);
        if (!m.params) { const r = subst(m, [], t.line, hide); toks = [...r, ...toks.slice(i + 1)]; i = 0; out.push(...[]); continue; }
        if (toks[i + 1] && toks[i + 1].t === "op" && toks[i + 1].v === "(") { let d = 0, k = i + 1; const args = [[]];
          for (k = i + 1; k < toks.length; k++) { const x = toks[k]; if (x.t === "op" && x.v === "(") { d++; if (d === 1) continue; } if (x.t === "op" && x.v === ")") { d--; if (d === 0) break; } if (x.t === "op" && x.v === "," && d === 1 && !(m.params[m.params.length - 1] === "__VA_ARGS__" && args.length >= m.params.length)) { args.push([]); continue; } args[args.length - 1].push(x); }
          if (k >= toks.length) err(`unterminated argument list invoking macro "${t.v}"`, t.line); if (args.length === 1 && !args[0].length && m.params.length === 0) args.length = 0;
          if (args.length < m.params.length && !(m.params.length === 1 && args.length === 0)) { if (m.params[m.params.length - 1] === "__VA_ARGS__" && args.length === m.params.length - 1) args.push([]); else err(`macro "${t.v}" requires ${m.params.length} arguments, but only ${args.length} given`, t.line); }
          if (args.length > m.params.length && m.params[m.params.length - 1] !== "__VA_ARGS__") err(`macro "${t.v}" passed ${args.length} arguments, but takes just ${m.params.length}`, t.line);
          const r = subst(m, args, t.line, hide); out.push(...expand(r, macros)); i = k + 1; continue; } }
      out.push(t); i++; }
    return out; }
  const tokText = (t) => (t.t === "str" ? '"' + String.fromCharCode(...t.v) + '"' : t.t === "chr" ? `'${String.fromCharCode(t.v)}'` : String(t.v));

  /* ================================================================ types */
  const I = (bits, uns) => ({ k: "int", bits, uns: !!uns }); const FLT = (bits) => ({ k: "float", bits });
  const BOOL = { k: "int", bits: 8, uns: true, bool: true }; const VOID = { k: "void" }; const STR = { k: "String" }; const NULLT = { k: "null" };
  const PTR = (to) => ({ k: "ptr", to }); const ARR = (of, n) => ({ k: "arr", of, n });
  const isInt = (t) => t.k === "int" || t.k === "enum"; const isArith = (t) => isInt(t) || t.k === "float"; const isPtr = (t) => t.k === "ptr" || t.k === "arr" || t.k === "null";
  const tname = (t) => { if (!t) return "?"; switch (t.k) { case "int": return t.bool ? "bool" : t.chr ? (t.uns && t.chrU ? "char" : t.uns ? "unsigned char" : "char") : `${t.uns ? "u" : ""}int${t.bits}_t`; case "float": return t.bits === 32 ? "float" : "double"; case "ptr": return tname(t.to) + "*"; case "arr": return `${tname(t.of)}[${t.n}]`; case "struct": return t.name; case "lib": return t.name; case "loose": return t.name; case "String": return "String"; case "fn": return "function pointer"; case "enum": return t.name || "enum"; default: return t.k; } };
  const tag = (t) => (t.k === "int" ? (t.bool ? "bool" : t.chr ? "char" : (t.uns ? "u" : "i") + t.bits) : t.k === "enum" ? "i32" : t.k === "float" ? "f" + t.bits : t.k === "ptr" || t.k === "arr" ? "p:" + tag(t.k === "ptr" ? t.to : t.of) : t.k === "struct" || t.k === "lib" || t.k === "loose" ? t.k + ":" + t.name : t.k);

  /* ================================================================ parser */
  const TYPEKW = new Set(["void", "char", "short", "int", "long", "float", "double", "signed", "unsigned", "bool", "boolean", "byte", "word", "auto", "const", "volatile", "static", "extern", "register", "inline", "struct", "class", "enum", "union", "constexpr", "String", "size_t", "unsigned", "PROGMEM", "typename"]);
  function parse(toks, ctx) { let p = 0; const N = toks.length; toks.push({ t: "eof", v: "end of input", line: toks.length ? toks[toks.length - 1].line : 1 });
    const tk = (k = 0) => toks[Math.min(p + k, N)], nx = () => toks[p++], L = () => tk().line;
    const isOp = (v, k = 0) => { const t = tk(k); return t.t === "op" && t.v === v; }, isId = (v, k = 0) => { const t = tk(k); return t.t === "id" && (v == null || t.v === v); };
    const eat = (v) => { if (!isOp(v)) err(`expected '${v}' before '${tokShow(tk())}'`, L()); return nx(); }, eatId = () => { if (!isId()) err(`expected identifier before '${tokShow(tk())}'`, L()); return nx().v; };
    const tokShow = (t) => (t.t === "eof" ? "end of input" : t.t === "str" ? "string constant" : String(t.v));
    const isTypeName = (v) => TYPEKW.has(v) || ctx.typedefs.has(v) || ctx.structs.has(v) || ctx.libTypes.has(v) || /^u?int(8|16|32|64)_t$/.test(v) || ctx.enums.has(v);
    function isDeclStart() { const t = tk(); if (t.t !== "id") return false; if (!isTypeName(t.v)) return false; if (["const", "volatile", "static", "struct", "class", "enum", "unsigned", "signed", "extern", "register", "inline", "constexpr", "union", "typename"].includes(t.v)) return true;
      const n1 = tk(1); if (n1.t === "op" && (n1.v === "(" || n1.v === "." || n1.v === "::" || n1.v === "{")) { if (n1.v === "::" && ctx.structs.has(t.v) && tk(2).t === "id" && tk(3).t === "op" && tk(3).v === "(") return true; if (n1.v === "(" && tk(2).t === "op" && tk(2).v === "*") return true; return false; } return true; }
    /* type specifier: returns { t: type, st: storage flags } */
    function typeSpec() { let sign = null, shortN = 0, longN = 0, base = null, st = { static: false, const: false, extern: false }, named = null; let any = false;
      for (;;) { const t = tk(); if (t.t !== "id") break; const v = t.v;
        if (v === "const" || v === "constexpr") { st.const = true; nx(); any = true; continue; } if (v === "volatile" || v === "register" || v === "inline" || v === "PROGMEM" || v === "typename" || v === "virtual" || v === "explicit") { nx(); any = true; continue; }
        if (v === "static") { st.static = true; nx(); any = true; continue; } if (v === "extern") { st.extern = true; nx(); any = true; continue; }
        if (v === "unsigned" || v === "signed") { sign = v; nx(); any = true; continue; } if (v === "short") { shortN++; nx(); any = true; continue; } if (v === "long") { longN++; nx(); any = true; continue; }
        if (base || named) break;
        if (v === "int" || v === "char" || v === "float" || v === "double" || v === "void" || v === "bool" || v === "boolean" || v === "byte" || v === "word" || v === "auto" || v === "String" || v === "size_t") { base = v; nx(); any = true; continue; }
        const m = /^(u?)int(8|16|32|64)_t$/.exec(v); if (m) { named = I(+m[2], m[1] === "u"); nx(); any = true; continue; }
        if (v === "struct" || v === "class" || v === "union") { nx(); if (v === "union") err("unions are not simulated", L()); let nm = isId() ? nx().v : `$anon${++ctx.anon}`; if (isOp(":") || isOp("{")) { named = structDef(nm, v === "class"); } else { if (ctx.structs.has(nm)) named = { k: "struct", name: nm }; else if (ctx.libTypes.has(nm)) named = ctx.libType(nm); else { ctx.structs.set(nm, { name: nm, fields: [], methods: new Map(), ctors: [], fwd: true }); named = { k: "struct", name: nm }; } } any = true; continue; }
        if (v === "enum") { nx(); let cls = false; if (isId("class") || isId("struct")) { nx(); cls = true; } let nm = isId() ? nx().v : null; if (isOp(":")) { nx(); typeSpec(); } if (isOp("{")) enumDef(nm, cls); named = { k: "enum", name: nm, bits: ctx.IB, uns: false }; if (nm) ctx.enums.set(nm, named); any = true; continue; }
        if (ctx.typedefs.has(v)) { named = ctx.typedefs.get(v); nx(); any = true; continue; }
        if (ctx.structs.has(v)) { named = { k: "struct", name: v }; nx(); any = true; continue; }
        if (ctx.enums.has(v)) { named = ctx.enums.get(v); nx(); any = true; continue; }
        if (ctx.libTypes.has(v)) { named = ctx.libType(v); nx(); any = true; continue; }
        break; }
      if (!any) return null;
      let t; const IB = ctx.IB;
      if (named) t = named;
      else if (base === "void") t = VOID; else if (base === "bool" || base === "boolean") t = BOOL; else if (base === "byte") t = I(8, true); else if (base === "word") t = I(16, true);
      else if (base === "char") t = Object.assign(sign ? I(8, sign === "unsigned") : I(8, ctx.charUns), { chr: !sign, chrU: !sign && ctx.charUns });
      else if (base === "float") t = FLT(32); else if (base === "double") t = FLT(longN ? (ctx.DB === 32 ? 32 : 64) : ctx.DB); else if (base === "String") t = STR; else if (base === "size_t") t = I(ctx.PB * 8, true); else if (base === "auto") t = { k: "auto" };
      else { const bits = shortN ? 16 : longN >= 2 ? 64 : longN === 1 ? 32 : IB; t = I(bits, sign === "unsigned"); }
      if (t.k === "int" && (sign || shortN || longN) && named) { /* e.g. unsigned with typedef: ignore */ }
      return { t, st }; }
    function enumDef(nm, cls) { eat("{"); let val = 0; while (!isOp("}")) { const name = eatId(); if (isOp("=")) { nx(); val = constEval(assign()); } const key = cls && nm ? nm + "::" + name : name; ctx.consts.set(key, { v: val, t: { k: "enum", name: nm, bits: ctx.IB, uns: false } }); if (!cls && nm) ctx.consts.set(nm + "::" + name, { v: val, t: I(ctx.IB) }); val++; if (isOp(",")) nx(); else break; } eat("}"); }
    function constEval(e) { const r = ctx.constFold(e); if (r == null) err("expression is not an integer constant", e.line); return r; }
    /* declarator: pointers, references, name, arrays, function parameters */
    function declarator(base, abstract) { let t = base, ref = false; const line = L();
      while (isOp("*") || isOp("&") || isOp("&&") || isId("const") || isId("volatile")) { const o = nx(); if (o.v === "*") t = PTR(t); else if (o.v === "&" || o.v === "&&") ref = true; }
      // function pointer: (*name)(params)
      if (isOp("(") && isOp("*", 1)) { nx(); nx(); const name = isId() ? nx().v : null; eat(")"); eat("("); const ps = params(); eat(")"); return { name, t: { k: "fn", ret: t, params: ps.map((q) => q.t) }, ref: false, line }; }
      let name = null; if (isId() && !isTypeName(tk().v)) { name = nx().v; while (isOp("::")) { nx(); if (isOp("~")) { nx(); name += "::~" + eatId(); } else name += "::" + eatId(); } } else if (!abstract && isOp("~")) { nx(); name = "~" + eatId(); }
      else if (!abstract && isId() && ctx.structs.has(tk().v) && isOp("::", 1)) { name = nx().v; while (isOp("::")) { nx(); if (isOp("~")) { nx(); name += "::~" + eatId(); } else name += "::" + eatId(); } }
      else if (!abstract && isId("operator")) err("operator overloading is not simulated", line);
      const dims = []; while (isOp("[")) { nx(); if (isOp("]")) { dims.push(null); nx(); continue; } dims.push(constEval(expr())); eat("]"); }
      for (let k = dims.length - 1; k >= 0; k--) t = ARR(t, dims[k]);
      if (isOp("(") && !abstract && !ctx.inBody) { // function declarator (or constructor-style init at file scope)
        const save = p; nx(); if (looksLikeParams()) { const ps = params(); eat(")"); while (isId("const") || isId("override") || isId("noexcept")) nx(); return { name, t, ref, fn: ps, line }; } p = save; }
      return { name, t, ref, line }; }
    function looksLikeParams() { if (isOp(")")) return true; if (isId("void") && isOp(")", 1)) return true; if (isOp("...")) return true; const t = tk(); return t.t === "id" && isTypeName(t.v); }
    function params() { const ps = []; if (isId("void") && isOp(")", 1)) { nx(); return ps; } while (!isOp(")")) { if (isOp("...")) { nx(); ps.push({ va: true }); break; } const s = typeSpec(); if (!s) err(`expected parameter type before '${tokShow(tk())}'`, L()); const d = declarator(s.t, true); let t = d.t; if (t.k === "arr") t = PTR(t.of); let def = null; if (isOp("=")) { nx(); def = assign(); } ps.push({ name: d.name, t, ref: d.ref, def, cst: s.st.const }); if (isOp(",")) nx(); else break; } return ps; }
    /* struct / class definitions */
    function structDef(name, isClass) { const S = { name, fields: [], methods: new Map(), ctors: [], base: null, line: L(), isClass }; ctx.structs.set(name, S);
      if (isOp(":")) { nx(); while (isId("public") || isId("private") || isId("protected") || isId("virtual")) nx(); S.base = eatId(); if (!ctx.structs.has(S.base)) err(`'${S.base}' is not a class name`, L()); }
      eat("{");
      while (!isOp("}")) { if (isId("public") || isId("private") || isId("protected")) { nx(); eat(":"); continue; } if (isOp(";")) { nx(); continue; } if (isId("friend")) err("friend is not simulated", L()); if (isId("template")) err("templates are not simulated", L());
        // constructor / destructor
        if ((isId(name) && isOp("(", 1)) || (isOp("~") && isId(name, 1)) || (isId("explicit") && isId(name, 1))) { if (isId("explicit")) nx(); const dtor = isOp("~"); if (dtor) nx(); nx(); eat("("); const ps = params(); eat(")"); const inits = []; if (isOp(":")) { nx(); do { if (isOp(",")) nx(); const f = eatId(); const open = isOp("{") ? "}" : ")"; nx(); const args = []; while (!isOp(open)) { args.push(assign()); if (isOp(",")) nx(); else break; } eat(open); inits.push({ f, args }); } while (isOp(",")); }
          let body = null; if (isOp("{")) { ctx.inBody = true; body = block(); ctx.inBody = false; } else { if (isOp("=")) { nx(); nx(); } eat(";"); } if (!dtor) S.ctors.push({ params: ps, inits, body, line: S.line }); continue; }
        const s = typeSpec(); if (!s) err(`expected member declaration before '${tokShow(tk())}'`, L());
        do { if (isOp(",")) nx(); const d = declarator(s.t); if (d.fn) { let body = null; if (isOp("{")) { ctx.inBody = true; body = block(); ctx.inBody = false; } else { if (isOp("=")) { nx(); nx(); } eat(";"); } addMethod(S, d.name, { ret: d.t, retRef: d.ref, params: d.fn, body, line: d.line, isStatic: s.st.static }); break; }
          let init = null; if (isOp("=")) { nx(); init = initializer(); } else if (isOp("{")) init = initializer(); if (s.st.static) { ctx.globalsFromClass.push({ name: name + "::" + d.name, t: d.t, init, line: d.line }); continue; } S.fields.push({ name: d.name, t: d.t, init, line: d.line }); } while (isOp(","));
        if (isOp(";")) nx(); }
      eat("}"); S.fwd = false; return { k: "struct", name }; }
    function addMethod(S, name, m) { if (!S.methods.has(name)) S.methods.set(name, []); const l = S.methods.get(name); const ex = l.find((q) => q.params.length === m.params.length && q.params.every((pp, i) => tag(pp.t) === tag(m.params[i].t))); if (ex) { if (m.body) Object.assign(ex, m); } else l.push(m); }
    function initializer() { if (isOp("{")) { const line = L(); nx(); const items = []; while (!isOp("}")) { if (isOp(".") && isId(null, 1)) { nx(); const f = nx().v; eat("="); items.push({ k: "desig", f, v: initializer() }); } else if (isOp("[")) { nx(); const ix = expr(); eat("]"); eat("="); items.push({ k: "desig", ix, v: initializer() }); } else items.push(initializer()); if (isOp(",")) nx(); else break; } eat("}"); return { k: "list", items, line }; } return assign(); }
    /* top level */
    const top = [];
    function external() { const line = L();
      if (isOp(";")) { nx(); return; }
      if (isId("template")) err("templates are not simulated in this simulator", line);
      if (isId("using") || isId("namespace")) { while (!isOp(";") && !isOp("{")) nx(); if (isOp("{")) err("namespaces are not simulated", line); nx(); return; }
      if (isId("typedef")) { nx(); const s = typeSpec(); if (!s) err("expected type after typedef", line); do { if (isOp(",")) nx(); const d = declarator(s.t, false); if (!d.name) err("typedef needs a name", line); ctx.typedefs.set(d.name, d.fn ? { k: "fn", ret: d.t, params: d.fn.map((q) => q.t) } : d.t); } while (isOp(",")); eat(";"); return; }
      if (isId("ISR") && isOp("(", 1)) { nx(); nx(); const vec = eatId(); while (!isOp(")")) nx(); eat(")"); ctx.inBody = true; const body = block(); ctx.inBody = false; top.push({ k: "fn", name: "ISR_" + vec, ret: VOID, params: [], body, line, isr: vec }); return; }
      // out-of-class constructor:  Motor::Motor(int p) : x(p) { }
      if (isId() && ctx.structs.has(tk().v) && isOp("::", 1) && (isId(tk().v, 2) || isOp("~", 2))) { const cn = nx().v; nx(); const dtor = isOp("~"); if (dtor) nx(); nx(); eat("("); const ps = params(); eat(")"); const inits = []; if (isOp(":")) { nx(); do { if (isOp(",")) nx(); const f = eatId(); const open = isOp("{") ? "}" : ")"; nx(); const args = []; while (!isOp(open)) { args.push(assign()); if (isOp(",")) nx(); else break; } eat(open); inits.push({ f, args }); } while (isOp(",")); }
        ctx.inBody = true; const body = block(); ctx.inBody = false; if (dtor) return; const S = ctx.structs.get(cn); const ex = S.ctors.find((c) => c.params.length === ps.length && !c.body); if (ex) Object.assign(ex, { params: ps, inits, body }); else S.ctors.push({ params: ps, inits, body, line }); return; }
      const s = typeSpec(); if (!s) err(`'${tokShow(tk())}' does not name a type`, line);
      if (isOp(";")) { nx(); return; }
      do { if (isOp(",")) nx(); const d = declarator(s.t);
        if (d.fn) { if (isOp("{")) { ctx.inBody = true; const body = block(); ctx.inBody = false; top.push({ k: "fn", name: d.name, ret: d.t, retRef: d.ref, params: d.fn, body, line: d.line, isStatic: s.st.static }); return; } top.push({ k: "proto", name: d.name, ret: d.t, params: d.fn, line: d.line }); continue; }
        if (!d.name) err("expected identifier", d.line);
        let init = null, ctor = null; if (isOp("=")) { nx(); init = initializer(); } else if (isOp("(")) { nx(); ctor = []; while (!isOp(")")) { ctor.push(assign()); if (isOp(",")) nx(); else break; } eat(")"); } else if (isOp("{")) { init = initializer(); }
        top.push({ k: "var", name: d.name, t: d.t, ref: d.ref, init, ctor, st: s.st, line: d.line }); } while (isOp(","));
      eat(";"); }
    /* statements */
    function block() { const line = L(); eat("{"); const body = []; while (!isOp("}")) { if (tk().t === "eof") err("expected '}' at end of input", L()); body.push(stmt()); } eat("}"); return { k: "block", body, line }; }
    function stmt() { const t = tk(), line = t.line;
      if (t.t === "op") { if (t.v === "{") return block(); if (t.v === ";") { nx(); return { k: "empty", line }; } }
      if (t.t === "id") switch (t.v) {
        case "if": { nx(); eat("("); const c = condExpr(); eat(")"); const a = stmt(); let b = null; if (isId("else")) { nx(); b = stmt(); } return { k: "if", c, a, b, line }; }
        case "while": { nx(); eat("("); const c = condExpr(); eat(")"); return { k: "while", c, body: stmt(), line }; }
        case "do": { nx(); const body = stmt(); if (!isId("while")) err("expected 'while' before '" + tokShow(tk()) + "'", L()); nx(); eat("("); const c = expr(); eat(")"); eat(";"); return { k: "do", c, body, line }; }
        case "for": { nx(); eat("("); let init = null; if (!isOp(";")) { if (isDeclStart()) init = declStmt(true); else init = { k: "expr", e: expr(), line }; } if (!init || init.k === "expr") eat(";"); let c = null; if (!isOp(";")) c = expr(); eat(";"); let inc = null; if (!isOp(")")) inc = expr(); eat(")");
          if (init && init.k === "decl" && isOp(":", 0)) err("range-based for is not simulated", line); return { k: "for", init, c, inc, body: stmt(), line }; }
        case "switch": { nx(); eat("("); const c = expr(); eat(")"); return { k: "switch", c, body: stmt(), line }; }
        case "case": { nx(); const v = condTernary(); if (isOp("...")) { nx(); const v2 = condTernary(); eat(":"); return { k: "case", v, v2, line }; } eat(":"); return { k: "case", v, line }; }
        case "default": { nx(); eat(":"); return { k: "default", line }; }
        case "break": nx(); eat(";"); return { k: "break", line };
        case "continue": nx(); eat(";"); return { k: "continue", line };
        case "return": { nx(); let e = null; if (!isOp(";")) e = isOp("{") ? initializer() : expr(); eat(";"); return { k: "return", e, line }; }
        case "goto": err("goto is not simulated", line); break;
        case "typedef": err("local typedef is not simulated: put it at file scope", line); break;
      }
      if (t.t === "id" && isOp(":", 1) && !isOp("::", 1)) err("labels/goto are not simulated", line);
      if (isDeclStart()) return declStmt(false);
      const e = expr(); if (!isOp(";")) err(`expected ';' before '${tokShow(tk())}'`, L()); nx(); return { k: "expr", e, line }; }
    function condExpr() { if (isDeclStart()) err("declarations in conditions are not simulated", L()); return expr(); }
    function declStmt(inFor) { const line = L(); const s = typeSpec(); const vars = [];
      do { if (isOp(",")) nx(); const d = declarator(s.t); if (!d.name) err("expected identifier", line); let init = null, ctor = null;
        if (isOp("=")) { nx(); init = initializer(); } else if (isOp("(")) { nx(); ctor = []; while (!isOp(")")) { ctor.push(assign()); if (isOp(",")) nx(); else break; } eat(")"); } else if (isOp("{")) init = initializer();
        vars.push({ name: d.name, t: d.t, ref: d.ref, init, ctor, line: d.line }); } while (isOp(","));
      if (!inFor) { if (!isOp(";")) err(`expected ';' before '${tokShow(tk())}'`, L()); nx(); } else eat(";");
      return { k: "decl", vars, st: s.st, line }; }
    /* expressions */
    function expr() { let e = assign(); while (isOp(",")) { const line = L(); nx(); e = { k: "comma", a: e, b: assign(), line }; } return e; }
    const ASG = new Set(["=", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=", "<<=", ">>="]);
    function assign() { const line = L(); const a = condTernary(); if (tk().t === "op" && ASG.has(tk().v)) { const op = nx().v; const b = isOp("{") ? initializer() : assign(); return { k: "assign", op, a, b, line }; } return a; }
    function condTernary() { const line = L(); const c = bin(0); if (isOp("?")) { nx(); const a = expr(); eat(":"); const b = assign(); return { k: "cond", c, a, b, line }; } return c; }
    const PREC = [["||"], ["&&"], ["|"], ["^"], ["&"], ["==", "!="], ["<", ">", "<=", ">="], ["<<", ">>"], ["+", "-"], ["*", "/", "%"]];
    function bin(lv) { if (lv >= PREC.length) return unary(); let a = bin(lv + 1); for (;;) { const t = tk(); if (t.t === "op" && PREC[lv].includes(t.v)) { nx(); a = { k: "bin", op: t.v, a, b: bin(lv + 1), line: t.line }; } else return a; } }
    function unary() { const t = tk(), line = t.line;
      if (t.t === "op") { if (["-", "+", "!", "~", "*", "&"].includes(t.v)) { nx(); return { k: "un", op: t.v, e: unary(), line }; } if (t.v === "++" || t.v === "--") { nx(); return { k: "pre", op: t.v, e: unary(), line }; }
        if (t.v === "(" && tk(1).t === "id" && isTypeName(tk(1).v) && !(ctx.structs.has(tk(1).v) && isOp("::", 2))) { nx(); const s = typeSpec(); const d = declarator(s.t, true); eat(")"); if (isOp("{")) err("compound literals are not simulated", line); return { k: "cast", t: d.t, e: unary(), line }; } }
      if (t.t === "id" && t.v === "sizeof") { nx(); if (isOp("(") && tk(1).t === "id" && isTypeName(tk(1).v)) { nx(); const s = typeSpec(); const d = declarator(s.t, true); eat(")"); return { k: "sizeofT", t: d.t, line }; } return { k: "sizeof", e: unary(), line }; }
      if (t.t === "id" && t.v === "new") { nx(); const s = typeSpec(); if (!s) err("expected type after new", line); let t2 = s.t; while (isOp("*")) { nx(); t2 = PTR(t2); } if (isOp("[")) { nx(); const n = expr(); eat("]"); return { k: "newArr", t: t2, n, line }; } const args = []; if (isOp("(")) { nx(); while (!isOp(")")) { args.push(assign()); if (isOp(",")) nx(); else break; } eat(")"); } return { k: "new", t: t2, args, line }; }
      if (t.t === "id" && t.v === "delete") { nx(); if (isOp("[")) { nx(); eat("]"); } return { k: "delete", e: unary(), line }; }
      return postfix(primary()); }
    function postfix(e) { for (;;) { const t = tk(), line = t.line; if (t.t !== "op") return e;
        if (t.v === "(") { nx(); const args = []; while (!isOp(")")) { args.push(assign()); if (isOp(",")) nx(); else break; } eat(")"); e = { k: "call", f: e, args, line }; continue; }
        if (t.v === "[") { nx(); const i = expr(); eat("]"); e = { k: "idx", e, i, line }; continue; }
        if (t.v === "." || t.v === "->") { nx(); const name = eatId(); e = { k: "mem", e, name, arrow: t.v === "->", line }; continue; }
        if (t.v === "++" || t.v === "--") { nx(); e = { k: "post", op: t.v, e, line }; continue; }
        return e; } }
    function primary() { const t = tk(), line = t.line;
      if (t.t === "num") { nx(); return { k: "num", v: t.v, fl: t.fl, f32: t.f32, uns: t.uns, lng: t.lng, dec: t.dec, line }; }
      if (t.t === "chr") { nx(); return { k: "chr", v: t.v, line }; }
      if (t.t === "str") { let b = []; while (tk().t === "str") b = b.concat(nx().v); return { k: "str", v: b, line }; }
      if (t.t === "op" && t.v === "(") { nx(); const e = expr(); eat(")"); return e; }
      if (t.t === "op" && t.v === "[") { // lambda
        nx(); let cap = ""; while (!isOp("]")) cap += nx().v; nx(); let ps = []; if (isOp("(")) { nx(); ps = params(); eat(")"); } while (isId("mutable")) nx(); let ret = null; if (isOp("->")) { nx(); ret = typeSpec().t; } ctx.inBody = true; const body = block(); return { k: "lambda", params: ps, body, ret, cap, line }; }
      if (t.t === "op" && t.v === "::") { nx(); return primary(); }
      if (t.t === "id") { nx(); let name = t.v;
        if ((isTypeName(name) || ctx.structs.has(name)) && isOp("(") && !ctx.structs.has(name + "::")) { const s = { t: null }; p--; const sp = typeSpec(); s.t = sp.t; nx(); const args = []; while (!isOp(")")) { args.push(assign()); if (isOp(",")) nx(); else break; } eat(")"); return { k: "fcast", t: s.t, args, line }; }
        while (isOp("::")) { nx(); name += "::" + eatId(); }
        if (name === "true" || name === "false") return { k: "bool", v: name === "true" ? 1 : 0, line }; if (name === "nullptr") return { k: "null", line }; if (name === "this") return { k: "this", line };
        return { k: "id", name, line }; }
      err(`expected primary-expression before '${tokShow(t)}'`, line); }
    while (tk().t !== "eof") external();
    return top; }

  /* ================================================================ code generation */
  function compile(src, o) {
    const bd = o.bd || {}, board = o.board || "PICO2", lang = o.lang || "ino"; const LIB = FS.CPP.lib; FS.CPP._compileWarn = []; if (!LIB) throw new CErr("C++ libraries not loaded", 0);
    const avr = board === "UNO";
    const ctx = { IB: avr ? 16 : 32, DB: avr ? 32 : 64, PB: avr ? 2 : 4, charUns: board === "PICO2" || board === "G431", typedefs: new Map(), structs: new Map(), enums: new Map(), consts: new Map(), anon: 0, inBody: false, globalsFromClass: [] };
    const env = LIB.env(board, lang, ctx); // { macros, consts, funcs, objs, types, regs }
    ctx.libTypes = new Set(Object.keys(env.types)); ctx.libType = (n) => env.types[n];
    for (const [k, v] of Object.entries(env.typedefs || {})) ctx.typedefs.set(k, v);
    for (const [k, v] of Object.entries(env.consts)) ctx.consts.set(k, v);
    ctx.constFold = (e) => fold(e);
    const pp = preprocess(src, env.macros); env.check && env.check(pp.includes);
    const top = parse(pp.toks, ctx);
    /* ---------------- emitter state */
    const G = []; // module-level JS lines
    const strs = new Map(); let uid = 0; const U = (p) => `${p}${++uid}`;
    const tys = new Map(); const tyRef = (arr) => { const k = JSON.stringify(arr); if (!tys.has(k)) tys.set(k, "$TY" + tys.size); return tys.get(k); };
    const globals = new Map(); const fns = new Map(); // name -> [{params, ret, js, body, line}]
    const IB = ctx.IB; const INT = I(IB, false), UINT = I(IB, true), LONG = I(32, false), ULONG = I(32, true), DBL = FLT(ctx.DB), CHAR = Object.assign(I(8, ctx.charUns), { chr: true, chrU: ctx.charUns });
    /* ---------- constant folding (array sizes, case labels, enum values) */
    function fold(e) { switch (e.k) { case "num": return e.fl ? null : e.v; case "chr": return e.v; case "bool": return e.v;
        case "id": { const c = ctx.consts.get(e.name); if (c) return c.v; const g = globals.get(e.name); if (g && g.cst && g.cv != null) return g.cv; return null; }
        case "un": { const v = fold(e.e); if (v == null) return null; return e.op === "-" ? -v : e.op === "+" ? v : e.op === "~" ? ~v : e.op === "!" ? +!v : null; }
        case "bin": { const a = fold(e.a), b = fold(e.b); if (a == null || b == null) return null; switch (e.op) { case "+": return a + b; case "-": return a - b; case "*": return a * b; case "/": return b ? Math.trunc(a / b) : null; case "%": return b ? a % b : null; case "<<": return a * 2 ** b; case ">>": return Math.floor(a / 2 ** b); case "&": return a & b; case "|": return a | b; case "^": return a ^ b; case "==": return +(a === b); case "!=": return +(a !== b); case "<": return +(a < b); case ">": return +(a > b); case "<=": return +(a <= b); case ">=": return +(a >= b); case "&&": return +(a && b); case "||": return +(a || b); } return null; }
        case "cond": { const c = fold(e.c); return c == null ? null : fold(c ? e.a : e.b); } case "cast": case "fcast": return fold(e.e || e.args[0]);
        case "sizeofT": return sizeOf(rt(e.t), e.line); case "sizeof": { try { return sizeOf(typeOfExpr(e.e), e.line); } catch (x) { return null; } } } return null; }
    /* ---------- type helpers */
    const rt = (t) => (t && t.k === "struct" && !ctx.structs.has(t.name) ? err(`'${t.name}' has incomplete type`, 0) : t);
    function sizeOf(t, line) { switch (t.k) { case "int": return t.bits / 8; case "enum": return IB / 8; case "float": return t.bits / 8; case "ptr": case "fn": case "null": return ctx.PB; case "arr": if (t.n == null) err("sizeof of an array of unknown size", line); return t.n * sizeOf(t.of, line); case "String": return avr ? 6 : 12; case "lib": case "loose": return t.size || 4;
        case "struct": { const S = ctx.structs.get(t.name); let s = 0, al = 1; for (const f of allFields(S)) { const fs = sizeOf(f.t, line), a = avr ? 1 : Math.min(4, f.t.k === "arr" ? elemSize(f.t) : fs) || 1; s = Math.ceil(s / a) * a + fs; al = Math.max(al, a); } return Math.max(1, Math.ceil(s / al) * al); } case "void": return 1; } err("invalid application of sizeof", line); }
    const elemSize = (t) => (t.k === "arr" ? elemSize(t.of) : sizeOf(t, 0));
    function allFields(S) { const out = []; if (S.base) out.push(...allFields(ctx.structs.get(S.base))); out.push(...S.fields); return out; }
    function findMethod(S, name) { for (let s = S; s; s = s.base ? ctx.structs.get(s.base) : null) if (s.methods.has(name)) return { S: s, list: s.methods.get(name) }; return null; }
    function findField(S, name) { for (let s = S; s; s = s.base ? ctx.structs.get(s.base) : null) { const f = s.fields.find((q) => q.name === name); if (f) return f; } return null; }
    const promote = (t) => { if (t.k === "enum") return INT; if (t.k !== "int") return t; if (t.bits < IB) return INT; return I(t.bits, t.uns); };
    function common(a, b) { if (a.k === "float" || b.k === "float") return FLT(Math.max(a.k === "float" ? a.bits : 0, b.k === "float" ? b.bits : 0)); a = promote(a); b = promote(b); if (a.uns === b.uns) return I(Math.max(a.bits, b.bits), a.uns); const u = a.uns ? a : b, s = a.uns ? b : a; if (u.bits >= s.bits) return I(u.bits, true); return I(s.bits, false); }
    function wrap(c, t) { if (t.k === "enum") return `((${c})|0)`; if (t.k !== "int") return c; if (t.bool) return `((${c}) ? 1 : 0)`; switch (t.bits) { case 8: return t.uns ? `((${c}) & 255)` : `((${c}) << 24 >> 24)`; case 16: return t.uns ? `((${c}) & 65535)` : `((${c}) << 16 >> 16)`; case 32: return t.uns ? `((${c}) >>> 0)` : `((${c}) | 0)`; default: return `$w64(${c}, ${t.uns})`; } }
    const fits = (f, t) => f.k === "int" && t.k === "int" && !t.bool && ((f.uns === t.uns && f.bits <= t.bits) || (f.uns && !t.uns && f.bits < t.bits)) || (f.bool && t.k === "int");
    /* implicit / explicit conversion of r = {c, t} to type t */
    function cv(r, t, line, explicit) { const f = r.t;
      if (t.k === "auto" || t.k === "void" && explicit) return r.c;
      if (t.k === "int" || t.k === "enum") { if (f.k === "int" || f.k === "enum") return fits(f, t) ? r.c : t.bool ? `((${r.c}) ? 1 : 0)` : wrap(r.c, t); if (f.k === "float") { if (t.bool) return `((${r.c}) ? 1 : 0)`; return wrap(`$f2i(${r.c})`, t); } if (t.bool && (isPtr(f) || f.k === "fn" || f.k === "lib" || f.k === "String")) return `((${r.c}) ? 1 : 0)`; if (f.k === "null") return "0"; if (isPtr(f) && explicit) return `$p2i(${r.c})`; err(`invalid conversion from '${tname(f)}' to '${tname(t)}'`, line); }
      if (t.k === "float") { if (f.k === "int" || f.k === "enum") return t.bits === 32 && (f.bits > 24) ? `Math.fround(${r.c})` : r.c; if (f.k === "float") return t.bits === 32 && f.bits === 64 ? `Math.fround(${r.c})` : r.c; err(`cannot convert '${tname(f)}' to '${tname(t)}'`, line); }
      if (t.k === "ptr") { if (f.k === "null") return "null"; if (f.k === "int" && r.zero) return "null"; if (f.k === "arr") { const el = f.of; if (explicit && t.to.k !== "void" && el.k !== "struct" && t.to.k !== "struct" && (sizeOf(el) !== sizeOf(t.to) || (el.k === "float") !== (t.to.k === "float"))) return `$recast($P(${r.c}, 0), ${JSON.stringify(tag(el))}, ${JSON.stringify(tag(t.to))})`; return `$P(${r.c}, 0)`; } if (f.k === "ptr") { if (!explicit && f.to.k !== "void" && t.to.k !== "void" && tag(f.to) !== tag(t.to) && !(isInt(f.to) && isInt(t.to) && sizeOf(f.to) === sizeOf(t.to))) err(`invalid conversion from '${tname(f)}' to '${tname(t)}'`, line); if (explicit && f.to.k !== "void" && t.to.k !== "void" && (sizeOf(f.to) !== sizeOf(t.to) || (f.to.k === "float") !== (t.to.k === "float")) && f.to.k !== "struct" && t.to.k !== "struct") return `$recast(${r.c}, ${JSON.stringify(tag(f.to))}, ${JSON.stringify(tag(t.to))})`; return r.c; } if (f.k === "fn" && t.to.k === "void") return r.c; if (f.k === "String" && explicit) return `$P($cs(${r.c}), 0)`; if (f.k === "int" && explicit) return `$i2p(${r.c})`; err(`invalid conversion from '${tname(f)}' to '${tname(t)}'`, line); }
      if (t.k === "String") { if (f.k === "String") return r.c; if (r.lit != null) return JSON.stringify(r.lit); if (isPtr(f) && (f.k === "null" || isInt(f.k === "ptr" ? f.to : f.of))) return `$cstr(${f.k === "arr" ? `$P(${r.c},0)` : r.c})`; if (isArith(f) && explicit) return toStr(r); if (f.k === "int" && f.chr) return `String.fromCharCode(${r.c} & 255)`; if (isArith(f)) return toStr(r); err(`conversion from '${tname(f)}' to 'String' is ambiguous`, line); }
      if (t.k === "struct") { if (f.k === "struct" && (f.name === t.name || isBase(f.name, t.name))) return `$clone(${r.c})`; if (f.k === "list") return r.c; err(`no matching conversion from '${tname(f)}' to '${tname(t)}'`, line); }
      if (t.k === "fn") { if (f.k === "fn" || f.k === "null") return f.k === "null" ? "null" : r.c; if (f.k === "int" && r.zero) return "null"; err(`invalid conversion from '${tname(f)}' to function pointer`, line); }
      if (t.k === "lib" || t.k === "loose") { if (f.k === t.k && f.name === t.name) return r.c; if (f.k === "lib" && t.k === "lib" && env.types[t.name] && env.types[t.name].base === f.name) return r.c; if (t.k === "lib" && env.convert && env.convert(f, t)) return env.convert(f, t)(r.c); err(`conversion from '${tname(f)}' to non-scalar type '${tname(t)}' requested`, line); }
      if (t.k === "arr") { if (f.k === "arr") return r.c; err(`invalid array assignment`, line); }
      if (t.k === "void") return r.c; err(`cannot convert '${tname(f)}' to '${tname(t)}'`, line); }
    const isBase = (d, b) => { let S = ctx.structs.get(d); while (S && S.base) { if (S.base === b) return true; S = ctx.structs.get(S.base); } return false; };
    function toStr(r) { const t = r.t; if (t.k === "float") return `$fstr(${r.c}, 2)`; if (t.k === "int" && t.chr) return `String.fromCharCode((${r.c}) & 255)`; if (t.k === "int" && t.bool) return `String(${r.c})`; if (isInt(t)) return `String(${r.c})`; if (t.k === "String") return r.c; if (isPtr(t)) return `$cstr(${t.k === "arr" ? `$P(${r.c},0)` : r.c})`; err(`cannot convert '${tname(t)}' to String`, 0); }
    /* ---------- default value for a type */
    function zero(t, line, ctorArgs, fnS) { t = rt(t); switch (t.k) { case "int": case "enum": case "float": return "0"; case "ptr": case "fn": case "null": return "null"; case "String": return '""';
        case "arr": { if (t.n == null) err("array size missing", line); const ta = taName(t.of); if (ta) return `new ${ta}(${t.n})`; return `$fill(${t.n}, () => ${zero(t.of, line)})`; }
        case "struct": return `$new_${mang(t.name)}()`; case "loose": return `$loose(${JSON.stringify(t.name)})`;
        case "lib": return `$libNew(${JSON.stringify(t.name)}, [])`; case "auto": err("declaration of 'auto' variable requires an initializer", line); } err(`cannot create a variable of type '${tname(t)}'`, line); }
    const taName = (t) => { if (t.k === "int") { if (t.bits === 64) return null; return `${t.uns ? "Uint" : "Int"}${t.bits}Array`; } if (t.k === "enum") return "Int32Array"; if (t.k === "float") return `Float${t.bits}Array`; return null; };
    const mang = (s) => s.replace(/::/g, "__").replace(/[^\w]/g, "_");
    /* ---------- scopes */
    let scope = null, fnCtx = null; const pushScope = () => (scope = { vars: new Map(), up: scope }), popScope = () => (scope = scope.up);
    function lookupVar(name) { for (let s = scope; s; s = s.up) if (s.vars.has(name)) return s.vars.get(name); return null; }
    function declare(name, info, line) { if (scope.vars.has(name) && !scope.fnTop) err(`redeclaration of '${name}'`, line); scope.vars.set(name, info); return info; }
    /* ---------- expressions: ex(e) -> { c, t, [lit], [zero] } */
    function tmp() { const n = U("$t"); fnCtx.temps.push(n); return n; }
    function strConst(bytes) { const k = bytes.join(","); if (!strs.has(k)) { const nm = "$S" + strs.size; strs.set(k, nm); G.push(`const ${nm} = Uint8Array.from([${bytes.concat([0]).join(",")}]);`); } return strs.get(k); }
    function intLit(e) { const v = e.v; let t; if (e.lng >= 2) t = I(64, e.uns); else if (e.uns) t = e.lng ? ULONG : (v <= 2 ** IB - 1 ? UINT : v <= 0xffffffff ? ULONG : I(64, true));
      else if (e.lng) t = v <= 0x7fffffff ? LONG : (!e.dec && v <= 0xffffffff ? ULONG : I(64, false)); else if (v <= 2 ** (IB - 1) - 1) t = INT; else if (!e.dec && v <= 2 ** IB - 1) t = UINT; else if (v <= 0x7fffffff) t = LONG; else if (!e.dec && v <= 0xffffffff) t = ULONG; else t = I(64, false);
      return { c: String(v), t, zero: v === 0, cst: v }; }
    function typeOfExpr(e) { const save = { G: G.length, uid, temps: fnCtx ? fnCtx.temps.length : 0 }; const r = ex(e); G.length = save.G; if (fnCtx) fnCtx.temps.length = save.temps; return r.t; }
    function ex(e) { switch (e.k) {
        case "num": return e.fl ? { c: e.f32 || ctx.DB === 32 ? String(Math.fround(e.v)) : String(e.v), t: e.f32 ? FLT(32) : DBL } : intLit(e);
        case "chr": return { c: String(e.v > 127 && !ctx.charUns ? e.v - 256 : e.v), t: CHAR, cst: e.v };
        case "bool": return { c: String(e.v), t: BOOL, cst: e.v };
        case "null": return { c: "null", t: NULLT };
        case "str": { const nm = strConst(e.v); return { c: `$P(${nm}, 0)`, t: PTR(Object.assign({}, CHAR, { cst: true })), lit: new TextDecoder().decode(Uint8Array.from(e.v)) }; }
        case "this": if (!fnCtx || !fnCtx.cls) err("invalid use of 'this' outside a member function", e.line); return { c: `$P([$this], 0)`, t: PTR({ k: "struct", name: fnCtx.cls.name }), self: true };
        case "id": return idRef(e);
        case "cast": { const r = ex(e.e); const t = rt(e.t); if (t.k === "void") return { c: `(${r.c}, undefined)`, t: VOID }; return { c: cv(r, t, e.line, true), t }; }
        case "fcast": { const t = rt(e.t); if (t.k === "struct") return construct(t, e.args, e.line); if (t.k === "lib") return { c: `$libNew(${JSON.stringify(t.name)}, [${e.args.map((a) => ex(a).c).join(",")}])`, t }; if (t.k === "String") { if (!e.args.length) return { c: '""', t: STR }; const r = ex(e.args[0]); if (e.args.length > 1) { const b = ex(e.args[1]); if (r.t.k === "float") return { c: `$fstr(${r.c}, ${b.c})`, t: STR }; return { c: `$istr(${r.c}, ${b.c})`, t: STR }; } return { c: r.t.k === "float" ? `$fstr(${r.c}, 2)` : cv(r, STR, e.line, true), t: STR }; }
          if (e.args.length !== 1) err(`functional cast to '${tname(t)}' needs one argument`, e.line); return { c: cv(ex(e.args[0]), t, e.line, true), t }; }
        case "sizeofT": return { c: String(sizeOf(rt(e.t), e.line)), t: I(ctx.PB * 8, true) };
        case "sizeof": return { c: String(sizeOf(typeOfExpr(e.e), e.line)), t: I(ctx.PB * 8, true) };
        case "comma": { const a = ex(e.a), b = ex(e.b); return { c: `(${a.c}, ${b.c})`, t: b.t }; }
        case "cond": { const c = cond(ex(e.c), e.line); const a = ex(e.a), b = ex(e.b); let t; if (isArith(a.t) && isArith(b.t)) t = common(a.t, b.t); else if (a.t.k === "String" || b.t.k === "String") t = STR; else if (isPtr(a.t) || isPtr(b.t)) t = a.t.k === "null" ? b.t : a.t; else t = a.t;
          if (t.k === "arr") t = PTR(t.of); return { c: `(${c} ? ${cv(a, t, e.line)} : ${cv(b, t, e.line)})`, t }; }
        case "bin": return binop(e);
        case "un": return unop(e);
        case "pre": case "post": return incdec(e);
        case "assign": return assignE(e);
        case "idx": case "mem": { const l = lv(e); return { c: `(${l.setup.length ? l.setup.join(", ") + ", " : ""}${l.get})`, t: l.t, lvk: l }; }
        case "call": return call(e);
        case "lambda": return lambda(e);
        case "new": { const t = rt(e.t); if (t.k === "struct") { const r = construct(t, e.args, e.line); return { c: `$P([${r.c}], 0)`, t: PTR(t) }; } if (t.k === "lib") return { c: `$P([$libNew(${JSON.stringify(t.name)}, [${e.args.map((a) => ex(a).c).join(",")}])], 0)`, t: PTR(t) }; const v = e.args.length ? cv(ex(e.args[0]), t, e.line) : zero(t, e.line); return { c: `$P([${v}], 0)`, t: PTR(t) }; }
        case "newArr": { const t = rt(e.t); const n = cv(ex(e.n), INT, e.line); const ta = taName(t); return { c: ta ? `$P(new ${ta}(${n}), 0)` : `$P($fill(${n}, () => ${zero(t, e.line)}), 0)`, t: PTR(t) }; }
        case "delete": { ex(e.e); return { c: "undefined", t: VOID }; }
        case "list": return { c: "null", t: { k: "list" }, list: e };
      } err(`unsupported expression`, e.line); }
    function cond(r, line) { const t = r.t; if (t.k === "void") err("void value not ignored as it ought to be", line); if (t.k === "struct") err(`could not convert '${tname(t)}' to 'bool'`, line); if (t.k === "String") err("could not convert 'String' to 'bool'", line); if (t.k === "lib") return `$libTrue(${r.c})`; return `(${r.c})`; }
    function idRef(e) { const name = e.name; const v = lookupVar(name);
      if (v) return varRef(v, e);
      if (fnCtx && fnCtx.cls) { const f = findField(fnCtx.cls, name); if (f) return { c: `$this.${mang(f.name)}`, t: f.t, mem: true }; }
      if (globals.has(name)) return varRef(globals.get(name), e);
      const c = ctx.consts.get(name); if (c) return { c: String(c.v), t: c.t, zero: c.v === 0, cst: c.v };
      if (fns.has(name)) { const f = fns.get(name)[0]; return { c: f.js, t: { k: "fn", ret: f.ret, params: f.params.map((q) => q.t), fnName: name } }; }
      if (env.objs[name]) { const o = env.objs[name]; return { c: `$obj.${name}`, t: o.t }; }
      if (env.regs && env.regs[name]) return { c: `(yield* $reg.get(${JSON.stringify(name)}))`, t: env.regs[name].t, reg: name };
      if (env.funcs[name]) return { c: `$lfRef(${JSON.stringify(name)})`, t: { k: "fn", ret: VOID, params: [], lib: name } };
      err(`'${name}' was not declared in this scope${hint(name)}`, e.line); }
    function hint(name) { const h = env.hint && env.hint(name); if (h) return `; ${h}`; const cand = [...globals.keys(), ...fns.keys(), ...Object.keys(env.funcs), ...Object.keys(env.objs)]; const near = cand.find((c) => c.toLowerCase() === name.toLowerCase()); return near ? `; did you mean '${near}'?` : ""; }
    function varRef(v, e) { if (v.ref) return { c: `${v.js}.a[${v.js}.i]`, t: v.t }; if (v.cv != null && v.cst && isInt(v.t)) return { c: v.js, t: v.t, cst: v.cv, zero: v.cv === 0 }; return { c: v.js, t: v.t }; }
    /* lvalues: { t, setup: [...], get, set(v) } */
    function lv(e) { const line = e.line;
      switch (e.k) {
        case "id": { const v = lookupVar(e.name) || (!(fnCtx && fnCtx.cls && findField(fnCtx.cls, e.name)) && globals.get(e.name));
          if (v) { if (v.cst && !fnCtx?.initing) return Object.assign(lvSimple(v.ref ? `${v.js}.a[${v.js}.i]` : v.js, v.t), { cst: true, name: e.name }); return v.ref ? { t: v.t, setup: [], get: `${v.js}.a[${v.js}.i]`, set: (x) => `(${v.js}.a[${v.js}.i] = ${x})`, simple: true } : lvSimple(v.js, v.t); }
          if (fnCtx && fnCtx.cls) { const f = findField(fnCtx.cls, e.name); if (f) return lvSimple(`$this.${mang(f.name)}`, f.t); }
          if (env.regs && env.regs[e.name]) { const R = JSON.stringify(e.name); return { t: env.regs[e.name].t, setup: [], get: `(yield* $reg.get(${R}))`, set: (x) => `(yield* $reg.set(${R}, ${x}))`, simple: true }; }
          if (env.objs[e.name]) return { t: env.objs[e.name].t, setup: [], get: `$obj.${e.name}`, set: () => err("cannot assign to a library object", line), simple: true };
          if (ctx.consts.has(e.name)) err(`lvalue required as left operand of assignment ('${e.name}' is a constant)`, line);
          ex(e); err(`lvalue required`, line); }
        case "idx": { const b = ex(e.e), i = ex(e.i); let bt = b.t; if (isArith(bt) && (isPtr(i.t))) err("array subscript is not an integer", line);
          if (bt.k === "String") { const t1 = tmp(), t2 = tmp(); return { t: CHAR, setup: [`${t1} = ${b.c}`, `${t2} = ${cv(i, INT, line)}`], get: `$schr(${t1}, ${t2})`, set: () => err("use setCharAt() to change a String", line) }; }
          if (bt.k === "lib" || bt.k === "loose") { const t1 = tmp(), t2 = tmp(); return { t: env.idxType ? env.idxType(bt) : I(8, true), setup: [`${t1} = ${b.c}`, `${t2} = ${i.c}`], get: `$libIdx(${t1}, ${t2})`, set: (x) => `$libIdxSet(${t1}, ${t2}, ${x})` }; }
          if (!isInt(i.t) && i.t.k !== "int") err("array subscript is not an integer", line);
          if (bt.k === "arr") { const t1 = tmp(), t2 = tmp(); return { t: bt.of, setup: [`${t1} = ${b.c}`, `${t2} = ${i.c}`], get: `$ix(${t1}, ${t2})`, set: (x) => `$sx(${t1}, ${t2}, ${x})`, arr: t1, ix: t2 }; }
          if (bt.k === "ptr") { if (bt.to.k === "void") err("'void*' is not a pointer-to-object type", line); const t1 = tmp(), t2 = tmp(); return { t: bt.to, setup: [`${t1} = $pd(${b.c})`, `${t2} = ${t1}.i + (${i.c})`], get: `$ix(${t1}.a, ${t2})`, set: (x) => `$sx(${t1}.a, ${t2}, ${x})`, arr: `${t1}.a`, ix: t2 }; }
          err(`invalid types '${tname(bt)}[${tname(i.t)}]' for array subscript`, line); }
        case "mem": { let b = ex(e.e); let st = b.t; if (e.arrow) { if (st.k !== "ptr") err(`base operand of '->' has non-pointer type '${tname(st)}'`, line); if (b.self) b = { c: "$this", t: st.to }; else { b = { c: `$deref(${b.c})`, t: st.to }; } st = b.t; } else if (st.k === "ptr") err(`request for member '${e.name}' in '${tname(st)}', which is of pointer type (maybe you meant to use '->'?)`, line);
          if (st.k === "struct") { const S = ctx.structs.get(st.name); const f = findField(S, e.name); if (!f) { if (findMethod(S, e.name)) err(`invalid use of member function '${e.name}' (did you forget the '()' ?)`, line); err(`'${st.name}' has no member named '${e.name}'`, line); }
            const t1 = /^[\w$.]+$/.test(b.c) ? null : tmp(); const base = t1 || b.c; return { t: f.t, setup: t1 ? [`${t1} = ${b.c}`] : [], get: `${base}.${mang(f.name)}`, set: (x) => `(${base}.${mang(f.name)} = ${x})` }; }
          if (st.k === "loose") { const ft = env.looseField(st.name, e.name, line); const t1 = /^[\w$.]+$/.test(b.c) ? null : tmp(); const base = t1 || b.c; const k = JSON.stringify(e.name);
            if (ft.k === "loose") return { t: ft, setup: t1 ? [`${t1} = ${b.c}`] : [], get: `$lzSub(${base}, ${k}, ${JSON.stringify(ft.name)})`, set: (x) => `(${base}[${k}] = ${x})` };
            return { t: ft, setup: t1 ? [`${t1} = ${b.c}`] : [], get: `(${base}[${k}] ?? ${ft.k === "ptr" || ft.k === "fn" ? "null" : "0"})`, set: (x) => `(${base}[${k}] = ${x})` }; }
          if (st.k === "lib") { const L = env.types[st.name]; if (L.fields && L.fields[e.name]) { const t1 = tmp(); return { t: L.fields[e.name], setup: [`${t1} = ${b.c}`], get: `${t1}.${e.name}`, set: (x) => `(${t1}.${e.name} = ${x})` }; } err(`'${st.name}' has no member named '${e.name}'`, line); }
          err(`request for member '${e.name}' in something not a structure or class ('${tname(st)}')`, line); }
        case "un": if (e.op === "*") { const b = ex(e.e); if (b.t.k === "arr") { const t1 = tmp(); return { t: b.t.of, setup: [`${t1} = ${b.c}`], get: `$ix(${t1}, 0)`, set: (x) => `$sx(${t1}, 0, ${x})`, arr: t1, ix: "0" }; } if (b.t.k !== "ptr") err(`invalid type argument of unary '*' (have '${tname(b.t)}')`, line); if (b.t.to.k === "void") err("'void*' is not a pointer-to-object type", line); if (b.t.to.k === "fn") return { t: b.t.to, setup: [], get: b.c, set: () => err("cannot assign to a function", line) }; const t1 = tmp(); return { t: b.t.to, setup: [`${t1} = $pd(${b.c})`], get: `$ix(${t1}.a, ${t1}.i)`, set: (x) => `$sx(${t1}.a, ${t1}.i, ${x})`, arr: `${t1}.a`, ix: `${t1}.i` }; } break;
        case "assign": { const r = assignE(e); const l = lv(e.a); return { t: l.t, setup: [...l.setup.map(() => "0")], get: `(${r.c}, ${l.get})`, set: l.set }; }
        case "pre": { const r = incdec(e); const l = lv(e.e); return { t: l.t, setup: [], get: `(${r.c}, ${l.get})`, set: l.set }; }
        case "cond": break;
      }
      err("lvalue required as left operand of assignment", line); }
    const lvSimple = (js, t) => ({ t, setup: [], get: js, set: (x) => `(${js} = ${x})`, simple: true });
    const seq = (l, body) => (l.setup.length ? `(${l.setup.join(", ")}, ${body})` : `(${body})`);
    function storeConv(r, t, line) { if (t.k === "struct") { if (r.t.k === "list") return { list: r.list }; } return cv(r, t, line); }
    function assignE(e) { const line = e.line; const l = lv(e.a); if (l.cst) err(`assignment of read-only variable '${l.name}'`, line); if (l.t.k === "arr") err(`invalid array assignment`, line); if (l.t.k === "lib" && e.op === "=") { const r = ex(e.b); if (env.libAssign) return { c: seq(l, `$libAssign(${l.get}, ${r.c})`), t: l.t }; err("cannot assign library objects", line); }
      if (e.op === "=") { if (e.b.k === "list") { if (l.t.k === "struct") { const v = initList(l.t, e.b, line); return { c: seq(l, `$scopy(${l.get}, ${v})`), t: l.t }; } err("assigning an initializer list is only allowed to structs", line); }
        const r = ex(e.b); if (l.t.k === "struct") { if (r.t.k !== "struct" || (r.t.name !== l.t.name && !isBase(r.t.name, l.t.name))) err(`no match for 'operator=' (operand types are '${tname(l.t)}' and '${tname(r.t)}')`, line); return { c: seq(l, `$scopy(${l.get}, ${r.c})`), t: l.t }; }
        if (l.t.k === "loose" && r.t.k === "loose") return { c: seq(l, `$scopy(${l.get}, ${r.c})`), t: l.t };
        return { c: seq(l, l.set(cv(r, l.t, line))), t: l.t }; }
      const op = e.op.slice(0, -1); const cur = { c: l.get, t: l.t }; const r = ex(e.b);
      if (l.t.k === "String") { if (op !== "+") err(`no match for 'operator${e.op}' with String`, line); return { c: seq(l, l.set(`${l.get} + ${toStrAny(r, line)}`)), t: STR }; }
      if (l.t.k === "ptr" && (op === "+" || op === "-")) { if (!isInt(r.t)) err("invalid operands to pointer arithmetic", line); return { c: seq(l, l.set(`$padd(${l.get}, ${op === "-" ? "-" : ""}(${r.c}))`)), t: l.t }; }
      const res = arith(op, cur, r, line); return { c: seq(l, l.set(cv(res, l.t, line))), t: l.t }; }
    const toStrAny = (r, line) => (r.t.k === "String" ? r.c : r.lit != null ? JSON.stringify(r.lit) : toStr(r));
    function incdec(e) { const l = lv(e.e); if (l.cst) err(`increment of read-only variable '${l.name}'`, e.line); const d = e.op === "++" ? "+" : "-";
      if (l.t.k === "ptr") { const nv = `$padd(${l.get}, ${d}1)`; if (e.k === "pre") return { c: seq(l, l.set(nv)), t: l.t }; const o = tmp(); return { c: seq(l, `${o} = ${l.get}, ${l.set(`$padd(${o}, ${d}1)`)}, ${o}`), t: l.t }; }
      if (!isArith(l.t)) err(`no match for 'operator${e.op}' (operand type is '${tname(l.t)}')`, e.line);
      const nv = l.t.k === "float" ? (l.t.bits === 32 ? `Math.fround(${l.get} ${d} 1)` : `(${l.get} ${d} 1)`) : wrap(`${l.get} ${d} 1`, l.t.k === "enum" ? INT : l.t);
      if (e.k === "pre") return { c: seq(l, l.set(nv)), t: l.t }; const o = tmp(); const nv2 = nv.split(l.get).join(o); return { c: seq(l, `${o} = ${l.get}, ${l.set(nv2)}, ${o}`), t: l.t }; }
    function unop(e) { const line = e.line;
      if (e.op === "&") return addrOf(e.e, line);
      if (e.op === "*") { const l = lv(e); return { c: seq(l, l.get), t: l.t, lvk: l }; }
      const r = ex(e.e);
      if (e.op === "!") { return { c: `(${cond(r, line)} ? 0 : 1)`, t: BOOL }; }
      if (!isArith(r.t)) err(`wrong type argument to unary ${e.op === "-" ? "minus" : e.op === "+" ? "plus" : "complement"} ('${tname(r.t)}')`, line);
      if (e.op === "~") { if (r.t.k === "float") err("wrong type argument to bit-complement", line); const t = promote(r.t); return { c: t.bits === 64 ? `$bnot64(${r.c}, ${t.uns})` : wrap(`~(${r.c})`, t), t, cst: r.cst != null ? ~r.cst : null }; }
      if (e.op === "+") return { c: r.c, t: promote(r.t) };
      if (r.t.k === "float") return { c: `(-(${r.c}))`, t: r.t }; const t = promote(r.t); return { c: t.bits === 64 ? `(-(${r.c}))` : wrap(`-(${r.c})`, t), t, cst: r.cst != null ? -r.cst : null }; }
    function addrOf(x, line) { // &x
      if (x.k === "id") { const v = lookupVar(x.name) || globals.get(x.name); if (!v) { if (fns.has(x.name)) return idRef(x); if (fnCtx && fnCtx.cls && findField(fnCtx.cls, x.name)) return addrOf({ k: "mem", e: { k: "this", line }, name: x.name, arrow: true, line }, line); if (env.objs[x.name]) return { c: `$P([$obj.${x.name}], 0)`, t: PTR(env.objs[x.name].t) }; if (env.funcs[x.name]) return idRef(x); err(`'${x.name}' was not declared in this scope`, line); }
        if (v.t.k === "arr") return { c: `$P(${v.js}, 0)`, t: PTR(v.t), arrPtr: true };
        if (v.ref) return { c: v.js, t: PTR(v.t) };
        if (v.t.k === "struct" || v.t.k === "lib" || v.t.k === "loose") return { c: `$P([${v.js}], 0)`, t: PTR(v.t) };
        if (v.t.k === "fn") return { c: v.js, t: v.t };
        return { c: `$P({ get 0() { return ${v.js}; }, set 0($v) { ${v.js} = $v; }, length: 1, $sz: ${sizeOf(v.t)}${v.t.k === "float" ? ", $f: true" : ""} }, 0)`, t: PTR(v.t) }; }
      const l = lv(x);
      if (l.arr) return { c: seq(l, `$P(${l.arr}, ${l.ix})`), t: PTR(l.t) };
      if (l.t.k === "struct" || l.t.k === "lib" || l.t.k === "loose") return { c: seq(l, `$P([${l.get}], 0)`), t: PTR(l.t) };
      return { c: seq(l, `$P({ get 0() { return ${l.get}; }, set 0($v) { ${l.set("$v")}; }, length: 1, $sz: ${sizeOf(l.t)}${l.t.k === "float" ? ", $f: true" : ""} }, 0)`), t: PTR(l.t) }; }
    function arith(op, a, b, line) { const ta = a.t, tb = b.t;
      if (!isArith(ta) || !isArith(tb)) err(`invalid operands to binary ${op} (have '${tname(ta)}' and '${tname(tb)}')`, line);
      if (op === "<<" || op === ">>") { if (ta.k === "float" || tb.k === "float") err(`invalid operands to binary ${op} (have '${tname(ta)}' and '${tname(tb)}')`, line); const t = promote(ta); const sh = `(${b.c})`;
        if (t.bits === 64) return { c: op === "<<" ? `$shl64(${a.c}, ${sh}, ${t.uns})` : `$shr64(${a.c}, ${sh})`, t };
        if (op === "<<") return { c: t.bits === 32 ? (t.uns ? `((${a.c} << ${sh}) >>> 0)` : `(${a.c} << ${sh})`) : wrap(`${a.c} << ${sh}`, t), t }; return { c: t.uns && t.bits === 32 ? `(${a.c} >>> ${sh})` : `(${a.c} >> ${sh})`, t }; }
      const t = common(ta, tb); const A = cv(a, t, line), B = cv(b, t, line);
      if (t.k === "float") { if (op === "%") err("invalid operands to binary % (have 'float')", line); if (["&", "|", "^"].includes(op)) err(`invalid operands to binary ${op} (have '${tname(t)}')`, line); const c = `(${A} ${op} ${B})`; return { c: t.bits === 32 ? `Math.fround${c}` : c, t }; }
      switch (op) { case "+": case "-": return { c: t.bits === 64 ? `(${A} ${op} ${B})` : wrap(`${A} ${op} ${B}`, t), t };
        case "*": return { c: t.bits === 64 ? `(${A} * ${B})` : t.bits === 32 ? (t.uns ? `(Math.imul(${A}, ${B}) >>> 0)` : `Math.imul(${A}, ${B})`) : wrap(`${A} * ${B}`, t), t };
        case "/": return { c: `$div(${A}, ${B}, ${t.bits}, ${t.uns})`, t }; case "%": return { c: `$mod(${A}, ${B})`, t };
        case "&": case "|": case "^": return { c: t.bits === 64 ? `$bit64("${op}", ${A}, ${B}, ${t.uns})` : t.uns && t.bits === 32 ? `((${A} ${op} ${B}) >>> 0)` : `(${A} ${op} ${B})`, t }; }
      err(`bad operator ${op}`, line); }
    function binop(e) { const line = e.line, op = e.op;
      if (op === "&&" || op === "||") { const a = ex(e.a), b = ex(e.b); return { c: `((${cond(a, line)} ${op} ${cond(b, line)}) ? 1 : 0)`, t: BOOL }; }
      const a = ex(e.a), b = ex(e.b);
      // String concatenation and comparison
      if (a.t.k === "String" || b.t.k === "String") { if (op === "+") { return { c: `(${toStrAny(a, line)} + ${toStrAny(b, line)})`, t: STR }; }
        if (["==", "!=", "<", ">", "<=", ">="].includes(op)) { const A = a.t.k === "String" ? a.c : toStrAny(a, line), B = b.t.k === "String" ? b.c : toStrAny(b, line); return { c: `((${A} ${op === "==" ? "===" : op === "!=" ? "!==" : op} ${B}) ? 1 : 0)`, t: BOOL }; } err(`no match for 'operator${op}' (operand types are '${tname(a.t)}' and '${tname(b.t)}')`, line); }
      // pointer arithmetic / comparison
      if (isPtr(a.t) || isPtr(b.t) || a.t.k === "fn" || b.t.k === "fn") {
        if (op === "+" || op === "-") { if (isPtr(a.t) && isInt(b.t)) { const pa = a.t.k === "arr" ? `$P(${a.c}, 0)` : a.c; return { c: `$padd(${pa}, ${op === "-" ? "-" : ""}(${b.c}))`, t: PTR(a.t.k === "arr" ? a.t.of : a.t.to) }; } if (op === "+" && isInt(a.t) && isPtr(b.t)) { const pb = b.t.k === "arr" ? `$P(${b.c}, 0)` : b.c; return { c: `$padd(${pb}, ${a.c})`, t: PTR(b.t.k === "arr" ? b.t.of : b.t.to) }; } if (op === "-" && isPtr(a.t) && isPtr(b.t)) return { c: `$pdiff(${a.t.k === "arr" ? `$P(${a.c},0)` : a.c}, ${b.t.k === "arr" ? `$P(${b.c},0)` : b.c})`, t: I(ctx.PB * 8, false) }; }
        if (["==", "!=", "<", ">", "<=", ">="].includes(op)) { const P = (r) => (r.t.k === "arr" ? `$P(${r.c}, 0)` : r.t.k === "int" && r.zero ? "null" : r.c); if (isArith(a.t) && !a.zero || isArith(b.t) && !b.zero) err(`comparison between pointer and integer`, line); return { c: `($pcmp("${op}", ${P(a)}, ${P(b)}) ? 1 : 0)`, t: BOOL }; }
        err(`invalid operands to binary ${op} (have '${tname(a.t)}' and '${tname(b.t)}')`, line); }
      if (a.t.k === "struct" || b.t.k === "struct") err(`no match for 'operator${op}' (operand types are '${tname(a.t)}' and '${tname(b.t)}')`, line);
      if (["==", "!=", "<", ">", "<=", ">="].includes(op)) { if (!isArith(a.t) || !isArith(b.t)) err(`invalid operands to binary ${op} (have '${tname(a.t)}' and '${tname(b.t)}')`, line); const t = common(a.t, b.t); const jop = op === "==" ? "===" : op === "!=" ? "!==" : op; if (env.warnSign && t.k === "int" && t.uns && ((!a.t.uns && a.cst != null && a.cst < 0) || (!b.t.uns && b.cst != null && b.cst < 0))) env.warnSign(line); return { c: `((${cv(a, t, line)} ${jop} ${cv(b, t, line)}) ? 1 : 0)`, t: BOOL }; }
      const r = arith(op, a, b, line); if (a.cst != null && b.cst != null && isInt(r.t) && (op === "*" || op === "+" || op === "-" || op === "<<")) { const exact = op === "*" ? a.cst * b.cst : op === "+" ? a.cst + b.cst : op === "-" ? a.cst - b.cst : a.cst * 2 ** b.cst; const lim = r.t.uns ? 2 ** r.t.bits - 1 : 2 ** (r.t.bits - 1) - 1; if ((exact > lim || exact < (r.t.uns ? 0 : -lim - 1)) && r.t.bits < 64 && env.warnOverflow) env.warnOverflow(line, exact, r.t); r.cst = exact; } return r; }
    /* initialisers */
    function initList(t, L, line) { t = rt(t); const items = L.items;
      if (t.k === "arr") { if (t.of.k === "int" && t.of.chr === undefined && false) return ""; const n = t.n; const ta = taName(t.of); if (items.length > n) err("too many initializers for array", line);
        const vals = []; let pos = 0; for (const it of items) { if (it.k === "desig") { pos = fold(it.ix); vals[pos++] = it.v.k === "list" ? initList(t.of, it.v, line) : cv(ex(it.v), t.of, line); } else vals[pos++] = it.k === "list" ? initList(t.of, it, line) : t.of.k === "struct" ? cv(ex(it), t.of, line) : cv(ex(it), t.of, line); }
        if (ta) return `$farr(${ta}, ${n}, [${vals.map((v) => v == null ? 0 : v).join(",")}])`; return `$fill(${n}, ($k) => [${vals.map((v) => v == null ? "undefined" : v).join(",")}][$k] ?? ${zero(t.of, line)})`; }
      if (t.k === "struct") { const S = ctx.structs.get(t.name); const fs = allFields(S); const parts = []; let k = 0; for (const it of items) { if (it.k === "desig") { const f = fs.find((q) => q.name === it.f); if (!f) err(`'${t.name}' has no member named '${it.f}'`, line); parts.push(`o.${mang(f.name)} = ${it.v.k === "list" ? initList(f.t, it.v, line) : storeV(f.t, it.v, line)};`); k = fs.indexOf(f) + 1; continue; } const f = fs[k++]; if (!f) err(`too many initializers for '${t.name}'`, line); parts.push(`o.${mang(f.name)} = ${it.k === "list" ? initList(f.t, it, line) : storeV(f.t, it, line)};`); }
        if (S.ctors.length && !S.isAggregate) { /* class with constructor: brace init calls constructor */ const r = construct(t, items, line); return r.c; } return `((o) => { ${parts.join(" ")} return o; })($new_${mang(t.name)}())`; }
      if (t.k === "loose") { const parts = []; for (const it of items) { if (it.k !== "desig" || it.f == null) continue; const ft = env.looseField(t.name, it.f, line); parts.push(`o[${JSON.stringify(it.f)}] = ${it.v.k === "list" ? initList(ft, it.v, line) : ft.k === "loose" ? ex(it.v).c : cv(ex(it.v), ft, line)};`); }
        if (!parts.length) return `$loose(${JSON.stringify(t.name)})`; return `((o) => { ${parts.join(" ")} return o; })($loose(${JSON.stringify(t.name)}))`; }
      if (items.length === 1) return cv(ex(items[0]), t, line); if (!items.length) return zero(t, line); err(`scalar object requires one element in initializer`, line); }
    function storeV(t, e, line) { if (t.k === "arr" && e.k === "str") return strArr(t, e, line); return cv(ex(e), t, line); }
    function strArr(t, e, line) { const n = t.n == null ? e.v.length + 1 : t.n; if (e.v.length > n) err(`initializer-string for array of chars is too long`, line); return `$farr(${taName(t.of)}, ${n}, [${e.v.join(",")}])`; }
    function initVal(t, init, line, ctor) { t = rt(t);
      if (ctor) { if (t.k === "struct") return construct(t, ctor, line).c; if (t.k === "lib") return `$libNew(${JSON.stringify(t.name)}, [${ctor.map((a) => ex(a).c).join(",")}])`; if (ctor.length === 1) return cv(ex(ctor[0]), t, line); err(`invalid initialisation`, line); }
      if (!init) { if (t.k === "struct") { const S = ctx.structs.get(t.name); const c0 = S.ctors.find((c) => c.params.every((q) => q.def)); if (S.ctors.length && !c0) err(`no matching function for call to '${t.name}::${t.name}()'`, line); if (S.ctors.length) return construct(t, [], line).c; } return zero(t, line); }
      if (init.k === "list") { if (t.k === "arr" && t.n == null) t.n = init.items.length; if (t.k === "lib") return `$libNew(${JSON.stringify(t.name)}, [${init.items.map((a) => ex(a).c).join(",")}])`; return initList(t, init, line); }
      if (t.k === "arr") { if (init.k === "str" && isInt(t.of)) { if (t.n == null) t.n = init.v.length + 1; return strArr(t, init, line); } err(`array must be initialized with a brace-enclosed initializer`, line); }
      if (t.k === "struct") { const r = ex(init); if (r.t.k === "struct" && (r.t.name === t.name || isBase(r.t.name, t.name))) return `$clone(${r.c})`; return construct(t, [init], line).c; }
      if (t.k === "lib") { const r = ex(init); if (r.t.k === "lib" && r.t.name === t.name) return r.c; return `$libNew(${JSON.stringify(t.name)}, [${r.c}])`; }
      const r = ex(init); return cv(r, t, line); }
    /* ---------- functions and calls */
    function argScore(p, a) { const pt = p.t, at = a.t; if (p.ref) { return tag(pt) === tag(at) ? 3 : isArith(pt) && isArith(at) ? 0 : -9; } if (tag(pt) === tag(at)) return 3; if (isArith(pt) && isArith(at)) return (pt.k === at.k) ? 2 : 1; if (pt.k === "ptr" && (at.k === "arr" && (tag(at.of) === tag(pt.to) || pt.to.k === "void") || at.k === "null" || at.zero || (at.k === "ptr" && (pt.to.k === "void" || tag(at.to) === tag(pt.to) || (isInt(at.to) && isInt(pt.to) && sizeOf(at.to) === sizeOf(pt.to)))))) return 2; if (pt.k === "String" && (at.k === "String" || isPtr(at))) return 1; if (pt.k === "fn" && (at.k === "fn" || at.k === "null")) return 2; if (pt.k === "struct" && at.k === "struct" && (pt.name === at.name || isBase(at.name, pt.name))) return 2; if (pt.k === at.k && (pt.k === "lib" || pt.k === "loose") && pt.name === at.name) return 3; if (pt.k === "ptr" && at.k === "ptr" && pt.to.k === "struct" && at.to.k === "struct" && isBase(at.to.name, pt.to.name)) return 1; return -9; }
    function pick(list, args, name, line) { let best = null, bs = -1e9; for (const f of list) { const np = f.params.filter((q) => !q.va).length, va = f.params.some((q) => q.va); const need = f.params.filter((q) => !q.va && !q.def).length; if (args.length < need || (!va && args.length > np)) continue; let s = 0; for (let i = 0; i < Math.min(np, args.length); i++) s += argScore(f.params[i], args[i]); if (s > bs) { bs = s; best = f; } }
      if (!best) err(`no matching function for call to '${name}(${args.map((a) => tname(a.t)).join(", ")})'${list.length ? `; candidate: ${name}(${list[0].params.map((q) => tname(q.t)).join(", ")})` : ""}`, line);
      if (bs < -5) { const i = best.params.findIndex((q, k) => k < args.length && argScore(q, args[k]) < -5); const q = best.params[i]; err(`cannot convert '${tname(args[i].t)}' to '${tname(q.t)}${q.ref ? "&" : ""}' for argument ${i + 1} to '${name}'`, line); } return best; }
    function passArgs(f, argEs, args, line) { const out = []; f.params.forEach((q, i) => { if (q.va) return; if (i < args.length) { if (q.ref) { if (q.cst && !isLv(argEs[i])) { out.push(`$P([${cv(args[i], q.t, line)}], 0)`); return; } const p = addrOf(argEs[i], line); if (rt(q.t).k === "struct" || q.t.k === "lib" || q.t.k === "loose") { const l = argEs[i]; const r = ex(l); out.push(`$P([${r.c}], 0)`); return; } out.push(p.c); return; } if (q.t.k === "struct" && args[i].t.k === "list") { out.push(initList(q.t, argEs[i], line)); return; } out.push(cv(args[i], q.t, line)); } else { const d = q.def; out.push(q.ref ? `$P([${cv(ex(d), q.t, line)}], 0)` : cv(ex(d), q.t, line)); } }); return out; }
    const isLv = (e) => ["id", "idx", "mem"].includes(e.k) || (e.k === "un" && e.op === "*");
    function call(e) { const line = e.line, f = e.f;
      // method call on an object
      if (f.k === "mem") { let o = ex(f.e); let ot = o.t; let base = o.c;
        if (f.arrow) { if (ot.k !== "ptr") err(`base operand of '->' is not a pointer`, line); base = o.self ? "$this" : `$deref(${o.c})`; ot = ot.to; } else if (ot.k === "ptr") err(`request for member '${f.name}' in pointer type '${tname(ot)}' (maybe you meant to use '->'?)`, line);
        if (ot.k === "String") return stringMethod(f, o, base, e.args, line);
        if (ot.k === "struct") { const S = ctx.structs.get(ot.name); const fm = findMethod(S, f.name); if (!fm) { const fld = findField(S, f.name); if (fld && fld.t.k === "fn") { const args = e.args.map(ex); return { c: `(yield* $callp(${base}.${mang(fld.name)}, [${args.map((a, i) => cv(a, fld.t.params[i] || a.t, line)).join(",")}]))`, t: fld.t.ret }; } err(`'${ot.name}' has no member named '${f.name}'`, line); } const args = e.args.map(ex); const m = pick(fm.list, args, `${ot.name}::${f.name}`, line); if (m.isStatic) return { c: `(yield* ${m.js}(${passArgs(m, e.args, args, line).join(", ")}))`, t: m.ret }; const ob = /^[\w$.]+$/.test(base) ? base : null; return { c: `(yield* ${m.js}(${base}${passArgs(m, e.args, args, line).map((x) => ", " + x).join("")}))`, t: retT(m) }; }
        if (ot.k === "lib") return libMethod(ot, base, f.name, e.args, line);
        if (ot.k === "loose") err(`'${ot.name}' has no member function '${f.name}'`, line);
        err(`request for member '${f.name}' in '${tname(ot)}', which is of non-class type`, line); }
      if (f.k === "id") { const name = f.name;
        // static method Class::name
        if (name.includes("::")) { const [cn, mn] = name.split("::"); const S = ctx.structs.get(cn); if (S) { const fm = findMethod(S, mn); if (fm) { const args = e.args.map(ex); const m = pick(fm.list, args, name, line); if (fnCtx && fnCtx.cls && !m.isStatic) return { c: `(yield* ${m.js}($this${passArgs(m, e.args, args, line).map((x) => ", " + x).join("")}))`, t: retT(m) }; return { c: `(yield* ${m.js}(${passArgs(m, e.args, args, line).join(", ")}))`, t: retT(m) }; } } }
        const v = lookupVar(name) || (!(fnCtx && fnCtx.cls && (findField(fnCtx.cls, name) || findMethod(fnCtx.cls, name))) && globals.get(name));
        if (v) { if (v.t.k === "fn" || (v.t.k === "ptr" && v.t.to.k === "fn")) { const ft = v.t.k === "fn" ? v.t : v.t.to; const args = e.args.map(ex); return { c: `(yield* $callp(${v.ref ? `${v.js}.a[${v.js}.i]` : v.js}, [${args.map((a, i) => (ft.params[i] ? cv(a, ft.params[i], line) : a.c)).join(",")}]))`, t: ft.ret }; } if (v.t.k === "lib") return libMethod(v.t, v.js, "operator()", e.args, line); err(`'${name}' cannot be used as a function`, line); }
        if (fnCtx && fnCtx.cls) { const fm = findMethod(fnCtx.cls, name); if (fm) { const args = e.args.map(ex); const m = pick(fm.list, args, name, line); if (m.isStatic) return { c: `(yield* ${m.js}(${passArgs(m, e.args, args, line).join(", ")}))`, t: retT(m) }; return { c: `(yield* ${m.js}($this${passArgs(m, e.args, args, line).map((x) => ", " + x).join("")}))`, t: retT(m) }; } const fld = findField(fnCtx.cls, name); if (fld && fld.t.k === "fn") { const args = e.args.map(ex); return { c: `(yield* $callp($this.${mang(name)}, [${args.map((a) => a.c).join(",")}]))`, t: fld.t.ret }; } }
        if (fns.has(name)) { const args = e.args.map(ex); const m = pick(fns.get(name), args, name, line); m.used = true; return { c: `(yield* ${m.js}(${passArgs(m, e.args, args, line).join(", ")}))`, t: retT(m) }; }
        if (env.funcs[name]) return libCall(name, e.args, line);
        if (ctx.structs.has(name)) return construct({ k: "struct", name }, e.args, line);
        err(`'${name}' was not declared in this scope${hint(name)}`, line); }
      const fr = ex(f); if (fr.t.k === "fn") { const args = e.args.map(ex); return { c: `(yield* $callp(${fr.c}, [${args.map((a, i) => (fr.t.params[i] ? cv(a, fr.t.params[i], line) : a.c)).join(",")}]))`, t: fr.t.ret }; }
      if (fr.t.k === "ptr" && fr.t.to.k === "fn") { const args = e.args.map(ex); return { c: `(yield* $callp($deref(${fr.c}), [${args.map((a) => a.c).join(",")}]))`, t: fr.t.to.ret }; }
      err(`expression cannot be used as a function`, line); }
    const retT = (m) => (m.retRef ? m.ret : m.ret);
    function libArgs(args, line) { return args.map((a) => { const r = ex(a); if (r.t.k === "arr") return { c: `$P(${r.c}, 0)`, t: PTR(r.t.of), lit: r.lit }; if (r.t.k === "void") err("invalid use of void expression", line); return r; }); }
    function libCall(name, argEs, line) { const F = env.funcs[name]; const args = libArgs(argEs, line); const tags = args.map((a) => tag(a.t)); if (F.check) F.check(args, line, err, argEs);
      let ret = typeof F.ret === "function" ? F.ret(args.map((a) => a.t), ctx) : F.ret; ret = ret || VOID;
      const refs = F.refArgs ? F.refArgs.map((k) => (argEs[k] ? addrOf(argEs[k], line).c : "null")) : null;
      const argc = args.map((a, i) => (F.conv && F.conv[i] ? cv(a, F.conv[i], line) : a.c)); if (refs) F.refArgs.forEach((k, j) => { if (k < argc.length) argc[k] = refs[j]; });
      const call = `$lf.${mang(name)}([${argc.join(", ")}], ${tyRef(tags)}, ${line})`; return { c: F.gen ? `(yield* ${call})` : call, t: ret }; }
    function libMethod(ot, base, name, argEs, line) { const L = env.types[ot.name]; const M = env.methodOf(ot.name, name); if (!M) err(`'${ot.name}' has no member named '${name}'${env.hintM ? env.hintM(ot.name, name) : ""}`, line); const args = libArgs(argEs, line); if (M.check) M.check(args, line, err, argEs); const tags = args.map((a) => tag(a.t));
      let ret = typeof M.ret === "function" ? M.ret(args.map((a) => a.t), ctx) : M.ret; ret = ret || VOID; const refs = M.refArgs ? M.refArgs.map((k) => (argEs[k] ? addrOf(argEs[k], line).c : "null")) : null;
      const argc = args.map((a, i) => (M.conv && M.conv[i] ? cv(a, M.conv[i], line) : a.c)); if (refs) M.refArgs.forEach((k, j) => { if (k < argc.length) argc[k] = refs[j]; }); void L;
      const call = `$lm(${base}, ${JSON.stringify(name)}, [${argc.join(", ")}], ${tyRef(tags)}, ${line})`; return { c: M.gen ? `(yield* ${call})` : call, t: ret }; }
    function stringMethod(f, o, base, argEs, line) { const args = argEs.map(ex); const a = (i, t) => cv(args[i], t || INT, line); const n = f.name; const l = () => { const L2 = lv(f.e); return L2; };
      const mut = (expr) => { const L2 = l(); return { c: seq(L2, L2.set(expr(L2.get))), t: VOID }; };
      switch (n) { case "length": return { c: `${base}.length`, t: UINT }; case "charAt": return { c: `$schr(${base}, ${a(0)})`, t: CHAR }; case "substring": return { c: args.length > 1 ? `${base}.substring(${a(0)}, ${a(1)})` : `${base}.substring(${a(0)})`, t: STR };
        case "indexOf": return { c: `${base}.indexOf(${args[0].t.k === "int" && args[0].t.chr ? `String.fromCharCode(${args[0].c})` : cv(args[0], STR, line)}${args[1] ? ", " + a(1) : ""})`, t: INT }; case "lastIndexOf": return { c: `${base}.lastIndexOf(${args[0].t.chr ? `String.fromCharCode(${args[0].c})` : cv(args[0], STR, line)})`, t: INT };
        case "toInt": return { c: `$atol(${base})`, t: LONG }; case "toFloat": case "toDouble": return { c: `$atof(${base})`, t: FLT(32) }; case "c_str": return { c: `$P($cs(${base}), 0)`, t: PTR(CHAR) };
        case "equals": return { c: `((${base} === ${cv(args[0], STR, line)}) ? 1 : 0)`, t: BOOL }; case "equalsIgnoreCase": return { c: `((${base}.toLowerCase() === ${cv(args[0], STR, line)}.toLowerCase()) ? 1 : 0)`, t: BOOL };
        case "startsWith": return { c: `(${base}.startsWith(${cv(args[0], STR, line)}) ? 1 : 0)`, t: BOOL }; case "endsWith": return { c: `(${base}.endsWith(${cv(args[0], STR, line)}) ? 1 : 0)`, t: BOOL }; case "compareTo": return { c: `$scmp(${base}, ${cv(args[0], STR, line)})`, t: INT };
        case "isEmpty": return { c: `(${base}.length === 0 ? 1 : 0)`, t: BOOL }; case "reserve": return { c: "1", t: BOOL };
        case "toUpperCase": return mut((g) => `${g}.toUpperCase()`); case "toLowerCase": return mut((g) => `${g}.toLowerCase()`); case "trim": return mut((g) => `${g}.trim()`);
        case "concat": return mut((g) => `${g} + ${toStrAny(args[0], line)}`); case "replace": return mut((g) => `${g}.split(${toStrAny(args[0], line)}).join(${toStrAny(args[1], line)})`);
        case "remove": return mut((g) => (args.length > 1 ? `(${g}.slice(0, ${a(0)}) + ${g}.slice(${a(0)} + ${a(1)}))` : `${g}.slice(0, ${a(0)})`)); case "setCharAt": return mut((g) => `$ssetc(${g}, ${a(0)}, ${a(1)})`);
        case "getBytes": case "toCharArray": return { c: `$s2buf(${base}, ${cv(args[0], PTR(CHAR), line)}, ${a(1)})`, t: VOID }; }
      err(`'class String' has no member named '${n}'`, line); }
    function construct(t, argEs, line) { const S = ctx.structs.get(t.name); if (!S) err(`'${t.name}' was not declared`, line); if (!S.ctors.length) { if (argEs.length) { // aggregate init from args
          return { c: initList(t, { k: "list", items: argEs }, line), t }; } return { c: `$new_${mang(t.name)}()`, t }; }
      const args = argEs.map(ex); const c = pick(S.ctors, args, `${t.name}::${t.name}`, line); return { c: `(yield* ${c.js}($new_${mang(t.name)}()${passArgs(c, argEs, args, line).map((x) => ", " + x).join("")}))`, t }; }
    function lambda(e) { const js = U("$lam"); const saved = { fnCtx, scope }; const outerTemps = fnCtx;
      const F = { params: e.params, ret: e.ret || VOID, js }; fnCtx = { temps: [], ret: F.ret, cls: outerTemps ? outerTemps.cls : null, auto: !e.ret, name: "lambda" }; pushScope(); scope.fnTop = false;
      const ps = e.params.map((q) => { const nm = U("v_" + (q.name || "_")); declare(q.name || U("_"), { js: nm, t: q.t, ref: q.ref }, e.line); return nm; });
      const body = stmts(e.body.body); const temps = fnCtx.temps; const ret = fnCtx.ret; popScope(); fnCtx = saved.fnCtx; scope = saved.scope;
      const c = `(function* (${ps.join(", ")}) { let $this = ${outerTemps && outerTemps.cls ? "$this" : "null"}; ${temps.length ? "let " + temps.join(", ") + ";" : ""} ${body} return ${ret.k === "void" ? "undefined" : "0"}; })`;
      return { c: outerTemps && outerTemps.cls ? `(($this) => ${c})($this)` : c, t: { k: "fn", ret: ret.k === "auto" ? VOID : ret, params: e.params.map((q) => q.t) } }; }
    /* ---------- statements */
    const tick = (line) => `$ln = ${line}; if (($m.clock += $C) > $m.lim || $m.irq.length && !$m.cli) yield 0;`;
    function stmts(list) { pushScope(); const out = list.map((s) => st(s)).join("\n"); popScope(); return out; }
    function st(s) { const line = s.line;
      switch (s.k) {
        case "block": return `{ ${stmts(s.body)} }`;
        case "empty": return "";
        case "expr": { const r = ex(s.e); return `${tick(line)} ${r.c};`; }
        case "decl": return declLocal(s);
        case "if": { const c = cond(ex(s.c), line); return `${tick(line)} if (${c}) { ${stmts([s.a])} }${s.b ? ` else { ${stmts([s.b])} }` : ""}`; }
        case "while": { const c = cond(ex(s.c), line); return `while (${c}) { ${tick(line)} ${stmts([s.body])} }`; }
        case "do": { const body = stmts([s.body]); const c = cond(ex(s.c), line); return `do { ${tick(line)} ${body} } while (${c});`; }
        case "for": { pushScope(); const init = s.init ? (s.init.k === "decl" ? declLocal(s.init) : `${ex(s.init.e).c};`) : ""; const c = s.c ? cond(ex(s.c), line) : "true"; const inc = s.inc ? ex(s.inc).c : ""; const body = stmts([s.body]); popScope(); return `{ ${init} for (; ${c}; ${inc}) { ${tick(line)} ${body} } }`; }
        case "switch": { const r = ex(s.c); if (!isInt(r.t)) err("switch quantity not an integer", line); const t = promote(r.t); fnCtx.sw.push(t); const body = s.body.k === "block" ? stmts(s.body.body) : stmts([s.body]); fnCtx.sw.pop(); return `${tick(line)} switch (${cv(r, t, line)}) { ${body} }`; }
        case "case": { if (!fnCtx.sw.length) err("case label not within a switch statement", line); const v = fold(s.v); if (v == null) err("case label does not reduce to an integer constant", line); if (s.v2) { const v2 = fold(s.v2); const out = []; for (let k = v; k <= v2; k++) out.push(`case ${k}:`); return out.join(" "); } return `case ${wrapConst(v, fnCtx.sw[fnCtx.sw.length - 1])}:`; }
        case "default": return "default:";
        case "break": return "break;"; case "continue": return "continue;";
        case "return": { const rt2 = fnCtx.ret; if (!s.e) { if (rt2.k !== "void" && rt2.k !== "auto" && !fnCtx.ctor) err(`return-statement with no value, in function returning '${tname(rt2)}'`, line); return `${tick(line)} return${fnCtx.ctor ? " $this" : ""};`; }
          if (s.e.k === "list") return `${tick(line)} return ${initList(rt2, s.e, line)};`; const r = ex(s.e); if (rt2.k === "auto") { fnCtx.ret = r.t; return `${tick(line)} return ${r.c};`; } if (rt2.k === "void") { if (r.t.k !== "void") err("return-statement with a value, in function returning 'void'", line); return `${tick(line)} ${r.c}; return;`; } return `${tick(line)} return ${rt2.k === "struct" ? `$clone(${r.c})` : cv(r, rt2, line)};`; }
      } err(`unsupported statement`, line); }
    const wrapConst = (v, t) => { if (t.bits === 32) return t.uns ? v >>> 0 : v | 0; if (t.bits === 16) return t.uns ? v & 0xffff : (v << 16) >> 16; return v; };
    function declLocal(s) { const out = []; for (const v of s.vars) { const t = v.t; if (t.k === "void") err(`variable or field '${v.name}' declared void`, v.line);
        if (s.st.static) { const js = U("s_" + mang(v.name)); G.push(`let ${js} = ${t.k === "arr" && t.n == null ? "null" : zero(t, v.line)};`); fnCtx.statics.push({ js, t, v }); const info = declare(v.name, { js, t, cst: s.st.const }, v.line); void info; const saveInit = fnCtx.initing; fnCtx.initing = true; const iv = initVal(t, v.init, v.line, v.ctor); fnCtx.initing = saveInit; const flag = U("$si"); G.push(`let ${flag} = false;`); out.push(`if (!${flag}) { ${flag} = true; ${js} = ${iv}; }`); continue; }
        if (v.ref) { if (!v.init) err(`'${v.name}' declared as reference but not initialized`, v.line); const p = addrOf(v.init, v.line); const js = U("v_" + mang(v.name)); declare(v.name, { js, t, ref: true }, v.line); out.push(`let ${js} = ${p.c};`); continue; }
        const js = U("v_" + mang(v.name)); let tt = t; if (t.k === "auto") { if (!v.init) err(`declaration of 'auto ${v.name}' has no initializer`, v.line); const r = ex(v.init); tt = r.t.k === "arr" ? PTR(r.t.of) : r.t; if (tt.k === "null") tt = PTR(VOID); }
        if (tt.k === "arr" && tt.n == null && !v.init) err(`storage size of '${v.name}' isn't known`, v.line);
        const iv = initVal(tt, v.init, v.line, v.ctor); declare(v.name, { js, t: tt, cst: s.st.const && isArith(tt), cv: s.st.const && v.init ? fold(v.init) : null }, v.line); out.push(`let ${js} = ${iv};`); }
      return `$ln = ${s.line}; ${out.join(" ")}`; }
    /* ---------- emit structs */
    for (const [name, S] of ctx.structs) { if (S.fwd && !S.fields.length && !S.ctors.length) continue; }
    function emitStruct(S) { const fs = allFields(S); const saveF = fnCtx; fnCtx = { temps: [], statics: [], sw: [], initing: true }; pushScope();
      const parts = fs.map((f) => { if (f.t.k === "arr" && f.t.n == null) err(`flexible array member '${f.name}' is not simulated`, f.line); return `${mang(f.name)}: ${f.init ? initVal(f.t, f.init, f.line) : zero(f.t, f.line)}`; }); popScope();
      const temps = fnCtx.temps; fnCtx = saveF; G.push(`function $new_${mang(S.name)}() { ${temps.length ? "let " + temps.join(", ") + ";" : ""} return { $c: ${JSON.stringify(S.name)}, ${parts.join(", ")} }; }`); }
    /* ---------- collect functions (prototypes allow calls before definition, Arduino-style auto-prototypes too) */
    const defs = top.filter((d) => d.k === "fn" || d.k === "proto");
    for (const d of defs) { if (d.name && d.name.includes("::")) { const [cn, mn] = d.name.split("::"); const S = ctx.structs.get(cn); if (!S) err(`'${cn}' has not been declared`, d.line); const list = S.methods.get(mn); if (!list) err(`no declaration matches '${d.name}'`, d.line); const m = list.find((q) => q.params.length === d.params.length && q.params.every((pp, i) => tag(pp.t) === tag(d.params[i].t))) || list.find((q) => q.params.length === d.params.length); if (!m) err(`no declaration matches '${d.name}(${d.params.map((q) => tname(q.t)).join(", ")})'`, d.line); if (d.k === "fn") { m.body = d.body; m.params = d.params.map((q, i) => Object.assign({}, q, { def: m.params[i] && m.params[i].def })); m.line = d.line; } continue; }
      if (!fns.has(d.name)) fns.set(d.name, []); const list = fns.get(d.name); const ex2 = list.find((q) => q.params.length === d.params.length && q.params.every((pp, i) => tag(pp.t) === tag(d.params[i].t)));
      if (ex2) { if (d.k === "fn") { if (ex2.body) err(`redefinition of '${d.name}'`, d.line); ex2.body = d.body; ex2.params = d.params.map((q, i) => Object.assign({}, q, { def: q.def || (ex2.params[i] && ex2.params[i].def) })); ex2.line = d.line; ex2.ret = d.ret; ex2.isr = d.isr; } }
      else list.push({ name: d.name, params: d.params, ret: d.ret, retRef: d.retRef, body: d.k === "fn" ? d.body : null, line: d.line, js: U("f_" + mang(d.name) + "_"), isr: d.isr }); }
    for (const S of ctx.structs.values()) { for (const [mn, list] of S.methods) for (const m of list) m.js = U(`m_${mang(S.name)}_${mang(mn)}_`); for (const c of S.ctors) c.js = U(`c_${mang(S.name)}_`); }
    /* ---------- globals */
    const ginit = []; pushScope(); scope.fnTop = true; const gscope = scope;
    fnCtx = { temps: [], statics: [], sw: [], ret: VOID, name: "<global>" };
    for (const S of ctx.structs.values()) if (!(S.fwd && !S.fields.length)) emitStruct(S);
    for (const gv of ctx.globalsFromClass) { const js = U("g_" + mang(gv.name)); globals.set(gv.name, { js, t: gv.t }); G.push(`let ${js} = ${zero(gv.t, gv.line)};`); if (gv.init) ginit.push(`$ln = ${gv.line}; ${js} = ${initVal(gv.t, gv.init, gv.line)};`); }
    for (const d of top) { if (d.k !== "var") continue; if (d.st.extern && !d.init) { continue; } const t = d.t; if (t.k === "void") err(`variable or field '${d.name}' declared void`, d.line);
      if (globals.has(d.name) && !globals.get(d.name).ext) err(`redefinition of '${d.name}'`, d.line);
      let tt = t; if (t.k === "auto") { tt = ex(d.init).t; if (tt.k === "arr") tt = PTR(tt.of); }
      const js = U("g_" + mang(d.name)); if (d.ref) err("global references are not simulated", d.line);
      const info = { js, t: tt, cst: d.st.const && isArith(tt), cv: d.st.const && d.init && d.init.k !== "list" ? fold(d.init) : null }; fnCtx.initing = true; const iv = initVal(tt, d.init, d.line, d.ctor); fnCtx.initing = false; globals.set(d.name, info); G.push(`let ${js};`); ginit.push(`$ln = ${d.line}; ${js} = ${iv};`); }
    const gtemps = fnCtx.temps;
    /* ---------- function bodies */
    function emitFn(F, cls, kind) { fnCtx = { temps: [], statics: [], sw: [], ret: F.ret || VOID, cls, name: F.name, ctor: kind === "ctor" }; scope = gscope; pushScope(); scope.fnTop = true;
      const ps = F.params.filter((q) => !q.va).map((q) => { const js = U("v_" + mang(q.name || "_")); if (q.name) declare(q.name, { js, t: q.t, ref: q.ref }, F.line); return js; });
      let pre = ""; if (kind === "ctor") { const S = cls; const fs = allFields(S); for (const ini of F.inits || []) { const f = fs.find((q) => q.name === ini.f); if (f) { const val = ini.args.length === 1 ? (f.t.k === "struct" || f.t.k === "lib" ? initVal(f.t, null, F.line, ini.args) : cv(ex(ini.args[0]), f.t, F.line)) : f.t.k === "lib" || f.t.k === "struct" ? initVal(f.t, null, F.line, ini.args) : zero(f.t, F.line); pre += `$this.${mang(f.name)} = ${val}; `; continue; }
          if (S.base === ini.f) { const B = ctx.structs.get(S.base); const args = ini.args.map(ex); const c = pick(B.ctors, args, ini.f, F.line); pre += `yield* ${c.js}($this${passArgs(c, ini.args, args, F.line).map((x) => ", " + x).join("")}); `; continue; } err(`class '${S.name}' does not have any field named '${ini.f}'`, F.line); }
        if (S.base && !(F.inits || []).some((i) => i.f === S.base)) { const B = ctx.structs.get(S.base); const c0 = B.ctors.find((c) => c.params.every((q) => q.def)); if (c0) pre += `yield* ${c0.js}($this${c0.params.map((q) => ", " + cv(ex(q.def), q.t, F.line)).join("")}); `; } }
      const body = F.body ? stmts(F.body.body) : ""; const temps = fnCtx.temps; const rt2 = fnCtx.ret; popScope(); if (F.ret && F.ret.k === "auto") F.ret = rt2;
      const self = cls && !F.isStatic ? "$this" + (ps.length ? ", " : "") : "";
      const fallback = kind === "ctor" ? "return $this;" : F.ret && F.ret.k !== "void" && F.name !== "main" ? (F.name === "main" ? "return 0;" : `return ${F.ret.k === "struct" ? `$new_${mang(F.ret.name)}()` : zero(F.ret, F.line)};`) : "return 0;";
      G.push(`function* ${F.js}(${self}${ps.join(", ")}) { ${temps.length ? "let " + temps.join(", ") + ";" : ""} ${pre}${body} ${fallback} }`); }
    for (const [name, list] of fns) for (const F of list) { if (F.body) emitFn(F, null); }
    for (const S of ctx.structs.values()) { for (const [mn, list] of S.methods) for (const m of list) { m.name = S.name + "::" + mn; if (m.body) emitFn(m, S); else G.push(`function* ${m.js}() { throw new Error("undefined reference to '${S.name}::${mn}()'"); }`); }
      for (const c of S.ctors) { c.name = S.name; c.ret = VOID; if (!c.body) c.body = { body: [] }; emitFn(c, S, "ctor"); } }
    // calls to functions with only a prototype are link errors (unless the library implements them)
    for (const [name, list] of fns) for (const F of list) if (!F.body) { if (env.funcs[name]) { G.push(`function* ${F.js}(...a) { return yield* $lfGen(${JSON.stringify(name)}, a); }`); continue; } G.push(`function* ${F.js}() { throw new Error("undefined reference to '${name}(${F.params.map((q) => tname(q.t)).join(", ")})'"); }`); }
    /* ---------- entry */
    fnCtx = { temps: gtemps, statics: [], sw: [], ret: VOID, name: "<init>" };
    const has = (n) => fns.has(n) && fns.get(n).some((f) => f.body); const fjs = (n) => fns.get(n).find((f) => f.body).js;
    let entry; const mode = env.entry(has);
    if (mode === "arduino") { if (!has("setup")) err("undefined reference to 'setup()' (an Arduino sketch needs void setup() and void loop())", 1); if (!has("loop")) err("undefined reference to 'loop()' (an Arduino sketch needs void setup() and void loop())", 1);
      entry = `yield* $R.arduinoPre(); yield* ${fjs("setup")}(); for (;;) { yield* ${fjs("loop")}(); $m.clock += $LOOP; ${has("serialEvent") ? `if ($R.serialAvail()) yield* ${fjs("serialEvent")}();` : ""} if ($m.clock > $m.lim || $m.irq.length && !$m.cli) yield 0; }`; }
    else { const mn = mode; if (!has(mn)) err(`undefined reference to '${mn}()'`, 1); entry = `const $rc = yield* ${fjs(mn)}(); $R.exited($rc);`; }
    const userFns = []; for (const [name, list] of fns) { const f = list.find((q) => q.body); if (f) userFns.push(`${JSON.stringify(name)}: ${f.js}`); }
    const tyDecl = [...tys.entries()].map(([k, v]) => `const ${v} = ${k};`).join("\n");
    const js = `"use strict"; const { $m, $P, $pd, $deref, $ix, $sx, $padd, $pdiff, $pcmp, $div, $mod, $w64, $shl64, $shr64, $bit64, $bnot64, $f2i, $p2i, $i2p, $recast, $fill, $farr, $clone, $scopy, $loose, $lzSub, $cs, $cstr, $fstr, $istr, $schr, $ssetc, $scmp, $s2buf, $atol, $atof, $callp, $lf, $lm, $lfRef, $lfGen, $libNew, $libTrue, $libIdx, $libIdxSet, $libAssign, $obj, $reg, $C, $LOOP } = $R; let $ln = 0;
${tyDecl}
${G.join("\n")}
return { fns: { ${userFns.join(", ")} }, main: function* () { ${gtemps.length ? "let " + gtemps.join(", ") + ";" : ""} try { ${ginit.join("\n")}
${entry} } catch (e) { if (e && typeof e === "object" && !e.line) e.line = $ln; throw e; } }, line: () => $ln };`;
    let factory; try { factory = new Function("$R", js); } catch (e) { throw new CErr("internal compiler error: " + e.message, 0); }
    const warnings = FS.CPP._compileWarn.splice(0);
    return { js, warnings, start(m) { const R = FS.CPP.runtime(m, { board, lang, env, ctx }); const mod = factory(R); R.user = mod.fns; R.lineOf = mod.line; for (const w of warnings) m.log(w + "\n"); return wrap(R.sched(mod.main()), R); } };
  }
  function* wrap(gen, R) { try { return yield* gen; } catch (e) { if (e && e.exit) return null; const ln = e && e.line ? `line ${e.line}: ` : ""; const msg = e instanceof RangeError ? `${ln}${R.crashName("stack overflow")}: recursion too deep (the stack ran into the heap)` : `${ln}${e && e.message ? e.message : String(e)}`; const er = new Error(msg); er.pyMsg = msg; throw er; } }
  FS.CPP = Object.assign(FS.CPP || {}, { compile, preprocess, parse, CErr, types: { I, FLT, BOOL, VOID, STR, PTR, ARR, NULLT, tag, tname } });
})(FS);
if (typeof module !== "undefined") module.exports = FS;
