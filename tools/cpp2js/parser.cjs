'use strict';
// Tolerant recursive-descent parser for the C++ subset used by RED4ext plugins. Regions it cannot parse become
// Opaque nodes with a token span and a reason, so the translator can report them instead of guessing.
const LIMITS = Object.freeze({depth: 160, nodes: 2000000});

class ParseError extends Error {}

const BUILTIN = new Set(['void', 'bool', 'char', 'wchar_t', 'char8_t', 'char16_t', 'char32_t', 'short', 'int', 'long', 'float', 'double',
  'signed', 'unsigned', 'auto', '__int64', '__int32', '__int16', '__int8']);
const SPECIFIERS = new Set(['const', 'volatile', 'static', 'inline', 'constexpr', 'consteval', 'constinit', 'extern', 'mutable', 'thread_local',
  'virtual', 'explicit', 'friend', 'register', 'typename', '__forceinline', '__inline', '__cdecl', '__stdcall', '__fastcall', '__thiscall',
  '__vectorcall', 'WINAPI', 'APIENTRY', 'CALLBACK', 'RED4EXT_C_EXPORT', 'RED4EXT_CALL', 'RED4EXT_INLINE', 'RED4EXT_EXPORT', 'DLLEXPORT', 'noexcept']);
const WIN_TYPES = new Set(['DWORD', 'HMODULE', 'HINSTANCE', 'BOOL', 'LPVOID', 'HANDLE', 'BYTE', 'WORD', 'UINT', 'ULONG', 'LONG', 'LPCSTR', 'LPCWSTR',
  'LPSTR', 'LPWSTR', 'WCHAR', 'CHAR', 'HWND', 'LRESULT', 'WPARAM', 'LPARAM', 'PVOID', 'SIZE_T', 'ULONG_PTR', 'UINT_PTR', 'INT_PTR', 'HRESULT',
  'PEXCEPTION_POINTERS', 'LONG_PTR', 'FARPROC', 'HKEY', 'LPDWORD', 'PDWORD', 'DWORD64', 'QWORD']);
const STMT_KEYWORDS = new Set(['if', 'else', 'while', 'do', 'for', 'switch', 'case', 'default', 'break', 'continue', 'return', 'goto', 'try',
  '__try', '__except', '__finally', '__leave', 'throw', 'co_return', 'co_yield', 'co_await']);
const EXPR_KEYWORDS = new Set(['this', 'nullptr', 'true', 'false', 'NULL', 'new', 'delete', 'sizeof', 'alignof', 'static_cast',
  'reinterpret_cast', 'const_cast', 'dynamic_cast', 'operator', 'throw', 'noexcept', 'decltype', 'typeid', 'requires']);
const ASSIGN_OPS = new Set(['=', '+=', '-=', '*=', '/=', '%=', '<<=', '>>=', '&=', '|=', '^=']);
const BIN_LEVELS = [['||'], ['&&'], ['|'], ['^'], ['&'], ['==', '!='], ['<', '>', '<=', '>=', '<=>'], ['<<', '>>'], ['+', '-'], ['*', '/', '%'], ['.*', '->*']];

// Pre-scan: names introduced as types anywhere in the plugin (struct/class/union/enum/using/typedef).
function collectTypeNames(tokens, into = new Set()) {
  for (let i = 0; i < tokens.length - 1; i++) {
    const t = tokens[i];
    if (t.t !== 'id') continue;
    if (['struct', 'class', 'union', 'enum'].includes(t.v)) {
      let j = i + 1;
      if (tokens[j] && (tokens[j].v === 'class' || tokens[j].v === 'struct')) j++;
      while (tokens[j] && tokens[j].v === '[' ) { let d = 0; do { if (tokens[j].v === '[') d++; else if (tokens[j].v === ']') d--; j++; } while (tokens[j] && d > 0); }
      if (tokens[j] && tokens[j].t === 'id' && !SPECIFIERS.has(tokens[j].v)) into.add(tokens[j].v);
    } else if (t.v === 'using' && tokens[i + 1] && tokens[i + 1].t === 'id' && tokens[i + 2] && tokens[i + 2].v === '=') into.add(tokens[i + 1].v);
    else if (t.v === 'typedef') {
      let j = i + 1, last = null, depth = 0;
      for (; j < tokens.length && j < i + 200; j++) {
        const v = tokens[j].v;
        if (v === '(' || v === '{' || v === '[') depth++; else if (v === ')' || v === '}' || v === ']') depth--;
        else if (v === ';' && depth <= 0) break;
        if (tokens[j].t === 'id' && depth <= 1) last = v;
      }
      if (last) into.add(last);
    }
  }
  return into;
}

class Parser {
  constructor(tokens, options = {}) {
    this.toks = tokens;
    this.pos = 0;
    this.half = false; // second half of a split '>>'
    this.depth = 0;
    this.nodes = 0;
    this.typeNames = options.typeNames || new Set();
    this.file = tokens.length ? tokens[0].file : '<input>';
    this.limits = {...LIMITS, ...(options.limits || {})};
  }
  // ---- token stream ----
  peek(k = 0) {
    if (this.half) return k === 0 ? {...this.toks[this.pos], v: '>', t: 'op'} : this.toks[Math.min(this.pos + k, this.toks.length - 1)];
    return this.toks[Math.min(this.pos + k, this.toks.length - 1)];
  }
  next() {
    const t = this.peek();
    if (this.half) { this.half = false; this.pos++; return t; }
    if (t.t !== 'eof') this.pos++;
    return t;
  }
  is(v, k = 0) { const t = this.peek(k); return t.v === v && (t.t === 'op' || t.t === 'id'); }
  isOp(v, k = 0) { const t = this.peek(k); return t.t === 'op' && t.v === v; }
  isId(k = 0) { return this.peek(k).t === 'id'; }
  eat(v) { if (this.is(v)) { this.next(); return true; } return false; }
  expect(v) {
    if (!this.is(v)) { const t = this.peek(); throw new ParseError(t.file + ':' + t.line + ': expected "' + v + '" but found "' + (t.v || 'end of file') + '"'); }
    return this.next();
  }
  expectId() {
    const t = this.peek();
    if (t.t !== 'id') throw new ParseError(t.file + ':' + t.line + ': expected identifier but found "' + (t.v || 'end of file') + '"');
    return this.next();
  }
  save() { return {pos: this.pos, half: this.half}; }
  restore(s) { this.pos = s.pos; this.half = s.half; }
  closeAngle() {
    const t = this.peek();
    if (t.t === 'op' && t.v === '>') { this.next(); return; }
    if (t.t === 'op' && t.v === '>>' && !this.half) { this.half = true; return; }
    throw new ParseError(t.file + ':' + t.line + ': expected ">"');
  }
  // Depth guard. A depth error is fatal for the current statement/declaration: speculative alternatives rethrow it
  // (e.fatal), so deeply nested input cannot trigger exponential re-parsing.
  enter() {
    if (this.depth + 1 > this.limits.depth) { const e = new ParseError(this.peek().file + ':' + this.peek().line + ': nesting too deep (limit ' + this.limits.depth + ')'); e.fatal = true; throw e; }
    if (++this.nodes > this.limits.nodes) { const e = new ParseError('node limit exceeded'); e.fatal = true; throw e; }
    this.depth++;
  }
  leave() { this.depth--; }
  node(type, start, props) {
    const t = this.toks[start] || this.peek();
    return {type, loc: {file: t.file, line: t.line}, span: [start, Math.max(start, this.pos - 1)], ...props};
  }
  // Skips a balanced group starting at the current opener; returns the end index.
  skipBalanced() {
    const open = this.peek().v, close = {'(': ')', '[': ']', '{': '}', '<': '>'}[open];
    let depth = 0;
    while (this.peek().t !== 'eof') {
      const t = this.next();
      if (t.t !== 'op') continue;
      if (t.v === open) depth++;
      else if (t.v === close) { depth--; if (depth === 0) return; }
      else if (open === '<' && t.v === '>>') { depth -= 2; if (depth <= 0) return; }
      else if (open === '<' && (t.v === ';' || t.v === '{')) throw new ParseError(t.file + ':' + t.line + ': unbalanced template brackets');
    }
    throw new ParseError('unbalanced "' + open + '"');
  }
  // Skips to the end of the current statement/declaration: a ';' at depth 0, or a balanced {} block (+ optional ';').
  skipStatement(stopAtBrace = false) {
    while (this.peek().t !== 'eof') {
      const t = this.peek();
      if (t.t === 'op' && t.v === ';') { this.next(); return; }
      if (t.t === 'op' && t.v === '}') { if (stopAtBrace) return; this.next(); return; }
      if (t.t === 'op' && (t.v === '(' || t.v === '[')) { this.skipBalanced(); continue; }
      if (t.t === 'op' && t.v === '{') { this.skipBalanced(); if (this.isOp(';')) this.next(); return; }
      this.next();
    }
  }
  // Error recovery: skips to the end of the statement. Unlike skipStatement it tolerates unbalanced ( and [:
  // a ';' outside braces always ends the region, and an unmatched '}' is left for the enclosing block.
  recover(stopAtBrace) {
    let brace = 0;
    while (this.peek().t !== 'eof') {
      const t = this.peek();
      if (t.t === 'op' && t.v === '{') { brace++; this.next(); continue; }
      if (t.t === 'op' && t.v === '}') {
        if (brace === 0) { if (!stopAtBrace) this.next(); return; }
        brace--; this.next();
        if (brace === 0) { if (this.isOp(';')) this.next(); return; }
        continue;
      }
      if (t.t === 'op' && t.v === ';' && brace === 0) { this.next(); return; }
      this.next();
    }
  }
  opaque(start, reason, stopAtBrace) {
    this.restore({pos: start, half: false});
    this.recover(stopAtBrace);
    if (this.pos === start && this.peek().t !== 'eof' && !(stopAtBrace && this.isOp('}'))) this.next();
    return this.node('Opaque', start, {reason});
  }

  // ---- translation unit ----
  parseTranslationUnit() {
    const decls = [];
    while (this.peek().t !== 'eof') {
      if (this.isOp('}')) { const s = this.pos; this.next(); decls.push(this.node('Opaque', s, {reason: 'unbalanced closing brace'})); continue; }
      this.depth = 0;
      decls.push(...this.declarationSafe({cls: null}));
    }
    return {type: 'TranslationUnit', file: this.file, decls};
  }
  declarationSafe(ctx) {
    const start = this.pos, depth = this.depth;
    try {
      return this.declaration(ctx);
    } catch (e) {
      if (!(e instanceof ParseError)) throw e;
      this.depth = depth;
      return [this.opaque(start, 'parse error: ' + e.message.replace(/^[^:]*:\d+: /, ''), true)];
    }
  }
  skipAttributes() {
    let any = false;
    for (;;) {
      if (this.isOp('[') && this.isOp('[', 1)) { this.skipBalanced(); any = true; continue; }
      if (this.is('__declspec') || this.is('alignas') || this.is('__pragma') || this.is('_Pragma')) { this.next(); if (this.isOp('(')) this.skipBalanced(); any = true; continue; }
      return any;
    }
  }
  declaration(ctx) {
    this.skipAttributes();
    const start = this.pos, t = this.peek();
    if (this.isOp(';')) { this.next(); return []; }
    if (t.t !== 'id' && !this.isOp('::') && !this.isOp('~')) return [this.opaque(start, 'unexpected token "' + t.v + '"', true)];
    if (t.v === 'namespace') {
      this.next();
      const names = [];
      if (this.is('inline')) this.next();
      while (this.isId()) { names.push(this.next().v); if (!this.eat('::')) break; if (this.is('inline')) this.next(); }
      if (this.isOp('=')) { this.skipStatement(); return [this.node('NamespaceAlias', start, {name: names.join('::')})]; }
      this.skipAttributes();
      this.expect('{');
      const decls = [];
      this.enter();
      try { while (!this.isOp('}') && this.peek().t !== 'eof') decls.push(...this.declarationSafe(ctx)); } finally { this.leave(); }
      this.expect('}');
      return [this.node('Namespace', start, {name: names.join('::'), decls})];
    }
    if (t.v === 'using') {
      this.next();
      if (this.eat('namespace')) { const name = this.qualifiedName(); this.expect(';'); return [this.node('UsingNamespace', start, {name})]; }
      if (this.isId() && this.isOp('=', 1)) {
        const name = this.next().v; this.next();
        const type = this.typeId();
        this.expect(';');
        return [this.node('Alias', start, {name, aliased: type})];
      }
      this.skipStatement();
      return [this.node('UsingDecl', start, {})];
    }
    if (t.v === 'typedef') {
      this.next();
      const spec = this.declSpecifiers();
      const decls = [];
      do { const d = this.declarator(spec.type, true); decls.push(this.node('Alias', start, {name: d.name, aliased: d.type})); } while (this.eat(','));
      this.expect(';');
      return decls;
    }
    if (t.v === 'template') {
      this.next();
      if (this.isOp('<')) this.skipBalanced();
      const inner = this.declarationSafe(ctx);
      const named = inner.find(d => d.name);
      return [{...this.node('Opaque', start, {reason: 'template declaration'}), name: named ? named.name : null, template: inner}];
    }
    if (t.v === 'extern' && this.peek(1).t === 'str') {
      this.next(); this.next();
      if (this.isOp('{')) {
        this.next();
        const decls = [];
        while (!this.isOp('}') && this.peek().t !== 'eof') decls.push(...this.declarationSafe(ctx));
        this.expect('}');
        return decls;
      }
      return this.declaration(ctx);
    }
    if (t.v === 'static_assert') { this.skipStatement(); return []; }
    if (ctx.cls && ['public', 'private', 'protected'].includes(t.v) && this.isOp(':', 1)) { this.next(); this.next(); return [this.node('Access', start, {access: t.v})]; }
    if (ctx.cls && t.v === 'friend') { this.skipStatement(); return []; }
    if (['struct', 'class', 'union', 'enum'].includes(t.v) && this.isRecordDefinition()) return this.recordDeclaration(ctx);
    if (['struct', 'class', 'union', 'enum'].includes(t.v) && this.isId(1) && this.isOp(';', 2)) { this.next(); this.next(); this.next(); return []; }
    if (t.v === 'enum' && (this.is('class', 1) || this.is('struct', 1)) && this.isOp(';', 3)) { this.skipStatement(); return []; }
    return this.simpleDeclaration(ctx, start);
  }
  isRecordDefinition() {
    const s = this.save();
    try {
      this.next();
      if (this.is('class') || this.is('struct')) this.next();
      this.skipAttributes();
      if (this.isId() && !this.isOp('{')) { this.qualifiedName(); }
      if (this.is('final')) this.next();
      if (this.isOp(':')) {
        let guard = 0;
        while (!this.isOp('{') && !this.isOp(';') && this.peek().t !== 'eof' && guard++ < 400) { if (this.isOp('<') || this.isOp('(')) this.skipBalanced(); else this.next(); }
      }
      return this.isOp('{');
    } catch (_) { return false; } finally { this.restore(s); }
  }
  recordDeclaration(ctx) {
    const start = this.pos;
    const kw = this.next().v;
    if (kw === 'enum') return this.enumDeclaration(start);
    this.skipAttributes();
    let name = null;
    if (this.isId()) name = this.qualifiedName();
    if (this.is('final')) this.next();
    const bases = [];
    if (this.eat(':')) {
      do {
        let access = kw === 'struct' ? 'public' : 'private';
        while (['public', 'private', 'protected', 'virtual'].includes(this.peek().v)) { const a = this.next().v; if (a !== 'virtual') access = a; }
        const type = this.typeSpecifierName();
        bases.push({name: type.name, access, type});
      } while (this.eat(','));
    }
    this.expect('{');
    const members = [];
    const inner = {cls: name || '<anonymous>', kind: kw};
    this.enter();
    try { while (!this.isOp('}') && this.peek().t !== 'eof') members.push(...this.declarationSafe(inner)); } finally { this.leave(); }
    this.expect('}');
    const rec = this.node('Record', start, {kind: kw, name, bases, members});
    // Trailing declarators: struct X {...} a, *b;
    const out = [rec];
    if (!this.isOp(';')) {
      const type = {name: name || null, parts: [{id: name}], record: rec, quals: {}, ptr: 0, ref: null};
      const declStart = this.pos;
      const declarators = [];
      do declarators.push(this.initDeclarator(type, ctx)); while (this.eat(','));
      out.push(this.node('VarDecl', declStart, {spec: {}, declarators}));
    }
    this.expect(';');
    return out;
  }
  enumDeclaration(start) {
    let scoped = false;
    if (this.is('class') || this.is('struct')) { this.next(); scoped = true; }
    this.skipAttributes();
    let name = null, base = null;
    if (this.isId()) name = this.qualifiedName();
    if (this.eat(':')) base = this.typeId();
    this.expect('{');
    const items = [];
    while (!this.isOp('}')) {
      const it = this.expectId();
      this.skipAttributes();
      let value = null;
      if (this.eat('=')) value = this.assignment({noComma: true});
      items.push({name: it.v, value, line: it.line});
      if (!this.eat(',')) break;
    }
    this.expect('}');
    const rec = this.node('Enum', start, {name, scoped, base, items});
    const out = [rec];
    if (!this.isOp(';')) {
      const type = {name, parts: [{id: name}], quals: {}, ptr: 0, ref: null};
      const declStart = this.pos, declarators = [];
      do declarators.push(this.initDeclarator(type, {})); while (this.eat(','));
      out.push(this.node('VarDecl', declStart, {spec: {}, declarators}));
    }
    this.expect(';');
    return out;
  }
  // Declarations and function definitions.
  simpleDeclaration(ctx, start) {
    // Constructor / destructor in a class body or out of class (X::X / X::~X).
    const ctor = this.tryConstructor(ctx);
    if (ctor) return [ctor];
    const spec = this.declSpecifiers();
    if (this.isOp(';')) { this.next(); return []; }
    const first = this.declarator(spec.type, false, ctx);
    if (first.isFunction) {
      const fn = this.functionRest(start, spec, first, ctx);
      return [fn];
    }
    // Bit-field: `uint8_t lo : 4, hi : 4;` keeps each declarator's width (stores are masked by the translator).
    const declWithWidth = d => {
      if (ctx.cls && this.isOp(':')) { this.next(); d.bitWidth = this.conditional(); if (this.isOp('=') || this.isOp('{')) { const r = this.initRest(d, ctx); d.init = r.init; } }
      return d;
    };
    const declarators = [declWithWidth(this.initRest(first, ctx))];
    while (this.eat(',')) declarators.push(declWithWidth(this.initDeclarator(spec.type, ctx)));
    this.expect(';');
    return [this.node('VarDecl', start, {spec: spec.spec, declarators})];
  }
  tryConstructor(ctx) {
    const s = this.save(), start = this.pos;
    let explicit = false;
    while (['explicit', 'inline', 'constexpr', 'virtual'].includes(this.peek().v)) { this.next(); explicit = true; }
    let parts = [], dtor = false;
    if (ctx.cls && (this.isOp('~') || (this.isId() && this.peek().v === ctx.cls.split('::').pop())) && this.isOp('(', this.isOp('~') ? 2 : 1)) {
      if (this.eat('~')) dtor = true;
      parts = [ctx.cls.split('::').pop()];
      this.next();
    } else if (this.isId()) {
      // Out-of-class: A::B::A( or A::~A(
      const names = [];
      const s2 = this.save();
      while (this.isId() && this.isOp('::', 1) && (this.isId(2) || this.isOp('~', 2))) { names.push(this.next().v); this.next(); }
      if (names.length && this.eat('~')) dtor = true;
      if (names.length && this.isId() && this.peek().v === names[names.length - 1] && this.isOp('(', 1)) { names.push(this.next().v); parts = names; }
      else { this.restore(s2); this.restore(s); return null; }
    } else { this.restore(s); return null; }
    try {
      const params = this.parameterList();
      while (['noexcept', 'override', 'final', 'const'].includes(this.peek().v)) { this.next(); if (this.isOp('(')) this.skipBalanced(); }
      let inits = [], body = null, deleted = false;
      if (this.eat('=')) { this.next(); deleted = true; this.expect(';'); }
      else {
        if (this.eat(':')) {
          do {
            const name = this.qualifiedName();
            if (this.isOp('<')) this.skipBalanced();
            let args;
            if (this.isOp('(')) args = this.callArgs();
            else { args = [this.initList()]; }
            inits.push({name, args});
          } while (this.eat(','));
        }
        if (this.isOp('{')) body = this.block();
        else this.expect(';');
      }
      return this.node('FuncDef', start, {name: parts.join('::'), parts, isCtor: !dtor, isDtor: dtor, params, inits, body, deleted,
        ret: null, spec: {explicit}, cls: ctx.cls});
    } catch (e) {
      if (!(e instanceof ParseError) || e.fatal) throw e;
      this.restore(s);
      return null;
    }
  }
  declSpecifiers() {
    const spec = {};
    const type = this.typeSpecifier(spec);
    return {spec, type};
  }
  // Parses specifiers + base type (+ cv). Pointer/reference operators belong to declarators.
  typeSpecifier(spec = {}) {
    this.enter();
    try {
      const quals = {};
      let builtin = [], named = null, sawSpec = false;
      for (;;) {
        this.skipAttributes();
        const t = this.peek();
        if (t.t !== 'id' && !(t.t === 'op' && t.v === '::')) break;
        if (SPECIFIERS.has(t.v)) {
          this.next(); sawSpec = true;
          if (t.v === 'const' || t.v === 'volatile') quals[t.v] = true; else spec[t.v] = true;
          if (t.v === 'noexcept' && this.isOp('(')) this.skipBalanced();
          continue;
        }
        if (['struct', 'class', 'union', 'enum'].includes(t.v) && !named && !builtin.length) { this.next(); continue; }
        if (BUILTIN.has(t.v) && !named) { builtin.push(this.next().v); continue; }
        if (t.v === 'decltype' && !named && !builtin.length) {
          const s = this.pos; this.next(); this.skipBalanced();
          named = {name: 'decltype', parts: [{id: 'decltype'}], decltype: true, span: [s, this.pos - 1]};
          continue;
        }
        if (!named && !builtin.length && (t.t === 'id' || t.v === '::') && !STMT_KEYWORDS.has(t.v) && !(EXPR_KEYWORDS.has(t.v) && t.v !== 'operator')) {
          if (t.v === 'operator') break;
          named = this.typeSpecifierName();
          continue;
        }
        break;
      }
      if (!named && !builtin.length) {
        const t = this.peek();
        throw new ParseError(t.file + ':' + t.line + ': expected a type but found "' + (t.v || 'end of file') + '"');
      }
      const base = named || {name: normBuiltin(builtin), parts: [{id: normBuiltin(builtin)}], builtin: true};
      return {...base, quals, ptr: 0, ref: null, sawSpec};
    } finally { this.leave(); }
  }
  typeSpecifierName() {
    const parts = [];
    let global = false;
    if (this.eat('::')) global = true;
    if (this.is('typename')) this.next();
    for (;;) {
      if (this.is('template')) this.next();
      const id = this.expectId().v;
      const part = {id};
      if (this.isOp('<')) part.args = this.templateArgs();
      parts.push(part);
      if (this.isOp('::') && (this.isId(1) || this.is('template', 1))) { this.next(); continue; }
      break;
    }
    return {name: parts.map(p => p.id).join('::'), parts, global};
  }
  templateArgs() {
    this.enter();
    try {
      this.expect('<');
      const args = [];
      if (this.isOp('>') || this.isOp('>>')) { this.closeAngle(); return args; }
      do {
        const s = this.save();
        let arg = null;
        try {
          const ty = this.typeId();
          if (this.isOp(',') || this.isOp('>') || this.isOp('>>')) arg = {kind: 'type', type: ty};
          else this.restore(s);
        } catch (e) { if (!(e instanceof ParseError) || e.fatal) throw e; this.restore(s); }
        if (!arg) arg = {kind: 'expr', expr: this.conditional({noGt: true})};
        if (this.isOp('...')) this.next();
        args.push(arg);
      } while (this.eat(','));
      this.closeAngle();
      return args;
    } finally { this.leave(); }
  }
  // type-id: specifiers + abstract declarator (pointers/references, function pointer).
  typeId() {
    const base = this.typeSpecifier({});
    return this.abstractDeclarator(base);
  }
  abstractDeclarator(base) {
    let type = {...base};
    for (;;) {
      if (this.isOp('*')) { this.next(); type = {...type, ptr: type.ptr + 1, ptrConst: false}; continue; }
      if (this.isOp('&') || this.isOp('&&')) { type = {...type, ref: this.next().v}; continue; }
      if (this.is('const') || this.is('volatile')) { this.next(); if (type.ptr) type = {...type, ptrConst: true}; else type = {...type, quals: {...type.quals, const: true}}; continue; }
      if (SPECIFIERS.has(this.peek().v) && /^(__|WINAPI|APIENTRY|CALLBACK|RED4EXT_CALL)/.test(this.peek().v)) { this.next(); continue; }
      break;
    }
    // Function type or function pointer: R(*)(Args) / R(Args)
    if (this.isOp('(') && (this.isOp('*', 1) || this.isOp('&', 1) || (this.peek(1).t === 'id' && SPECIFIERS.has(this.peek(1).v) && this.isOp('*', 2)))) {
      const s = this.save();
      try {
        this.next();
        while (this.isId() && SPECIFIERS.has(this.peek().v)) this.next();
        this.next();
        if (this.isId()) this.next();
        this.expect(')');
        const params = this.parameterList();
        while (this.is('noexcept') || this.is('const')) this.next();
        return {name: 'function-pointer', parts: [{id: 'function-pointer'}], fnPtr: {ret: type, params}, quals: {}, ptr: 0, ref: null};
      } catch (e) { if (!(e instanceof ParseError) || e.fatal) throw e; this.restore(s); }
    }
    if (this.isOp('(') && type.name !== 'function-pointer') {
      // std::function<R(Args)> style function type inside template args.
      const s = this.save();
      try {
        const params = this.parameterList();
        if (this.isOp(',') || this.isOp('>') || this.isOp('>>')) return {name: 'function-type', parts: [{id: 'function-type'}], fnPtr: {ret: type, params}, quals: {}, ptr: 0, ref: null};
        this.restore(s);
      } catch (e) { if (!(e instanceof ParseError) || e.fatal) throw e; this.restore(s); }
    }
    if (this.isOp('[')) { while (this.isOp('[')) this.skipBalanced(); type = {...type, array: true}; }
    return type;
  }
  // Declarator: pointer ops, name (qualified), function parameters or array dims.
  declarator(base, allowAbstract, ctx = {}) {
    this.enter();
    try {
      let type = {...base};
      for (;;) {
        if (this.isOp('*')) { this.next(); type = {...type, ptr: type.ptr + 1}; continue; }
        if (this.isOp('&') || this.isOp('&&')) { type = {...type, ref: this.next().v}; continue; }
        if (this.is('const') || this.is('volatile')) { this.next(); if (type.ptr) type.ptrConst = true; else type = {...type, quals: {...type.quals, const: true}}; continue; }
        if (this.isId() && SPECIFIERS.has(this.peek().v)) { this.next(); continue; }
        if (this.skipAttributes()) continue;
        break;
      }
      // Function pointer variable / parameter: R (*name)(params)
      if (this.isOp('(') && (this.isOp('*', 1) || (this.peek(1).t === 'id' && SPECIFIERS.has(this.peek(1).v)))) {
        const s = this.save();
        try {
          this.next();
          while (this.isId() && SPECIFIERS.has(this.peek().v)) this.next();
          this.expect('*');
          let name = null;
          if (this.isId()) name = this.qualifiedName();
          let arrayDims = [];
          while (this.isOp('[')) { const st = this.pos; this.skipBalanced(); arrayDims.push([st, this.pos - 1]); }
          this.expect(')');
          const params = this.parameterList();
          while (this.is('noexcept') || this.is('const')) this.next();
          return {name, type: {name: 'function-pointer', parts: [{id: 'function-pointer'}], fnPtr: {ret: type, params}, quals: {}, ptr: 0, ref: null, array: arrayDims.length > 0}, isFunction: false};
        } catch (e) { if (!(e instanceof ParseError) || e.fatal) throw e; this.restore(s); }
      }
      let name = null, operator = false;
      if (this.isId() || this.isOp('::') || this.isOp('~')) {
        const s = this.save();
        const parts = [];
        if (this.eat('::')) parts.push('');
        for (;;) {
          if (this.eat('~')) { parts.push('~' + this.expectId().v); break; }
          if (this.is('operator')) {
            this.next(); operator = true;
            let op = '';
            if (this.isOp('(') && this.isOp(')', 1)) { this.next(); this.next(); op = '()'; }
            else if (this.isOp('[') && this.isOp(']', 1)) { this.next(); this.next(); op = '[]'; }
            else { while (!this.isOp('(') && this.peek().t !== 'eof') op += this.next().v; }
            parts.push('operator' + op);
            break;
          }
          if (!this.isId()) { this.restore(s); break; }
          const id = this.next().v;
          if (this.isOp('<') && this.isOp('::', this.angleLength())) { this.templateArgs(); }
          parts.push(id);
          if (this.isOp('::') && (this.isId(1) || this.isOp('~', 1) || this.is('operator', 1))) { this.next(); continue; }
          break;
        }
        if (parts.length) name = parts.filter(Boolean).join('::');
      }
      if (!name && !allowAbstract) {
        const t = this.peek();
        throw new ParseError(t.file + ':' + t.line + ': expected a declarator name but found "' + (t.v || 'end of file') + '"');
      }
      if (this.isOp('(') && this.looksLikeParameters(ctx)) {
        const params = this.parameterList();
        return {name, type, params, isFunction: true, operator};
      }
      const arrayDims = [];
      while (this.isOp('[')) {
        this.next();
        if (this.isOp(']')) { this.next(); arrayDims.push(null); continue; }
        arrayDims.push(this.expression());
        this.expect(']');
      }
      return {name, type, arrayDims, isFunction: false, operator};
    } finally { this.leave(); }
  }
  angleLength() {
    // Number of tokens until the matching '>' (for out-of-class template members); 0 if unbalanced.
    let depth = 0;
    for (let k = 0; k < 64; k++) {
      const t = this.peek(k);
      if (t.t === 'eof' || t.v === ';' || t.v === '{') return 0;
      if (t.v === '<') depth++;
      else if (t.v === '>') { depth--; if (!depth) return k + 1; }
      else if (t.v === '>>') { depth -= 2; if (depth <= 0) return k + 1; }
    }
    return 0;
  }
  // Decides between "name(params)" (function) and "name(args)" (direct initialization).
  looksLikeParameters(ctx) {
    const t1 = this.peek(1);
    if (t1.t === 'op' && t1.v === ')') return !ctx.local; // T f(); is a function at namespace scope, value-init locally
    if (ctx.local) return false;
    if (t1.t === 'str' || t1.t === 'num' || t1.t === 'chr') return false;
    if (t1.t === 'op' && t1.v !== '::' && t1.v !== '...') return false;
    if (t1.t === 'id' && (BUILTIN.has(t1.v) || SPECIFIERS.has(t1.v) || this.typeNames.has(t1.v) || WIN_TYPES.has(t1.v) || /_t$/.test(t1.v))) return true;
    if (t1.t === 'id' && ['true', 'false', 'nullptr', 'this', 'NULL', 'sizeof', 'new'].includes(t1.v)) return false;
    const s = this.save();
    try {
      this.parameterList();
      const t = this.peek();
      return t.v === '{' || t.v === ';' || t.v === ':' || t.v === '->' || t.v === '=' || t.v === ',' ||
        ['const', 'override', 'final', 'noexcept', 'volatile', 'try', '&', '&&'].includes(t.v) || SPECIFIERS.has(t.v);
    } catch (e) { if (!(e instanceof ParseError) || e.fatal) throw e; return false; } finally { this.restore(s); }
  }
  parameterList() {
    this.enter();
    try {
      this.expect('(');
      const params = [];
      if (this.is('void') && this.isOp(')', 1)) { this.next(); this.next(); return params; }
      while (!this.isOp(')')) {
        if (this.isOp('...')) { this.next(); params.push({name: null, variadic: true, type: {name: '...', parts: [{id: '...'}], quals: {}, ptr: 0}}); break; }
        this.skipAttributes();
        const base = this.typeSpecifier({});
        const d = this.declarator(base, true, {});
        let def = null;
        if (this.eat('=')) def = this.assignment({noComma: true});
        params.push({name: d.name, type: d.isFunction ? {name: 'function-pointer', parts: [{id: 'function-pointer'}], fnPtr: {ret: d.type, params: d.params}, quals: {}, ptr: 0} : d.type,
          arrayDims: d.arrayDims, def});
        if (!this.eat(',')) break;
      }
      this.expect(')');
      return params;
    } finally { this.leave(); }
  }
  functionRest(start, spec, d, ctx) {
    const quals = {};
    for (;;) {
      const v = this.peek().v;
      if (['const', 'volatile', 'override', 'final', 'noexcept', '&', '&&'].includes(v) && (this.peek().t === 'id' || this.peek().t === 'op')) {
        this.next(); quals[v] = true; if (v === 'noexcept' && this.isOp('(')) this.skipBalanced(); continue;
      }
      if (this.isId() && SPECIFIERS.has(v)) { this.next(); continue; }
      if (this.skipAttributes()) continue;
      break;
    }
    let ret = d.type;
    if (this.eat('->')) ret = this.typeId();
    let body = null, pure = false, deleted = false, defaulted = false, tryBlock = false;
    if (this.eat('=')) {
      const v = this.next().v;
      if (v === '0') pure = true; else if (v === 'delete') deleted = true; else if (v === 'default') defaulted = true;
      this.expect(';');
    } else if (this.is('try')) {
      tryBlock = true; this.skipStatement();
    } else if (this.isOp('{')) body = this.block();
    else this.expect(';');
    const parts = d.name ? d.name.split('::') : [];
    // Declaration specifiers of the function itself (static, inline, ...): simpleDeclaration passes {spec, type}.
    const fspec = spec && spec.spec ? spec.spec : (spec || {});
    return this.node('FuncDef', start, {name: d.name, parts, ret, params: d.params, body, spec: fspec, quals, pure, deleted, defaulted,
      tryBlock, operator: d.operator, cls: ctx.cls, isCtor: false, isDtor: d.name ? /(^|::)~/.test(d.name) : false});
  }
  initDeclarator(base, ctx) { return this.initRest(this.declarator(base, false, ctx), ctx); }
  initRest(d, ctx) {
    let init = null;
    if (this.isOp('=')) { this.next(); init = {kind: '=', expr: this.isOp('{') ? this.initList() : this.assignment({noComma: true})}; }
    else if (this.isOp('{')) init = {kind: '{}', expr: this.initList()};
    else if (this.isOp('(')) init = {kind: '()', args: this.callArgs()};
    return {name: d.name, type: d.type, arrayDims: d.arrayDims || [], init, operator: d.operator, line: this.peek().line};
  }
  qualifiedName() {
    const parts = [];
    if (this.eat('::')) parts.push('');
    parts.push(this.expectId().v);
    while (this.isOp('::') && this.isId(1)) { this.next(); parts.push(this.next().v); }
    return parts.filter(Boolean).join('::');
  }

  // ---- statements ----
  block() {
    const start = this.pos;
    this.enter();
    try {
      this.expect('{');
      const body = [];
      while (!this.isOp('}') && this.peek().t !== 'eof') body.push(this.statementSafe());
      this.expect('}');
      return this.node('Block', start, {body});
    } finally { this.leave(); }
  }
  statementSafe() {
    const start = this.pos, depth = this.depth;
    try { return this.statement(); }
    catch (e) {
      if (!(e instanceof ParseError)) throw e;
      this.depth = depth;
      return this.opaque(start, 'parse error: ' + e.message.replace(/^[^:]*:\d+: /, ''), true);
    }
  }
  statement() {
    this.enter();
    try { return this.statementInner(); } finally { this.leave(); }
  }
  statementInner() {
    const start = this.pos, t = this.peek();
    this.skipAttributes();
    if (this.isOp('{')) return this.block();
    if (this.isOp(';')) { this.next(); return this.node('Empty', start, {}); }
    if (t.t === 'id') {
      switch (t.v) {
        case 'if': {
          this.next();
          const isConstexpr = this.eat('constexpr');
          this.expect('(');
          let init = null, cond;
          const decl = this.tryDeclaration({inCondition: true});
          if (decl && this.eat(';')) { init = decl; cond = this.condition(); }
          else if (decl) cond = decl;
          else {
            const e = this.expression();
            if (this.eat(';')) { init = this.node('ExprStmt', start, {expr: e}); cond = this.condition(); } else cond = e;
          }
          this.expect(')');
          const then = this.statementSafe();
          let otherwise = null;
          if (this.eat('else')) otherwise = this.statementSafe();
          return this.node('If', start, {init, cond, then, otherwise, isConstexpr});
        }
        case 'while': { this.next(); this.expect('('); const cond = this.condition(); this.expect(')'); const body = this.statementSafe(); return this.node('While', start, {cond, body}); }
        case 'do': {
          this.next(); const body = this.statementSafe(); this.expect('while'); this.expect('(');
          const cond = this.expression(); this.expect(')'); this.expect(';');
          return this.node('DoWhile', start, {cond, body});
        }
        case 'for': return this.forStatement(start);
        case 'switch': {
          this.next(); this.expect('('); const cond = this.condition(); this.expect(')');
          const bodyStart = this.pos;
          let body = this.statementSafe();
          // switch (s) case 1: stmt;  -- a label statement labels the statement after it: both form the body.
          if (body && (body.type === 'Case' || body.type === 'Default')) {
            const list = [body];
            while ((list[list.length - 1].type === 'Case' || list[list.length - 1].type === 'Default') && this.peek().t !== 'eof' && list.length < 256) list.push(this.statementSafe());
            body = this.node('Block', bodyStart, {body: list});
          }
          return this.node('Switch', start, {cond, body});
        }
        case 'case': {
          this.next(); const value = this.conditional();
          if (this.eat('...')) this.conditional();
          this.expect(':');
          return this.node('Case', start, {value});
        }
        case 'default': if (this.isOp(':', 1)) { this.next(); this.next(); return this.node('Default', start, {}); } break;
        case 'break': this.next(); this.expect(';'); return this.node('Break', start, {});
        case 'continue': this.next(); this.expect(';'); return this.node('Continue', start, {});
        case 'return': case 'co_return': {
          this.next();
          let expr = null;
          if (!this.isOp(';')) expr = this.isOp('{') ? this.initList() : this.expression();
          this.expect(';');
          return this.node('Return', start, {expr});
        }
        case 'goto': this.skipStatement(); return this.node('Opaque', start, {reason: 'goto'});
        case 'try': {
          this.next();
          const body = this.block();
          const handlers = [];
          while (this.eat('catch')) {
            this.expect('(');
            let param = null;
            if (this.isOp('...')) this.next();
            else { const base = this.typeSpecifier({}); param = this.declarator(base, true, {}); }
            this.expect(')');
            handlers.push({param, body: this.block()});
          }
          return this.node('Try', start, {body, handlers});
        }
        case '__try': {
          this.next(); this.block();
          if (this.eat('__except')) { this.skipBalanced(); this.block(); }
          else if (this.eat('__finally')) this.block();
          return this.node('Opaque', start, {reason: 'MSVC structured exception handling (__try/__except)'});
        }
        case '__leave': this.skipStatement(); return this.node('Opaque', start, {reason: '__leave'});
        case 'using': case 'typedef': case 'static_assert': case 'namespace': {
          const d = this.declaration({cls: null});
          return this.node('LocalDecls', start, {decls: d});
        }
        case 'struct': case 'class': case 'union': case 'enum':
          if (this.isRecordDefinition()) { const d = this.recordDeclaration({cls: null}); return this.node('LocalDecls', start, {decls: d}); }
          break;
        default:
          if (this.isOp(':', 1) && !STMT_KEYWORDS.has(t.v)) { this.next(); this.next(); return this.node('Opaque', start, {reason: 'label (goto target)'}); }
      }
    }
    const decl = this.tryDeclaration({});
    if (decl) { this.expect(';'); return decl; }
    const expr = this.expression();
    this.expect(';');
    return this.node('ExprStmt', start, {expr});
  }
  condition() {
    const decl = this.tryDeclaration({inCondition: true});
    return decl || this.expression();
  }
  forStatement(start) {
    this.next();
    this.expect('(');
    // Range-for: for (decl : range)
    const s = this.save();
    try {
      const base = this.typeSpecifier({});
      let type = base, binding = null, name = null;
      for (;;) {
        if (this.isOp('*')) { this.next(); type = {...type, ptr: type.ptr + 1}; continue; }
        if (this.isOp('&') || this.isOp('&&')) { type = {...type, ref: this.next().v}; continue; }
        if (this.is('const')) { this.next(); continue; }
        break;
      }
      if (this.isOp('[')) { this.next(); binding = []; do binding.push(this.expectId().v); while (this.eat(',')); this.expect(']'); }
      else name = this.expectId().v;
      if (this.isOp(':')) {
        this.next();
        const range = this.isOp('{') ? this.initList() : this.expression();
        this.expect(')');
        const body = this.statementSafe();
        return this.node('ForRange', start, {declType: type, name, binding, range, body});
      }
    } catch (e) { if (!(e instanceof ParseError) || e.fatal) throw e; }
    this.restore(s);
    let init = null;
    if (!this.isOp(';')) {
      init = this.tryDeclaration({});
      if (!init) init = this.node('ExprStmt', this.pos, {expr: this.expression()});
    }
    this.expect(';');
    const cond = this.isOp(';') ? null : this.condition();
    this.expect(';');
    const step = this.isOp(')') ? null : this.expression();
    this.expect(')');
    const body = this.statementSafe();
    return this.node('For', start, {init, cond, step, body});
  }
  // Speculative declaration: Type declarator [= init] ... (without the trailing ';').
  tryDeclaration(opts) {
    const s = this.save(), start = this.pos;
    const t = this.peek();
    if (t.t !== 'id' && !this.isOp('::')) return null;
    if (STMT_KEYWORDS.has(t.v) || (EXPR_KEYWORDS.has(t.v) && t.v !== 'decltype')) return null;
    let spec;
    try { spec = this.declSpecifiers(); } catch (e) { if (!(e instanceof ParseError) || e.fatal) throw e; this.restore(s); return null; }
    // Pattern check: after the type we need pointer ops + identifier (or a structured binding) and a declarator end.
    const s2 = this.save();
    let k = 0;
    while (this.isOp('*', k) || this.isOp('&', k) || this.isOp('&&', k) || this.is('const', k)) k++;
    if (this.isOp('[', k) && spec.type.name === 'auto') {
      for (let i = 0; i < k; i++) this.next();
      this.next();
      const names = [];
      do names.push(this.expectId().v); while (this.eat(','));
      this.expect(']');
      let init = null;
      if (this.eat('=')) init = {kind: '=', expr: this.assignment({noComma: true})};
      else if (this.isOp('{')) init = {kind: '{}', expr: this.initList()};
      return this.node('VarDecl', start, {spec: spec.spec, declarators: [{binding: names, type: spec.type, init, arrayDims: []}], local: true});
    }
    const nameTok = this.peek(k);
    if (nameTok.t !== 'id' || SPECIFIERS.has(nameTok.v) && nameTok.v !== 'noexcept' || BUILTIN.has(nameTok.v) || STMT_KEYWORDS.has(nameTok.v)) {
      // `(*name)(...)` function-pointer local
      if (!(this.isOp('(', k) && this.isOp('*', k + 1))) { this.restore(s); return null; }
    } else {
      // A plain "a b" with nothing type-like is still a declaration, but "a * b" with unknown a is ambiguous: accept
      // only when the base looks like a type.
      const after = this.peek(k + 1);
      const endOk = after.t === 'op' && ['=', ';', ',', '{', '(', '[', ':', ')'].includes(after.v);
      if (!endOk) { this.restore(s); return null; }
      if (k > 0 && !spec.type.builtin && !spec.type.parts.some(p => p.args) && !spec.type.sawSpec && !Object.keys(spec.type.quals).length &&
        !this.typeNames.has(spec.type.name.split('::').pop()) && !spec.type.name.includes('::') && !/_t$/.test(spec.type.name) && !WIN_TYPES.has(spec.type.name) &&
        !(after.v === '=' || after.v === '{')) { this.restore(s); return null; }
      if (after.v === ')' && !opts.inCondition) { this.restore(s); return null; }
    }
    this.restore(s2);
    try {
      const declarators = [];
      do {
        const d = this.declarator(spec.type, false, {local: true});
        if (d.isFunction) throw new ParseError('local function declaration');
        declarators.push(this.initRest(d, {local: true}));
        if (opts.inCondition) break;
      } while (this.eat(','));
      return this.node('VarDecl', start, {spec: spec.spec, declarators, local: true});
    } catch (e) {
      if (!(e instanceof ParseError) || e.fatal) throw e;
      this.restore(s);
      return null;
    }
  }

  // ---- expressions ----
  expression(opts = {}) {
    const start = this.pos;
    const first = this.assignment(opts);
    if (!this.isOp(',') || opts.noComma) return first;
    const list = [first];
    while (this.eat(',')) list.push(this.assignment(opts));
    return this.node('Comma', start, {list});
  }
  assignment(opts = {}) {
    this.enter();
    try {
      const start = this.pos;
      if (this.is('throw')) { this.next(); const arg = this.isOp(';') || this.isOp(')') ? null : this.assignment(opts); return this.node('Throw', start, {arg}); }
      const left = this.conditional(opts);
      const t = this.peek();
      if (t.t === 'op' && ASSIGN_OPS.has(t.v) && !(opts.noGt && t.v === '>>=')) {
        this.next();
        const right = this.isOp('{') ? this.initList() : this.assignment(opts);
        return this.node('Assign', start, {op: t.v, left, right});
      }
      return left;
    } finally { this.leave(); }
  }
  conditional(opts = {}) {
    const start = this.pos;
    const c = this.binary(0, opts);
    if (!this.isOp('?')) return c;
    this.next();
    const a = this.expression({...opts, noGt: false});
    this.expect(':');
    const b = this.assignment(opts);
    return this.node('Cond', start, {cond: c, then: a, otherwise: b});
  }
  binary(level, opts) {
    if (level >= BIN_LEVELS.length) return this.unary(opts);
    const start = this.pos;
    let left = this.binary(level + 1, opts);
    for (;;) {
      const t = this.peek();
      if (t.t !== 'op' || !BIN_LEVELS[level].includes(t.v)) break;
      if (opts.noGt && (t.v === '>' || t.v === '>>' || t.v === '>=')) break;
      this.next();
      const right = this.binary(level + 1, opts);
      left = this.node('Binary', start, {op: t.v, left, right});
    }
    return left;
  }
  unary(opts) {
    this.enter();
    try {
      const start = this.pos, t = this.peek();
      if (t.t === 'op' && ['++', '--', '+', '-', '!', '~', '*', '&', '&&'].includes(t.v)) {
        this.next();
        const arg = this.unary(opts);
        return this.node('Unary', start, {op: t.v, arg, prefix: true});
      }
      if (t.t === 'id') {
        if (t.v === 'sizeof' || t.v === 'alignof' || t.v === '__alignof') {
          this.next();
          if (this.isOp('...')) this.next();
          if (this.isOp('(')) {
            const s = this.save();
            try { this.next(); const ty = this.typeId(); this.expect(')'); return this.node('Sizeof', start, {typeArg: ty, op: t.v}); }
            catch (e) { if (!(e instanceof ParseError) || e.fatal) throw e; this.restore(s); }
          }
          return this.node('Sizeof', start, {arg: this.unary(opts), op: t.v});
        }
        if (t.v === 'new') return this.newExpression(start);
        if (t.v === 'delete') { this.next(); const array = this.isOp('[') ? (this.next(), this.expect(']'), true) : false; return this.node('Delete', start, {arg: this.unary(opts), array}); }
        if (t.v === 'co_await') { this.next(); return this.node('Opaque', start, {reason: 'coroutine', arg: this.unary(opts)}); }
      }
      if (t.t === 'op' && t.v === '::' && this.is('new', 1)) { this.next(); return this.newExpression(start); }
      // C-style cast
      if (t.t === 'op' && t.v === '(') {
        const cast = this.tryCStyleCast(opts);
        if (cast) return cast;
      }
      return this.postfix(this.primary(opts), opts);
    } finally { this.leave(); }
  }
  tryCStyleCast(opts) {
    const s = this.save(), start = this.pos;
    try {
      this.next();
      const ty = this.typeId();
      if (!this.isOp(')')) { this.restore(s); return null; }
      const obviousType = ty.builtin || ty.ptr || ty.ref || ty.quals.const || ty.parts.some(p => p.args) || ty.fnPtr ||
        this.typeNames.has(ty.name.split('::').pop()) || /_t$/.test(ty.name) || WIN_TYPES.has(ty.name) || /^(std|RED4ext)::/.test(ty.name);
      this.next();
      const n = this.peek();
      const operandStart = n.t === 'id' && !['and', 'or'].includes(n.v) || n.t === 'num' || n.t === 'str' || n.t === 'chr' ||
        (n.t === 'op' && ['(', '!', '~', '::', '*', '&', '-', '+', '++', '--'].includes(n.v) && (obviousType || ['(', '!', '~'].includes(n.v)));
      if (!obviousType || !operandStart) { this.restore(s); return null; }
      const arg = this.unary(opts);
      return this.node('Cast', start, {kind: 'c', targetType: ty, arg});
    } catch (e) { if (!(e instanceof ParseError) || e.fatal) throw e; this.restore(s); return null; }
  }
  newExpression(start) {
    this.expect('new');
    let placement = null;
    if (this.isOp('(')) {
      const s = this.save();
      try { placement = this.callArgs(); } catch (e) { if (!(e instanceof ParseError) || e.fatal) throw e; this.restore(s); }
    }
    let ty;
    if (this.isOp('(')) { this.next(); ty = this.typeId(); this.expect(')'); }
    else {
      const base = this.typeSpecifier({});
      ty = base;
      while (this.isOp('*')) { this.next(); ty = {...ty, ptr: ty.ptr + 1}; }
    }
    let arraySize = null, args = null, braced = null;
    if (this.isOp('[')) { this.next(); arraySize = this.expression(); this.expect(']'); }
    if (this.isOp('(')) args = this.callArgs();
    else if (this.isOp('{')) braced = this.initList();
    return this.node('New', start, {targetType: ty, args, braced, arraySize, placement});
  }
  postfix(expr, opts) {
    for (;;) {
      const start = expr.span[0];
      const t = this.peek();
      if (t.t !== 'op') break;
      if (t.v === '(') { const args = this.callArgs(); expr = this.node('Call', start, {callee: expr, args}); continue; }
      if (t.v === '[') { this.next(); const index = this.isOp('{') ? this.initList() : this.expression(); this.expect(']'); expr = this.node('Index', start, {object: expr, index}); continue; }
      if (t.v === '.' || t.v === '->') {
        this.next();
        if (this.is('template')) this.next();
        let name;
        if (this.isOp('~')) { this.next(); name = '~' + this.expectId().v; }
        else if (this.is('operator')) { this.next(); name = 'operator'; while (!this.isOp('(')) name += this.next().v; }
        else name = this.expectId().v;
        let targs = null;
        if (this.isOp('<')) targs = this.tryTemplateArgsInExpr();
        // Qualified member: obj->Base::member (the qualifier selects Base's member: no virtual dispatch).
        const quals = [];
        while (this.isOp('::') && this.isId(1)) { this.next(); quals.push(name); name = this.next().v; }
        expr = this.node('Member', start, {object: expr, name, arrow: t.v === '->', targs, ...(quals.length ? {qualifier: quals.join('::')} : {})});
        continue;
      }
      if (t.v === '++' || t.v === '--') { this.next(); expr = this.node('Unary', start, {op: t.v, arg: expr, prefix: false}); continue; }
      if (t.v === '{' && (expr.type === 'Name' && (expr.targs || this.typeNames.has(expr.parts[expr.parts.length - 1]) || /_t$/.test(expr.parts[expr.parts.length - 1]) || WIN_TYPES.has(expr.name) || expr.parts.length > 1 && /^[A-Z]/.test(expr.parts[expr.parts.length - 1])) || expr.type === 'TypeExpr')) {
        const list = this.initList();
        expr = this.node('Construct', start, {target: expr, list});
        continue;
      }
      break;
    }
    return expr;
  }
  callArgs() {
    this.expect('(');
    const args = [];
    while (!this.isOp(')')) {
      args.push(this.isOp('{') ? this.initList() : this.assignment({noComma: true}));
      if (this.isOp('...')) this.next();
      if (!this.eat(',')) break;
    }
    this.expect(')');
    return args;
  }
  initList() {
    const start = this.pos;
    this.enter();
    try {
      this.expect('{');
      const items = [];
      while (!this.isOp('}')) {
        let designator = null;
        if (this.isOp('.') && this.isId(1) && (this.isOp('=', 2) || this.isOp('{', 2))) { this.next(); designator = this.next().v; this.eat('='); }
        else if (this.isOp('[') ) {
          const s = this.save();
          try { this.next(); const idx = this.conditional(); this.expect(']'); if (this.eat('=')) designator = {index: idx}; else this.restore(s); }
          catch (e) { if (!(e instanceof ParseError) || e.fatal) throw e; this.restore(s); }
        }
        const value = this.isOp('{') ? this.initList() : this.assignment({noComma: true});
        if (this.isOp('...')) this.next();
        items.push({designator, value});
        if (!this.eat(',')) break;
      }
      this.expect('}');
      return this.node('InitList', start, {items});
    } finally { this.leave(); }
  }
  // At '<' after a name in an expression: template arguments only if they parse and are followed by ( :: or {.
  tryTemplateArgsInExpr() {
    const s = this.save();
    try {
      const args = this.templateArgs();
      const n = this.peek();
      if (n.t === 'op' && ['(', '::', '{'].includes(n.v)) return args;
      if (n.t === 'op' && [')', ',', ';', ']', '}'].includes(n.v) && args.every(a => a.kind === 'type' && (a.type.builtin || a.type.ptr || a.type.parts.some(p => p.args) || /::/.test(a.type.name)))) return args;
    } catch (e) { if (!(e instanceof ParseError) || e.fatal) throw e; }
    this.restore(s);
    return null;
  }
  primary(opts) {
    const start = this.pos, t = this.peek();
    if (t.t === 'num') { this.next(); return this.node('Num', start, {raw: t.v}); }
    if (t.t === 'str') {
      // Adjacent literals concatenate.
      let s = '', pre = t.pre || '';
      while (this.peek().t === 'str') { const x = this.next(); s += x.s; if (x.pre) pre = x.pre; }
      return this.node('Str', start, {value: s, prefix: pre});
    }
    if (t.t === 'chr') { this.next(); return this.node('Chr', start, {value: t.s, prefix: t.pre}); }
    if (t.t === 'op' && t.v === '(') {
      this.next();
      const e = this.expression();
      this.expect(')');
      return this.node('Paren', start, {expr: e});
    }
    if (t.t === 'op' && t.v === '[') return this.lambda(start);
    if (t.t === 'op' && t.v === '{') return this.initList();
    if (t.t === 'id') {
      switch (t.v) {
        case 'true': case 'false': this.next(); return this.node('Bool', start, {value: t.v === 'true'});
        case 'nullptr': case 'NULL': this.next(); return this.node('Null', start, {});
        case 'this': this.next(); return this.node('This', start, {});
        case 'static_cast': case 'reinterpret_cast': case 'const_cast': case 'dynamic_cast': case 'bit_cast': {
          this.next();
          this.expect('<');
          const ty = this.typeId();
          this.closeAngle();
          this.expect('(');
          const arg = this.expression();
          this.expect(')');
          return this.node('Cast', start, {kind: t.v.replace('_cast', ''), targetType: ty, arg});
        }
        case 'typeid': case 'decltype': case 'noexcept': case 'requires': {
          this.next(); if (this.isOp('(')) this.skipBalanced();
          return this.node('Opaque', start, {reason: t.v + ' expression'});
        }
        default: break;
      }
      if (BUILTIN.has(t.v) && t.v !== 'auto') {
        // Functional cast: int(x), unsigned long long{...}
        const ty = this.typeSpecifier({});
        if (this.isOp('(')) { const args = this.callArgs(); return this.node('Cast', start, {kind: 'functional', targetType: ty, arg: args[0] || null, args}); }
        if (this.isOp('{')) { const list = this.initList(); return this.node('Cast', start, {kind: 'functional', targetType: ty, arg: list.items[0] ? list.items[0].value : null, args: list.items.map(i => i.value)}); }
        throw new ParseError(t.file + ':' + t.line + ': unexpected type name in expression');
      }
    }
    if (t.t === 'id' || (t.t === 'op' && t.v === '::')) {
      const parts = [];
      let global = false, targs = null;
      if (this.eat('::')) global = true;
      for (;;) {
        if (this.is('template')) this.next();
        if (this.is('operator')) { this.next(); let op = 'operator'; while (!this.isOp('(') && this.peek().t !== 'eof') op += this.next().v; parts.push(op); break; }
        const id = this.expectId().v;
        parts.push(id);
        targs = null;
        if (this.isOp('<')) targs = this.tryTemplateArgsInExpr();
        if (this.isOp('::') && (this.isId(1) || this.isOp('~', 1) || this.is('template', 1))) {
          this.next();
          if (this.isOp('~')) { this.next(); parts.push('~' + this.expectId().v); break; }
          continue;
        }
        break;
      }
      return this.node('Name', start, {parts, global, targs, name: parts.join('::')});
    }
    throw new ParseError(t.file + ':' + t.line + ': unexpected "' + (t.v || 'end of file') + '" in expression');
  }
  lambda(start) {
    this.expect('[');
    const captures = [];
    let cur = '';
    while (!this.isOp(']')) {
      const t = this.next();
      if (t.t === 'eof') throw new ParseError('unterminated lambda capture');
      if (t.v === ',') { captures.push(cur); cur = ''; } else cur += t.v;
    }
    if (cur) captures.push(cur);
    this.expect(']');
    if (this.isOp('<')) this.skipBalanced();
    let params = [];
    if (this.isOp('(')) params = this.parameterList();
    let ret = null;
    for (;;) {
      if (this.is('mutable') || this.is('constexpr') || this.is('static')) { this.next(); continue; }
      if (this.is('noexcept')) { this.next(); if (this.isOp('(')) this.skipBalanced(); continue; }
      break;
    }
    if (this.eat('->')) ret = this.typeId();
    const body = this.block();
    return this.node('Lambda', start, {captures, params, ret, body});
  }
}

function normBuiltin(words) {
  const w = words.filter(x => x !== 'signed' || words.length === 1);
  return w.join(' ') || 'int';
}

function parse(tokens, options) {
  const p = new Parser(tokens, options);
  return p.parseTranslationUnit();
}

module.exports = {parse, Parser, ParseError, collectTypeNames, BUILTIN, WIN_TYPES, LIMITS};
