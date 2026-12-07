'use strict';
// Declaration scanner for RED4ext.SDK headers. Reads header text only: nothing from the SDK is compiled,
// preprocessed by a real compiler, executed or evaluated.
//
// It is not a C++ parser. It recognises the declaration shapes the SDK uses (clang-formatted headers):
// namespaces, struct/class/union definitions with bases, fields (with the trailing `// offset` comment),
// methods, enums, aliases, constants, free functions, out-of-line definitions in -inl.hpp files and the
// RED4EXT_ASSERT_SIZE / RED4EXT_ASSERT_OFFSET macros. Used by:
//   - tools/sdk1to1/gen-natives.cjs   (tables for Scripting/Natives/Generated)
//   - tools/sdk1to1/scaffold.cjs      (JS skeleton of a hand-written header)
//   - tools/sdk1to1/check.cjs         (1:1 parity report between upstream headers and sdk/RED4ext)

const MAX_TEXT = 4 * 1024 * 1024;

const PUNCT = ['<=>', '...', '->*', '<<=', '>>=', '::', '->', '<<', '>>', '<=', '>=', '==', '!=', '&&', '||', '++', '--',
  '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '##'];

// Tokens: {t: 'id'|'num'|'str'|'chr'|'p'|'pp', v, line, trail?} ; `trail` is the // comment that ends the line.
function tokenize(text, file) {
  if (typeof text !== 'string') throw TypeError('Expected header text');
  if (text.length > MAX_TEXT) throw Error((file || '<text>') + ': header larger than ' + MAX_TEXT + ' characters');
  const tokens = [];
  const n = text.length;
  let i = 0, line = 1, lineStart = true;
  let tokStart = 0;
  const push = (t, v, extra) => { const tok = {t, v, line, pos: tokStart, end: tokStart}; if (extra) Object.assign(tok, extra); tokens.push(tok); return tok; };
  const close = () => { if (tokens.length) tokens[tokens.length - 1].end = i; };
  while (i < n) {
    const c = text[i];
    if (c === '\n') { line++; i++; lineStart = true; continue; }
    if (c === ' ' || c === '\t' || c === '\r' || c === '\f' || c === '\v') { i++; continue; }
    if (c === '/' && text[i + 1] === '/') {
      let j = i + 2;
      while (j < n && text[j] !== '\n') j++;
      const body = text.slice(i + 2, j).trim();
      const last = tokens[tokens.length - 1];
      if (last && last.line === line && last.t !== 'pp') last.trail = last.trail ? last.trail + ' ' + body : body;
      i = j;
      continue;
    }
    if (c === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      if (end < 0) throw Error((file || '<text>') + ':' + line + ': unterminated block comment');
      for (let k = i; k < end; k++) if (text[k] === '\n') line++;
      i = end + 2;
      continue;
    }
    if (c === '#' && lineStart) {
      // Preprocessor directive, with backslash continuations.
      let j = i, body = '';
      const startLine = line;
      for (;;) {
        let e = j;
        while (e < n && text[e] !== '\n') e++;
        let seg = text.slice(j, e);
        if (seg.endsWith('\r')) seg = seg.slice(0, -1);
        if (seg.endsWith('\\')) { body += seg.slice(0, -1) + ' '; j = e + 1; line++; if (j >= n) break; continue; }
        body += seg; j = e;
        break;
      }
      const m = /^#\s*([A-Za-z_]+)\s*([\s\S]*)$/.exec(body);
      tokens.push({t: 'pp', v: m ? m[1] : '', arg: m ? m[2].replace(/\/\/.*$/, '').trim() : '', line: startLine});
      i = j;
      continue;
    }
    lineStart = false;
    tokStart = i;
    if (c === '"' || (c === 'L' && text[i + 1] === '"') || (c === 'R' && text[i + 1] === '"')) {
      let j = c === '"' ? i + 1 : i + 2;
      if (c === 'R') {
        const open = text.indexOf('(', j);
        const delim = text.slice(j, open);
        const end = text.indexOf(')' + delim + '"', open);
        if (open < 0 || end < 0) throw Error((file || '<text>') + ':' + line + ': unterminated raw string');
        for (let k = i; k < end; k++) if (text[k] === '\n') line++;
        push('str', text.slice(open + 1, end));
        i = end + delim.length + 2;
        close();
        continue;
      }
      let out = '';
      while (j < n && text[j] !== '"') {
        if (text[j] === '\n') throw Error((file || '<text>') + ':' + line + ': unterminated string');
        if (text[j] === '\\') { out += text[j] + text[j + 1]; j += 2; } else out += text[j++];
      }
      push('str', out);
      i = j + 1;
      close();
      continue;
    }
    if (c === "'") {
      let j = i + 1;
      while (j < n && text[j] !== "'") j += text[j] === '\\' ? 2 : 1;
      push('chr', text.slice(i + 1, j));
      i = j + 1;
      close();
      continue;
    }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(text[i + 1] || ''))) {
      const m = /^(?:0[xX][0-9A-Fa-f']+|0[bB][01']+|[0-9']*\.?[0-9']*(?:[eE][+-]?[0-9]+)?)[uUlLfFzZ]*/.exec(text.slice(i, i + 80));
      push('num', m[0]);
      i += m[0].length || 1;
      close();
      continue;
    }
    if (/[A-Za-z_$]/.test(c)) {
      let j = i + 1;
      while (j < n && /[A-Za-z0-9_$]/.test(text[j])) j++;
      push('id', text.slice(i, j));
      i = j;
      close();
      continue;
    }
    let p = null;
    for (const s of PUNCT) if (text.startsWith(s, i)) { p = s; break; }
    if (!p) p = c;
    push('p', p);
    i += p.length;
    close();
  }
  return tokens;
}

// Parses an integer literal or a simple `A - B` / `A + B` expression of literals. Returns null when unknown.
function intValue(parts) {
  const one = s => {
    if (typeof s !== 'string') return null;
    const v = s.replace(/'/g, '').replace(/[uUlLzZ]+$/, '');
    if (/^0[xX][0-9A-Fa-f]+$/.test(v)) return parseInt(v, 16);
    if (/^[0-9]+$/.test(v)) return parseInt(v, 10);
    return null;
  };
  if (!parts.length) return null;
  let acc = one(parts[0]);
  if (acc === null) return null;
  for (let i = 1; i + 1 < parts.length; i += 2) {
    const r = one(parts[i + 1]);
    if (r === null) return null;
    if (parts[i] === '-') acc -= r; else if (parts[i] === '+') acc += r; else if (parts[i] === '*') acc *= r; else return null;
  }
  return (parts.length - 1) % 2 === 0 ? acc : null;
}

const joinType = toks => {
  let out = '';
  for (let i = 0; i < toks.length; i++) {
    const v = toks[i].t === 'str' ? JSON.stringify(toks[i].v) : toks[i].v;
    const prev = toks[i - 1];
    const word = t => t && (t.t === 'id' || t.t === 'num');
    if (out && word(prev) && word(toks[i])) out += ' ';
    else if (out && prev && prev.v === ',' ) out += ' ';
    out += v;
  }
  return out;
};

const ATTR_WORDS = new Set(['inline', 'static', 'constexpr', 'consteval', 'constinit', 'virtual', 'explicit', 'friend', 'extern', 'mutable',
  'RED4EXT_INLINE', 'RED4EXT_CALL', 'RED4EXT_C_EXPORT', '__fastcall', '__cdecl', '__stdcall', '__forceinline', 'noexcept', 'thread_local', 'typename', 'volatile']);

class Scanner {
  constructor(text, file) {
    this.file = file || '<text>';
    this.text = text;
    this.toks = tokenize(text, this.file);
    this.i = 0;
    this.out = {file: this.file, includes: [], namespaces: [], structs: [], enums: [], aliases: [], functions: [], variables: [],
      asserts: [], definitions: [], macros: [], problems: []};
    this.pack = [];
  }
  problem(msg, tok) { this.out.problems.push({line: tok ? tok.line : 0, message: msg}); }
  peek(o = 0) { return this.toks[this.i + o]; }
  is(v, o = 0) { const t = this.toks[this.i + o]; return !!t && t.t !== 'str' && t.t !== 'chr' && t.v === v; }
  // Handles directives; returns true when the current token was a directive.
  directive() {
    const t = this.peek();
    if (!t || t.t !== 'pp') return false;
    this.i++;
    if (t.v === 'include') { const m = /^[<"]([^>"]+)[>"]/.exec(t.arg); if (m) this.out.includes.push(m[1]); }
    else if (t.v === 'pragma') {
      const m = /^pack\s*\(\s*(push|pop)\s*(?:,\s*(\d+))?\s*\)/.exec(t.arg);
      if (m) { if (m[1] === 'push') this.pack.push(Number(m[2] || 8)); else this.pack.pop(); }
    } else if (t.v === 'define') {
      const m = /^([A-Za-z_]\w*)(\([^)]*\))?\s*([\s\S]*)$/.exec(t.arg);
      if (m) this.out.macros.push({name: m[1], params: m[2] ? m[2].slice(1, -1).split(',').map(s => s.trim()).filter(Boolean) : null, body: m[3].trim(), line: t.line});
    } else if (t.v === 'else' || t.v === 'elif') {
      // Keep the first branch of a conditional: skip to the matching #endif.
      let depth = 1;
      while (this.i < this.toks.length && depth) {
        const d = this.toks[this.i++];
        if (d.t !== 'pp') continue;
        if (d.v === 'if' || d.v === 'ifdef' || d.v === 'ifndef') depth++;
        else if (d.v === 'endif') depth--;
      }
    }
    return true;
  }
  // Skips a balanced group starting at the current opening token; returns the tokens inside.
  group(open, close) {
    const start = this.i;
    if (!this.is(open)) return [];
    let depth = 0;
    for (; this.i < this.toks.length; this.i++) {
      const t = this.toks[this.i];
      if (t.t === 'pp') continue;
      if (t.t !== 'str' && t.t !== 'chr') {
        if (t.v === open) depth++;
        else if (t.v === close && --depth === 0) { this.i++; return this.toks.slice(start + 1, this.i - 1).filter(x => x.t !== 'pp'); }
      }
    }
    this.problem('unbalanced ' + open, this.toks[start]);
    return this.toks.slice(start + 1).filter(x => x.t !== 'pp');
  }
  // Template parameter / argument list: balanced over <>, (), [] and {}.
  angle() {
    const start = this.i;
    if (!this.is('<')) return [];
    let depth = 0, paren = 0;
    for (; this.i < this.toks.length; this.i++) {
      const t = this.toks[this.i];
      if (t.t === 'str' || t.t === 'chr' || t.t === 'pp') continue;
      if (t.v === '(' || t.v === '[' || t.v === '{') paren++;
      else if (t.v === ')' || t.v === ']' || t.v === '}') paren--;
      else if (!paren) {
        if (t.v === '<') depth++;
        else if (t.v === '>') { if (--depth === 0) { this.i++; break; } }
        else if (t.v === '>>') { depth -= 2; if (depth <= 0) { this.i++; break; } }
      }
    }
    return this.toks.slice(start + 1, this.i - 1);
  }
  run() {
    this.scope({kind: 'ns', path: []});
    return this.out;
  }
  // Parses declarations until the closing brace of the scope (or the end of input for the file scope).
  scope(ctx) {
    let access = ctx.kind === 'class' ? 'private' : 'public';
    let template = null;
    while (this.i < this.toks.length) {
      if (this.directive()) continue;
      const t = this.peek();
      if (t.t === 'p' && t.v === '}') { this.i++; return; }
      if (t.t === 'p' && t.v === ';') { this.i++; continue; }
      if (t.t === 'id') {
        if (t.v === 'namespace') {
          this.i++;
          const names = [];
          while (this.peek() && (this.peek().t === 'id' || this.is('::'))) { if (this.peek().t === 'id') names.push(this.peek().v); this.i++; }
          if (this.is('=')) { while (this.i < this.toks.length && !this.is(';')) this.i++; continue; }
          if (this.is('{')) {
            this.i++;
            const path = ctx.path.concat(names);
            if (names.length) this.out.namespaces.push(path.join('::'));
            this.scope({kind: 'ns', path});
          }
          continue;
        }
        if (t.v === 'template') { this.i++; template = joinType(this.angle()); continue; }
        if (t.v === 'extern' && this.peek(1) && this.peek(1).t === 'str') {
          this.i += 2;
          if (this.is('{')) { this.i++; this.scope({kind: 'ns', path: ctx.path}); }
          continue;
        }
        if ((t.v === 'public' || t.v === 'private' || t.v === 'protected') && this.is(':', 1)) { access = t.v; this.i += 2; continue; }
        if (t.v === 'using') { this.using(ctx, template); template = null; continue; }
        if (t.v === 'typedef') { this.typedef(ctx); continue; }
        if (t.v === 'static_assert') { this.i++; this.group('(', ')'); continue; }
        if (t.v === 'RED4EXT_ASSERT_SIZE' || t.v === 'RED4EXT_ASSERT_OFFSET') { this.assertion(ctx); continue; }
        if (t.v === 'enum') { this.enumeration(ctx); continue; }
        if (t.v === 'friend') {
          // friend declarations: skip to ; or a body
          this.declaration(ctx, access, template, true);
          template = null;
          continue;
        }
        if ((t.v === 'struct' || t.v === 'class' || t.v === 'union') && this.record(ctx, access, template)) { template = null; continue; }
      }
      this.declaration(ctx, access, template, false);
      template = null;
    }
  }
  using(ctx, template) {
    const start = this.peek();
    this.i++;
    if (this.peek() && this.peek().v === 'namespace') { while (this.i < this.toks.length && !this.is(';')) this.i++; return; }
    const toks = [];
    while (this.i < this.toks.length && !this.is(';')) { if (this.peek().t !== 'pp') toks.push(this.peek()); this.i++; }
    const eq = toks.findIndex(x => x.t === 'p' && x.v === '=');
    if (eq === 1 && toks[0].t === 'id') {
      this.out.aliases.push({name: toks[0].v, scope: ctx.path.join('::'), owner: ctx.owner || null, target: joinType(toks.slice(2)), template, line: start.line});
    }
  }
  typedef(ctx) {
    const start = this.peek();
    this.i++;
    const toks = [];
    let depth = 0;
    while (this.i < this.toks.length) {
      const t = this.peek();
      if (t.t === 'p' && (t.v === '(' || t.v === '{' || t.v === '[')) depth++;
      if (t.t === 'p' && (t.v === ')' || t.v === '}' || t.v === ']')) depth--;
      if (!depth && t.t === 'p' && t.v === ';') break;
      if (t.t !== 'pp') toks.push(t);
      this.i++;
    }
    // typedef T (*name)(args) or typedef T name
    let name = null;
    const fp = toks.findIndex((x, k) => x.v === '(' && toks[k + 1] && toks[k + 1].v === '*' && toks[k + 2] && toks[k + 2].t === 'id');
    if (fp >= 0) name = toks[fp + 2].v;
    else for (let k = toks.length - 1; k >= 0; k--) if (toks[k].t === 'id') { name = toks[k].v; break; }
    if (name) this.out.aliases.push({name, scope: ctx.path.join('::'), owner: ctx.owner || null, target: joinType(toks), template: null, line: start.line});
  }
  assertion(ctx) {
    const t = this.peek();
    this.i++;
    const inner = this.group('(', ')');
    // split on commas at depth 0
    const args = [];
    let cur = [], depth = 0;
    for (const x of inner) {
      if (x.t === 'p' && (x.v === '(' || x.v === '<' || x.v === '[')) depth++;
      if (x.t === 'p' && (x.v === ')' || x.v === '>' || x.v === ']')) depth--;
      if (!depth && x.t === 'p' && x.v === ',') { args.push(cur); cur = []; } else cur.push(x);
    }
    args.push(cur);
    const scope = ctx.path.join('::');
    if (t.v === 'RED4EXT_ASSERT_SIZE' && args.length === 2) {
      this.out.asserts.push({kind: 'size', type: joinType(args[0]), value: intValue(args[1].map(x => x.v)), expr: joinType(args[1]), scope, line: t.line});
    } else if (t.v === 'RED4EXT_ASSERT_OFFSET' && args.length === 3) {
      this.out.asserts.push({kind: 'offset', type: joinType(args[0]), member: joinType(args[1]), value: intValue(args[2].map(x => x.v)), expr: joinType(args[2]), scope, line: t.line});
    } else this.problem('unrecognised ' + t.v, t);
  }
  enumeration(ctx) {
    const start = this.peek();
    this.i++;
    let scoped = false;
    if (this.peek() && (this.peek().v === 'class' || this.peek().v === 'struct')) { scoped = true; this.i++; }
    let name = null;
    if (this.peek() && this.peek().t === 'id') { name = this.peek().v; this.i++; }
    let underlying = null;
    if (this.is(':')) {
      this.i++;
      const ty = [];
      while (this.i < this.toks.length && !this.is('{') && !this.is(';')) { ty.push(this.peek()); this.i++; }
      underlying = joinType(ty);
    }
    if (!this.is('{')) { while (this.i < this.toks.length && !this.is(';')) this.i++; return; } // forward declaration
    const body = this.group('{', '}');
    const members = [];
    let cur = [], depth = 0;
    const flush = () => {
      if (!cur.length) return;
      const eq = cur.findIndex(x => x.t === 'p' && x.v === '=');
      const nameTok = cur[0];
      if (nameTok.t === 'id') members.push({name: nameTok.v, expr: eq >= 0 ? joinType(cur.slice(eq + 1)) : null, line: nameTok.line});
      cur = [];
    };
    for (const x of body) {
      if (x.t === 'p' && (x.v === '(' || x.v === '{')) depth++;
      if (x.t === 'p' && (x.v === ')' || x.v === '}')) depth--;
      if (!depth && x.t === 'p' && x.v === ',') flush(); else cur.push(x);
    }
    flush();
    this.out.enums.push({name, scoped, underlying, members, scope: ctx.path.join('::'), owner: ctx.owner || null, line: start.line});
  }
  // struct/class/union definition. Returns false when the tokens are not a record definition (e.g. `struct X* p;`).
  record(ctx, access, template) {
    const save = this.i;
    const kw = this.peek();
    this.i++;
    let align = null;
    const attrs = () => {
      for (;;) {
        if (this.is('__declspec') || this.is('alignas')) {
          const which = this.peek().v;
          this.i++;
          const inner = this.group('(', ')');
          const text = joinType(inner);
          const m = which === 'alignas' ? /^(.+)$/.exec(text) : /^align\((.+)\)$/.exec(text);
          if (m) { const v = intValue([m[1]]); if (v !== null) align = v; }
          continue;
        }
        if (this.is('[') && this.is('[', 1)) { this.group('[', ']'); continue; }
        break;
      }
    };
    attrs();
    let name = null, specialization = null;
    if (this.peek() && this.peek().t === 'id' && this.peek().v !== 'final') {
      name = this.peek().v;
      this.i++;
      while (this.is('::') && this.peek(1) && this.peek(1).t === 'id') { name += '::' + this.peek(1).v; this.i += 2; }
      if (this.is('<')) specialization = joinType(this.angle());
    }
    attrs();
    if (this.is('final')) this.i++;
    const bases = [];
    if (this.is(':')) {
      this.i++;
      let cur = [], depth = 0;
      const flush = () => {
        const toks = cur.filter(x => !['public', 'private', 'protected', 'virtual'].includes(x.v));
        if (toks.length) bases.push(joinType(toks));
        cur = [];
      };
      while (this.i < this.toks.length) {
        const t = this.peek();
        if (t.t === 'pp') { this.i++; continue; }
        if (t.t === 'p' && t.v === '<') { const st = this.i; this.angle(); for (let k = st; k < this.i; k++) cur.push(this.toks[k]); continue; }
        if (t.t === 'p' && (t.v === '{' || t.v === ';') && !depth) break;
        if (t.t === 'p' && t.v === ',' && !depth) { flush(); this.i++; continue; }
        cur.push(t);
        this.i++;
      }
      flush();
    }
    if (!this.is('{')) {
      if (this.is(';') && name) { this.i++; return true; } // forward declaration
      this.i = save;
      return false;
    }
    this.i++;
    const path = ctx.path.concat(name ? [name] : []);
    const rec = {kind: kw.v, name, qualified: name ? ctx.path.concat([name]).join('::') : null, scope: ctx.path.join('::'), owner: ctx.owner || null,
      template, specialization, align, pack: this.pack.length ? this.pack[this.pack.length - 1] : null, bases, fields: [], methods: [], constants: [], nested: [],
      access, line: kw.line};
    this.out.structs.push(rec);
    if (ctx.rec) ctx.rec.nested.push(rec.qualified || '(anonymous ' + kw.v + ')');
    this.scope({kind: kw.v === 'class' ? 'class' : 'struct', path, owner: rec.qualified || (ctx.owner || '') + '::(anonymous)', rec});
    // declarators after the closing brace: `} name;` / `} name[2];` / `};`
    const tail = [];
    while (this.i < this.toks.length && !this.is(';')) { if (this.peek().t !== 'pp') tail.push(this.peek()); this.i++; }
    const trail = this.toks[this.i] && this.toks[this.i].trail;
    this.i++;
    if (ctx.rec) {
      if (tail.length && tail[0].t === 'id') {
        const br = tail.findIndex(x => x.v === '[');
        ctx.rec.fields.push({name: tail[0].v, type: rec.qualified || '(anonymous ' + kw.v + ')', anonymous: !name, record: rec, count: br >= 0 ? joinType(tail.slice(br + 1, tail.length - 1)) : null,
          countValue: br >= 0 ? intValue(tail.slice(br + 1, tail.length - 1).map(x => x.v)) : null, offset: offsetOf(trail), comment: trail || null, access, line: kw.line});
      } else if (!name) {
        ctx.rec.fields.push({name: null, type: '(anonymous ' + kw.v + ')', anonymous: true, record: rec, count: null, countValue: null, offset: offsetOf(trail), comment: trail || null, access, line: kw.line});
      }
    }
    return true;
  }
  // A field, variable, constant, method or function. Consumes through the terminating ; or body.
  declaration(ctx, access, template, isFriend) {
    const startTok = this.peek();
    const toks = [];
    let paren = 0, bodyStart = -1, hadBody = false, eqAt = -1, firstParen = -1, declAlign = null;
    let trail = null;
    while (this.i < this.toks.length) {
      const t = this.peek();
      if (t.t === 'pp') { this.i++; continue; }
      if (t.t === 'id' && t.v === 'alignas' && this.is('(', 1) && !toks.length) {
        this.i++;
        declAlign = intValue(this.group('(', ')').map(x => x.v));
        continue;
      }
      // (a generated header has a field literally named `operator`: `EComparisonType operator; // 50`)
      if (t.t === 'id' && t.v === 'operator' && !paren && eqAt < 0 && firstParen < 0 && !this.is(';', 1)) {
        // operator name: everything up to the parameter list (operator(), operator==, operator bool, operator T*)
        toks.push(t);
        this.i++;
        if (this.is('(') && this.is(')', 1)) { toks.push(this.peek(), this.peek(1)); this.i += 2; }
        else while (this.i < this.toks.length && !this.is('(')) { if (this.peek().t !== 'pp') toks.push(this.peek()); this.i++; }
        continue;
      }
      if (t.t === 'p' && t.v === '[' && this.is('[', 1) && !paren) { this.group('[', ']'); continue; } // [[attribute]]
      if (t.t === 'id' && t.v === '__declspec' && this.is('(', 1)) { this.i++; this.group('(', ')'); continue; }
      if (t.t === 'p') {
        if (t.v === '(' || t.v === '[') { if (t.v === '(' && !paren && firstParen < 0 && eqAt < 0) firstParen = toks.length; paren++; }
        else if (t.v === ')' || t.v === ']') paren--;
        else if (t.v === '<' && !paren && eqAt < 0 && firstParen < 0 && toks.length && toks[toks.length - 1].t === 'id' && toks[toks.length - 1].v !== 'operator') {
          // template argument list in a type
          const st = this.i;
          this.angle();
          for (let k = st; k < this.i; k++) if (this.toks[k].t !== 'pp') toks.push(this.toks[k]);
          continue;
        }
        else if (t.v === '=' && !paren && eqAt < 0) eqAt = toks.length;
        else if (t.v === '{' && !paren) {
          // function body, or a brace initializer of a variable
          bodyStart = toks.length;
          this.group('{', '}');
          hadBody = true;
          const isFunc = firstParen >= 0 && (eqAt < 0 || eqAt > firstParen);
          if (isFunc) { if (this.is(';')) { trail = this.peek().trail || null; this.i++; } else { const prev = this.toks[this.i - 1]; trail = prev && prev.trail || null; } break; }
          continue;
        }
        else if (t.v === ';' && !paren) { trail = t.trail || (toks.length ? toks[toks.length - 1].trail : null) || null; this.i++; break; }
        else if (t.v === '}' && !paren) break; // malformed: leave the scope close to the caller
      }
      toks.push(t);
      this.i++;
    }
    if (!toks.length) { if (this.peek() === startTok) this.i++; return; }
    if (isFriend) return;
    const isFunc = firstParen >= 0 && (eqAt < 0 || eqAt > firstParen) && !this.fieldWithParens(toks, firstParen);
    const scope = ctx.path.join('::');
    if (isFunc) {
      // name: tokens before the first paren at depth 0, from the last type boundary
      let k = firstParen - 1;
      let name = '';
      let isOperator = false;
      // operator forms: operator== ( , operator() ( , operator bool ( , operator new ( , operator T* (
      const opIdx = toks.slice(0, firstParen + 1).map(x => x.v).lastIndexOf('operator');
      if (opIdx >= 0 && toks[opIdx].t === 'id' && opIdx < firstParen) {
        isOperator = true;
        name = 'operator' + (toks[opIdx + 1] && toks[opIdx + 1].t === 'id' ? ' ' : '') + joinType(toks.slice(opIdx + 1, firstParen));
        k = opIdx - 1;
      } else {
        if (k >= 0 && toks[k].t === 'id') { name = toks[k].v; k--; }
        if (k >= 0 && toks[k].v === '~') { name = '~' + name; k--; }
      }
      // qualified prefix A::B::name
      const qual = [];
      while (k >= 1 && toks[k].v === '::' ) {
        // step over template args in the qualifier: A<T>::name
        let q = k - 1;
        if (toks[q].v === '>') { let d = 0; for (; q >= 0; q--) { if (toks[q].v === '>') d++; else if (toks[q].v === '<') { if (--d === 0) { q--; break; } } } }
        if (q >= 0 && toks[q].t === 'id') { qual.unshift(toks[q].v); k = q - 1; } else break;
      }
      const retToks = toks.slice(0, k + 1).filter(x => !ATTR_WORDS.has(x.v) && !(x.t === 'id' && x.v === 'RED4EXT_INLINE'));
      const flagsOf = w => toks.slice(0, firstParen).some(x => x.t === 'id' && x.v === w);
      // parameters
      let depth = 0, close = -1;
      for (let q = firstParen; q < toks.length; q++) {
        if (toks[q].t !== 'p') continue;
        if (toks[q].v === '(') depth++;
        else if (toks[q].v === ')' && --depth === 0) { close = q; break; }
      }
      const paramToks = close > firstParen ? toks.slice(firstParen + 1, close) : [];
      const params = splitParams(paramToks);
      let after = close >= 0 ? toks.slice(close + 1) : [];
      const initAt = after.findIndex(x => x.t === 'p' && (x.v === ':' || x.v === '->'));
      if (initAt >= 0) after = after.slice(0, initAt); // constructor initializers / trailing return type are not qualifiers
      const pure = after.some((x, q) => x.v === '=' && after[q + 1] && after[q + 1].v === '0');
      const deleted = after.some((x, q) => x.v === '=' && after[q + 1] && after[q + 1].v === 'delete');
      const defaulted = after.some((x, q) => x.v === '=' && after[q + 1] && after[q + 1].v === 'default');
      const fn = {name, qualifier: qual.join('::') || null, returns: joinType(retToks), params, scope, owner: ctx.owner || null, template,
        virtual: flagsOf('virtual'), static: flagsOf('static'), constexpr: flagsOf('constexpr'), isOperator,
        const: after.some(x => x.t === 'id' && x.v === 'const'), override: after.some(x => x.t === 'id' && x.v === 'override'),
        pure, deleted, defaulted, hasBody: hadBody, vtableOffset: offsetOf(trail), comment: trail || null, access, line: startTok.line,
        src: this.text.slice(startTok.pos, this.toks[this.i - 1] ? this.toks[this.i - 1].end : startTok.end)};
      if (qual.length && ctx.kind === 'ns') this.out.definitions.push(fn);
      else if (ctx.rec) ctx.rec.methods.push(fn);
      else this.out.functions.push(fn);
      return;
    }
    // Variable / field / constant, possibly several declarators.
    const declEnd = eqAt >= 0 ? eqAt : (bodyStart >= 0 ? bodyStart : toks.length);
    let head = toks.slice(0, declEnd);
    const init = eqAt >= 0 ? joinType(toks.slice(eqAt + 1)) : (hadBody ? '{...}' : null);
    const isStatic = head.some(x => x.t === 'id' && x.v === 'static');
    const isConstexpr = head.some(x => x.t === 'id' && (x.v === 'constexpr' || x.v === 'constinit'));
    head = head.filter(x => !(x.t === 'id' && (x.v === 'static' || x.v === 'constexpr' || x.v === 'inline' || x.v === 'mutable' || x.v === 'extern' || x.v === 'constinit' || x.v === 'thread_local')));
    const falign = declAlign;
    // split declarators on commas at depth 0 (float X, Y, Z;)
    const groups = [];
    let cur = [], depth = 0;
    for (const x of head) {
      if (x.t === 'p' && (x.v === '(' || x.v === '[' || x.v === '<')) depth++;
      if (x.t === 'p' && (x.v === ')' || x.v === ']' || x.v === '>')) depth--;
      if (x.t === 'p' && x.v === '>>') depth -= 2;
      if (!depth && x.t === 'p' && x.v === ',') { groups.push(cur); cur = []; } else cur.push(x);
    }
    groups.push(cur);
    let baseType = null;
    groups.forEach((g, gi) => {
      if (!g.length) return;
      // function pointer: T (*name)(args) ; T (Class::*name)(args)
      let name = null, typeToks = null, count = null, countToks = null, bits = null;
      const fp = g.findIndex((x, q) => x.v === '(' && g.slice(q + 1, q + 5).some(y => y.v === '*'));
      if (fp >= 0) {
        let q = fp + 1;
        while (q < g.length && g[q].v !== ')') { if (g[q].t === 'id') name = g[q].v; q++; }
        typeToks = g.filter((x, idx) => !(idx > fp && idx < q && x.t === 'id' && x.v === name));
      } else {
        let end = g.length;
        const colon = g.findIndex((x, q) => x.t === 'p' && x.v === ':' && q > 0);
        // `ChannelCurve:Float curves;` (two generated headers) is not a bit-field: the type spelling itself has a
        // colon. That is not valid C++; the member is kept with the spelling as written so that it is not lost.
        const after = colon > 0 ? g.slice(colon + 1) : [];
        const colonInType = after.length >= 2 && after.every(x => x.t === 'id') && intValue(after.map(x => x.v)) === null;
        if (colon > 0 && !colonInType) { bits = intValue(after.map(x => x.v)); end = colon; }
        const br = g.findIndex(x => x.t === 'p' && x.v === '[');
        if (br > 0 && br < end) {
          // possibly several dimensions: a[2][3]
          countToks = [];
          let q = br, dims = [];
          while (q < end && g[q].v === '[') { let e = q + 1, d2 = 1; const inner = []; while (e < end && d2) { if (g[e].v === '[') d2++; else if (g[e].v === ']') { if (--d2 === 0) break; } inner.push(g[e]); e++; } dims.push(inner); q = e + 1; }
          countToks = dims;
          end = br;
        }
        for (let q = end - 1; q >= 0; q--) if (g[q].t === 'id') { name = g[q].v; typeToks = g.slice(0, q).concat(g.slice(q + 1, end)); break; }
      }
      if (!name) return;
      if (gi === 0) baseType = typeToks.filter(x => x.v !== '*' && x.v !== '&');
      else typeToks = baseType.concat(typeToks);
      const type = joinType(typeToks);
      if (!type) { return; }
      if (countToks) {
        const vals = countToks.map(d => intValue(d.map(x => x.v)));
        count = {expr: countToks.map(d => joinType(d)).join(']['), value: vals.every(v => v !== null) ? vals.reduce((a, b) => a * b, 1) : null};
      }
      const entry = {name, type, count: count ? count.expr : null, countValue: count ? count.value : null, bits, align: falign, init, static: isStatic, constexpr: isConstexpr,
        offset: offsetOf(trail), comment: trail || null, access, line: startTok.line};
      if (ctx.rec) {
        if (isStatic || isConstexpr) ctx.rec.constants.push(entry); else ctx.rec.fields.push(entry);
      } else this.out.variables.push(Object.assign(entry, {scope}));
    });
  }
  // `T (*name)(args);` is a field although it has parentheses before any `=`.
  fieldWithParens(toks, firstParen) {
    const a = toks[firstParen + 1], b = toks[firstParen + 2];
    if (a && a.v === '*' && b && b.t === 'id') return true;
    // T (Class::*name)(args)
    for (let q = firstParen + 1; q < Math.min(toks.length, firstParen + 8); q++) {
      if (toks[q].v === ')') break;
      if (toks[q].v === '*' && toks[q - 1] && toks[q - 1].v === '::') return true;
    }
    return false;
  }
}

// `// 40`, `// 1B0`, `// 0x48 - note` -> offset in bytes
function offsetOf(trail) {
  if (!trail) return null;
  const m = /^(?:0x)?([0-9A-Fa-f]{1,8})\b(?!\w)/.exec(trail.trim());
  return m ? parseInt(m[1], 16) : null;
}

function splitParams(toks) {
  const out = [];
  let cur = [], depth = 0;
  const flush = () => {
    if (!cur.length) return;
    if (cur.length === 1 && cur[0].v === 'void') { cur = []; return; }
    const eq = cur.findIndex(x => x.t === 'p' && x.v === '=');
    const decl = eq >= 0 ? cur.slice(0, eq) : cur;
    let name = null, type = decl;
    const last = decl[decl.length - 1];
    if (decl.length > 1 && last.t === 'id' && !['const', 'int', 'char', 'long', 'short', 'unsigned', 'float', 'double', 'bool', 'void'].includes(last.v) && decl[decl.length - 2].v !== '::') {
      name = last.v; type = decl.slice(0, -1);
    }
    out.push({name, type: joinType(type), default: eq >= 0 ? joinType(cur.slice(eq + 1)) : null});
    cur = [];
  };
  for (const x of toks) {
    if (x.t === 'p' && (x.v === '(' || x.v === '[' || x.v === '<' || x.v === '{')) depth++;
    if (x.t === 'p' && (x.v === ')' || x.v === ']' || x.v === '>' || x.v === '}')) depth--;
    if (x.t === 'p' && x.v === '>>') depth -= 2;
    if (!depth && x.t === 'p' && x.v === ',') flush(); else cur.push(x);
  }
  flush();
  return out;
}

function scan(text, file) { return new Scanner(text, file).run(); }

module.exports = {scan, tokenize, intValue, offsetOf};
