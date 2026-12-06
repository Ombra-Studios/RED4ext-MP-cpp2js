'use strict';
// AST -> JavaScript for RED4ext-MP. Every construct is either translated with a mapping row, or emitted as a
// __cpp2js.untranslated(...) call that throws when reached and is recorded for the report.
const {createIndex, RUNTIME_ROWS, RUNTIME_LATEST, SDK_VERSIONS, PRERELEASE, RTTI_NAMES} = require('./mappings.cjs');
const {parseCInt} = require('./preprocess.cjs');
const vm = require('node:vm');
const {commentSafe, stubName, stubType} = require('./text.cjs');
const fs = require('node:fs');
const path = require('node:path');
const SITE_CAP = 20000;

// Types the RED4ext-MP 0.2.0 RTTI registry resolves (src/rtti-registry.js lookupType): the scalar built-ins,
// array:/static:/native: of a known type, handle:/whandle:/rRef:/raRef: of a class this plugin registers,
// engine enums (src/native-enums.js) and the plugin's own TTypedClass types. Anything else (Vector4, engine
// classes and structs) makes sdk.rttiSystem.RegisterFunction throw "Unknown type".
const RTTI_SCALARS = new Set(['Bool', 'Int8', 'Uint8', 'Int16', 'Uint16', 'Int32', 'Uint32', 'Int64', 'Uint64', 'Float', 'Double', 'String', 'CName', 'TweakDBID']);
let engineEnumNames = null;
function engineEnums() {
  if (engineEnumNames) return engineEnumNames;
  engineEnumNames = new Set();
  try {
    // Data rows of the generated table: ["Name",size,...]. Read as text, never executed.
    const src = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'native-enums.js'), 'utf8');
    for (const m of src.matchAll(/^\["([A-Za-z_][A-Za-z0-9_]{0,255})",/gm)) engineEnumNames.add(m[1]);
  } catch (_) { /* no table: only scalars and plugin types count as known */ }
  return engineEnumNames;
}

const JS_RESERVED = new Set(['arguments', 'eval', 'function', 'var', 'let', 'in', 'of', 'yield', 'await', 'enum', 'implements', 'interface', 'package',
  'export', 'import', 'with', 'debugger', 'instanceof', 'typeof', 'undefined', 'NaN', 'Infinity', 'Math', 'String', 'Number', 'Object', 'Array', 'Map',
  'Set', 'JSON', 'Error', 'RangeError', 'TypeError', 'Proxy', 'BigInt', 'Date', 'parseInt', 'parseFloat', 'Symbol', 'console', 'mp', 'globalThis', 'Boolean',
  'Promise', 'Reflect', 'super', 'null', 'true', 'false', 'new', 'class', 'const', 'static', 'delete', 'void', 'this', 'return', 'default', 'case', 'switch',
  'do', 'while', 'for', 'if', 'else', 'break', 'continue', 'try', 'catch', 'finally', 'throw', 'extends', 'private', 'protected', 'public']);
const P = {comma: 1, assign: 2, cond: 3, or: 4, and: 5, bor: 6, xor: 7, band: 8, eq: 9, rel: 10, shift: 11, add: 12, mul: 13, unary: 15, postfix: 16, call: 18, primary: 20};
const BIN_PREC = {'||': P.or, '&&': P.and, '|': P.bor, '^': P.xor, '&': P.band, '==': P.eq, '!=': P.eq, '<': P.rel, '>': P.rel, '<=': P.rel, '>=': P.rel,
  '<<': P.shift, '>>': P.shift, '+': P.add, '-': P.add, '*': P.mul, '/': P.mul, '%': P.mul};
const VALUE_KINDS = new Set(['number', 'bool', 'string', 'cname', 'tdbpath', 'hostRef', 'optional', 'variant', 'engineValue', 'handle', 'function', 'pair']);
const BOX_POINTEE = new Set(['number', 'bool', 'string', 'cname', 'tdbpath', 'hostRef', 'optional', 'variant', 'engineValue', 'pair']);
const POINTER_TAGS = {Sdk: 'sdk', Logger: 'logger', Hooking: 'hooking', GameStates: 'gameStates', Scripts: 'scripts', CRTTISystem: 'rtti', IRTTISystem: 'rtti',
  CClass: 'classRef', CBaseFunction: 'funcBuilder', CGlobalFunction: 'funcBuilder', CClassFunction: 'funcBuilder', CClassStaticFunction: 'funcBuilder',
  IScriptable: 'hostRef', ISerializable: 'hostRef', CStackFrame: 'frame', CStack: 'frame', CGameApplication: 'gameApp', CBaseGameApplication: 'gameApp',
  TweakDB: 'tweakdb', IRED4ext: 'legacyInterface', PluginInfo: 'pluginInfo', GameState: 'gameState', 'game::Object': 'hostRef', 'ent::Entity': 'hostRef',
  CBaseRTTIType: 'rttiType', 'rtti::IType': 'rttiType', CProperty: 'property', CEnum: 'unknownObj', CBitfield: 'unknownObj', CGameEngine: 'gameEngine', ScriptGameInstance: 'gameInstance'};
const TYPE_TAG = {number: 'number', bool: 'bool', string: 'string', array: 'array', map: 'map', set: 'set', optional: 'optional', pair: 'pair', function: 'function',
  atomic: 'atomic', lock: 'lock', localClass: 'localClass', gameState: 'gameState', flags: 'flags', gameInstance: 'gameInstance', hostRef: 'hostRef',
  variant: 'variant', cname: 'cname', tdbpath: 'tdbpath', engineValue: 'engineValue', fileVer: 'fileVer', semver: 'semver'};

const CHAR_INFO = Object.freeze({kind: 'number', tag: 'int', bits: 8, unsigned: false, chr: true, def: '0'});
// Result of size() / length(): size_t, unsigned 64-bit (in practice far below 2^53).
const F32_INFO = Object.freeze({kind: 'number', tag: 'float', float: true, f32: true, bits: 0, def: '0'});
const SIZE_INFO = Object.freeze({kind: 'number', tag: 'int', bits: 64, unsigned: true, sizeLike: true, def: '0'});
// Result of find() / rfind(): a size_t that may be npos (-1 in JS).
const NPOS_INFO = Object.freeze({...SIZE_INFO, mayNpos: true});

class Translator {
  constructor(files, options = {}) {
    this.files = files; // [{path, ast, tokens, text}]
    this.fileByName = new Map(files.map(f => [f.path, f]));
    this.pluginId = options.pluginId || 'plugin';
    this.index = createIndex(options.target || '0.2.0');
    this.target = this.index.target;
    this.sites = [];
    this.functions = new Map();
    this.caps = new Set();
    this.versions = new Set();
    this.helpers = new Set();
    this.scripts = [];
    this.stubs = [];
    this.issues = [];
    this.sitesOmitted = {}; // kind -> sites past SITE_CAP (counted, not listed)
    this.hoisted = [];
    this.deferredInit = [];
    this.symbols = new Map();
    this.classes = new Map();
    this.enums = new Map();
    this.enumByNode = new WeakMap(); // Enum AST node -> enum record (named and anonymous)
    this.aliases = new Map();
    this.usings = new Map(); // file -> Set(namespace)
    this.localClassNames = new Map(); // "Name" literal -> js var
    this.addressTaken = new Set();
    this.jsNames = new Set(['__cpp2js', '__sdk', '__handle']);
    this.uid = 0;
    this.current = null;
    // Files the lexer/preprocessor rejected ({file, message, lines}): reported and made to fail loudly in Main.
    this.parseErrors = options.parseErrors || [];
    // Sources that were not read at all ({file, reason}): reported, and Main(Load) throws.
    this.skippedSources = options.skippedSources || [];
    // std::string sizes are UTF-16 code units in JS; C++ counts UTF-8 bytes. Only non-ASCII text differs.
    this.nonAscii = files.some(f => (f.tokens || []).some(t => (t.t === 'str' || t.t === 'chr') && /[^\x00-\x7f]/.test(t.s || '')));
  }

  // ===================== reporting =====================
  code(node) {
    if (!node || !node.span || !node.loc) return '';
    const f = this.fileByName.get(node.loc.file);
    if (!f) return '';
    const a = f.tokens[node.span[0]], b = f.tokens[node.span[1]];
    if (!a || !b) return '';
    const s = f.text.slice(a.sp, Math.max(a.ep, b.ep)).replace(/\s+/g, ' ').trim();
    return s.length > 160 ? s.slice(0, 157) + '...' : s;
  }
  where(node) { return node && node.loc ? node.loc.file + ':' + node.loc.line : '?'; }
  site(node, kind, data) {
    const fn = this.current ? this.current.key : '<entry points>';
    const entry = {file: node && node.loc ? node.loc.file : null, line: node && node.loc ? node.loc.line : null, kind, function: fn, ...data};
    // Past SITE_CAP the site is still thrown in the module and counted, but not listed one by one (buildReport says so).
    if (this.sites.length < SITE_CAP) this.sites.push(entry);
    else this.sitesOmitted[kind] = (this.sitesOmitted[kind] || 0) + 1;
    if (this.current) {
      if (kind === 'untranslated') {
        this.current.untranslated++;
        // The innermost statement being translated owns the site (nested statements count for themselves).
        const st = this.current.stmtSites;
        if (st && st.length) st[st.length - 1]++;
      } else if (kind === 'warning') this.current.warnings++;
      else this.current.adapted++;
    }
    return entry;
  }
  // Records a mapping row use (capabilities, adapted notes).
  use(row, node, extra = {}) {
    if (!row) return;
    for (const c of row.caps || []) this.caps.add(c);
    if (row.since) this.versions.add(row.since); // Query().minRuntimeVersion is the newest `since` used
    if (row.status === 'unavailable') return;
    if (row.limited) this.site(node, 'warning', {row: row.id, reason: row.note || row.js, code: this.code(node)});
    else if (row.status !== 'direct') this.site(node, row.status === 'dropped' ? 'dropped' : 'adapted', {row: row.id, reason: row.note || row.js, code: this.code(node), ...extra});
  }
  untranslated(node, reason, suggestion, rowId) {
    this.helpers.add('untranslated');
    const code = this.code(node);
    this.site(node, 'untranslated', {row: rowId || 'lang.unknown', reason, code, suggestion: suggestion || null});
    const args = [JSON.stringify(this.where(node)), JSON.stringify(reason), JSON.stringify(code)];
    if (suggestion) args.push(JSON.stringify(suggestion));
    return {c: '__cpp2js.untranslated(' + args.join(', ') + ')', p: P.call, tag: 'poison', untranslated: true, reason, suggestion: suggestion || null, row: rowId || 'lang.unknown'};
  }
  // First untranslated operand of a list; the other untranslated siblings stay in the code after it (never reached
  // while the first throws, but each reported site keeps its throwing call in the module).
  pickBad(list) {
    const first = list.find(e => e && e.untranslated);
    if (!first) return null;
    const rest = list.filter(e => e && e !== first && (e.untranslated || String(e.c).includes('__cpp2js.untranslated(')));
    return rest.length ? {...first, c: '(' + [first, ...rest].map(e => e.c).join(', ') + ')', p: P.primary} : first;
  }
  // A use of a value that throws (poisoned global, unsupported declaration): reported and thrown at the use site.
  poisonUse(node, e, what) {
    const pi = (e && e.poisonInfo) || {};
    const reason = (what ? what + ' ' : 'use of ') + (pi.name || 'a value') + ' whose declaration is untranslated' + (pi.reason ? ' (' + pi.reason + (pi.where ? ' at ' + pi.where : '') + ')' : '');
    return this.untranslated(node, reason, pi.suggestion || null, pi.row || 'lang.unknown');
  }
  unavailable(row, node, detail) {
    const suggestion = [row.suggestion, detail].filter(Boolean).join('; ') || null;
    return this.untranslated(node, row.category || row.id, suggestion, row.id);
  }
  warn(node, reason, rowId) { this.site(node, 'warning', {row: rowId || null, reason, code: this.code(node)}); }
  helper(name) { this.helpers.add(name); return '__cpp2js.' + name; }

  // ===================== symbols =====================
  jsName(qualified, prefer) {
    let base = (prefer || qualified).replace(/^::/, '').replace(/::/g, '_').replace(/[^A-Za-z0-9_$]/g, '_');
    if (JS_RESERVED.has(base) || /^__cpp2js|^__sdk$|^__handle$/.test(base)) base = base + '_';
    let name = base, n = 1;
    while (this.jsNames.has(name)) name = base + '_' + (++n);
    this.jsNames.add(name);
    return name;
  }
  localName(name) {
    let base = String(name || '_arg').replace(/[^A-Za-z0-9_$]/g, '_');
    if (JS_RESERVED.has(base) || /^__/.test(base)) base = base + '_';
    return base;
  }
  collect() {
    for (const f of this.files) {
      this.usings.set(f.path, new Set());
      this.collectDecls(f.ast.decls, [], f);
    }
    // Out-of-class method definitions attach to their class.
    for (const [q, sym] of this.symbols) {
      if (sym.kind !== 'func') continue;
      const parts = q.split('::');
      if (parts.length < 2) continue;
      const cls = this.classes.get(parts.slice(0, -1).join('::'));
      if (!cls) continue;
      this.symbols.delete(q);
      const m = parts[parts.length - 1];
      for (const def of sym.defs) {
        // X::~X() parses with the parts [X, X]: the destructor flag must win over the name match.
        if (def.isDtor || m.startsWith('~')) { if (def.body || !cls.dtor) cls.dtor = def; }
        else if (def.isCtor || m === cls.short) cls.ctors.push(def);
        else { if (!cls.methods.has(m)) cls.methods.set(m, []); cls.methods.get(m).push(def); }
      }
    }
    for (const cls of this.classes.values()) {
      // `static` is written on the in-class declaration only; the out-of-class definition is static too.
      for (const list of cls.methods.values()) if (list.some(d => d.spec && d.spec.static)) for (const d of list) d.spec = {...(d.spec || {}), static: true};
      for (const [m, list] of cls.methods) cls.methods.set(m, dedupeDefs(list));
      cls.ctors = dedupeDefs(cls.ctors);
      const live = cls.ctors.filter(c => c.body || !c.deleted), ar = live.map(c => c.params.length);
      cls.ctorCollision = live.length > 1 && new Set(ar).size !== ar.length;
    }
    for (const sym of this.symbols.values()) if (sym.kind === 'func') {
      sym.defs = dedupeDefs(sym.defs);
      this.assignOverloads(sym.defs, sym.jsBase);
    }
    for (const cls of this.classes.values()) for (const list of cls.methods.values()) this.assignOverloads(list, null);
    this.scanAddressTaken();
    this.scanNamedHooks();
  }
  assignOverloads(defs, base) {
    const withBody = defs.filter(d => d.body || d.tryBlock);
    const list = withBody.length ? withBody : defs;
    if (list.length <= 1) { for (const d of defs) d.jsSuffix = ''; return; }
    const arities = list.map(d => d.params.filter(p => !p.variadic).length);
    const unique = new Set(arities).size === arities.length;
    list.forEach((d, i) => { d.jsSuffix = '__' + (unique ? arities[i] : i); d.ambiguous = !unique; });
  }
  collectDecls(decls, ns, file) {
    for (const d of decls) {
      if (!d) continue;
      d.file = file.path; d.ns = ns;
      switch (d.type) {
        case 'Namespace': this.collectDecls(d.decls, d.name ? [...ns, ...d.name.split('::')] : [...ns, '__anon'], file); break;
        case 'UsingNamespace': this.usings.get(file.path).add(d.name.replace(/^::/, '')); break;
        case 'Alias': this.aliases.set([...ns.filter(x => x !== '__anon'), d.name].join('::'), {type: d.aliased, ns}); break;
        case 'Record': this.collectRecord(d, ns, file); break;
        case 'Enum': this.collectEnum(d, ns, file); break;
        case 'FuncDef': {
          const q = [...ns.filter(x => x !== '__anon'), ...d.parts].join('::');
          if (!this.symbols.has(q)) this.symbols.set(q, {kind: 'func', q, defs: [], jsBase: null});
          const sym = this.symbols.get(q);
          if (sym.kind !== 'func') break;
          sym.defs.push(d);
          if (!sym.jsBase) sym.jsBase = this.jsName(q, d.parts.length > 1 ? null : [...ns.filter(x => x !== '__anon'), d.name].join('_'));
          break;
        }
        case 'VarDecl':
          for (const decl of d.declarators) {
            if (!decl.name) continue;
            const q = [...ns.filter(x => x !== '__anon'), decl.name].join('::');
            if (q.includes('::') && this.classes.has(q.split('::').slice(0, -1).join('::'))) {
              // Out-of-class static member definition: int Foo::count = 0;
              const cls = this.classes.get(q.split('::').slice(0, -1).join('::'));
              const field = cls.fields.find(f => f.name === decl.name.split('::').pop());
              if (field) { field.init = decl.init; field.definedOutside = true; continue; }
            }
            if (d.spec && d.spec.extern && !decl.init && this.symbols.has(q)) continue;
            const existing = this.symbols.get(q);
            if (existing && existing.kind === 'var') { if (decl.init) { existing.decl = decl; existing.node = d; } continue; }
            this.symbols.set(q, {kind: 'var', q, decl, node: d, js: this.jsName(q), ns});
          }
          break;
        case 'Opaque':
          if (d.name) this.symbols.set([...ns, d.name].join('::'), {kind: 'opaque', q: d.name, node: d, reason: d.reason});
          break;
        default: break;
      }
    }
  }
  collectRecord(d, ns, file, outer) {
    if (!d.name) { d.anonymous = true; return; }
    const q = [...ns.filter(x => x !== '__anon'), ...(outer ? [outer] : []), d.name].join('::');
    const bases = d.bases.map(b => b.name);
    const scriptable = bases.some(b => /(^|::)IScriptable$/.test(b));
    const cls = {kind: 'class', q, short: d.name.split('::').pop(), node: d, fields: [], methods: new Map(), ctors: [], dtor: null, bases, scriptable,
      js: this.jsName(q), ns, file: file.path, operators: [], nested: []};
    this.classes.set(q, cls);
    this.symbols.set(q, cls);
    for (const m of d.members) {
      if (!m) continue;
      m.file = file.path; m.ns = ns;
      if (m.type === 'VarDecl') {
        for (const decl of m.declarators) if (decl.name) cls.fields.push({name: decl.name, type: decl.type, init: decl.init, arrayDims: decl.arrayDims, static: !!(m.spec && m.spec.static), node: m, bitWidth: decl.bitWidth || null, constexpr: !!(m.spec && (m.spec.constexpr || decl.type.quals.const))});
      } else if (m.type === 'FuncDef') {
        if (m.operator) { cls.operators.push(m); continue; }
        if (m.isCtor) { cls.ctors.push(m); continue; }
        if (m.isDtor) { cls.dtor = m; continue; }
        const name = m.parts[m.parts.length - 1];
        if (!cls.methods.has(name)) cls.methods.set(name, []);
        cls.methods.get(name).push(m);
      } else if (m.type === 'Record' && !m.name) {
        // Anonymous union/struct: its fields belong to the enclosing class (a union shares storage: reported).
        for (const am of m.members) if (am && am.type === 'VarDecl') for (const decl of am.declarators) if (decl.name) cls.fields.push({name: decl.name, type: decl.type, init: decl.init, arrayDims: decl.arrayDims, static: false, node: am, union: m.kind === 'union'});
        if (m.kind === 'union') cls.hasUnion = m;
      } else if (m.type === 'Record') this.collectRecord(m, ns, file, [...(outer ? [outer] : []), d.name].join('::'));
      else if (m.type === 'Enum') this.collectEnum(m, [...ns, d.name], file);
    }
  }
  collectEnum(d, ns, file) {
    const q = d.name ? [...ns.filter(x => x !== '__anon'), d.name].join('::') : null;
    const e = {kind: 'enum', q, node: d, js: d.name ? this.jsName(q) : null, ns, items: [], file: file.path, scoped: d.scoped};
    this.enumByNode.set(d, e);
    if (q) { this.enums.set(q, e); this.symbols.set(q, e); }
    for (const it of d.items) {
      const iq = [...ns.filter(x => x !== '__anon'), ...(d.scoped && d.name ? [d.name] : []), it.name].join('::');
      const item = {kind: 'enumerator', q: iq, name: it.name, enum: e, js: d.name ? e.js + '.' + this.localName(it.name) : this.jsName(iq)};
      e.items.push(item);
      this.symbols.set(iq, item);
      if (!d.scoped && d.name) this.symbols.set([...ns.filter(x => x !== '__anon'), d.name, it.name].join('::'), item);
    }
  }
  // Narrow named-hook pattern (pre-pass, syntactic): hooking->Attach(h, <rtti->GetClass("C")->GetFunction("M")>, &Detour,
  // &Original), where the target is inline or a local initialised that way in the same function.
  scanNamedHooks() {
    this.namedAttach = new Map(); this.namedOriginals = new Set();
    const strip = n => { while (n && (n.type === 'Cast' || n.type === 'Paren' || (n.type === 'Unary' && n.op === '&'))) n = n.type === 'Paren' ? n.expr : n.arg; return n; };
    const literalTarget = n => {
      n = strip(n);
      if (!n || n.type !== 'Call' || n.callee.type !== 'Member' || n.callee.name !== 'GetFunction' || !n.args[0] || n.args[0].type !== 'Str') return null;
      const c = n.callee.object;
      if (c.type !== 'Call' || c.callee.type !== 'Member' || c.callee.name !== 'GetClass' || !c.args[0] || c.args[0].type !== 'Str') return null;
      return {className: c.args[0].value, methodName: n.args[0].value};
    };
    const visitFn = body => {
      const locals = new Map();
      const walk = (n, depth) => {
        if (!n || typeof n !== 'object' || depth > 400) return;
        if (Array.isArray(n)) { for (const x of n) walk(x, depth + 1); return; }
        if (n.type === 'VarDecl') for (const d of n.declarators) if (d.name && d.init && d.init.kind === '=') locals.set(d.name, d.init.expr);
        if (n.type === 'Call' && n.callee.type === 'Member' && (n.callee.name === 'Attach' || n.callee.name === 'Detach') && n.args.length >= 2) {
          let t = strip(n.args[1]);
          const target = literalTarget(t) || (t && t.type === 'Name' && t.parts.length === 1 && locals.has(t.parts[0]) ? literalTarget(locals.get(t.parts[0])) : null);
          if (target) {
            const detour = strip(n.args[2]), orig = strip(n.args[3]);
            this.namedAttach.set(n, {...target, detour: detour && detour.type === 'Name' ? detour : null, original: orig && orig.type === 'Name' ? orig : null});
            if (n.callee.name === 'Attach' && orig && orig.type === 'Name') this.namedOriginals.add(orig.parts.join('::'));
          }
        }
        for (const k of Object.keys(n)) if (k !== 'loc' && k !== 'span' && typeof n[k] === 'object') walk(n[k], depth + 1);
      };
      walk(body, 0);
    };
    const visitDecls = (decls, depth) => {
      if (depth > 400) return;
      for (const d of decls || []) {
        if (!d) continue;
        if (d.type === 'FuncDef' && d.body) visitFn(d.body);
        else if (d.type === 'Namespace') visitDecls(d.decls, depth + 1);
        else if (d.type === 'Record') visitDecls(d.members, depth + 1);
      }
    };
    for (const f of this.files) visitDecls(f.ast.decls, 0);
  }
  scanAddressTaken() {
    const visit = (n, depth) => {
      if (!n || typeof n !== 'object' || depth > 400) return;
      if (Array.isArray(n)) { for (const x of n) visit(x, depth + 1); return; }
      if (n.type === 'Unary' && n.op === '&' && n.arg && n.arg.type === 'Name') this.addressTaken.add(n.arg.parts.join('::'));
      for (const k of Object.keys(n)) if (k !== 'loc' && k !== 'span' && typeof n[k] === 'object') visit(n[k], depth + 1);
    };
    for (const f of this.files) visit(f.ast.decls, 0);
  }

  // Name lookup: local scopes, class members, namespaces (+ using), then external.
  candidates(parts, ns, file) {
    const name = parts.join('::').replace(/^::/, '');
    const out = [];
    const clean = (ns || []).filter(x => x !== '__anon');
    for (let i = clean.length; i >= 0; i--) out.push([...clean.slice(0, i), name].join('::'));
    for (const u of this.usings.get(file) || []) out.push(u + '::' + name);
    return out;
  }
  lookupSymbol(parts, f) {
    if (f.cls) {
      for (let c = f.cls, d = 0; c && d < 16; d++) {
        const q = c.q + '::' + parts.join('::');
        if (this.symbols.has(q)) return this.symbols.get(q);
        c = c.bases.length ? this.lookupClass(c.bases[0], {ns: c.ns, file: c.file}) : null;
      }
    }
    for (const q of this.candidates(parts, f.ns, f.file)) if (this.symbols.has(q)) return this.symbols.get(q);
    return null;
  }
  lookupClass(name, f) {
    const parts = String(name).replace(/^::/, '').split('::');
    for (const q of this.candidates(parts, f ? f.ns : [], f ? f.file : null)) if (this.classes.has(q)) return this.classes.get(q);
    return null;
  }
  localDepth(name, f) {
    for (let i = f.scopes.length - 1; i >= 0; i--) if (f.scopes[i].has(name)) return i;
    return -1;
  }
  lookupLocal(name, f) {
    for (let i = f.scopes.length - 1; i >= 0; i--) if (f.scopes[i].has(name)) return f.scopes[i].get(name);
    return null;
  }
  fieldOf(cls, name, depth = 0) {
    if (!cls || depth > 16) return null;
    const own = cls.fields.find(x => x.name === name);
    if (own) return {cls, field: own};
    for (const b of cls.bases) { const bc = this.lookupClass(b, {ns: cls.ns, file: cls.file}); const r = this.fieldOf(bc, name, depth + 1); if (r) return r; }
    return null;
  }
  methodOf(cls, name, depth = 0) {
    if (!cls || depth > 16) return null;
    if (cls.methods.has(name)) return {cls, defs: cls.methods.get(name)};
    for (const b of cls.bases) { const bc = this.lookupClass(b, {ns: cls.ns, file: cls.file}); const r = this.methodOf(bc, name, depth + 1); if (r) return r; }
    return null;
  }

  // ===================== types =====================
  normName(name) {
    return String(name || '').replace(/^::/, '').replace(/^RED4ext::v1::/, '').replace(/^RED4ext::/, '').replace(/^v1::/, '').replace(/^Detail::/, '');
  }
  typeInfo(type, f, depth = 0) {
    if (!type) return {kind: 'unknown', tag: 'unknown'};
    if (depth > 16) return {kind: 'unknown', tag: 'unknown', reason: 'alias chain too deep'};
    const ptr = type.ptr || 0, ref = type.ref || null, isConst = !!(type.quals && type.quals.const);
    const base = (info) => ({ptr, ref, isConst, ...info});
    if (type.fnPtr || type.name === 'function-pointer' || type.name === 'function-type') return base({kind: 'function', tag: 'function', def: 'null'});
    if (type.decltype) return base({kind: 'unknown', tag: 'unknown', reason: 'decltype'});
    const norm = this.normName(type.name);
    const last = type.parts && type.parts.length ? type.parts[type.parts.length - 1] : {};
    const targs = (last.args || []).map(a => a.kind === 'type' ? a.type : null);
    if (type.builtin) {
      const n = type.name;
      if (n === 'void') return base({kind: ptr ? 'rawptr' : 'void', tag: ptr ? 'rawptr' : 'void', def: ptr ? 'null' : 'undefined'});
      if (n === 'auto') return base({kind: 'auto', tag: 'unknown'});
      if (n === 'bool') return this.ptrAdjust(base({kind: 'bool', tag: 'bool', def: 'false'}));
      if (/char|wchar_t/.test(n) && ptr >= 1) return {...base({kind: 'string', tag: 'string', def: 'null'}), ptr: ptr - 1, cstr: true, wide: /wchar_t|char16_t/.test(n)};
      const float = /float|double/.test(n);
      const bits = /long long|__int64/.test(n) ? 64 : /short|__int16/.test(n) ? 16 : /char|__int8/.test(n) ? 8 : 32;
      return this.ptrAdjust(base({kind: 'number', tag: float ? 'float' : 'int', def: '0', bits: float ? 0 : bits, unsigned: /unsigned/.test(n), float, f32: /float/.test(n) && !/double/.test(n), chr: /char/.test(n)}));
    }
    // Plugin aliases.
    const alias = this.lookupAlias(type.name, f);
    if (alias) { const t = this.typeInfo(alias.type, {ns: alias.ns, file: f ? f.file : null}, depth + 1); return {...t, ptr: t.ptr + ptr, ref: ref || t.ref, isConst: isConst || t.isConst}; }
    const cls = this.lookupClass(type.name, f);
    if (cls) return base({kind: 'struct', tag: 'struct', cls, def: ptr || ref ? 'null' : 'new ' + cls.js + '()'});
    const en = f ? this.lookupSymbol(type.name.replace(/^::/, '').split('::'), f) : null;
    if (en && en.kind === 'enum') { const ut = this.enumUnderlying(en.node, {ns: en.ns, file: en.file}); return this.ptrAdjust(base({kind: 'number', tag: 'int', def: '0', enumSym: en, bits: ut.bits, unsigned: ut.unsigned})); }
    if (ptr >= 1 || ['PluginHandle', 'HMODULE', 'HINSTANCE', 'LPVOID', 'PVOID', 'HANDLE'].includes(norm)) {
      if (norm === 'PluginHandle') return base({kind: 'handle', tag: 'handle', def: 'null'});
      if (['HMODULE', 'HINSTANCE'].includes(norm)) return base({kind: 'hmodule', tag: 'hmodule', def: 'null'});
      if (['LPVOID', 'PVOID', 'HANDLE'].includes(norm)) return base({kind: 'rawptr', tag: 'rawptr', def: 'null'});
      const tag = POINTER_TAGS[norm];
      if (tag) return base({kind: 'object', tag, def: 'null'});
    }
    if (/_t$/.test(norm) && /^(std::)?u?int(8|16|32|64|ptr|max)_t$|^(std::)?size_t$|^(std::)?ptrdiff_t$|^(std::)?intptr_t$/.test(norm)) {
      const bits = /64|ptr|size|max|diff/.test(norm) ? 64 : /32/.test(norm) ? 32 : /16/.test(norm) ? 16 : 8;
      // sizeLike: 64-bit sizes/indices/addresses, in practice far below 2^53 (no 64-bit precision warning).
      return this.ptrAdjust(base({kind: 'number', tag: 'int', def: '0', bits, unsigned: /(^|::)u|size_t/.test(norm), sizeLike: /size|ptr|diff/.test(norm)}));
    }
    const usingStd = f && f.file && (this.usings.get(f.file) || new Set()).has('std') && !norm.includes('::');
    const row = this.index.lookup('type', norm) || (usingStd ? this.index.lookup('type', 'std::' + norm) : null);
    if (row) {
      for (const c of row.caps || []) this.caps.add(c);
      const kind = row.typeKind;
      const info = base({kind, tag: TYPE_TAG[kind] || kind, row});
      switch (kind) {
        case 'number': {
          const bits = /64/.test(norm) ? 64 : /16|WORD$/.test(norm) && !/DWORD/.test(norm) ? 16 : /8|BYTE/.test(norm) ? 8 : 32;
          return this.ptrAdjust({...info, tag: 'int', def: '0', bits, unsigned: /^(std::)?u|DWORD|UINT|ULONG|WORD|BYTE|SIZE_T/.test(norm)});
        }
        case 'bool': return this.ptrAdjust({...info, def: 'false'});
        case 'string': return this.ptrAdjust({...info, def: '""', wide: /w(string|char)|WString|LP(C)?WSTR|wchar_t/.test(norm)});
        case 'array': {
          const elem = targs[0] ? this.typeInfo(targs[0], f, depth + 1) : null;
          if (norm !== 'std::array' && norm !== 'StaticArray') return {...info, def: '[]', elem};
          // std::array<T, N> / StaticArray<T, N>: N value-initialised elements, like the C array T a[N].
          const a1 = last.args && last.args[1];
          const nNode = !a1 ? null : a1.kind === 'expr' ? a1.expr : a1.type && !a1.type.ptr && !a1.type.ref && a1.type.parts && !a1.type.parts.some(p => p.args) ? {type: 'Name', parts: a1.type.name.replace(/^::/, '').split('::'), name: a1.type.name} : null;
          const n = nNode ? this.constValue(nNode, f && f.scopes ? f : {...(f || {}), scopes: []}) : undefined;
          if (!(typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 100000)) return base({kind: 'unknown', tag: 'unknown', reason: norm + ' whose size is not a constant the converter can evaluate', name: norm});
          if (ptr || ref) return {...info, def: 'null', elem, size: n, array: true, fixedArray: true};
          const d = elem && elem.def ? elem.def : 'undefined';
          return {...info, def: 'Array.from({length: ' + n + '}, () => ' + (/^[{\[]/.test(d) ? '(' + d + ')' : d) + ')', elem, size: n, array: true, fixedArray: true};
        }
        case 'map': return {...info, def: 'new Map()', ordered: !!row.ordered, key: targs[0] ? this.typeInfo(targs[0], f, depth + 1) : null, val: targs[1] ? this.typeInfo(targs[1], f, depth + 1) : null};
        case 'set': return {...info, def: 'new Set()', ordered: !!row.ordered, elem: targs[0] ? this.typeInfo(targs[0], f, depth + 1) : null};
        case 'optional': return this.ptrAdjust({...info, def: 'undefined', inner: targs[0] ? this.typeInfo(targs[0], f, depth + 1) : null});
        case 'pair': {
          const a = targs[0] ? this.typeInfo(targs[0], f, depth + 1) : null, b = targs[1] ? this.typeInfo(targs[1], f, depth + 1) : null;
          return {...info, def: '[' + ((a && a.def) || 'undefined') + ', ' + ((b && b.def) || 'undefined') + ']', parts: [a, b]};
        }
        case 'function': return {...info, def: 'null'};
        case 'atomic': {
          const inner = targs[0] ? this.typeInfo(targs[0], f, depth + 1) : {kind: 'number', tag: /bool/.test(norm) ? 'bool' : 'int', def: /bool/.test(norm) ? 'false' : '0'};
          // std::atomic<T>& of a value kind is a reference like T& (boxed at the call site).
          return this.ptrAdjust({...inner, ptr, ref, isConst, boxable: false, atomic: true, row});
        }
        case 'smartPtr': {
          const inner = targs[0] ? this.typeInfo(targs[0], f, depth + 1) : null;
          if (inner && inner.kind === 'struct' && !inner.ptr && !inner.ref) return {...inner, ptr: ptr + 1, ref, isConst, def: 'null', smart: true, row};
          return base({kind: 'unknown', tag: 'unknown', reason: norm + ' of a type that is not a plugin class', name: norm});
        }
        case 'lock': return {...info, def: null};
        case 'localClass': return {...info, def: null, structArg: targs[0] || null};
        case 'gameState': return {...info, def: ptr ? 'null' : this.helper('gameState') + '()'};
        case 'flags': return {...info, def: '{}'};
        case 'gameInstance': return {...info, def: this.helper('GAME_INSTANCE')};
        case 'hostRef': return this.ptrAdjust({...info, def: 'null'});
        case 'variant': return this.ptrAdjust({...info, def: 'null'});
        case 'cname': return this.ptrAdjust({...info, def: '"0"'});
        case 'tdbpath': return this.ptrAdjust({...info, def: '""'});
        case 'engineValue': return this.ptrAdjust({...info, def: 'null'});
        // SDK POD values: value-initialised to zeros (FileVer v{} / SemVer s{}), null only as pointers.
        case 'fileVer': return {...info, def: ptr || ref ? 'null' : '{major: 0, minor: 0, build: 0, revision: 0}'};
        case 'semver': return {...info, def: ptr || ref ? 'null' : '{major: 0, minor: 0, patch: 0, prerelease: {type: 0, number: 0}}'};
        default: return {...info, def: ptr || ref ? 'null' : null, noLayout: true};
      }
    }
    if (WIN_INT.has(norm)) return this.ptrAdjust(base({kind: 'number', tag: 'int', def: '0', bits: 32}));
    const pre = this.index.prefix(norm);
    return base({kind: 'unknown', tag: 'unknown', reason: pre ? pre.category : 'unknown type ' + norm, row: pre, name: norm});
  }
  lookupAlias(name, f) {
    const parts = String(name).replace(/^::/, '').split('::');
    for (const q of this.candidates(parts, f ? f.ns : [], f ? f.file : null)) if (this.aliases.has(q)) return this.aliases.get(q);
    return null;
  }
  // Non-const pointers/references to value kinds become boxes when used as parameters.
  ptrAdjust(info) {
    if ((info.ptr === 1 && !info.isConstPointee) || (info.ref && info.ref !== '&&' && !info.isConst)) {
      if (BOX_POINTEE.has(info.kind)) return {...info, boxable: true};
    }
    return info;
  }
  tagOf(info) { return info ? (info.kind === 'struct' ? 'struct' : info.tag) : 'unknown'; }
  rttiName(type, f) {
    if (!type) return null;
    const n = this.normName(type.name);
    if (RTTI_NAMES[n]) return RTTI_NAMES[n];
    if (RTTI_NAMES[type.name]) return RTTI_NAMES[type.name];
    const a = this.lookupAlias(type.name, f);
    if (a) return this.rttiName(a.type, f);
    if (/^(std::)?u?int(8|16|32|64)_t$/.test(n)) return RTTI_NAMES[n.replace(/^std::/, '')];
    if (n === 'Handle' || n === 'WeakHandle') {
      const inner = type.parts[type.parts.length - 1].args && type.parts[type.parts.length - 1].args[0];
      if (inner && inner.kind === 'type') return (n === 'Handle' ? 'handle:' : 'whandle:') + this.normName(inner.type.name);
    }
    return null;
  }

  // ===================== constant folding =====================
  // Value of a constant expression: a Number (integers only while exact, |v| <= 2^53 - 1), a string, a bool, or
  // undefined when the expression is not constant (the run-time expression is used instead).
  constValue(node, f, depth = 0) {
    const t = this.constTyped(node, f, depth);
    if (!t) return undefined;
    if (t.s !== undefined) return t.s;
    if (t.b !== undefined) return t.b;
    if (t.fl !== undefined) return t.fl;
    return t.i >= -MAX_SAFE_BIG && t.i <= MAX_SAFE_BIG ? Number(t.i) : undefined;
  }
  // Typed constant folding with the C++ rules: integers are BigInt values of a type {bits, unsigned} (literal types,
  // integer promotion, usual arithmetic conversions, wrap-around modulo 2^bits); floating-point values are Numbers
  // ({fl}) and divide exactly. Returns {i, bits, unsigned} | {fl} | {s} | {b} | undefined.
  constTyped(node, f, depth = 0) {
    if (!node || depth > 32) return undefined;
    switch (node.type) {
      case 'Num': {
        const v = numberLiteral(node.raw);
        if (!v.ok) return undefined;
        if (v.float) return {fl: /[fF]$/.test(node.raw) ? Math.fround(v.value) : v.value};
        const t = literalIntType(node.raw, v);
        return {i: v.big ? BigInt(v.js.slice(0, -1)) : BigInt(v.value), ...t};
      }
      case 'Str': return {s: node.value};
      case 'Bool': return {b: node.value};
      case 'Chr': {
        const c = charLiteralValue(node);
        return c === undefined ? undefined : {i: BigInt(c), bits: 32, unsigned: false};
      }
      case 'Paren': return this.constTyped(node.expr, f, depth + 1);
      case 'Cast': {
        const argNode = node.arg || (node.args && node.args.length === 1 ? node.args[0] : null);
        const v = this.constTyped(argNode, f, depth + 1);
        if (!v || v.s !== undefined || v.b !== undefined || node.kind === 'const') return v;
        const info = node.targetType && f ? this.typeInfo(node.targetType, f) : null;
        if (info && info.kind === 'bool' && !info.ptr) return {b: !!constTruth(v)};
        if (!info || info.kind !== 'number' || info.ptr || info.ref) return v;
        if (info.float) return {fl: v.fl !== undefined ? (info.f32 ? Math.fround(v.fl) : v.fl) : (info.f32 ? Math.fround(Number(v.i)) : Number(v.i))};
        const bits = info.bits || 32;
        if (v.fl !== undefined) { if (!Number.isFinite(v.fl)) return undefined; return {i: wrapBig(BigInt(Math.trunc(v.fl)), bits, !!info.unsigned), bits, unsigned: !!info.unsigned}; }
        return {i: wrapBig(v.i, bits, !!info.unsigned), bits, unsigned: !!info.unsigned};
      }
      case 'Unary': {
        const v = this.constTyped(node.arg, f, depth + 1);
        if (!v || (v.i === undefined && v.fl === undefined)) return undefined;
        if (node.op === '!') return {i: constTruth(v) ? 0n : 1n, bits: 32, unsigned: false};
        if (v.fl !== undefined) return node.op === '-' ? {fl: -v.fl} : node.op === '+' ? v : undefined;
        const t = promoteInt(v);
        if (node.op === '-') return {i: wrapBig(-v.i, t.bits, t.unsigned), ...t};
        if (node.op === '+') return {i: wrapBig(v.i, t.bits, t.unsigned), ...t};
        if (node.op === '~') return {i: wrapBig(~v.i, t.bits, t.unsigned), ...t};
        return undefined;
      }
      case 'Binary': {
        const a = this.constTyped(node.left, f, depth + 1), b = this.constTyped(node.right, f, depth + 1);
        if (!a || !b || (a.i === undefined && a.fl === undefined) || (b.i === undefined && b.fl === undefined)) return undefined;
        const op = node.op;
        if (a.fl !== undefined || b.fl !== undefined) {
          const x = a.fl !== undefined ? a.fl : Number(a.i), y = b.fl !== undefined ? b.fl : Number(b.i);
          switch (op) {
            case '+': return {fl: x + y}; case '-': return {fl: x - y}; case '*': return {fl: x * y};
            case '/': return y ? {fl: x / y} : undefined;
            default: return undefined;
          }
        }
        if (op === '<<' || op === '>>') {
          const t = promoteInt(a), n = b.i;
          if (n < 0n || n >= BigInt(t.bits)) return undefined; // undefined behaviour in C++: not folded
          const x = wrapBig(a.i, t.bits, t.unsigned);
          return {i: wrapBig(op === '<<' ? x << n : x >> n, t.bits, t.unsigned), ...t};
        }
        const t = arithResult(promoteInt(a), promoteInt(b));
        const x = wrapBig(a.i, t.bits, t.unsigned), y = wrapBig(b.i, t.bits, t.unsigned);
        let r;
        switch (op) {
          case '+': r = x + y; break; case '-': r = x - y; break; case '*': r = x * y; break;
          case '/': if (!y) return undefined; r = x / y; break; // BigInt division truncates toward zero, like C++
          case '%': if (!y) return undefined; r = x % y; break;
          case '|': r = x | y; break; case '&': r = x & y; break; case '^': r = x ^ y; break;
          default: return undefined;
        }
        return {i: wrapBig(r, t.bits, t.unsigned), bits: t.bits, unsigned: t.unsigned};
      }
      case 'Name': {
        const sym = f ? (this.lookupLocalConst(node, f) || this.lookupSymbol(node.parts, f)) : null;
        if (sym && sym.kind === 'var' && sym.decl && sym.decl.init && (sym.node.spec.constexpr || sym.decl.type.quals.const) && !sym.folding) {
          sym.folding = true;
          try {
            const init = sym.decl.init;
            const e = init.kind === '=' ? init.expr : init.kind === '{}' ? (init.expr.items[0] && init.expr.items[0].value) : init.args && init.args[0];
            const ff = {ns: sym.ns, file: f.file, scopes: []};
            const v = this.constTyped(e, ff, depth + 1);
            if (!v || (v.i === undefined && v.fl === undefined)) return v;
            // The value takes the declared type of the constant (constexpr uint64_t K = 1; K << 40 is 64-bit).
            const info = sym.decl.type && !sym.decl.type.ptr ? this.typeInfo(sym.decl.type, ff) : null;
            if (!info || info.kind !== 'number' || info.ptr || info.ref) return v;
            if (info.float) return {fl: v.fl !== undefined ? (info.f32 ? Math.fround(v.fl) : v.fl) : Number(v.i)};
            const bits = info.bits || 32;
            if (v.fl !== undefined) return Number.isFinite(v.fl) ? {i: wrapBig(BigInt(Math.trunc(v.fl)), bits, !!info.unsigned), bits, unsigned: !!info.unsigned} : undefined;
            return {i: wrapBig(v.i, bits, !!info.unsigned), bits, unsigned: !!info.unsigned};
          } finally { sym.folding = false; }
        }
        if (sym && sym.kind === 'enumerator' && sym.value !== undefined) {
          const t = sym.valueType || {bits: 32, unsigned: false};
          return {i: BigInt(sym.value), bits: t.bits, unsigned: t.unsigned};
        }
        return undefined;
      }
      default: return undefined;
    }
  }
  // Underlying integer type of an enum: the declared base (enum class E : uint64_t), otherwise int (MSVC).
  enumUnderlying(d, f) {
    if (!d || !d.base) return {bits: 32, unsigned: false};
    const info = this.typeInfo(d.base, f || {ns: d.ns || [], file: d.file});
    if (info && info.kind === 'number' && !info.float && !info.ptr) return {bits: info.bits || 32, unsigned: !!info.unsigned};
    if (info && info.kind === 'bool') return {bits: 8, unsigned: true};
    return {bits: 32, unsigned: false};
  }
  lookupLocalConst(node, f) {
    if (!f.scopes || node.parts.length !== 1) return null;
    const e = this.lookupLocal(node.parts[0], f);
    return e && e.constNode ? e.constNode : null;
  }

  // ===================== expressions =====================
  wrap(e, prec) { return e.p < prec ? '(' + e.c + ')' : e.c; }
  ex(c, p, tag, extra) { return {c, p, tag: tag || 'unknown', ...(extra || {})}; }
  expr(node, opts = {}) {
    const f = this.current;
    if (!node) return this.ex('undefined', P.primary, 'unknown');
    if (++f.depth > 300) { f.depth--; return this.untranslated(node, 'expression nesting too deep'); }
    try {
      const e = this.exprInner(node, opts);
      // A value whose declaration is untranslated (a global or local of an unsupported type, a poisoned initialiser)
      // throws wherever it is used: truth tests (if (g), !g, g ? a : b, &&, ||), call and constructor arguments,
      // captures, initialisers. Its JS stand-in (a Proxy) would otherwise be silently truthy.
      if (e && e.tag === 'poison' && !e.untranslated) return this.poisonUse(node, e, null);
      // A char value (number) used where C++ appends/assigns a character to a string.
      if (opts.asString && e && !e.untranslated && e.tag === 'int' && e.info && e.info.chr && !e.box) return this.ex('String.fromCharCode(' + e.c + ')', P.call, 'string');
      return e;
    } finally { f.depth--; }
  }
  exprInner(node, opts) {
    switch (node.type) {
      case 'Num': {
        const v = numberLiteral(node.raw);
        if (!v.ok) return this.untranslated(node, 'numeric literal ' + node.raw);
        if (v.big) { this.warn(node, '64-bit literal beyond Number precision emitted as BigInt', 'lang.int64'); return this.ex(v.js, P.primary, 'int', {big: true, info: {kind: 'number', tag: 'int', bits: 64, unsigned: true, literal: true}}); }
        if (v.float && /[fF]$/.test(node.raw) && !/^0[xX]/.test(node.raw)) {
          // A float literal is the nearest single-precision value (0.1f != 0.1).
          const x = Number(v.js), info = {kind: 'number', tag: 'float', float: true, f32: true, literal: true};
          return Math.fround(x) === x ? this.ex(v.js, P.primary, 'float', {info}) : this.ex('Math.fround(' + v.js + ')', P.call, 'float', {info});
        }
        if (v.float) return this.ex(v.js, P.primary, 'float');
        const {bits, unsigned} = literalIntType(node.raw, v);
        return this.ex(v.js, P.primary, 'int', {info: {kind: 'number', tag: 'int', bits, unsigned, literal: true}});
      }
      case 'Str': return this.ex(JSON.stringify(node.value), P.primary, 'string', {literal: node.value});
      case 'Chr': {
        const multi = Array.from(node.value).length > 1;
        if (multi) {
          // 'AB' / 'RIFF' (FourCC tags): an int, packed big-endian as MSVC does; never a one-character string.
          const v = charLiteralValue(node);
          if (v === undefined) return this.untranslated(node, 'multi-character literal with a prefix, more than 4 characters or non-8-bit characters (implementation-defined value)', 'write the intended integer value');
          return this.ex(String(v) + ' /* ' + commentSafe(JSON.stringify(node.value)) + ' */', P.primary, 'int', {info: {kind: 'number', tag: 'int', bits: 32, unsigned: false, literal: true}});
        }
        if (opts.asString) return this.ex(JSON.stringify(node.value), P.primary, 'string');
        const code = node.value.length ? node.value.codePointAt(0) : 0;
        return this.ex(String(code) + ' /* ' + commentSafe(JSON.stringify(node.value)) + ' */', P.primary, 'int', {chr: node.value});
      }
      case 'Bool': return this.ex(String(node.value), P.primary, 'bool');
      case 'Null': return this.ex('null', P.primary, 'null');
      case 'This': return this.current.cls ? this.ex('this', P.primary, 'struct', {cls: this.current.cls}) : this.ex('this', P.primary, 'unknown');
      case 'Paren': { const e = this.expr(node.expr, opts); return {...e, c: '(' + e.c + ')', p: P.primary}; }
      case 'Name': return this.nameExpr(node, opts);
      case 'Call': return this.callExpr(node, opts);
      case 'Member': return this.memberExpr(node, opts);
      case 'Index': return this.indexExpr(node, opts);
      case 'Unary': return this.unaryExpr(node, opts);
      case 'Binary': return this.binaryExpr(node, opts);
      case 'Assign': return this.assignExpr(node, opts);
      case 'Cond': {
        const c = this.toBool(node.cond), a = this.expr(node.then), b = this.expr(node.otherwise);
        return this.ex(this.wrap(c, P.or) + ' ? ' + this.wrap(a, P.assign) + ' : ' + this.wrap(b, P.assign), P.cond, a.tag === b.tag ? a.tag : a.tag, a.cls ? {cls: a.cls} : {});
      }
      case 'Comma': {
        const parts = node.list.map(x => this.expr(x));
        return this.ex(parts.map(x => this.wrap(x, P.assign)).join(', '), P.comma, parts[parts.length - 1].tag);
      }
      case 'Cast': return this.castExpr(node, opts);
      case 'Lambda': return this.lambdaExpr(node);
      case 'InitList': return this.initList(node, opts.expect || null);
      case 'Construct': return this.constructExpr(node, opts);
      case 'New': return this.newExpr(node);
      case 'Delete': return this.deleteExpr(node);
      case 'Sizeof': {
        if (node.typeArg && node.typeArg.builtin && !node.typeArg.ptr) {
          const sizes = {bool: 1, char: 1, 'unsigned char': 1, wchar_t: 2, short: 2, 'unsigned short': 2, int: 4, 'unsigned int': 4, unsigned: 4, long: 4, 'unsigned long': 4, float: 4, double: 8, 'long long': 8, 'unsigned long long': 8};
          if (sizes[node.typeArg.name]) return this.ex(String(sizes[node.typeArg.name]), P.primary, 'int');
        }
        const fixed = node.typeArg && /^(std::)?u?int(8|16|32|64)_t$/.exec(this.normName(node.typeArg.name));
        if (fixed && !node.typeArg.ptr) return this.ex(String(Number(fixed[2]) / 8), P.primary, 'int');
        return this.untranslated(node, node.op + ' (memory layout)', 'use .length on arrays/strings');
      }
      case 'Throw': return this.throwExpr(node, opts);
      case 'Opaque': return this.untranslated(node, node.reason || 'unparsed expression', null, 'lang.parse');
      default: return this.untranslated(node, 'expression ' + node.type, null, 'lang.parse');
    }
  }
  toBool(node) {
    const e = this.expr(node);
    this.classNullCheck(node, e);
    if (e.tag === 'optional') return this.ex(this.wrap(e, P.eq + 1) + ' !== undefined', P.eq, 'bool');
    if (e.tag === 'mapIter') return this.ex(e.mapCode + '.has(' + e.c + ')', P.call, 'bool');
    return e;
  }
  // rtti->GetClass("Engine") yields a facade that is never null (the name is not verified): a null test of it is dead code.
  classNullCheck(node, e) {
    if (e && (e.tag === 'engineClass' || e.tag === 'classRef'))
      this.warn(node, 'null check of a GetClass result: the engine class facade is never null in RED4ext-MP (the class name is not verified), so the "class missing" branch never runs', 'rtti.GetClass.engine');
  }
  // Name argument of rtti->GetType / GetClass. RED4ext-MP takes type names, never CName hashes: CName("x") / CName(str)
  // pass the string itself, a CName value is resolved through the local name pool (throws when it is not there).
  rttiNameArg(arg, node) {
    let a = stripParens(arg);
    if (!a) return {e: this.untranslated(node, 'GetType / GetClass without a name')};
    if (a.type === 'Str') return {literal: a.value};
    const ctorArg = n => {
      if (n.type === 'Call' && n.callee.type === 'Name' && this.normName(n.callee.name) === 'CName' && n.args.length === 1) return n.args[0];
      if (n.type === 'Cast' && n.kind === 'functional' && n.targetType && this.normName(n.targetType.name) === 'CName') return n.args && n.args.length === 1 ? n.args[0] : n.arg || null;
      if (n.type === 'Construct' && n.target && n.target.type === 'Name' && this.normName(n.target.name) === 'CName' && n.list.items.length === 1) return n.list.items[0].value;
      return null;
    };
    const inner = ctorArg(a);
    if (inner) a = stripParens(inner);
    if (a.type === 'Str') return {literal: a.value};
    const e = this.expr(a, {asString: true});
    if (e.untranslated) return {e};
    if (e.tag === 'string') return {code: e.c};
    if (e.tag === 'cname') {
      this.warn(node, 'CName value passed to GetType / GetClass is resolved to its name with sdk.hashing.namePool.Get (throws the untranslated error when the name is not in the local pool)', 'rtti.cnameName');
      return {code: this.helper('cnameName') + '(' + e.c + ', ' + JSON.stringify(this.where(node)) + ')'};
    }
    return {e: this.untranslated(node, 'GetType / GetClass with a name of kind ' + e.tag + ' (RED4ext-MP takes the type name as a string)', 'pass the type name string')};
  }
  // Operand of sizeof as an expression node: sizeof(name) parses as a type when the name is not known to be a variable.
  sizeofOperand(sz) {
    if (sz.arg) return stripParens(sz.arg);
    const t = sz.typeArg;
    if (!t || t.builtin || t.ptr || t.ref || !t.parts || t.parts.some(p => p.args)) return null;
    const parts = t.name.replace(/^::/, '').split('::');
    const f = this.current;
    const known = (parts.length === 1 && this.lookupLocal(parts[0], f)) || this.lookupSymbol(parts, f);
    if (!known || (known.kind && known.kind !== 'var')) return null;
    const name = {type: 'Name', parts, name: parts.join('::'), loc: sz.loc, span: sz.span};
    // sizeof(a[0]) parses as the array type a[0]: an element of a.
    return t.array ? {type: 'Index', object: name, index: {type: 'Num', raw: '0', loc: sz.loc, span: sz.span}, loc: sz.loc, span: sz.span} : name;
  }
  cnameOf(e, node) {
    this.caps.add('hashing');
    this.site(node, 'adapted', {row: 'hash.cname', reason: 'string operand of a CName comparison hashed with sdk.hashing.CName.Hash', code: this.code(node)});
    return this.ex('__sdk.hashing.CName.Hash(' + e.c + ')', P.call, 'cname');
  }
  // Runs fn for its result only: sites, counters and helpers recorded meanwhile are discarded (used to learn the kind
  // of an expression that is translated again afterwards).
  probe(fn) {
    const f = this.current;
    const lists = ['sites', 'stubs', 'scripts', 'hoisted', 'issues', 'deferredInit'];
    const saved = {lens: lists.map(k => this[k].length), u: f.untranslated, w: f.warnings, a: f.adapted, st: f.stmtSites.slice(), helpers: new Set(this.helpers), caps: new Set(this.caps), versions: new Set(this.versions)};
    try { return fn(); } finally {
      lists.forEach((k, i) => { this[k].length = saved.lens[i]; });
      f.untranslated = saved.u; f.warnings = saved.w; f.adapted = saved.a; f.stmtSites = saved.st;
      this.helpers = saved.helpers; this.caps = saved.caps; this.versions = saved.versions;
    }
  }
  // A temporary that holds an evaluated subexpression (`const __tN = code;`), visible to name lookup as a local.
  capture(code, e, pre, scope, node) {
    const id = ++this.uid;
    const name = '__cpp2js_t' + id, js = '__t' + id;
    pre.push('const ' + js + ' = ' + code + ';');
    scope.set(name, {name, js, tag: e ? e.tag : 'unknown', info: e ? e.info || null : null, cls: e ? e.cls : null, mapCode: e ? e.mapCode : undefined});
    return {type: 'Name', parts: [name], name, loc: node.loc, span: node.span};
  }
  // Rewrites the lvalue a reference is bound to so that every part that could change later (indices, computed bases,
  // front/back/at positions) is evaluated once, as C++ does when it binds the reference. Returns the rewritten node,
  // {bad: <untranslated>} or null when the form is not handled.
  stabilize(n, pre, scope, depth = 0) {
    n = stripParens(n);
    if (!n || depth > 8) return null;
    if (n.type === 'Name' || n.type === 'This') return n;
    if (n.type === 'Cond') return {bad: this.untranslated(n, 'reference bound to a conditional expression', 'if (c) { T& r = a; ... } else { T& r = b; ... }')};
    if (n.type === 'Member') {
      const obj = this.stabilizeBase(n.object, pre, scope, depth);
      if (!obj || obj.bad) return obj;
      return {...n, object: obj};
    }
    if (n.type === 'Index') {
      const oe = this.probe(() => this.expr(n.object));
      if (oe.untranslated) return null;
      if (oe.tag === 'string') return {bad: this.untranslated(n, 'reference to a character of a string (JS strings are immutable)', 'build a new string')};
      const obj = this.stabilizeBase(n.object, pre, scope, depth);
      if (!obj || obj.bad) return obj;
      let idx = n.index;
      const cv = this.constValue(idx, this.current);
      if (cv === undefined && idx.type !== 'Str') {
        const ie = this.expr(idx, {asString: oe.tag === 'map' && oe.info && oe.info.key && oe.info.key.kind === 'string'});
        if (ie.untranslated) return {bad: ie};
        idx = this.capture(this.wrap(ie, P.assign), ie, pre, scope, idx);
      }
      return {...n, object: obj, index: idx};
    }
    if (n.type === 'Call' && n.callee.type === 'Member' && ['front', 'back', 'at'].includes(n.callee.name) && n.args.length === (n.callee.name === 'at' ? 1 : 0)) {
      const re = this.probe(() => this.expr(n.callee.object));
      if (re.untranslated || re.tag !== 'array') return null;
      const obj = this.stabilizeBase(n.callee.object, pre, scope, depth);
      if (!obj || obj.bad) return obj;
      const R = this.wrap(this.expr(obj), P.call);
      let idx;
      if (n.callee.name === 'front') idx = {type: 'Num', raw: '0', loc: n.loc, span: n.span};
      else if (n.callee.name === 'back') idx = this.capture(R + '.length - 1', this.ex('', P.primary, 'int'), pre, scope, n);
      else {
        const ie = this.expr(n.args[0]);
        if (ie.untranslated) return {bad: ie};
        idx = this.capture(this.wrap(ie, P.assign), ie, pre, scope, n.args[0]);
        pre.push(this.helper('at') + '(' + R + ', ' + this.expr(idx).c + '); // at() checks the index once, when the reference is bound');
      }
      return {type: 'Index', object: obj, index: idx, loc: n.loc, span: n.span};
    }
    return null;
  }
  // Base of a member/index lvalue: names stay textual (C++ references name storage), anything computed is captured.
  stabilizeBase(n, pre, scope, depth) {
    const s = stripParens(n);
    if (isNameChain(s)) return s;
    if (s.type === 'Member' || s.type === 'Index' || (s.type === 'Call' && s.callee.type === 'Member' && ['front', 'back', 'at'].includes(s.callee.name))) {
      const r = this.stabilize(s, pre, scope, depth + 1);
      if (r) return r;
    }
    const e = this.expr(s);
    if (e.untranslated) return {bad: e};
    return this.capture(this.wrap(e, P.assign), e, pre, scope, s);
  }
  // T& r = <lvalue> for a value kind (number, string, ...): r becomes an alias of the stabilised lvalue. Returns
  // {pre, expr} (expr carries mapSet for map subscripts), {bad} or null when the old textual alias applies.
  refAlias(init, node) {
    const f = this.current;
    const scope = f.scopes[f.scopes.length - 1];
    const pre = [];
    const st = this.stabilize(init, pre, scope);
    if (!st) return null;
    if (st.bad) return st;
    const s = stripParens(st);
    if (s.type === 'Index') {
      const oe = this.expr(s.object);
      if (oe.tag === 'map') {
        // int& c = m[k]: the subscript inserts once; reads are m.get(k), writes m.set(k, v).
        const ins = this.expr(s);
        if (ins.untranslated) return {bad: ins};
        pre.push(ins.c + ';');
        const lv = this.expr(s, {lvalue: true});
        return lv.untranslated ? {bad: lv} : {pre, expr: lv};
      }
    }
    const e = this.expr(st, {lvalue: true});
    if (e.untranslated) return {bad: e};
    return {pre, expr: e};
  }
  // ---- names ----
  nameExpr(node, opts) {
    const f = this.current;
    const parts = node.parts;
    if (parts.length === 1) {
      const local = this.lookupLocal(parts[0], f);
      if (local) return this.localRef(local, node, opts);
      if (f.cls) {
        const fl = this.fieldOf(f.cls, parts[0]);
        if (fl) {
          if (fl.field.union) return this.unionAccess(node, fl); { const bf = this.bitFieldCheck(node, fl); if (bf) return bf; }
          if (fl.field.static) return this.ex(fl.cls.js + '.' + this.localName(fl.field.name), P.call, this.tagOf(this.fieldInfo(fl)), this.infoExtra(this.fieldInfo(fl)));
          if (f.isStatic) return this.untranslated(node, 'instance member used in a static function');
          return this.ex('this.' + this.localName(fl.field.name), P.call, this.tagOf(this.fieldInfo(fl)), this.infoExtra(this.fieldInfo(fl)));
        }
        const m = this.methodOf(f.cls, parts[0]);
        if (m) return this.ex(f.isStatic || m.defs.every(d => d.spec && d.spec.static) ? m.cls.js + '.' + this.localName(parts[0]) : 'this.' + this.localName(parts[0]) + '.bind(this)', P.call, 'function');
      }
    }
    const sym = this.lookupSymbol(parts, f);
    if (sym) return this.symbolRef(sym, node, opts);
    // Class::static member
    if (parts.length >= 2) {
      const cls = this.lookupClass(parts.slice(0, -1).join('::'), f);
      if (cls) {
        const m = parts[parts.length - 1];
        const fl = this.fieldOf(cls, m);
        if (fl && fl.field.static) return this.ex(fl.cls.js + '.' + this.localName(m), P.call, this.tagOf(this.fieldInfo(fl)), this.infoExtra(this.fieldInfo(fl)));
        const mm = this.methodOf(cls, m);
        if (mm) return this.ex(mm.cls.js + (mm.defs.some(d => d.spec && d.spec.static) ? '.' : '.prototype.') + this.localName(m), P.call, 'function');
      }
      const en = this.lookupSymbol(parts.slice(0, -1), f);
      if (en && en.kind === 'enum') {
        const item = en.items.find(i => i.name === parts[parts.length - 1]);
        if (item) return this.ex(item.js, P.call, 'int');
      }
      // using Alias = NS::Enum; ... Alias::Item
      const alias = !opts.viaAlias ? this.lookupAlias(parts.slice(0, -1).join('::'), f) : null;
      if (alias && alias.type && alias.type.name && !alias.type.ptr && !alias.type.ref) {
        const target = String(alias.type.name).replace(/^::/, '').split('::').concat(parts[parts.length - 1]);
        return this.nameExpr({...node, parts: target, name: target.join('::')}, {...opts, viaAlias: true});
      }
    }
    const key = this.normName(node.name);
    return this.externalIdent(key, node, opts);
  }
  infoExtra(info) { return info ? {info, cls: info.cls, meta: info} : {}; }
  // s[i] / *p in a value context: the char code (0 past the end, like the terminating NUL).
  charCode(strExpr, indexCode) {
    return this.ex('(' + this.wrap(strExpr, P.call) + '.charCodeAt(' + indexCode + ') || 0)', P.primary, 'int', {info: CHAR_INFO});
  }
  // A value appended to / assigned to a std::string as one character (push_back, += c, append(n, c), = c). A string
  // stays as is; an integer is the character with that code: a constant is converted to char (8 bits, 65 -> "A"),
  // any other integer keeps its UTF-16 code unit (the JS model of a char). Other kinds are untranslated.
  charFrom(e, node, site) {
    if (!e || e.untranslated) return e;
    if (e.tag === 'string') return e;
    if (e.tag === 'poison') return this.poisonUse(site || node, e, 'string append of');
    const cv = !e.big ? this.constValue(node, this.current) : undefined;
    if (typeof cv === 'number' && Number.isInteger(cv)) return this.ex(JSON.stringify(String.fromCharCode(cv & 0xFF)), P.primary, 'string');
    if (isIntTag(e) || e.tag === 'number') return this.ex('String.fromCharCode(' + this.wrap(e, P.assign) + ')', P.call, 'string');
    if (e.tag === 'bool') return this.ex('String.fromCharCode(Number(' + e.c + '))', P.call, 'string');
    if (VALUE_KINDS.has(e.tag) && e.tag !== 'number') return this.untranslated(site || node, 'value of kind ' + e.tag + ' appended to a std::string as a character', 'convert it explicitly (String.fromCharCode(code) or a string)');
    return this.ex(this.helper('chr') + '(' + e.c + ')', P.call, 'string'); // unknown kind: decided at run time
  }
  // Classes from cls up through its bases whose destructor has a non-empty body (they run in C++ on delete / scope end).
  dtorChain(cls, depth = 0, seen = new Set()) {
    if (!cls || depth > 16 || seen.has(cls)) return [];
    seen.add(cls);
    const own = this.dtorObservable(cls) ? [cls] : [];
    return own.concat(...cls.bases.map(b => this.dtorChain(this.lookupClass(b, {ns: cls.ns, file: cls.file}), depth + 1, seen)));
  }
  // A destructor has an observable effect unless every statement only stores into the object's own fields from
  // expressions that read the object (its fields, and methods of the class that just return such an expression):
  // after the object is gone nobody can see those stores.
  dtorObservable(cls) {
    const body = cls.dtor && cls.dtor.body && cls.dtor.body.body;
    if (!body || !body.length) return false;
    const field = n => { n = stripParens(n); return !!n && ((n.type === 'Name' && n.parts.length === 1 && !!this.fieldOf(cls, n.parts[0])) || (n.type === 'Member' && stripParens(n.object) && stripParens(n.object).type === 'This' && !!this.fieldOf(cls, n.name))); };
    const pure = (n, depth) => {
      if (!n || typeof n !== 'object') return true;
      if (depth > 64) return false;
      if (Array.isArray(n)) return n.every(x => pure(x, depth + 1));
      if (n.type === 'Assign' || n.type === 'New' || n.type === 'Delete' || n.type === 'Throw' || n.type === 'Lambda' || n.type === 'Opaque') return false;
      if (n.type === 'Unary' && (n.op === '++' || n.op === '--')) return false;
      if (n.type === 'Call') {
        const c = stripParens(n.callee);
        const name = c && c.type === 'Name' && c.parts.length === 1 ? c.parts[0] : c && c.type === 'Member' && stripParens(c.object) && stripParens(c.object).type === 'This' ? c.name : null;
        const m = name ? this.methodOf(cls, name) : null;
        if (!m || depth > 16) return false;
        // Only a method whose body is `return <pure expression>;` (virtual calls bind to this class in a destructor).
        if (!m.defs.every(d => d.body && d.body.body.length === 1 && d.body.body[0].type === 'Return' && pure(d.body.body[0].expr, depth + 8))) return false;
        return pure(n.args, depth + 1);
      }
      for (const k of Object.keys(n)) if (k !== 'loc' && k !== 'span' && typeof n[k] === 'object' && !pure(n[k], depth + 1)) return false;
      return true;
    };
    return !body.every(s => s && (s.type === 'Empty' || (s.type === 'ExprStmt' && s.expr && s.expr.type === 'Assign' && field(s.expr.left) && pure(s.expr.right, 0))));
  }
  // delete p: the memory is garbage collected, but a user destructor still has to run. One destructor in the class
  // hierarchy of p (bases and derived classes) is called as p.__destroy(); several (chained or virtual) are untranslated.
  deleteExpr(node) {
    const drop = () => { this.site(node, 'dropped', {row: 'lang.delete', reason: 'delete removed (garbage collected)', code: this.code(node)}); return this.ex('void 0', P.unary, 'void', {drop: true}); };
    const arg = node.arg ? this.probe(() => this.expr(node.arg)) : null;
    if (!arg || arg.untranslated) return arg && arg.untranslated ? this.expr(node.arg) : drop();
    const cls = arg.tag === 'struct' && arg.cls ? arg.cls : null;
    if (!cls) return drop();
    const chain = this.dtorChain(cls);
    const derived = [...this.classes.values()].filter(c => c !== cls && this.isBaseOrSelf(c, cls) && this.dtorObservable(c));
    if (!chain.length && !derived.length) return drop();
    if (node.array || chain.length + derived.length > 1)
      return this.untranslated(node, (node.array ? 'delete[] of objects' : 'delete through a class hierarchy with several destructors') + ' of ' + cls.q + ' (the destructors would not run in JS)', 'call the cleanup methods explicitly in C++ order (derived first, then bases)', 'lang.destructor');
    const e = this.expr(node.arg);
    if (e.untranslated) return e;
    this.site(node, 'adapted', {row: 'lang.delete', reason: 'delete runs the user destructor (__destroy); the memory is garbage collected', code: this.code(node)});
    return this.ex(this.wrap(e, P.call) + '?.__destroy()', P.call, 'void');
  }
  // Argument of a {fmt} / iostream call: float, double and char values are tagged so that the run-time formatter can
  // print them as C++ does (a JS number does not know its C++ type).
  fmtArg(e) {
    if (!e || e.untranslated || e.box || e.tag === 'string' || e.tag === 'bool') return e;
    const i = e.info;
    if ((i && i.chr && isIntTag(e)) || (e.chr !== undefined && e.tag === 'int')) return this.ex(this.helper('fmtChar') + '(' + this.wrap(e, P.assign) + ')', P.call, 'unknown');
    if (e.tag === 'float' || (i && i.kind === 'number' && i.float)) return this.ex(this.helper(i && i.f32 ? 'fmtF32' : 'fmtF64') + '(' + this.wrap(e, P.assign) + ')', P.call, 'unknown');
    return e;
  }
  // A literal {fmt} format string with a nested replacement field ({:>{}}: dynamic width / precision) is untranslated.
  fmtFormatCheck(fmtNode, node) {
    const f = stripParens(fmtNode);
    if (!f || f.type !== 'Str') return null;
    const s = f.value;
    for (let i = 0; i < s.length; i++) {
      if (s[i] !== '{') continue;
      if (s[i + 1] === '{') { i++; continue; }
      const close = s.indexOf('}', i + 1), open = s.indexOf('{', i + 1);
      if (close < 0 || (open >= 0 && open < close)) return this.untranslated(node, 'format string with a nested replacement field (dynamic width or precision) or an unclosed {', 'compute the width / precision first and build the format string, or pad the value by hand', 'log.fmt');
      i = close;
    }
    return null;
  }
  // Operator on a value whose declared type is unsupported (std::filesystem::path, streams) or unknown: JS
  // arithmetic would silently produce NaN / string concatenation.
  unknownOperand(node, op, e) {
    const i = e.info || {};
    if (i.row) return this.unavailable(i.row, node, 'operator ' + op + ' on ' + (i.name || 'a value of an unsupported type'));
    return this.untranslated(node, 'operator ' + op + ' on a value of unknown type' + (i.name ? ' ' + i.name : '') + (i.reason && !i.name ? ' (' + i.reason + ')' : ''), null, 'lang.unknown');
  }
  unionAccess(node, fl) {
    return this.untranslated(node, 'access to union member ' + fl.cls.q + '::' + fl.field.name + ' (union members share storage)', 'separate fields or explicit conversion helpers (DataView for type punning)');
  }
  fieldInfo(fl) {
    if (!fl.field.info) {
      const f = {ns: fl.cls.ns, file: fl.cls.file, scopes: []};
      let info = this.typeInfo(fl.field.type, f);
      if (fl.field.bitWidth) {
        // Bit-field: an integer of `width` bits (stores wrap like the existing 8/16/32-bit stores); widths the JS
        // number model cannot mask exactly (above 32 bits, non-constant) make every access untranslated.
        const w = this.constValue(fl.field.bitWidth, f);
        const ok = typeof w === 'number' && Number.isInteger(w) && w > 0;
        if (info.kind === 'bool' && ok) info = {...info};
        else if (info.kind === 'number' && !info.float && !info.ptr && ok && (w <= 32 || w === info.bits)) info = w === info.bits ? info : {...info, bits: w, bitField: w};
        else info = {...info, bitFieldBad: ok ? w : '?'};
      }
      fl.field.info = info;
    }
    return fl.field.info;
  }
  // Access to a bit-field whose width cannot be modelled exactly: untranslated (null when the field is fine).
  bitFieldCheck(node, fl) {
    const info = this.fieldInfo(fl);
    return info.bitFieldBad ? this.untranslated(node, 'bit-field ' + fl.cls.q + '::' + fl.field.name + ' of width ' + info.bitFieldBad + ' (only constant widths up to 32 bits are masked)', 'use a plain integer field and mask explicitly with BigInt', 'lang.bitfield') : null;
  }
  localRef(local, node, opts) {
    if (local.aliasExpr) return {...local.aliasExpr};
    if (local.alias) return this.ex(local.alias, local.aliasPrec || P.call, local.tag, {info: local.info, cls: local.cls});
    if (local.boxed && local.boxKind === 'ref' && !opts.raw) return this.ex(local.js + '.value', P.call, local.tag, {info: local.info, cls: local.cls, boxedRef: local});
    if (local.boxed && opts.raw) return this.ex(local.js, P.primary, 'box', {box: local});
    return this.ex(local.js, P.primary, local.boxed ? 'box' : local.tag, {info: local.info, cls: local.cls, local, box: local.boxed ? local : null, meta: local.meta, mapCode: local.mapCode, big: local.big,
      ...(local.tag === 'poison' ? {poisonInfo: {name: local.name, ...(local.poisonInfo || {})}} : {})});
  }
  symbolRef(sym, node) {
    switch (sym.kind) {
      case 'var': {
        if (!sym.info) {
          sym.info = this.typeInfo(sym.decl.type, {ns: sym.ns, file: sym.node.file});
          if (sym.decl.arrayDims && sym.decl.arrayDims.length) sym.info = this.arrayInfo(sym.info, sym.decl.arrayDims);
        }
        // Globals of an unsupported type are poisoned (class methods are translated before the globals are emitted).
        if (!sym.tag && sym.info.kind === 'unknown' && !sym.info.ptr) {
          sym.tag = 'poison';
          sym.poisonInfo = {name: sym.q, reason: sym.info.row ? sym.info.row.category : sym.info.reason, where: this.where(sym.node), suggestion: sym.info.row ? sym.info.row.suggestion : null, row: sym.info.row ? sym.info.row.id : 'lang.unknown'};
        }
        const tag = sym.tag || this.tagOf(sym.info);
        if (tag === 'lock') return this.ex('undefined', P.primary, 'lock');
        return this.ex(sym.js, P.primary, tag, {info: sym.info, cls: sym.info.cls, sym, meta: sym.meta, poisonInfo: sym.poisonInfo, big: sym.big});
      }
      case 'func': return this.ex(this.funcJs(sym, null), P.primary, 'function', {func: sym});
      case 'enumerator': return this.ex(sym.js, P.call, 'int', sym.big ? {big: true, info: {kind: 'number', tag: 'int', bits: 64, unsigned: !!(sym.valueType && sym.valueType.unsigned)}} : {});
      case 'class': return this.ex(sym.js, P.primary, 'classType', {cls: sym});
      case 'enum': return this.ex(sym.js || 'undefined', P.primary, 'enumType');
      case 'opaque': return this.untranslated(node, 'reference to untranslated ' + (sym.reason || 'declaration') + ' ' + sym.q, null, 'lang.template');
      default: return this.untranslated(node, 'symbol ' + sym.kind);
    }
  }
  funcJs(sym, argc) {
    const defs = sym.defs.filter(d => d.body || d.tryBlock);
    const list = defs.length ? defs : sym.defs;
    if (list.length === 1 || argc === null) return sym.jsBase + (list[0].jsSuffix || '');
    const fit = list.filter(d => argc >= d.params.filter(p => !p.def && !p.variadic).length && (argc <= d.params.length || d.params.some(p => p.variadic)));
    if (fit.length === 1) return sym.jsBase + (fit[0].jsSuffix || '');
    return null;
  }
  externalIdent(key, node, opts) {
    const row = this.index.lookup('ident', key);
    if (row) {
      this.use(row, node);
      if (typeof row.emit === 'string') return this.ex(row.emit.replace(/\$S/g, '__sdk').replace(/\$H/g, '__handle'), /^[\w.$]+$/.test(row.emit) ? P.primary : P.unary, row.tag || 'unknown');
      return this.handler(row, node, {key, args: [], recv: null, opts});
    }
    if (/^(RED4EXT_V1_RUNTIME_VERSION_|RED4EXT_RUNTIME_)/.test(key)) return this.handler(this.index.row('macro.runtime'), node, {key, args: []});
    if (/^(RED4EXT_V1_SDK_VERSION_|RED4EXT_SDK_)/.test(key)) return this.handler(this.index.row('macro.sdk'), node, {key, args: []});
    if (['stderr', 'stdout'].includes(key)) return this.ex(JSON.stringify(key), P.primary, 'stdstream');
    if (/^std::(cout|wcout|cerr|wcerr|clog)$/.test(key)) return this.ex(JSON.stringify(key), P.primary, 'ostream');
    if (/^std::(endl|flush|boolalpha|noboolalpha|hex|dec|oct|uppercase|nouppercase)$/.test(key)) return this.ex(this.helper('manip') + '.' + key.slice(5), P.call, 'manip', {manip: key.slice(5)});
    const usingStd = (this.usings.get(this.current.file) || new Set()).has('std');
    if (usingStd && !key.includes('::')) return this.externalIdent('std::' + key, node, opts);
    const pre = this.index.prefix(key);
    if (pre) return this.unavailable(pre, node, null);
    return this.untranslated(node, 'unknown identifier ' + key + ' (not defined in the plugin sources or the mapping table)', null, 'lang.unknown');
  }
  // ---- calls ----
  argsOf(nodes, opts = {}) { return nodes.map(n => this.expr(n, opts)); }
  callExpr(node, opts) {
    const f = this.current;
    let callee = node.callee;
    while (callee.type === 'Paren') callee = callee.expr;
    if (callee.type === 'Name') {
      const parts = callee.parts;
      if (parts.length === 1) {
        const local = this.lookupLocal(parts[0], f);
        if (local) {
          if (local.trampoline) return this.unavailable(this.index.row('hooking.trampoline'), node);
          const c = this.localRef(local, callee, {});
          const lr = local.lambdaRet; // kind of the value a local lambda returns
          return this.ex(this.wrap(c, P.call) + '(' + this.argsOf(node.args).map(a => this.wrap(a, P.assign)).join(', ') + ')', P.call, lr ? lr.tag : 'unknown', lr && lr.info ? this.infoExtra(lr.info) : {});
        }
        if (f.cls) {
          const m = this.methodOf(f.cls, parts[0]);
          if (m && this.staticBinding(m, parts[0])) return this.methodCall(m, this.ex('this', P.primary, 'struct', {cls: f.cls}), parts[0], node, false, {qualified: m.cls});
          if (m) return this.methodCall(m, f.isStatic || m.defs.every(d => d.spec && d.spec.static) ? this.ex(m.cls.js, P.primary, 'classType') : this.ex('this', P.primary, 'struct', {cls: f.cls}), parts[0], node);
        }
      }
      const sym = this.lookupSymbol(parts, f);
      if (sym) {
        if (sym.kind === 'func') return this.pluginCall(sym, node);
        if (sym.kind === 'class') return this.newPluginObject(sym, node.args, node);
        if (sym.kind === 'var') {
          if (this.addressTaken.has(callee.name) && !this.namedOriginals.has(callee.name) && sym.decl && (sym.decl.type.fnPtr || /_t$|Fn$|Func$|Original/.test(sym.decl.type.name))) return this.unavailable(this.index.row('hooking.trampoline'), node);
          const c = this.symbolRef(sym, callee);
          return this.ex(this.wrap(c, P.call) + '(' + this.argsOf(node.args).map(a => this.wrap(a, P.assign)).join(', ') + ')', P.call, 'unknown');
        }
        if (sym.kind === 'opaque') return this.untranslated(node, 'call to untranslated ' + (sym.reason || 'declaration') + ' ' + sym.q, 'port it by hand', 'lang.template');
      }
      if (parts.length >= 2) {
        const cls = this.lookupClass(parts.slice(0, -1).join('::'), f);
        if (cls) {
          const m = this.methodOf(cls, parts[parts.length - 1]);
          // Base::m(...) inside a member of a derived class: the non-virtual call of B's implementation on `this`.
          if (m && f.cls && !f.isStatic && !m.defs.every(d => d.spec && d.spec.static) && this.isBaseOrSelf(f.cls, cls))
            return this.methodCall(m, this.ex('this', P.primary, 'struct', {cls: f.cls}), parts[parts.length - 1], node, false, {qualified: m.cls});
          if (m) return this.methodCall(m, this.ex(cls.js, P.primary, 'classType'), parts[parts.length - 1], node, true);
        }
      }
      return this.externalCall(this.normName(callee.name), callee, node, opts);
    }
    if (callee.type === 'Member') return this.memberCall(callee, node, opts);
    if (callee.type === 'Unary' && callee.op === '*') {
      const inner = this.expr(callee.arg);
      return this.ex(this.wrap(inner, P.call) + '(' + this.argsOf(node.args).map(a => this.wrap(a, P.assign)).join(', ') + ')', P.call, 'unknown');
    }
    const c = this.expr(callee);
    if (c.untranslated) return c;
    if (c.tag === 'struct' && c.cls && c.cls.operators.some(o => /operator\(\)/.test(o.name))) return this.untranslated(node, 'call operator() on a plugin class', 'turn it into a method');
    return this.ex(this.wrap(c, P.call) + '(' + this.argsOf(node.args).map(a => this.wrap(a, P.assign)).join(', ') + ')', P.call, 'unknown');
  }
  // Arguments for a plugin function: T& / T* value parameters become references.
  pluginArgs(params, args, node) {
    const out = [];
    for (let i = 0; i < args.length; i++) {
      const p = params[i];
      if (!p || p.variadic) { out.push(this.wrap(this.expr(args[i]), P.assign)); continue; }
      const info = this.typeInfo(p.type, this.current);
      if (info.boxable) {
        const a = args[i];
        if (a.type === 'Null') { out.push('null'); continue; }
        let lv = a;
        if (info.ptr === 1) {
          if (a.type === 'Unary' && a.op === '&') lv = a.arg;
          else {
            const e = this.expr(a, {raw: true});
            if (e.box || e.tag === 'box' || e.tag === 'null') { out.push(e.c); continue; }
            out.push(this.untranslated(a, 'pointer argument for a value out-parameter', 'pass &variable').c);
            continue;
          }
        }
        out.push(this.refOf(lv));
        continue;
      }
      let e = this.expr(args[i], {expect: info});
      e = this.copyIfNeeded(args[i], e, info); // by-value struct / container parameter: the callee gets a copy
      e = this.storeInt(e, info, args[i]); // implicit conversion to the parameter's integer type
      out.push(this.wrap(e, P.assign));
    }
    return out;
  }
  isLvalue(n) { return n && (n.type === 'Name' || n.type === 'Member' || n.type === 'Index' || (n.type === 'Unary' && n.op === '*')); }
  // Lvalue without side effects that may be evaluated twice (x, this.f, a.b.c, a[i], a[0]).
  isSimpleLvalue(n, depth = 0) {
    if (!n || depth > 8) return false;
    if (n.type === 'Name' || n.type === 'This') return true;
    if (n.type === 'Paren') return this.isSimpleLvalue(n.expr, depth + 1);
    if (n.type === 'Member') return this.isSimpleLvalue(n.object, depth + 1);
    if (n.type === 'Index') return this.isSimpleLvalue(n.object, depth + 1) && (n.index.type === 'Name' || n.index.type === 'Num');
    return false;
  }
  // ---- value semantics of structs and containers ----
  needsClone(info) {
    if (!info || info.ptr || info.ref || info.smart) return false;
    if (info.kind === 'struct') return !(info.cls && info.cls.scriptable);
    return ['array', 'map', 'set', 'pair', 'fileVer', 'semver'].includes(info.kind);
  }
  isMoveCall(n) {
    while (n && n.type === 'Paren') n = n.expr;
    return !!(n && n.type === 'Call' && n.callee.type === 'Name' && /^(std::)?move$/.test(n.callee.name) && n.args.length === 1);
  }
  // C++ copies a struct/container when it is initialised, assigned or passed by value from an lvalue (or from a
  // function returning a reference); JS would share the object. std::move transfers instead (see moveValue).
  copyIfNeeded(node, e, info, opts = {}) {
    if (!e || e.untranslated || e.tag === 'poison' || e.tag === 'null') return e;
    const target = info || e.info;
    if (this.isMoveCall(node)) return this.moveValue(node, e, target, opts);
    if (!this.needsClone(target)) return e;
    const lv = this.isLvalue(stripParens(node)) || !!(e.info && e.info.ref && e.info.ref !== '&&');
    if (!lv) return e;
    if (opts.returning && node && node.type === 'Name' && node.parts.length === 1 && this.current) {
      const f = this.current;
      const local = this.lookupLocal(node.parts[0], f);
      // Return of an owned local or by-value parameter: its storage ends here (inside a lambda: its own locals only).
      if (local && local.owned && this.localDepth(node.parts[0], f) >= (f.ownedBase || 0)) return e;
    }
    return this.ex(this.helper('clone') + '(' + e.c + ')', P.call, e.tag, {info: e.info || target, cls: e.cls});
  }
  // T x = std::move(lv) / x = std::move(lv) / f(std::move(lv)) by value / v.push_back(std::move(lv)) / new T(std::move(lv)):
  // the new object takes the contents and lv is left empty, as the C++ move constructors leave vectors, maps, sets,
  // strings, smart pointers and handles. Binding a reference (T&&, const T&) moves nothing.
  moveValue(node, e, target, opts = {}) {
    const src = stripParens(node.args[0]);
    // Destination of unknown type (element of a container whose type the converter did not resolve): the source's
    // own declared type decides what the move leaves behind.
    if ((!target || target.kind === 'unknown' || target.kind === 'auto') && e.info && e.info.kind && e.info.kind !== 'unknown') target = {...e.info, ref: null};
    if (!this.isLvalue(src) || !target || target.ref) return e;
    if (opts.returning && src.type === 'Name' && src.parts.length === 1 && this.current) {
      const local = this.lookupLocal(src.parts[0], this.current);
      if (local && (local.owned || (local.info && VALUE_KINDS.has(local.info.kind))) && this.localDepth(src.parts[0], this.current) >= (this.current.ownedBase || 0)) return e; // the local ends here
    }
    const kind = target.kind;
    // std::move of a const object binds const T&&: the copy constructor runs and the source keeps its value.
    if (e.info && e.info.isConst && !e.info.ptr) return this.needsClone(target) ? this.ex(this.helper('clone') + '(' + e.c + ')', P.call, e.tag, {info: e.info, cls: e.cls}) : e;
    if ((kind === 'array' || kind === 'map' || kind === 'set' || (kind === 'struct' && !(target.cls && target.cls.scriptable))) && !target.ptr && !target.smart) {
      this.site(node, 'adapted', {row: 'lang.move', reason: 'std::move: the new ' + kind + ' takes the contents, the source is left empty (__cpp2js.moveFrom)', code: this.code(node)});
      return this.ex(this.helper('moveFrom') + '(' + e.c + ')', P.call, e.tag, {info: e.info || target, cls: e.cls});
    }
    if (kind === 'fileVer' || kind === 'semver') return this.ex(this.helper('clone') + '(' + e.c + ')', P.call, e.tag, {info: e.info || target});
    const empty = target.smart || kind === 'hostRef' || kind === 'variant' ? 'null' : kind === 'optional' ? 'undefined' : kind === 'string' ? '""' : null;
    if (empty) {
      const lv = this.isSimpleLvalue(src) ? this.expr(src, {lvalue: true}) : null;
      if (!lv || lv.untranslated || lv.mapSet || lv.iterSecond || isCallLike(lv.c)) return this.untranslated(node, 'std::move of a ' + (target.smart ? 'smart pointer' : kind) + ' that is not a plain variable or member (the moved-from value cannot be reset)', 'copy the value, then reset the source explicitly', 'lang.move');
      this.site(node, 'adapted', {row: 'lang.move', reason: 'std::move: the source is reset to ' + empty + ' after the transfer', code: this.code(node)});
      return this.ex(this.helper('take') + '(' + this.wrap(e, P.assign) + ', ' + lv.c + ' = ' + empty + ')', P.call, e.tag, {info: e.info || target, cls: e.cls});
    }
    // Numbers, bools, CNames, raw pointers, functions: a move is a copy.
    if (['number', 'bool', 'cname', 'tdbpath', 'function', 'handle', 'engineValue'].includes(kind) || (target.ptr && !target.smart) || (kind === 'struct' && target.cls && target.cls.scriptable)) return e;
    return this.untranslated(node, 'std::move of a value of kind ' + (kind || 'unknown') + ' (the moved-from state is not modelled)', 'copy the value, then reset the source explicitly', 'lang.move');
  }
  // Argument for a T& / T* value parameter: a box variable is passed as is, an rvalue is boxed, an lvalue becomes a
  // getter/setter reference. The lvalue is bound once, as in C++: its index and computed base are evaluated a single
  // time (a[i++] increments i once), a map element is inserted once and written with Map.set.
  refOf(lv) {
    const raw = this.probe(() => this.expr(lv, {raw: true}));
    if (raw.box || raw.tag === 'box') return this.expr(lv, {raw: true}).c;
    if (raw.untranslated) return this.expr(lv, {raw: true}).c;
    if (!this.isLvalue(lv)) return this.helper('box') + '(' + this.expr(lv).c + ')';
    const f = this.current;
    const scope = new Map();
    f.scopes.push(scope);
    try {
      const pre = [];
      let st = this.stabilize(lv, pre, scope);
      if (st && st.bad) return st.bad.c;
      if (!st) {
        // A form stabilize does not rewrite (*p, ...): used as is only when evaluating it twice has no side effects.
        if (!sideEffectFree(lv)) return this.untranslated(lv, 'reference argument bound to an lvalue with side effects the converter cannot evaluate once', 'bind the element to a local variable first').c;
        st = lv;
      }
      const s = stripParens(st);
      if (s.type === 'Index') {
        const oe = this.expr(s.object);
        if (oe.tag === 'map') {
          // Out(m[k]): the subscript inserts once; the reference reads m.get(k) and writes m.set(k, v).
          const ins = this.expr(s);
          if (ins.untranslated) return ins.c;
          pre.push(ins.c + ';');
        }
      }
      const g = this.expr(st, {lvalue: true});
      if (g.untranslated) return g.c;
      let setter;
      if (g.mapSet) setter = g.mapSet.map + '.set(' + g.mapSet.key + ', __v)';
      else if (g.iterSecond) setter = g.iterSecond.mapCode + '.set(' + g.iterSecond.c + ', __v)';
      else if (isCallLike(g.c)) return this.untranslated(lv, 'reference argument bound to the result of a call (not a JS lvalue)', 'bind the element to a local variable first').c;
      else setter = g.c + ' = __v';
      const ref = this.helper('ref') + '(() => ' + this.wrap(g, P.assign) + ', __v => ' + setter + ')';
      return pre.length ? '(() => { ' + pre.join(' ') + ' return ' + ref + '; })()' : ref;
    } finally { f.scopes.pop(); }
  }
  pluginCall(sym, node) {
    const js = this.funcJs(sym, node.args.length);
    if (!js) return this.untranslated(node, 'overload resolution by argument type for ' + sym.q, 'rename the overloads');
    const defs = sym.defs.filter(d => d.body || d.tryBlock);
    const def = (defs.length ? defs : sym.defs).find(d => sym.jsBase + (d.jsSuffix || '') === js) || sym.defs[0];
    if (def && !def.body && !def.tryBlock) return this.untranslated(node, 'call to ' + sym.q + ' which is declared but not defined in the plugin sources', null, 'lang.unknown');
    const args = this.pluginArgs(def.params, node.args, node);
    const retInfo = def.ret ? this.typeInfo(def.ret, {ns: def.ns, file: def.file}) : null;
    return this.ex(js + '(' + args.join(', ') + ')', P.call, retInfo ? this.tagOf(retInfo) : 'unknown', retInfo ? this.infoExtra(retInfo) : {});
  }
  // Inside a constructor or destructor of class C, a call of a member function on this runs C's version (the derived
  // part does not exist yet / any more): bound statically when a derived plugin class overrides it.
  staticBinding(m, name) {
    const f = this.current;
    if (!f || !f.ctorCls || f.isStatic || m.defs.every(d => d.spec && d.spec.static)) return false;
    for (const c of this.classes.values()) if (c !== f.ctorCls && c.methods.has(name) && this.isBaseOrSelf(c, f.ctorCls)) return true;
    return false;
  }
  isBaseOrSelf(d, b, depth = 0) {
    if (!d || depth > 16) return false;
    if (d === b) return true;
    return d.bases.some(x => this.isBaseOrSelf(this.lookupClass(x, {ns: d.ns, file: d.file}), b, depth + 1));
  }
  methodCall(m, recv, name, node, staticCall, opts = {}) {
    const defs = m.defs.filter(d => d.body || d.tryBlock || d.pure);
    const list = defs.length ? defs : m.defs;
    let def = list[0];
    if (list.length > 1) {
      const argc = node.args.length;
      const fit = list.filter(d => argc >= d.params.filter(p => !p.def && !p.variadic).length && argc <= d.params.length);
      if (fit.length !== 1) return this.untranslated(node, 'overload resolution by argument type for ' + m.cls.q + '::' + name, 'rename the overloads');
      def = fit[0];
    }
    const isStatic = def.spec && def.spec.static;
    const args = this.pluginArgs(def.params, node.args, node);
    const base = isStatic ? m.cls.js : this.wrap(recv, P.call);
    const retInfo = def.ret ? this.typeInfo(def.ret, {ns: def.ns, file: def.file}) : null;
    if (opts.qualified && !isStatic) {
      // Qualified call: no virtual dispatch, B's own implementation runs with this.
      const fn = opts.qualified.js + '.prototype.' + this.localName(name) + (def.jsSuffix || '');
      return this.ex(fn + '.call(' + [this.wrap(recv, P.assign), ...args].join(', ') + ')', P.call, retInfo ? this.tagOf(retInfo) : 'unknown', retInfo ? this.infoExtra(retInfo) : {});
    }
    return this.ex(base + '.' + this.localName(name) + (def.jsSuffix || '') + '(' + args.join(', ') + ')', P.call, retInfo ? this.tagOf(retInfo) : 'unknown', retInfo ? this.infoExtra(retInfo) : {});
  }
  newPluginObject(cls, args, node) {
    if (cls.scriptable) return this.untranslated(node, 'construction of a native IScriptable class ' + cls.q, 'sdk.rttiSystem.GetClass("' + cls.short + '").CreateInstance()');
    if (cls.ctorCollision) return this.untranslated(node, 'construction of ' + cls.q + ' (several constructors with the same arity)', 'use factory functions');
    let params = [];
    if (cls.ctors.length > 1) {
      const fit = cls.ctors.filter(d => args.length >= d.params.filter(p => !p.def).length && args.length <= d.params.length);
      if (fit.length === 1) params = fit[0].params;
    } else if (cls.ctors.length === 1) params = cls.ctors[0].params;
    if (!cls.ctors.length && args.length === 1) {
      // Copy construction.
      const a = this.expr(args[0]);
      if (a.tag === 'struct') return this.ex(this.helper('clone') + '(' + a.c + ')', P.call, 'struct', {cls});
    }
    if (!cls.ctors.length && args.length > 1) {
      // Aggregate-like construction is not valid C++ with parentheses before C++20; translate as aggregate.
      return this.aggregate(cls, args.map(a => ({designator: null, value: a})), node);
    }
    return this.ex('new ' + cls.js + '(' + this.pluginArgs(params, args, node).join(', ') + ')', P.call, 'struct', {cls});
  }
  memberCall(callee, node, opts) {
    const name = callee.name;
    // std::cout << ... is a Binary, not here. obj.method(...)
    const recv = this.expr(callee.object);
    if (recv.untranslated) return recv;
    if (recv.tag === 'poison') return this.poisonUse(node, recv, 'member call ' + name + '() on');
    if (recv.tag === 'exception' && name === 'what' && !node.args.length) return this.ex('String(' + this.wrap(recv, P.call) + '.message)', P.call, 'string');
    if (recv.info && recv.info.smart && !callee.arrow) {
      // std::shared_ptr / std::unique_ptr members (the pointer itself is the object reference).
      if (name === 'get' && !node.args.length) return {...recv};
      if (name === 'reset' && !node.args.length) return this.ex(recv.c + ' = null', P.assign, 'void');
      if (name === 'reset' && node.args.length === 1) { const v = this.expr(node.args[0]); if (v.untranslated) return v; return this.ex(recv.c + ' = ' + this.wrap(v, P.assign), P.assign, 'void'); }
      return this.untranslated(node, 'smart pointer member ' + name, 'plain object references (get / reset are supported)');
    }
    if (callee.qualifier) {
      // obj.Base::m() / this->Base::m(): Base's own implementation, called without virtual dispatch.
      const qcls = recv.tag === 'struct' && recv.cls ? this.lookupClass(callee.qualifier, this.current) || this.lookupClass(callee.qualifier, {ns: recv.cls.ns, file: recv.cls.file}) : null;
      const qm = qcls && this.isBaseOrSelf(recv.cls, qcls) ? this.methodOf(qcls, name) : null;
      if (!qm) return this.untranslated(node, 'qualified member call ' + callee.qualifier + '::' + name + ' on ' + (recv.cls ? recv.cls.q : 'a value of kind ' + recv.tag), 'call the base implementation explicitly (Base.prototype.m.call(obj, ...))');
      return this.methodCall(qm, recv, name, node, false, {qualified: qm.cls});
    }
    if (recv.tag === 'struct' && recv.cls) {
      const m = this.methodOf(recv.cls, name);
      if (m && recv.c === 'this' && this.staticBinding(m, name)) return this.methodCall(m, recv, name, node, false, {qualified: m.cls});
      if (m) return this.methodCall(m, recv, name, node);
      if (name === 'GetNativeType' && recv.cls.scriptable) return this.untranslated(node, 'GetNativeType on a native class instance', 'instance.GetNativeType() on sdk.rttiSystem instances');
      const fl = this.fieldOf(recv.cls, name);
      if (fl) return this.ex(this.wrap(recv, P.call) + '.' + this.localName(name) + '(' + this.argsOf(node.args).map(a => this.wrap(a, P.assign)).join(', ') + ')', P.call, 'unknown');
      return this.untranslated(node, 'unknown member ' + recv.cls.q + '::' + name);
    }
    if (recv.tag === 'classType' && recv.cls) {
      const m = this.methodOf(recv.cls, name);
      if (m) return this.methodCall(m, recv, name, node, true);
    }
    const tag = this.memberTag(recv);
    const row = this.index.lookup('member', tag + '.' + name);
    if (row) return this.applyRow(row, node, {recv, args: node.args, name, call: node, opts, isCall: true});
    return this.unknownMember(recv, tag, name, node);
  }
  memberTag(recv) {
    if (recv.info && recv.info.atomic && recv.tag !== 'box') return 'atomic';
    if (recv.tag === 'box' && recv.box) return recv.box.tag;
    if (recv.tag === 'int' || recv.tag === 'float') return 'number';
    if (recv.tag === 'strchar') return 'string';
    return recv.tag;
  }
  unknownMember(recv, tag, name, node) {
    // Declared with an unsupported type family (std::filesystem, streams, chrono): no member is translated.
    if (recv.info && recv.info.kind === 'unknown' && recv.info.row) return this.unavailable(recv.info.row, node, 'member ' + name + ' of ' + (recv.info.name || 'an unsupported type'));
    if ((name === 'c_str' || name === 'data') && (tag === 'unknown' || tag === 'unknownObj')) {
      this.warn(node, name + '() on a value of unknown type treated as a string (identity)');
      return {...recv, tag: 'string'};
    }
    if (tag === 'hostRef' || tag === 'scriptable') return this.unavailable(this.index.row('natives.engineMember'), node, 'member ' + name);
    if (tag === 'engineValue') return this.unavailable(this.index.row('engineValue.members'), node, 'member ' + name);
    if (tag === 'property' || tag === 'rttiType' || tag === 'classRef') return this.unavailable(this.index.row('rtti.engine.property'), node, 'member ' + name + ' of a CProperty / CClass / IType pointer');
    if (tag === 'frame') return this.unavailable(this.index.row('frame.other'), node);
    if (tag === 'gameApp') return this.untranslated(node, 'CGameApplication member', 'game state callbacks receive no application object on CyberMP');
    if (tag === 'legacyInterface') return this.untranslated(node, 'RED4ext 0.x IRED4ext interface member ' + name, 'the v1 sdk table (sdk.hooking / sdk.gameStates / sdk.scripts)', 'entry.legacy');
    if (tag === 'unknownObj') {
      this.warn(node, 'member ' + name + ' of a RED4ext-MP object passed through unchanged');
      return this.ex(this.wrap(recv, P.call) + propAccess(name), P.call, 'unknown', {pending: true});
    }
    if (tag === 'hmodule') return this.untranslated(node, 'module handle (HMODULE)', 'no DLL on CyberMP; declare files in assets.json');
    if (tag === 'rawptr') return this.unavailable(this.index.row('lang.pointer'), node);
    return this.untranslated(node, 'member ' + name + ' of ' + (tag === 'unknown' ? 'an expression of unknown type' : 'a value of kind ' + tag), null, 'lang.unknown');
  }
  externalCall(key, callee, node, opts) {
    let row = this.index.lookup('call', key);
    if (!row && !key.includes('::') && (this.usings.get(this.current.file) || new Set()).has('std')) row = this.index.lookup('call', 'std::' + key);
    if (row) return this.applyRow(row, node, {recv: null, args: node.args, name: key.split('::').pop(), key, call: node, callee, opts, isCall: true});
    // Functional cast / construction of a mapped type: CString("x"), std::string(x), uint32_t(x)
    const asType = {name: callee.name, parts: callee.parts.map((p, i) => i === callee.parts.length - 1 && callee.targs ? {id: p, args: callee.targs} : {id: p}), quals: {}, ptr: 0, ref: null};
    const info = this.typeInfo(asType, this.current);
    if (info.kind !== 'unknown') return this.constructValue(info, node.args, node);
    const pre = this.index.prefix(key);
    if (pre) return this.unavailable(pre, node);
    return this.untranslated(node, 'unknown external function ' + key + ' (not defined in the plugin sources or the mapping table)', null, 'lang.unknown');
  }
  // Applies a mapping row (template or handler).
  applyRow(row, node, ctx) {
    if (row.status === 'unavailable' && (!row.emit || row.emit.fn === 'unavailable')) return this.unavailable(row, node);
    if (typeof row.emit === 'string') {
      this.use(row, node);
      let args = ctx.args.map(a => this.expr(a));
      const bad = this.pickBad(args);
      if (bad) return bad;
      if (row.fmtArgs) {
        const fe = this.fmtFormatCheck(ctx.args[0], node);
        if (fe) return fe;
        args = args.map((a, i) => i === 0 ? a : this.fmtArg(a));
      }
      let out = row.emit;
      const recv = ctx.recv ? this.wrap(ctx.recv, P.call) : '';
      out = out.replace(/\$recv/g, recv).replace(/\$name/g, ctx.name || '').replace(/\$base/g, (ctx.name || '').replace(/^std::/, ''))
        .replace(/\$args/g, args.map(a => this.wrap(a, P.assign)).join(', '))
        .replace(/\$rest1/g, args.slice(1).map(a => this.wrap(a, P.assign)).join(', '))
        .replace(/\$(\d)/g, (_, i) => args[+i] ? this.wrap(args[+i], P.assign) : 'undefined')
        .replace(/\$S/g, '__sdk').replace(/\$H/g, '__handle');
      if (out.includes('__cpp2js.')) for (const m of out.matchAll(/__cpp2js\.(\w+)/g)) this.helpers.add(m[1]);
      return this.ex(out, row.prec || (/^[\w$.]+(\(.*\))?$/s.test(out) || /^\[.*\]$/s.test(out) ? P.call : P.assign), row.tag || 'unknown');
    }
    if (row.emit && row.emit.fn) return this.handler(row, node, ctx);
    return this.unavailable(row, node);
  }
  handler(row, node, ctx) {
    const fn = HANDLERS[row.emit.fn];
    if (!fn) throw Error('cpp2js: missing handler ' + row.emit.fn);
    return fn.call(this, row, node, ctx);
  }
  // ---- member access (non-call) ----
  memberExpr(node, opts) {
    const f = this.current;
    // aFrame->code
    const recv = this.expr(node.object);
    if (recv.untranslated) return recv;
    if (recv.tag === 'poison') return this.poisonUse(node, recv, 'member ' + node.name + ' of');
    if (recv.tag === 'mapIter') {
      if (node.name === 'second') return this.ex(recv.mapCode + '.get(' + recv.c + ')', P.call, recv.valTag || 'unknown', {iterSecond: recv});
      if (node.name === 'first') return this.ex(recv.c, P.primary, 'unknown');
    }
    if (recv.tag === 'struct' && recv.cls) {
      const fl = this.fieldOf(recv.cls, node.name);
      if (fl) {
        if (fl.field.union) return this.unionAccess(node, fl); { const bf = this.bitFieldCheck(node, fl); if (bf) return bf; }
        const info = this.fieldInfo(fl);
        if (fl.field.static) return this.ex(fl.cls.js + '.' + this.localName(node.name), P.call, this.tagOf(info), this.infoExtra(info));
        return this.ex(this.wrap(recv, P.call) + '.' + this.localName(node.name), P.call, this.tagOf(info), this.infoExtra(info));
      }
      const m = this.methodOf(recv.cls, node.name);
      if (m) return this.ex(this.wrap(recv, P.call) + '.' + this.localName(node.name) + '.bind(' + recv.c + ')', P.call, 'function');
      if (recv.cls.scriptable) return this.untranslated(node, 'field of a native IScriptable class ' + recv.cls.q, 'cls.GetProperty(name).GetValue(instance) on sdk.rttiSystem instances');
      return this.untranslated(node, 'unknown member ' + recv.cls.q + '::' + node.name);
    }
    if (recv.tag === 'pluginInfo') return this.ex(this.wrap(recv, P.call) + propAccess(node.name), P.call, 'unknown');
    if (recv.tag === 'exception' && node.name === 'what') return this.ex(this.wrap(recv, P.call) + '.message', P.call, 'string');
    const tag = this.memberTag(recv);
    const row = this.index.lookup('member', tag + '.' + node.name);
    if (row) return this.applyRow(row, node, {recv, args: [], name: node.name, opts, isCall: false});
    return this.unknownMember(recv, tag, node.name, node);
  }
  indexExpr(node, opts) {
    const obj = this.expr(node.object);
    if (obj.untranslated) return obj;
    const tag = this.memberTag(obj);
    if (tag === 'map') {
      const key = this.expr(node.index);
      const def = obj.info && obj.info.val ? obj.info.val.def || 'undefined' : 'undefined';
      if (opts.lvalue) return this.ex(this.wrap(obj, P.call) + '.get(' + key.c + ')', P.call, obj.info && obj.info.val ? this.tagOf(obj.info.val) : 'unknown', {mapSet: {map: this.wrap(obj, P.call), key: key.c, def}, info: obj.info && obj.info.val ? obj.info.val : null});
      return this.ex(this.helper('mapIndex') + '(' + obj.c + ', ' + this.wrap(key, P.assign) + ', () => ' + this.wrap(this.ex(def, P.primary), P.assign) + ')', P.call, obj.info && obj.info.val ? this.tagOf(obj.info.val) : 'unknown', obj.info && obj.info.val ? this.infoExtra(obj.info.val) : {});
    }
    const idx = this.expr(node.index);
    if (idx.untranslated) return idx;
    if (tag === 'string') {
      // One char model: a char value is a number (UTF-16 code unit); in a string context it stays a 1-char string.
      if (opts.lvalue) return this.untranslated(node, 'write to a character of a string (JS strings are immutable)', 's = s.slice(0, i) + c + s.slice(i + 1)');
      if (opts.asString) return this.ex(this.wrap(obj, P.call) + '[' + idx.c + ']', P.call, 'string');
      return this.charCode(obj, idx.c);
    }
    if (tag === 'array') {
      const elem = obj.info && obj.info.elem;
      return this.ex(this.wrap(obj, P.call) + '[' + idx.c + ']', P.call, elem ? this.tagOf(elem) : 'unknown', elem ? this.infoExtra(elem) : {});
    }
    if (tag === 'rawptr' || tag === 'int' || tag === 'number') return this.unavailable(this.index.row('lang.pointer'), node);
    if (tag === 'struct' && obj.cls && obj.cls.operators.some(o => /operator\[\]/.test(o.name))) return this.untranslated(node, 'overloaded operator[] on ' + obj.cls.q, 'add a get(i) method');
    if (tag === 'unknown') { this.warn(node, 'indexing a value of unknown type'); }
    return this.ex(this.wrap(obj, P.call) + '[' + idx.c + ']', P.call, 'unknown');
  }
  // ---- unary ----
  unaryExpr(node, opts) {
    const op = node.op;
    if ((op === '++' || op === '--') && node.arg.type === 'Member' && node.arg.name === 'code') {
      const o = this.expr(node.arg.object);
      if (o.tag === 'frame') { this.use(this.index.row('frame.code'), node); return this.ex('void 0', P.unary, 'void', {drop: true}); }
    }
    if (op === '&') {
      const a = node.arg;
      const e = this.expr(a, {raw: true});
      if (e.untranslated) return e;
      if (e.box || e.tag === 'box') return this.ex(e.c, e.p, 'box', {box: e.box});
      if (['function', 'struct', 'localClass', 'gameState', 'classRef', 'engineClass', 'funcBuilder', 'array', 'map', 'set', 'hostRef', 'flags', 'gameInstance', 'classType', 'sdk', 'logger', 'rtti', 'tweakdb'].includes(e.tag) || e.func) return e.tag === 'struct' && e.info && e.info.kind === 'struct' ? {...e, info: {...e.info, ptr: (e.info.ptr || 0) + 1}} : e;
      if (e.tag === 'poison') return e;
      if (a.type === 'Name' && e.sym && e.sym.info && e.sym.info.kind === 'function') return e;
      return this.unavailable(this.index.row('lang.pointer'), node, 'address of a value (' + e.tag + ')');
    }
    if (op === '*') {
      const e = this.expr(node.arg, {raw: true});
      if (e.untranslated) return e;
      if (e.box || e.tag === 'box') return this.ex(e.c + '.value', P.call, (e.box && e.box.tag) || 'unknown', {boxDeref: e});
      if (e.tag === 'optional') return this.ex(this.helper('value') + '(' + e.c + ')', P.call, e.info && e.info.inner ? this.tagOf(e.info.inner) : 'unknown');
      if (e.tag === 'tdbFlat') return e;
      if (e.tag === 'mapIter') return this.ex('[' + e.c + ', ' + e.mapCode + '.get(' + e.c + ')]', P.primary, 'pair');
      if (['rawptr', 'int', 'number', 'float', 'unknown'].includes(e.tag) && !(e.info && e.info.kind === 'struct')) return this.unavailable(this.index.row('lang.pointer'), node, 'dereference of a raw pointer');
      if (e.tag === 'string' && e.info && e.info.cstr) {
        if (opts.asString) return this.ex(this.wrap(e, P.call) + '.charAt(0)', P.call, 'string');
        return this.charCode(e, '0');
      }
      if (e.tag === 'poison') return this.poisonUse(node, e, 'dereference of');
      return e; // pointer to object -> the object
    }
    if (op === '&&') return this.untranslated(node, 'label address (&&label)');
    if ((op === '++' || op === '--') && stripParens(node.arg).type === 'Cond') return this.untranslated(node, 'conditional expression as the operand of ' + op, 'if (c) ' + op + 'a; else ' + op + 'b;');
    const arg = op === '!' ? this.toBool(node.arg) : this.expr(node.arg, op === '++' || op === '--' ? {lvalue: true} : {});
    if (arg.untranslated) return arg;
    if ((op === '++' || op === '--') && !arg.mapSet && !arg.iterSecond && isCallLike(arg.c)) return this.untranslated(node, op + ' on the result of a call (not a JS lvalue)', 'update the variable or container element itself');
    if (arg.tag === 'poison' && op !== '!') return this.poisonUse(node, arg, 'operator ' + op + ' on');
    if (op !== '!' && arg.info && arg.info.kind === 'unknown') return this.unknownOperand(node, op, arg);
    if (op === '++' || op === '--') {
      if (arg.mapSet) {
        const cur = this.helper('mapIndex') + '(' + arg.mapSet.map + ', ' + arg.mapSet.key + ', () => ' + arg.mapSet.def + ')';
        return this.ex(arg.mapSet.map + '.set(' + arg.mapSet.key + ', ' + cur + ' ' + (op === '++' ? '+' : '-') + ' 1)', P.call, 'int');
      }
      if (arg.info && arg.info.cstr) return this.unavailable(this.index.row('lang.pointer'), node, 'pointer arithmetic on a char pointer (use an index into the string)');
      const ai = arg.info && arg.info.kind === 'number' && !arg.info.float && !arg.info.atomic && !arg.info.ptr && arg.info.bits && arg.info.bits <= 32 && (arg.info.unsigned || arg.info.bits < 32) ? arg.info : null;
      if (ai && this.isSimpleLvalue(node.arg)) {
        // Narrow or unsigned integers wrap around: x = (x + 1) & 0xFF; the postfix value is recomputed from the new one.
        const step = this.fitInt(this.ex(this.wrap(arg, P.add) + (op === '++' ? ' + 1' : ' - 1'), P.add, 'int', {arith: true}), ai, true);
        const assign = arg.c + ' = ' + step.c;
        if (opts.stmt) return this.ex(assign, P.assign, 'int', {info: ai});
        if (node.prefix) return this.ex('(' + assign + ')', P.primary, 'int', {info: ai});
        const back = this.fitInt(this.ex('(' + assign + ') ' + (op === '++' ? '-' : '+') + ' 1', P.add, 'int', {arith: true}), ai, true);
        return this.ex(back.c, back.p, 'int', {info: ai});
      }
      const u = arg.info && arg.info.kind === 'number' && !arg.info.float && !arg.info.atomic && !arg.info.ptr && arg.info.bits === 64 && arg.info.unsigned && !arg.big ? arg.info : null;
      if (u && (op === '--' || !u.sizeLike) && this.isSimpleLvalue(node.arg)) {
        // Unsigned 64-bit: 0-- wraps to 2^64 - 1 in C++; the JS value is checked at run time.
        if (op === '--') this.warn(node, 'unsigned 64-bit -- can wrap around in C++ (modulo 2^64); the JS result is checked at run time and throws outside [0, 2^53)', 'lang.int64');
        const where = JSON.stringify(this.where(node));
        const assign = arg.c + ' = ' + this.helper('u64') + '(' + this.wrap(arg, P.add) + (op === '++' ? ' + 1' : ' - 1') + ', ' + where + ')';
        if (opts.stmt) return this.ex(assign, P.assign, 'int', {info: u});
        if (node.prefix) return this.ex('(' + assign + ')', P.primary, 'int', {info: u});
        return this.ex('(' + assign + ') ' + (op === '++' ? '-' : '+') + ' 1', P.add, 'int', {info: u});
      }
      if (ai) this.warn(node, op + ' on a narrow or unsigned integer through a complex lvalue does not wrap around', 'lang.int');
      if (node.prefix) return this.ex(op + this.wrap(arg, P.unary), P.unary, arg.tag, arg.info ? {info: arg.info} : {});
      return this.ex(this.wrap(arg, P.postfix) + op, P.postfix, arg.tag, arg.info ? {info: arg.info} : {});
    }
    if (op === '~' && arg.info && arg.info.bits === 64 && isIntTag(arg))
      return this.ex(this.helper('bit64') + '("~", ' + this.wrap(arg, P.assign) + ', 0, ' + String(!arg.info.unsigned) + ', ' + JSON.stringify(this.where(node)) + ')', P.call, 'int', {info: {...arg.info, literal: false}, arith: true});
    // uint8_t / uint16_t promote to int: ~a is a negative int; only unsigned int (32-bit) stays unsigned.
    if (op === '~' && arg.info && arg.info.unsigned && (arg.info.bits || 32) >= 32) return this.ex('(~' + this.wrap(arg, P.unary) + ' >>> 0)', P.primary, 'int', {info: {...arg.info, literal: false}});
    if (op === '~' && arg.info && arg.info.kind === 'number' && !arg.info.float && (arg.info.bits || 32) < 32) return this.ex('~' + this.wrap(arg, P.unary), P.unary, 'int', {info: {kind: 'number', tag: 'int', bits: 32, unsigned: false}, arith: true});
    if (op === '-' && arg.info && arg.info.kind === 'number' && !arg.info.float && arg.info.unsigned && !arg.info.literal && !arg.big && (arg.info.bits || 32) >= 32) {
      // -x of an unsigned value wraps around: modulo 2^32, or checked at run time for 64-bit values.
      if (arg.info.bits === 64) {
        this.warn(node, 'unary - on an unsigned 64-bit value wraps around in C++; the JS result is checked at run time and throws outside [0, 2^53)', 'lang.int64');
        return this.ex(this.helper('u64') + '(-' + this.wrap(arg, P.unary) + ', ' + JSON.stringify(this.where(node)) + ')', P.call, 'int', {info: arg.info});
      }
      return this.ex('(-' + this.wrap(arg, P.unary) + ' >>> 0)', P.primary, 'int', {info: arg.info});
    }
    const c = op + (op === '-' && /^-/.test(arg.c) || op === '+' && /^\+/.test(arg.c) ? ' ' : '') + this.wrap(arg, P.unary);
    return this.ex(c, P.unary, op === '!' ? 'bool' : arg.tag, op === '-' || op === '~' ? {info: arg.info, arith: !(arg.info && arg.info.literal), ...(arg.big ? {big: true} : {})} : {});
  }
  // ---- binary ----
  binaryExpr(node, opts) {
    const op = node.op;
    if (op === '<<') {
      const chain = this.streamChain(node);
      if (chain) return chain;
    }
    // Iterator comparisons: m.find(k) != m.end(), std::find(...) != v.end(), it != m.end()
    if (op === '==' || op === '!=') {
      const it = this.iteratorCompare(node);
      if (it) return it;
    }
    if (op === '.*' || op === '->*') return this.untranslated(node, 'pointer-to-member operator');
    // sizeof(arr) / sizeof(arr[0]) and sizeof(arr) / sizeof(*arr) -> arr.length
    if (op === '/' && node.left.type === 'Sizeof' && node.right.type === 'Sizeof') {
      const whole = this.sizeofOperand(node.left), one = this.sizeofOperand(node.right);
      const base = one && one.type === 'Index' ? stripParens(one.object) : one && one.type === 'Unary' && one.op === '*' ? stripParens(one.arg) : null;
      const same = base && whole && (whole.type === 'Name' && base.type === 'Name' ? whole.name === base.name : this.code(whole) && this.code(whole) === this.code(base));
      if (same) {
        const arr = this.expr(whole);
        if (arr.tag === 'array') return this.ex(this.wrap(arr, P.call) + '.length', P.call, 'int');
      }
    }
    let l, r;
    if (op === '&&' || op === '||') { l = this.toBool(node.left); r = this.toBool(node.right); }
    else {
      l = this.expr(node.left);
      if (l.untranslated) return l;
      // Stream insertion/extraction on an untranslated object (std::ofstream, stringstream): throws here.
      if ((op === '<<' || op === '>>') && l.tag === 'poison') return this.poisonUse(node, l, 'stream operator ' + op + ' on');
      r = this.expr(node.right, l.tag === 'string' ? {asString: true} : {});
      if (node.left.type === 'Chr' && r.tag === 'string') l = this.expr(node.left, {asString: true});
    }
    { const bad = this.pickBad([l, r]); if (bad) return bad; }
    for (const x of [l, r]) if (x.tag === 'poison') return this.poisonUse(node, x, 'operator ' + op + ' on');
    // std::string + c / c + std::string with an integer c: operator+(string, char) appends one character.
    if (op === '+') {
      const stdStr = e => e.tag === 'string' && e.info && e.info.kind === 'string' && !e.info.cstr && !e.info.ptr;
      if (stdStr(l) && isIntTag(r) && r.tag !== 'string' && !r.big) { r = this.charFrom(r, node.right, node); if (r.untranslated) return r; }
      else if (stdStr(r) && isIntTag(l) && l.tag !== 'string' && !l.big) { l = this.charFrom(l, node.left, node); if (l.untranslated) return l; }
    }
    // Declared with an unsupported/unknown type: only identity comparisons and logic are kept.
    if (!['==', '!=', '&&', '||'].includes(op)) for (const x of [l, r]) if (x.info && x.info.kind === 'unknown') return this.unknownOperand(node, op, x);
    if (op === '==' || op === '!=') {
      // CName == "text" / std::string: C++ converts the string to a CName (hash), as the initialisers do.
      if (l.tag === 'cname' && r.tag === 'string') r = this.cnameOf(r, node);
      else if (r.tag === 'cname' && l.tag === 'string') l = this.cnameOf(l, node);
      if (l.tag === 'null') this.classNullCheck(node, r); else if (r.tag === 'null') this.classNullCheck(node, l);
    }
    const lsv = isStructValue(l), rsv = isStructValue(r);
    if (lsv || rsv) {
      const cls = lsv ? l.cls : r.cls;
      const findOp = o => (cls.operators || []).find(d => d.name.replace(/^.*operator\s*/, '') === o && !d.deleted);
      const own = findOp(op);
      const eq = (op === '==' || op === '!=') ? findOp('==') : null;
      if ((op === '==' && own && own.defaulted) || (op === '!=' && !own && eq && eq.defaulted) || (op === '!=' && own && own.defaulted)) {
        this.site(node, 'adapted', {row: 'lang.defaultedEq', reason: 'defaulted operator== compares every field (memberwise)', code: this.code(node)});
        const call = this.helper('memberwiseEq') + '(' + this.wrap(l, P.assign) + ', ' + this.wrap(r, P.assign) + ')';
        return op === '==' ? this.ex(call, P.call, 'bool') : this.ex('!' + call, P.unary, 'bool');
      }
      if (own || (op === '!=' && eq)) return this.untranslated(node, 'overloaded operator' + op + ' on ' + cls.q, 'replace with a method');
      if (!['&&', '||', ','].includes(op) && !(l.tag === 'null' || r.tag === 'null')) return this.untranslated(node, 'operator' + op + ' on a value of class ' + cls.q + ' without a translatable operator', 'replace with a method');
    }
    if (['rawptr'].includes(l.tag) && ['+', '-'].includes(op)) return this.unavailable(this.index.row('lang.pointer'), node, 'pointer arithmetic');
    if ((op === '+' || op === '-') && l.info && l.info.cstr && isNumTag(r)) return this.unavailable(this.index.row('lang.pointer'), node, 'pointer arithmetic on a char pointer (use substr / an index)');
    if ((op === '==' || op === '!=') && (l.tag === 'fileVer' || l.tag === 'semver') && l.tag === r.tag) {
      const fn = l.tag === 'fileVer' ? 'CompareFileVer' : 'CompareSemVer';
      this.site(node, 'adapted', {row: 'macro.runtime', reason: 'version values compared with sdk.versions.' + fn, code: this.code(node)});
      return this.ex('__sdk.versions.' + fn + '(' + l.c + ', ' + r.c + ') ' + (op === '==' ? '===' : '!==') + ' 0', P.eq, 'bool');
    }
    let jsop = op === '==' ? '===' : op === '!=' ? '!==' : op;
    if ((op === '==' || op === '!=') && (l.tag === 'null' || r.tag === 'null')) jsop = op === '==' ? '==' : '!=';
    if ((op === '==' || op === '!=') && ((l.info && l.info.cstr && (r.info && r.info.cstr || r.literal !== undefined)) || (r.info && r.info.cstr && l.literal !== undefined)))
      this.warn(node, 'C++ compares two const char* by address; translated as a string value comparison', 'lang.cstrCompare');
    if ((op === '==' || op === '!=') && ((l.tag === 'bool') !== (r.tag === 'bool')) && l.tag !== 'unknown' && r.tag !== 'unknown') {
      // C++ compares bool and int numerically.
      const nl = l.tag === 'bool' ? this.ex('Number(' + l.c + ')', P.call, 'int') : l, nr = r.tag === 'bool' ? this.ex('Number(' + r.c + ')', P.call, 'int') : r;
      l = nl; r = nr;
    }
    const prec = BIN_PREC[op];
    const li = l.info && l.info.kind === 'number' && !l.info.float ? l.info : null, ri = r.info && r.info.kind === 'number' && !r.info.float ? r.info : null;
    // Bitwise | & ^ with a 64-bit operand (JS operators are 32-bit): exact through BigInt, a result beyond 2^53 throws.
    if (['&', '|', '^'].includes(op) && ((li && li.bits === 64) || (ri && ri.bits === 64)) && !(l.big && r.big) && isIntTag(l) && isIntTag(r)) {
      const ri64 = arithResult(li, ri);
      return this.ex(this.helper('bit64') + '(' + [JSON.stringify(op), this.wrap(l, P.assign), this.wrap(r, P.assign), String(!ri64.unsigned), JSON.stringify(this.where(node))].join(', ') + ')', P.call, 'int', {info: {...ri64, literal: false}, arith: true});
    }
    // 64-bit integers: BigInt literals beyond 2^53 cannot meet Number operands; Number arithmetic loses precision.
    if (['+', '-', '*', '/', '%', '&', '|', '^', '<<', '>>'].includes(op) && !!l.big !== !!r.big && !(isNumTag(l) && l.tag === 'float') && !(isNumTag(r) && r.tag === 'float'))
      return this.untranslated(node, '64-bit value beyond Number precision (BigInt) mixed with Number arithmetic', 'keep the value below 2^53, or port the 64-bit arithmetic with BigInt (BigInt.asUintN(64, ...)) by hand', 'lang.int64');
    if (l.big !== r.big && (op === '==' || op === '!=')) jsop = op === '==' ? '==' : '!=';
    const resInfo = (op === '<<' || op === '>>') ? arithResult(li, null) : arithResult(li, ri);
    // Two BigInt operands (64-bit values beyond 2^53): + - * wrap modulo 2^64 exactly (u64 / i64 handle BigInt).
    if (['+', '-', '*'].includes(op) && l.big && r.big && isIntTag(l) && isIntTag(r)) {
      const c = this.wrap(l, BIN_PREC[op]) + ' ' + op + ' ' + this.wrap(r, BIN_PREC[op] + 1);
      const unsigned = !resInfo || resInfo.unsigned;
      return this.ex(this.helper(unsigned ? 'u64' : 'i64') + '(' + c + ', ' + JSON.stringify(this.where(node)) + ')', P.call, 'int', {info: {kind: 'number', tag: 'int', bits: 64, unsigned, literal: false}, arith: true, big: true});
    }
    // Signed 64-bit + - *: exact while the result stays within +-2^53, checked at run time beyond (C++ wraps / UB).
    if (['+', '-', '*'].includes(op) && resInfo && resInfo.bits === 64 && !resInfo.unsigned && !l.big && !r.big && isIntTag(l) && isIntTag(r) && !(li && li.literal && ri && ri.literal)) {
      const c = this.wrap(l, BIN_PREC[op]) + ' ' + op + ' ' + this.wrap(r, BIN_PREC[op] + 1);
      return this.ex(this.helper('i64') + '(' + c + ', ' + JSON.stringify(this.where(node)) + ')', P.call, 'int', {info: {...resInfo, literal: false}, arith: true});
    }
    // Usual arithmetic conversions in comparisons: a signed operand meets an unsigned one of rank >= int and is
    // converted to unsigned (-1 < 1u is false in C++).
    // The same conversion applies to / and %: -4 / 2u is 2147483646 and -1 % 10u is 5 in C++.
    if (['<', '>', '<=', '>=', '==', '!=', '/', '%'].includes(op) && li && ri && !l.big && !r.big && resInfo && resInfo.unsigned) {
      const conv = (e, i, n) => {
        if (i.unsigned) return e; // unsigned operands (narrow ones promote to non-negative ints)
        const cv = this.constValue(n, this.current);
        if (typeof cv === 'number' && cv >= 0) return e;
        // A for-loop counter that starts at a non-negative constant and only counts up is never negative.
        const nn = stripParens(n);
        if (nn && nn.type === 'Name' && nn.parts.length === 1) { const loc = this.lookupLocal(nn.parts[0], this.current); if (loc && loc.nonNeg) return e; }
        if (resInfo.bits === 32) {
          if (typeof cv === 'number') return this.ex(String(wrapInt(cv, 32, true)), P.primary, 'int', {info: {...i, unsigned: true, literal: true}});
          return this.ex(this.wrap(e, P.shift) + ' >>> 0', P.shift, 'int', {info: {...i, unsigned: true}});
        }
        if (typeof cv === 'number') return e; // npos-like constants keep the -1 model of the 64-bit sizes
        return this.ex(this.helper('toU64') + '(' + e.c + ')', P.call, 'int', {info: {...i, unsigned: true, bits: 64}});
      };
      l = conv(l, li, node.left);
      r = conv(r, ri, node.right);
    }
    // std::string::npos is -1 in JS (find() / rfind() return it): an unsigned 64-bit variable or find() result in a
    // relational comparison is compared as the unsigned value (npos < s.size() is false, npos > 3 is true).
    if (['<', '>', '<=', '>='].includes(op) && !l.big && !r.big) {
      const np = (e, n) => {
        const i = e.info;
        if (!i || i.kind !== 'number' || i.float || i.bits !== 64 || !i.unsigned || i.literal || String(e.c).startsWith('__cpp2js.toU64(')) return e;
        const nn = stripParens(n);
        if (!i.mayNpos && !isNameChain(nn)) return e;
        const cv = this.constValue(n, this.current);
        if (typeof cv === 'number' && cv >= 0) return e;
        if (nn && nn.type === 'Name' && nn.parts.length === 1) { const loc = this.lookupLocal(nn.parts[0], this.current); if (loc && loc.nonNeg) return e; }
        return this.ex(this.helper('toU64') + '(' + e.c + ')', P.call, 'int', {info: {...i, mayNpos: false}});
      };
      l = np(l, node.left);
      r = np(r, node.right);
    }
    // Unsigned 64-bit - and * can leave [0, 2^53) (C++ wraps modulo 2^64): the result is checked at run time. Sums and
    // products of sizes stay far below 2^53; their differences wrap below 0 and are checked.
    if ((op === '-' || ((op === '*' || op === '+') && !resInfo?.sizeLike)) && resInfo && resInfo.unsigned && resInfo.bits === 64 && !l.big && !r.big && isIntTag(l) && isIntTag(r)) {
      const cv = this.constValue(node, this.current);
      if (!(typeof cv === 'number' && cv >= 0 && cv <= Number.MAX_SAFE_INTEGER)) {
        const w = resInfo.sizeLike ? this.site(node, 'warning', {row: 'lang.int64', reason: 'unsigned 64-bit ' + op + ' can wrap around in C++ (modulo 2^64); the JS result is checked at run time and throws outside [0, 2^53)', code: this.code(node)}) : null;
        const c = this.wrap(l, BIN_PREC[op]) + ' ' + op + ' ' + this.wrap(r, BIN_PREC[op] + 1);
        // u64raw: the unchecked difference, for a store into a <= 32-bit integer (wrap modulo 2^64, then truncation
        // to 32 bits, equals the 32-bit wrap of the exact difference: int n = v.size() - 1 is -1 for an empty v).
        return this.ex(this.helper('u64') + '(' + c + ', ' + JSON.stringify(this.where(node)) + ')', P.call, 'int', {info: {...resInfo, literal: false}, arith: true, u64raw: {c, p: BIN_PREC[op], warning: w, op}});
      }
    }
    if ((op === '<<' || op === '>>') && li && li.bits === 64 && !l.big) {
      return this.ex(this.helper(op === '<<' ? 'shl64' : 'shr64') + '(' + [this.wrap(l, P.assign), this.wrap(r, P.assign), String(!li.unsigned), JSON.stringify(this.where(node))].join(', ') + ')', P.call, 'int', {info: {...li, literal: false}, arith: true});
    }
    if (op === '*' && li && ri && li.bits <= 32 && ri.bits <= 32 && !(li.literal && ri.literal) && !l.big && !r.big) {
      // 32-bit products: a double product above 2^53 loses its low bits, so the wrapped product comes from Math.imul.
      // Plain * stays only for a signed product with a small literal (|k| < 2^21: exact, and signed overflow is UB).
      const lit = li.literal ? node.left : ri.literal ? node.right : null;
      const k = lit ? this.constValue(lit, this.current) : undefined;
      const small = typeof k === 'number' && Math.abs(k) < 2 ** 21;
      if (!(small && !resInfo.unsigned)) {
        const c = 'Math.imul(' + this.wrap(l, P.assign) + ', ' + this.wrap(r, P.assign) + ')';
        return resInfo.unsigned ? this.ex(c + ' >>> 0', P.shift, 'int', {info: resInfo, arith: true, wrapped: true}) : this.ex(c, P.call, 'int', {info: resInfo, arith: true, wrapped: true});
      }
    }
    if (op === '/' && isIntTag(l) && isIntTag(r) && !l.big && !r.big) return this.ex('Math.trunc(' + this.wrap(l, P.mul) + ' / ' + this.wrap(r, P.mul + 1) + ')', P.call, 'int', resInfo ? {info: resInfo} : {});
    if (op === '>>' && li && li.unsigned && (li.bits || 32) === 32) jsop = '>>>';
    let tag = 'unknown';
    if (['==', '!=', '<', '>', '<=', '>=', '&&', '||'].includes(op)) tag = 'bool';
    else if (op === '+' && (l.tag === 'string' || r.tag === 'string')) tag = 'string';
    else if (isNumTag(l) && isNumTag(r)) tag = l.tag === 'float' || r.tag === 'float' ? 'float' : 'int';
    else if (isNumTag(l)) tag = l.tag;
    const c = this.wrap(l, prec) + ' ' + jsop + ' ' + this.wrap(r, prec + 1);
    if (['&', '|', '^'].includes(op) && l.tag === 'bool' && r.tag === 'bool') return this.ex('Boolean(' + c + ')', P.call, 'bool');
    const arith = ['+', '-', '*', '<<', '|', '&', '^'].includes(op) && tag !== 'string' && tag !== 'bool';
    // unsigned 32-bit + / - wrap around (0u - 1 is 4294967295, also inside comparisons).
    if (tag === 'int' && (op === '+' || op === '-') && resInfo && resInfo.unsigned && resInfo.bits === 32 && !l.big && !r.big)
      return this.ex(c + ' >>> 0', P.shift, 'int', {info: resInfo, arith: true, wrapped: true});
    const big = l.big && r.big;
    // float op float / float op int is a float in C++ (no double operand): the result keeps the float type, so its
    // stores and formatting round to single precision.
    if (tag === 'float' && ['+', '-', '*', '/'].includes(op)) {
      const isF32 = e => !!(e.info && e.info.f32), isDbl = e => (e.tag === 'float' && !isF32(e)) || !!(e.info && e.info.float && !e.info.f32);
      if ((isF32(l) || isF32(r)) && !isDbl(l) && !isDbl(r)) return this.ex(c, prec, 'float', {info: F32_INFO, arith: true});
    }
    return this.ex(c, prec, tag, {...(tag === 'int' && resInfo ? {info: resInfo} : tag === 'int' && l.info ? {info: l.info} : {}), arith, ...(big ? {big} : {})});
  }
  streamChain(node) {
    const parts = [];
    let n = node;
    while (n.type === 'Binary' && n.op === '<<') { parts.unshift(n.right); n = n.left; }
    while (n.type === 'Paren') n = n.expr;
    if (n.type !== 'Name') return null;
    const key = this.normName(n.name);
    const usingStd = (this.usings.get(this.current.file) || new Set()).has('std');
    const k = usingStd && !key.includes('::') ? 'std::' + key : key;
    if (!/^std::(cout|wcout|cerr|wcerr|clog)$/.test(k)) return null;
    const level = /cerr|wcerr/.test(k) ? 'Error' : 'Info';
    const out = [];
    for (const p of parts) {
      if (p.type === 'Name') {
        const pk = this.normName(p.name), full = usingStd && !pk.includes('::') ? 'std::' + pk : pk;
        if (full === 'std::endl' || full === 'std::flush') continue;
        if (/^std::(boolalpha|noboolalpha|hex|dec|oct|uppercase|nouppercase)$/.test(full)) { out.push(this.helper('manip') + '.' + full.slice(5)); continue; }
      }
      const e = this.expr(p, {asString: true});
      if (e.untranslated) return e;
      out.push(this.wrap(this.fmtArg(e), P.assign));
    }
    this.use(this.index.row('log.stream'), node);
    return this.ex(this.helper('stream') + '(' + JSON.stringify(level) + ', [' + out.join(', ') + '])', P.call, 'ostream');
  }
  iteratorCompare(node) {
    const isEnd = n => n && n.type === 'Call' && n.callee.type === 'Member' && ['end', 'cend'].includes(n.callee.name) && n.args.length === 0;
    let other, endNode;
    if (isEnd(node.right)) { other = node.left; endNode = node.right; } else if (isEnd(node.left)) { other = node.right; endNode = node.left; } else return null;
    const neg = node.op === '==';
    // container.find(k)
    if (other.type === 'Call' && other.callee.type === 'Member' && other.callee.name === 'find' && other.args.length === 1) {
      const c = this.expr(other.callee.object);
      if (c.untranslated) return c;
      const k = this.expr(other.args[0], {asString: c.tag === 'string'});
      if (c.tag === 'map' || c.tag === 'set') return this.ex((neg ? '!' : '') + this.wrap(c, P.call) + '.has(' + k.c + ')', neg ? P.unary : P.call, 'bool');
      if (c.tag === 'array') return this.ex((neg ? '!' : '') + this.wrap(c, P.call) + '.includes(' + k.c + ')', neg ? P.unary : P.call, 'bool');
      return null;
    }
    // std::find / std::find_if(v.begin(), v.end(), x)
    if (other.type === 'Call' && other.callee.type === 'Name' && /^(std::)?find(_if)?$/.test(other.callee.name) && other.args.length === 3) {
      const range = this.rangeOf(other.args[0], other.args[1]);
      if (!range) return null;
      const x = this.expr(other.args[2]);
      const R = this.rangeArray(range);
      const call = /_if$/.test(other.callee.name) ? R + '.some(' + x.c + ')' : R + '.includes(' + x.c + ')';
      return this.ex((neg ? '!' : '') + call, neg ? P.unary : P.call, 'bool');
    }
    const it = this.expr(other);
    if (it.tag === 'mapIter') return this.ex((neg ? '!' : '') + it.mapCode + '.has(' + it.c + ')', neg ? P.unary : P.call, 'bool');
    return this.untranslated(node, 'iterator comparison', 'use Map.has / Array.includes');
  }
  // Array view of a begin()/end() range: strings iterate their char codes.
  rangeArray(range) { return range.tag === 'string' ? this.helper('codeUnits') + '(' + range.c + ')' : this.wrap(range, P.call); }
  rangeOf(b, e) {
    const isCall = (n, names) => n.type === 'Call' && n.callee.type === 'Member' && names.includes(n.callee.name) && n.args.length === 0;
    if (!isCall(b, ['begin', 'cbegin']) || !isCall(e, ['end', 'cend'])) return null;
    if (this.code(b.callee.object) !== this.code(e.callee.object)) return null;
    const c = this.expr(b.callee.object);
    return c.tag === 'array' || c.tag === 'string' ? c : null;
  }
  // ---- assignment ----
  assignExpr(node, opts) {
    const op = node.op;
    const L = node.left;
    // *tdb->GetFlatValue(id)->GetValue<T>() = v
    if (L.type === 'Unary' && L.op === '*' && L.arg.type === 'Call' && L.arg.callee.type === 'Member' && L.arg.callee.name === 'GetValue') {
      const inner = this.expr(L.arg, {raw: true});
      if (inner.tag === 'tdbFlat' && op === '=') {
        const v = this.expr(node.right);
        this.caps.add('tweakDB');
        return this.ex('__sdk.natives.TweakDB.SetFlat(' + inner.path + ', ' + this.wrap(v, P.assign) + ')', P.call, 'bool');
      }
    }
    if (stripParens(L).type === 'Cond') return this.untranslated(node, 'conditional expression as an assignment target', 'if (c) a = v; else b = v;');
    const left = this.expr(L, {lvalue: true});
    if (left.untranslated) return left;
    if (left.tag === 'poison') return this.poisonUse(node, left, 'assignment ' + op + ' to');
    if (!left.mapSet && !left.iterSecond && isCallLike(left.c)) return this.untranslated(node, 'assignment to the result of a call (not a JS lvalue)', 'assign to the variable or container element itself');
    if (op !== '=' && left.info && left.info.kind === 'unknown') return this.unknownOperand(node, op, left);
    let right;
    if (node.right.type === 'InitList') right = this.initList(node.right, left.info || (left.tag === 'flags' ? {kind: 'flags'} : null), {target: left});
    else right = this.expr(node.right, {asString: left.tag === 'string', expect: left.info});
    if (right.untranslated) return right;
    if (right.tag === 'poison') return this.poisonUse(node, right, 'assignment from');
    // const char* p; p += n is pointer arithmetic, never string concatenation.
    if (left.info && left.info.cstr && (op === '+=' || op === '-=') && isNumTag(right)) return this.unavailable(this.index.row('lang.pointer'), node, 'pointer arithmetic on a char pointer (use an index into the string)');
    // std::string s; s += c / s = c with an integer c (int arithmetic, tolower(), 65): one character, not its digits.
    if (left.tag === 'string' && !(left.info && left.info.cstr) && (op === '+=' || op === '=') && right.tag !== 'string' && (isIntTag(right) || right.tag === 'bool') && !right.big) {
      right = this.charFrom(right, node.right, node);
      if (right.untranslated) return right;
    }
    // Compound assignment on a plugin struct/class value: C++ calls its operator@= (or has none); JS += would
    // concatenate strings or produce NaN.
    if (op !== '=' && (isStructValue(left) || isStructValue(right) || (left.tag === 'struct' && left.cls && !(left.info && (left.info.ptr || left.info.smart))))) {
      const cls = (isStructValue(left) || left.tag === 'struct') ? left.cls : right.cls;
      const own = (cls.operators || []).find(d => d.name.replace(/^.*operator\s*/, '') === op && !d.deleted);
      return this.untranslated(node, (own ? 'overloaded operator' + op : 'operator' + op + ' without a translatable operator') + ' on ' + cls.q, 'replace with a method');
    }
    // bool b; b += 1 stores the result converted back to bool.
    if (left.tag === 'bool' && op !== '=' && !left.mapSet && !left.iterSecond && (isNumTag(right) || right.tag === 'bool')) {
      const bop = op.slice(0, -1);
      if (!BIN_PREC[bop]) return this.untranslated(node, 'compound assignment ' + op + ' to a bool');
      const rr = right.tag === 'bool' ? this.ex('Number(' + right.c + ')', P.call, 'int') : right;
      return this.ex(left.c + ' = !!(' + 'Number(' + left.c + ') ' + bop + ' ' + this.wrap(rr, BIN_PREC[bop] + 1) + ')', P.assign, 'bool', left.info ? {info: left.info} : {});
    }
    if (op !== '=' && !!left.big !== !!right.big && right.tag !== 'float')
      return this.untranslated(node, '64-bit value beyond Number precision (BigInt) mixed with Number arithmetic', 'keep the value below 2^53, or port the 64-bit arithmetic with BigInt by hand', 'lang.int64');
    if (op === '=' && right.big && left.local) left.local.big = true;
    let rc = op === '=' ? this.copyIfNeeded(node.right, right, left.info) : right;
    if (left.mapSet) {
      if (op === '=') return this.ex(left.mapSet.map + '.set(' + left.mapSet.key + ', ' + this.wrap(this.storeInt(rc, left.info, node.right), P.assign) + ')', P.call, right.tag);
      const cur = this.helper('mapIndex') + '(' + left.mapSet.map + ', ' + left.mapSet.key + ', () => ' + left.mapSet.def + ')';
      return this.ex(left.mapSet.map + '.set(' + left.mapSet.key + ', ' + cur + ' ' + op.slice(0, -1) + ' ' + this.wrap(right, P.add + 1) + ')', P.call, right.tag);
    }
    if (left.iterSecond) return this.ex(left.iterSecond.mapCode + '.set(' + left.iterSecond.c + ', ' + this.wrap(rc, P.assign) + ')', P.call, right.tag);
    if (left.tag === 'gameState' && op === '=' && right.tag === 'gameState') return this.ex(left.c + ' = ' + right.c, P.assign, 'gameState');
    if (L.type === 'Member' && L.object && left.tag === 'function' && /^On(Enter|Update|Exit)$/.test(L.name)) {
      const o = this.expr(L.object);
      if (o.tag === 'gameState' && L.name === 'OnUpdate' && right.tag !== 'null') this.markGameStateUpdate(L.object);
    }
    const s64 = left.info && left.info.kind === 'number' && !left.info.float && left.info.bits === 64 && !left.info.unsigned && !left.info.atomic && !left.big && !right.big;
    if (s64 && ['+=', '-=', '*='].includes(op) && isNumTag(right) && right.tag !== 'float') {
      // Signed 64-bit: checked at run time beyond +-2^53 (C++ wraps / UB), exact below.
      const bop = op.slice(0, -1);
      return this.ex(left.c + ' = ' + this.helper('i64') + '(' + this.wrap(left, BIN_PREC[bop]) + ' ' + bop + ' ' + this.wrap(right, BIN_PREC[bop] + 1) + ', ' + JSON.stringify(this.where(node)) + ')', P.assign, 'int', {info: left.info});
    }
    if (left.info && left.info.bits === 64 && ['|=', '&=', '^='].includes(op) && isIntTag(right) && !left.big && !right.big) {
      const bop = op.slice(0, -1);
      return this.ex(left.c + ' = ' + this.helper('bit64') + '(' + [JSON.stringify(bop), this.wrap(left, P.assign), this.wrap(right, P.assign), String(!left.info.unsigned), JSON.stringify(this.where(node))].join(', ') + ')', P.assign, 'int', {info: left.info});
    }
    if (left.info && left.info.kind === 'number' && !left.info.float && left.info.bits === 64 && ['<<=', '>>='].includes(op) && isIntTag(right) && !left.big && !right.big) {
      const fn = op === '<<=' ? 'shl64' : 'shr64';
      return this.ex(left.c + ' = ' + this.helper(fn) + '(' + [this.wrap(left, P.assign), this.wrap(right, P.assign), String(!left.info.unsigned), JSON.stringify(this.where(node))].join(', ') + ')', P.assign, 'int', {info: left.info});
    }
    const u64t = left.info && left.info.kind === 'number' && !left.info.float && left.info.bits === 64 && left.info.unsigned && !left.info.atomic && !left.big && !right.big;
    if (u64t && ['-=', '*='].concat(left.info.sizeLike ? [] : ['+=']).includes(op) && isNumTag(right) && right.tag !== 'float') {
      const bop = op.slice(0, -1);
      if (left.info.sizeLike) this.warn(node, 'unsigned 64-bit ' + op + ' can wrap around in C++ (modulo 2^64); the JS result is checked at run time and throws outside [0, 2^53)', 'lang.int64');
      return this.ex(left.c + ' = ' + this.helper('u64') + '(' + this.wrap(left, BIN_PREC[bop]) + ' ' + bop + ' ' + this.wrap(right, BIN_PREC[bop] + 1) + ', ' + JSON.stringify(this.where(node)) + ')', P.assign, 'int', {info: left.info});
    }
    if (left.info && left.info.kind === 'number' && left.info.f32 && !left.info.atomic && !left.info.ptr) {
      // float: every store is rounded to single precision (f += 1.0f -> f = Math.fround(f + 1)).
      if (op === '=') return this.ex(left.c + ' = ' + this.wrap(this.toF32(rc, node.right), P.assign), P.assign, 'float', {info: left.info});
      if (['+=', '-=', '*=', '/='].includes(op) && isNumTag(right)) {
        const bop = op.slice(0, -1);
        return this.ex(left.c + ' = Math.fround(' + this.wrap(left, BIN_PREC[bop]) + ' ' + bop + ' ' + this.wrap(right, BIN_PREC[bop] + 1) + ')', P.assign, 'float', {info: left.info});
      }
    }
    if (op === '/=' && isIntTag(left) && isIntTag(right)) return this.ex(left.c + ' = ' + this.storeInt(this.ex('Math.trunc(' + this.wrap(left, P.mul) + ' / ' + this.wrap(right, P.mul + 1) + ')', P.call, 'int', {arith: true}), left.info).c, P.assign, 'int');
    const li = left.info && left.info.kind === 'number' && !left.info.float && left.info.bits <= 32 && !left.info.atomic && !left.info.cstr ? left.info : null;
    if (li && op !== '=' && right.tag === 'float' && ['+=', '-=', '*=', '/='].includes(op)) {
      // int x; x += 1.5 -> x = int(x + 1.5)
      const bop = op.slice(0, -1);
      return this.ex(left.c + ' = ' + this.storeInt(this.ex(this.wrap(left, BIN_PREC[bop]) + ' ' + bop + ' ' + this.wrap(right, BIN_PREC[bop] + 1), BIN_PREC[bop], 'float'), li).c, P.assign, 'int');
    }
    if (li && op !== '=' && ['+=', '-=', '*=', '<<=', '|=', '&=', '^=', '>>='].includes(op) && isNumTag(right) && right.tag !== 'float' && (li.unsigned || ['+=', '-=', '*=', '<<='].includes(op) || li.bits < 32)) {
      const bop = op.slice(0, -1);
      const inner = bop === '*' ? 'Math.imul(' + left.c + ', ' + this.wrap(rc, P.assign) + ')' : this.wrap(left, BIN_PREC[bop]) + ' ' + (bop === '>>' && li.unsigned ? '>>>' : bop) + ' ' + this.wrap(rc, BIN_PREC[bop] + 1);
      return this.ex(left.c + ' = ' + this.fitInt(this.ex(inner, bop === '*' ? P.call : BIN_PREC[bop], 'int', {arith: true}), li).c, P.assign, 'int');
    }
    if (li && op === '=') rc = this.storeInt(rc, li, node.right);
    if (left.tag === 'bool' && op === '=' && isNumTag(right)) rc = this.ex('!!(' + right.c + ')', P.unary, 'bool');
    return this.ex(left.c + ' ' + op + ' ' + this.wrap(rc, P.assign), P.assign, left.tag, left.info ? {info: left.info} : {});
  }
  // C++ stores into a fixed-width integer wrap around; JS numbers do not. Arithmetic results stored into 8/16/32-bit
  // variables are truncated to that width (unsigned: >>> 0 / masks, signed: | 0 / sign extension).
  fitInt(e, info, force) {
    if (!e || (!e.arith && !force) || !info || info.kind !== 'number' || info.float || !info.bits || info.bits > 32 || e.tag === 'float') return e;
    // Already wrapped to its own 32-bit type (Math.imul, x >>> 0): no second wrap when that type fits the target.
    if (e.wrapped && e.info && e.info.bits && intFits(e.info, info)) return e;
    switch (info.bits) {
      case 8: return info.unsigned ? this.ex(this.wrap(e, P.band) + ' & 0xFF', P.band, 'int', {info}) : this.ex('(' + this.wrap(e, P.shift) + ' << 24) >> 24', P.shift, 'int', {info});
      case 16: return info.unsigned ? this.ex(this.wrap(e, P.band) + ' & 0xFFFF', P.band, 'int', {info}) : this.ex('(' + this.wrap(e, P.shift) + ' << 16) >> 16', P.shift, 'int', {info});
      default:
        if (info.bits < 32) {
          // Bit-field of width w: unsigned masks to w bits, signed sign-extends from bit w - 1.
          if (info.unsigned) return this.ex(this.wrap(e, P.band) + ' & ' + (2 ** info.bits - 1), P.band, 'int', {info});
          const s = 32 - info.bits;
          return this.ex('(' + this.wrap(e, P.shift) + ' << ' + s + ') >> ' + s, P.shift, 'int', {info});
        }
        return info.unsigned ? this.ex(this.wrap(e, P.shift) + ' >>> 0', P.shift, 'int', {info}) : this.ex(this.wrap(e, P.bor) + ' | 0', P.bor, 'int', {info});
    }
  }
  // Implicit conversion on every store into an 8/16/32-bit integer (initialiser, assignment, member/array store,
  // argument, return): floats truncate, constants are folded to the wrapped value, wider or differently signed
  // integers are wrapped. Values of unknown kind are left alone.
  storeInt(e, info, node) {
    if (e && e.u64raw && (e.u64raw.op === '-' || e.u64raw.op === '+') && info && info.kind === 'number' && !info.float && !info.atomic && !info.ptr && !info.boxable && info.bits && info.bits <= 32) return this.fitInt(this.rawU64(e), info, true);
    if (e && !e.untranslated && info && info.kind === 'number' && info.f32 && !info.ptr && !info.boxable && !info.atomic && !info.ref) return this.toF32(e, node);
    if (!e || e.untranslated || !info || info.kind !== 'number' || info.float || info.atomic || info.ptr || info.boxable || !info.bits || info.bits > 32) return e;
    if (info.chr && e.info && e.info.chr) return e; // char to char keeps the UTF-16 code unit
    if (e.tag === 'bool') return this.ex('Number(' + e.c + ')', P.call, 'int', {info});
    if (e.tag === 'float' || (e.info && e.info.kind === 'number' && e.info.float)) {
      return this.fitInt(this.ex('Math.trunc(' + e.c + ')', P.call, 'int', {arith: true}), info, true);
    }
    if (!isIntTag(e) && e.tag !== 'number') return e;
    const cv = node && !e.big ? this.constValue(node, this.current) : undefined;
    if (typeof cv === 'number' && Number.isInteger(cv)) {
      const w = wrapInt(cv, info.bits, info.unsigned);
      if (w === cv && !e.arith) return e;
      return this.ex(String(w), w < 0 ? P.unary : P.primary, 'int', {info});
    }
    const si = e.info && e.info.kind === 'number' && !e.info.float ? e.info : null;
    if (si && !e.arith && si.bits && intFits(si, info)) return e;
    if (si && si.sizeLike && !e.arith && info.bits === 32) return e; // a size / length is far below 2^31
    if (!si && !e.arith && info.bits === 32) return e; // lengths, sizes, enumerators: already 32-bit safe
    return this.fitInt(e, info, true);
  }
  // The unchecked form of a checked unsigned 64-bit difference / product (its run-time check and warning are withdrawn).
  rawU64(e) {
    const r = e.u64raw;
    if (r.warning) { const i = this.sites.indexOf(r.warning); if (i >= 0) { this.sites.splice(i, 1); if (this.current) this.current.warnings--; } }
    return this.ex(r.c, r.p, 'int', {arith: true});
  }
  // Store into a float (32-bit) variable, field, element, parameter or return value: rounded to single precision.
  toF32(e, node) {
    if (e.info && e.info.f32 && !e.arith && e.tag === 'float') return e; // a float variable or float literal
    if (e.tag === 'bool') return this.ex('Number(' + e.c + ')', P.call, 'float', {info: F32_INFO});
    const cv = node && !e.big ? this.constValue(node, this.current) : undefined;
    if (typeof cv === 'number' && Math.fround(cv) === cv) return e;
    if (e.tag !== 'float' && e.tag !== 'int' && e.tag !== 'number' && !(e.info && e.info.kind === 'number')) return e;
    return this.ex('Math.fround(' + e.c + ')', P.call, 'float', {info: F32_INFO});
  }
  markGameStateUpdate(objNode) {
    if (objNode.type !== 'Name') return;
    const local = this.lookupLocal(objNode.parts[0], this.current);
    if (local) { local.meta = {...(local.meta || {}), hasUpdate: true}; return; }
    const sym = this.lookupSymbol(objNode.parts, this.current);
    if (sym && sym.kind === 'var') sym.meta = {...(sym.meta || {}), hasUpdate: true};
  }
  // ---- casts ----
  castExpr(node, opts) {
    const kind = node.kind;
    if (kind === 'reinterpret' || kind === 'bit') return this.unavailable(this.index.row('lang.reinterpret'), node);
    const info = this.typeInfo(node.targetType, this.current);
    if (kind === 'functional' && ['array', 'map', 'set', 'string'].includes(info.kind) && !info.ptr) return this.constructValue(info, node.args || (node.arg ? [node.arg] : []), node);
    if (kind === 'functional' && node.args && node.args.length > 1) return this.untranslated(node, 'functional cast with several arguments');
    // (char*)&obj, static_cast<const uint8_t*>(&x): reinterpreting an object's bytes, like reinterpret_cast.
    const tt = node.targetType;
    const operand = stripParens(node.arg);
    if (kind !== 'dynamic' && kind !== 'const' && tt && tt.ptr > 0 && operand && operand.type === 'Unary' && operand.op === '&' &&
      (info.cstr || info.kind === 'number' || info.kind === 'rawptr' || info.kind === 'bool')) return this.unavailable(this.index.row('lang.reinterpret'), node, 'cast of an address to a ' + (info.cstr ? 'char' : info.kind === 'rawptr' ? 'void' : info.kind) + ' pointer');
    const arg = node.arg ? this.expr(node.arg) : this.ex(info.def || 'undefined', P.primary, info.tag);
    if (arg.untranslated) return arg;
    if (kind === 'const') return arg;
    // A cast to char* of anything but a string is a byte view of memory (never String(obj)).
    if (kind !== 'dynamic' && info.cstr && arg.tag !== 'string' && arg.tag !== 'null') return this.unavailable(this.index.row('lang.reinterpret'), node, 'cast of a ' + arg.tag + ' value to a char pointer');
    if (kind === 'dynamic') {
      if (info.kind === 'struct') return this.ex(this.wrap(arg, P.rel) + ' instanceof ' + info.cls.js + ' ? ' + this.wrap(arg, P.assign) + ' : null', P.cond, 'struct', {cls: info.cls});
      return this.untranslated(node, 'dynamic_cast to a non-plugin type');
    }
    if (arg.tag === 'null') return this.ex('null', P.primary, info.tag);
    if (info.kind === 'void') return this.ex('void ' + this.wrap(arg, P.unary), P.unary, 'void');
    if (info.kind === 'number' && !info.ptr) {
      if (info.float) return this.ex(info.bits === 0 && /float/.test(node.targetType.name) ? 'Math.fround(' + arg.c + ')' : 'Number(' + arg.c + ')', P.call, 'float');
      if (arg.u64raw && info.bits && info.bits <= 32) return {...this.fitInt(this.rawU64(arg), info, true), info}; // (int)(v.size() - 1)
      // A value that may be a BigInt (beyond 2^53): the low bits are taken exactly.
      if (arg.big && info.bits && info.bits <= 32) return this.ex('Number(BigInt.as' + (info.unsigned ? 'Uint' : 'Int') + 'N(' + info.bits + ', BigInt(' + arg.c + ')))', P.call, 'int', {info});
      const src = arg.tag === 'float' || arg.tag === 'unknown' || arg.tag === 'number' ? 'Math.trunc(' + arg.c + ')' : arg.tag === 'bool' ? 'Number(' + arg.c + ')' : arg.c;
      const srcE = this.ex(src, src === arg.c ? arg.p : P.call, 'int');
      let c;
      switch (info.bits) {
        case 8: c = info.unsigned ? this.wrap(srcE, P.band) + ' & 0xFF' : '(' + this.wrap(srcE, P.shift) + ' << 24) >> 24'; break;
        case 16: c = info.unsigned ? this.wrap(srcE, P.band) + ' & 0xFFFF' : '(' + this.wrap(srcE, P.shift) + ' << 16) >> 16'; break;
        case 32: c = info.unsigned ? this.wrap(srcE, P.shift) + ' >>> 0' : this.wrap(srcE, P.bor) + ' | 0'; break;
        default: if (info.enumSym || arg.tag === 'int') return this.ex(srcE.c, srcE.p, 'int', {info}); c = srcE.c;
          return this.ex(c, srcE.p, 'int', {info});
      }
      return this.ex(c, P.bor, 'int', {info});
    }
    if (info.kind === 'bool') return this.ex('!!' + this.wrap(arg, P.unary), P.unary, 'bool');
    if (info.kind === 'string' && !info.ptr) return arg.tag === 'string' ? arg : this.ex('String(' + arg.c + ')', P.call, 'string');
    if (info.kind === 'struct') {
      if (info.ptr || info.ref) return {...arg, tag: 'struct', cls: info.cls};
      return arg.tag === 'struct' ? this.ex(this.helper('clone') + '(' + arg.c + ')', P.call, 'struct', {cls: info.cls}) : this.newPluginObject(info.cls, node.args || (node.arg ? [node.arg] : []), node);
    }
    if (info.kind === 'function') return arg;
    if (info.kind === 'rawptr' || (info.kind === 'number' && info.ptr)) return this.unavailable(this.index.row('lang.pointer'), node, 'cast to a raw pointer');
    if (info.kind === 'unknown') {
      if (info.row) return this.unavailable(info.row, node, null);
      return this.untranslated(node, 'cast to ' + (info.name || 'an unknown type'), null, 'lang.unknown');
    }
    if (info.kind === 'object' && info.tag === 'hostRef') return {...arg, tag: arg.tag === 'unknown' ? 'hostRef' : arg.tag};
    if (info.kind === 'object') return {...arg, tag: info.tag};
    if (VALUE_KINDS.has(info.kind)) return {...arg, tag: info.tag, info};
    return this.untranslated(node, 'cast to ' + info.kind);
  }
  // ---- lambdas ----
  // Lambdas become arrow functions. By-value captures ([x], [=], [y = expr]) are snapshotted with an IIFE so later
  // writes to the outer variable are not observed, as in C++; by-reference captures use the closure directly.
  lambdaExpr(node) {
    const f = this.current;
    const byRef = new Set(node.captures.filter(c => c.startsWith('&') && c.length > 1).map(c => c.slice(1)));
    const snap = [];
    for (const c of node.captures) {
      if (!c || c === '&' || c === '=' || c === 'this' || c === '*this' || c.startsWith('&')) continue;
      const m = /^([A-Za-z_]\w*)(?:=([\s\S]+))?$/.exec(c);
      if (!m) return this.untranslated(node, 'lambda capture ' + c);
      snap.push({name: m[1], init: m[2] || null});
    }
    if (node.captures.includes('=')) {
      const seen = new Set(snap.map(s => s.name));
      for (const n of freeNames(node.body)) if (!seen.has(n) && !byRef.has(n) && this.lookupLocal(n, f)) { seen.add(n); snap.push({name: n, init: null}); }
    }
    const capScope = new Map(), capParams = [], capArgs = [];
    for (const s of snap) {
      if (s.init) return this.untranslated(node, 'lambda init-capture ' + s.name + ' = ...', 'declare the value before the lambda');
      const local = this.lookupLocal(s.name, f);
      if (!local) continue; // globals are not captured in C++ either
      const cur = this.localRef(local, {type: 'Name', parts: [s.name], loc: node.loc, span: node.span}, {});
      const js = this.localName(s.name);
      capParams.push(js);
      capArgs.push(this.needsClone(local.info) && !local.boxed ? this.helper('clone') + '(' + cur.c + ')' : this.wrap(cur, P.assign));
      capScope.set(s.name, {name: s.name, js, tag: local.boxed ? (local.tag === 'box' ? 'unknown' : local.tag) : local.tag, info: local.info, cls: local.cls, meta: local.meta});
    }
    const scope = new Map();
    if (capScope.size) f.scopes.push(capScope);
    const params = node.params.map((p, i) => this.declareParam(p, i, scope));
    const saved = {ret: f.retInfo, base: f.ownedBase, deduced: f.deducedRet};
    // Locals and parameters of the lambda itself are owned by it (returned without a copy); captures are not.
    f.ownedBase = f.scopes.length;
    f.scopes.push(scope);
    // Without -> T the return type is deduced (by value): returned lvalues of struct/container type are copied.
    f.retInfo = node.ret ? this.typeInfo(node.ret, f) : {kind: 'auto', tag: 'unknown', deduced: true};
    f.deducedRet = null;
    let body, lambdaRet;
    try {
      body = this.block(node.body, (f.level || 0) + 1);
      lambdaRet = node.ret ? {tag: this.tagOf(f.retInfo), info: f.retInfo} : f.deducedRet;
    } finally { f.scopes.pop(); if (capScope.size) f.scopes.pop(); f.retInfo = saved.ret; f.ownedBase = saved.base; f.deducedRet = saved.deduced; }
    const fn = '(' + params.join(', ') + ') => ' + body;
    if (!capParams.length) return this.ex(fn, P.assign, 'function', {lambdaRet});
    return this.ex('((' + capParams.join(', ') + ') => ' + fn + ')(' + capArgs.join(', ') + ')', P.call, 'function', {lambdaRet});
  }
  declareParam(p, i, scope) {
    const f = this.current;
    const name = p.name ? p.name.split('::').pop() : '_arg' + i;
    const js = this.localName(name);
    if (p.variadic) { scope.set('...', {js: '...rest'}); return '...__rest'; }
    const info = this.typeInfo(p.type, f);
    const entry = {name, js, info, tag: this.tagOf(info), cls: info.cls, owned: this.needsClone(info)};
    if (info.boxable) { entry.boxed = true; entry.boxKind = info.ptr ? 'ptr' : 'ref'; entry.tag = this.tagOf({...info}); }
    if (info.tag === 'gameApp' || info.tag === 'hmodule' || info.tag === 'legacyInterface') entry.tag = info.tag;
    scope.set(name, entry);
    let def = '';
    if (p.def) { const d = this.expr(p.def, {expect: info}); def = ' = ' + this.wrap(d, P.assign); }
    return js + def;
  }
  // ---- init lists ----
  initList(node, info, extra = {}) {
    const items = node.items;
    const kind = info ? info.kind : null;
    if (!items.length) return this.ex(info && info.def ? info.def : (kind === 'flags' ? '{}' : 'undefined'), P.primary, info ? this.tagOf(info) : 'unknown', info ? this.infoExtra(info) : {});
    const designated = items.some(i => i.designator && typeof i.designator === 'string');
    if (kind === 'struct' && !info.ptr) return this.aggregate(info.cls, items, node);
    if (kind === 'gameState') return this.gameStateInit(items, node);
    if ((kind === 'fileVer' || kind === 'semver') && !info.ptr && !designated) {
      const names = kind === 'fileVer' ? ['major', 'minor', 'build', 'revision'] : ['major', 'minor', 'patch'];
      if (items.length > names.length) return this.untranslated(node, 'initializer list for ' + kind + ' with ' + items.length + ' values');
      const vals = names.map((n, k) => n + ': ' + (items[k] ? this.wrap(this.expr(items[k].value), P.assign) : '0'));
      if (kind === 'semver') vals.push('prerelease: {type: 0, number: 0}');
      return this.ex('{' + vals.join(', ') + '}', P.primary, kind, {info});
    }
    if (kind === 'array' || (info && info.array)) {
      const elem = info.elem || null;
      const vals = items.map(i => this.wrap(i.value.type === 'InitList' ? this.initList(i.value, elem) : this.storeInt(this.copyIfNeeded(i.value, this.expr(i.value, {expect: elem, asString: !!(elem && elem.kind === 'string')}), elem), elem, i.value), P.assign));
      // T a[N] = {x}: the remaining N - 1 elements are value-initialised.
      const missing = typeof info.size === 'number' && info.array ? info.size - items.length : 0;
      if (missing > 0 && missing <= 100000) {
        const d = elem && elem.def ? elem.def : 'undefined';
        if (missing <= 16) for (let k = 0; k < missing; k++) vals.push(/^[{]/.test(d) ? '(' + d + ')' : d);
        else vals.push('...Array.from({length: ' + missing + '}, () => ' + (/^[{]/.test(d) ? '(' + d + ')' : d) + ')');
      }
      return this.ex('[' + vals.join(', ') + ']', P.primary, 'array', {info});
    }
    if (kind === 'map') {
      const vals = items.map(i => {
        if (i.value.type !== 'InitList' || i.value.items.length !== 2) return this.untranslated(i.value, 'map initializer entry').c;
        const k = this.expr(i.value.items[0].value, {expect: info.key}), v = i.value.items[1].value.type === 'InitList' ? this.initList(i.value.items[1].value, info.val) : this.copyIfNeeded(i.value.items[1].value, this.expr(i.value.items[1].value, {expect: info.val}), info.val);
        return '[' + this.wrap(k, P.assign) + ', ' + this.wrap(v, P.assign) + ']';
      });
      return this.ex('new Map([' + vals.join(', ') + '])', P.call, 'map', {info});
    }
    if (kind === 'set') return this.ex('new Set([' + items.map(i => this.wrap(this.expr(i.value), P.assign)).join(', ') + '])', P.call, 'set', {info});
    if (kind === 'pair') return this.ex('[' + items.map((i, k) => this.wrap(i.value.type === 'InitList' ? this.initList(i.value, info.parts && info.parts[k]) : this.expr(i.value), P.assign)).join(', ') + ']', P.primary, 'pair', {info});
    if (designated || kind === 'flags') {
      const props = items.map((i, k) => {
        const key = typeof i.designator === 'string' ? i.designator : null;
        if (!key) return null;
        const v = i.value.type === 'InitList' ? this.initList(i.value, null) : this.expr(i.value);
        return this.localName(key) + ': ' + this.wrap(v, P.assign);
      });
      if (props.some(p => p === null)) return this.untranslated(node, 'mixed designated/positional initializer');
      return this.ex('{' + props.join(', ') + '}', P.primary, kind === 'flags' ? 'flags' : 'unknown');
    }
    if (kind === 'localClass') return this.constructValue(info, items.map(i => i.value), node);
    if (items.length === 1 && info && kind !== 'unknown') return this.expr(items[0].value, {expect: info});
    if (!info || kind === 'unknown' || kind === 'auto') {
      this.warn(node, 'initializer list without a known target type translated as an array');
      return this.ex('[' + items.map(i => this.wrap(i.value.type === 'InitList' ? this.initList(i.value, null) : this.expr(i.value), P.assign)).join(', ') + ']', P.primary, 'array');
    }
    return this.untranslated(node, 'initializer list for ' + kind);
  }
  aggregate(cls, items, node) {
    if (cls.ctorCollision) return this.untranslated(node, 'construction of ' + cls.q + ' (several constructors with the same arity)', 'use factory functions');
    if (cls.ctors.length) {
      const fit = cls.ctors.find(d => d.params.length >= items.length && d.params.filter(p => !p.def).length <= items.length);
      if (fit) return this.ex('new ' + cls.js + '(' + this.pluginArgs(fit.params, items.map(i => i.value), node).join(', ') + ')', P.call, 'struct', {cls});
    }
    const fields = cls.fields.filter(x => !x.static);
    const props = [];
    let pos = 0;
    for (const it of items) {
      let field;
      if (typeof it.designator === 'string') { field = fields.find(x => x.name === it.designator); pos = fields.indexOf(field) + 1; }
      else field = fields[pos++];
      if (!field) return this.untranslated(node, 'aggregate initializer with more values than fields of ' + cls.q);
      const finfo = this.fieldInfo({cls, field});
      let v = it.value.type === 'InitList' ? this.initList(it.value, finfo) : this.expr(it.value, {expect: finfo, asString: finfo.kind === 'string'});
      if (v.untranslated) return v;
      if (it.value.type !== 'InitList') v = this.storeInt(this.copyIfNeeded(it.value, v, finfo), finfo, it.value);
      props.push(this.localName(field.name) + ': ' + this.wrap(v, P.assign));
    }
    return this.ex('Object.assign(new ' + cls.js + '(), {' + props.join(', ') + '})', P.call, 'struct', {cls});
  }
  gameStateInit(items, node) {
    const names = ['OnEnter', 'OnUpdate', 'OnExit'];
    const vals = {};
    let pos = 0;
    for (const it of items) {
      const key = typeof it.designator === 'string' ? it.designator : names[pos];
      pos = names.indexOf(key) + 1;
      if (!names.includes(key)) return this.untranslated(node, 'unknown GameState member ' + key);
      const v = this.expr(it.value);
      if (v.untranslated) return v;
      vals[key] = v;
    }
    const hasUpdate = vals.OnUpdate && vals.OnUpdate.tag !== 'null';
    const props = names.filter(n => vals[n] && vals[n].tag !== 'null').map(n => n + ': ' + this.wrap(vals[n], P.assign));
    this.use(this.index.row('gameState.struct'), node);
    return this.ex(this.helper('gameState') + '({' + props.join(', ') + '})', P.call, 'gameState', {meta: {hasUpdate}});
  }
  constructExpr(node, opts) {
    const t = node.target;
    if (t.type === 'Name') {
      const cls = this.lookupClass(t.name, this.current);
      if (cls) return this.aggregate(cls, node.list.items, node);
      const asType = {name: t.name, parts: t.parts.map((p, i) => i === t.parts.length - 1 && t.targs ? {id: p, args: t.targs} : {id: p}), quals: {}, ptr: 0, ref: null};
      const info = this.typeInfo(asType, this.current);
      if (info.kind !== 'unknown') return this.initList(node.list, info);
      if (info.row) return this.unavailable(info.row, node);
      return this.untranslated(node, 'construction of unknown type ' + t.name, null, 'lang.unknown');
    }
    return this.untranslated(node, 'braced construction');
  }
  // Value of type `info` from constructor arguments (T x(args) / T(args)).
  constructValue(info, args, node) {
    const a = () => args.map(x => this.expr(x, {expect: info}));
    switch (info.kind) {
      case 'struct': return this.newPluginObject(info.cls, args, node);
      case 'number': case 'bool': case 'string': case 'optional': case 'hostRef': case 'tdbpath': case 'engineValue': case 'function': {
        if (!args.length) return this.ex(info.def || 'undefined', P.primary, this.tagOf(info), this.infoExtra(info));
        if (info.kind === 'engineValue') return this.unavailable(this.index.row('engineValue.members'), node, 'construction');
        if (info.kind === 'string' && args.length === 2) {
          // std::string(count, ch)
          const n = this.expr(args[0]), ch = this.expr(args[1]);
          if (n.untranslated) return n;
          if (ch.untranslated) return ch;
          if (isNumTag(n) && isIntTag(ch)) return this.ex('String.fromCharCode(' + ch.c + ').repeat(' + n.c + ')', P.call, 'string');
        }
        if (info.kind === 'string' && args.length > 1) return this.untranslated(node, 'string constructor with ' + args.length + ' arguments');
        const v = info.kind === 'string' ? this.expr(args[0], {expect: info, asString: true}) : a()[0];
        if (v.untranslated) return v;
        if (args.length === 1 && this.isMoveCall(args[0]) && v.tag === this.tagOf(info)) return {...this.copyIfNeeded(args[0], v, info), tag: this.tagOf(info), info}; // T x(std::move(y))
        if (info.kind === 'string' && v.tag !== 'string') return this.ex('String(' + v.c + ')', P.call, 'string');
        if (info.kind === 'number' && !info.float) { const w = this.storeInt(v, info, args[0]); if (w !== v) return {...w, info}; }
        if (info.kind === 'number' && !info.float && v.tag === 'float') return this.ex('Math.trunc(' + v.c + ')', P.call, 'int', {info});
        if (info.kind === 'number' && v.tag === 'bool') return this.ex('Number(' + v.c + ')', P.call, 'int', {info});
        if (info.kind === 'bool') return this.ex('!!' + this.wrap(v, P.unary), P.unary, 'bool');
        return {...v, tag: this.tagOf(info), info};
      }
      case 'cname': {
        if (!args.length) return this.ex('"0"', P.primary, 'cname');
        const row = this.index.row('hash.cname');
        return this.applyRow(row, node, {args, recv: null, name: 'CName'});
      }
      case 'array': {
        if (!args.length) return this.ex('[]', P.primary, 'array', {info});
        const elem = info.elem || null;
        const def = elem && elem.def ? elem.def : 'undefined';
        const make = '() => ' + this.wrap(this.ex(def, /^[\w$."]+$/.test(def) ? P.primary : P.call), P.assign);
        if (args.length === 1) {
          // std::vector<T> v(n) is sized; std::vector<T> v(other) / v(std::move(other)) copies (or takes) other.
          const v = this.expr(args[0]);
          if (v.untranslated) return v;
          if (v.tag === 'poison') return this.poisonUse(node, v, 'construction from');
          if (v.tag === 'array' || (v.info && v.info.kind === 'array')) return {...this.copyIfNeeded(args[0], v, info), tag: 'array', info};
          if (isNumTag(v) || (v.info && v.info.kind === 'number')) return this.ex('Array.from({length: ' + v.c + '}, ' + make + ')', P.call, 'array', {info});
          if (['map', 'set', 'string', 'struct', 'bool'].includes(v.tag)) return this.untranslated(node, 'vector constructor from a ' + v.tag, 'Array.from(...)');
          return this.ex(this.helper('vecInit') + '(' + this.wrap(v, P.assign) + ', ' + make + ')', P.call, 'array', {info});
        }
        if (args.length === 2) {
          const range = this.rangeOf(args[0], args[1]);
          if (range) return this.ex(range.tag === 'string' ? this.helper('codeUnits') + '(' + range.c + ')' : this.helper('clone') + '(' + range.c + ')', P.call, 'array', {info});
          const v = a();
          if (v[0].untranslated) return v[0];
          if (v[1].untranslated) return v[1];
          if (!(isNumTag(v[0]) || (v[0].info && v[0].info.kind === 'number'))) return this.untranslated(node, 'vector constructor with an iterator pair', 'Array.from / slice');
          if (this.needsClone(elem)) return this.ex(this.helper('fillClone') + '(' + v[0].c + ', ' + this.wrap(v[1], P.assign) + ')', P.call, 'array', {info});
          return this.ex('new Array(' + v[0].c + ').fill(' + this.wrap(this.storeInt(v[1], elem, args[1]), P.assign) + ')', P.call, 'array', {info});
        }
        return this.untranslated(node, 'vector constructor with ' + args.length + ' arguments');
      }
      case 'map': case 'set': {
        if (!args.length) return this.ex(info.def, P.call, info.kind, {info});
        if (args.length === 1 && args[0].type !== 'InitList') {
          const v = this.expr(args[0]);
          if (v.untranslated) return v;
          if (v.tag === info.kind) return {...this.copyIfNeeded(args[0], v, info), tag: info.kind, info};
        }
        if (args.length === 2) {
          const range = this.rangeOf(args[0], args[1]);
          if (range) return this.ex('new ' + (info.kind === 'map' ? 'Map' : 'Set') + '(' + this.helper('clone') + '(' + range.c + '))', P.call, info.kind, {info});
        }
        return this.untranslated(node, info.kind + ' constructor with these arguments', 'new Map(entries) / new Set(values)');
      }
      case 'pair': {
        if (!args.length) return this.ex(info.def || '[undefined, undefined]', P.primary, 'pair', {info});
        if (args.length === 1) {
          const v = this.expr(args[0], {expect: info});
          if (v.untranslated) return v;
          if (v.tag === 'pair') return {...this.copyIfNeeded(args[0], v, info), tag: 'pair', info};
          return this.untranslated(node, 'pair constructor from a ' + v.tag, '[first, second]');
        }
        if (args.length !== 2) return this.untranslated(node, 'pair constructor with ' + args.length + ' arguments', '[first, second]');
        const parts = info.parts || [];
        const vals = args.map((x, k) => {
          const pi = parts[k] || null;
          const v = this.expr(x, {expect: pi, asString: !!(pi && pi.kind === 'string')});
          return v.untranslated ? v : this.storeInt(this.copyIfNeeded(x, v, pi), pi, x);
        });
        const bad = this.pickBad(vals);
        if (bad) return bad;
        return this.ex('[' + vals.map(v => this.wrap(v, P.assign)).join(', ') + ']', P.primary, 'pair', {info});
      }
      case 'atomic': return args.length ? a()[0] : this.ex(info.def, P.primary, info.tag);
      case 'localClass': {
        if (!args.length || args[0].type !== 'Str') return this.untranslated(node, 'TTypedClass without a literal name');
        const props = this.nativeStructProperties(info.structArg, node);
        this.use(this.index.row('rtti.TTypedClass'), node);
        return this.ex(this.helper('localClass') + '(' + JSON.stringify(args[0].value) + (props ? ', ' + props : '') + ')', P.call, 'localClass', {meta: {name: args[0].value}});
      }
      case 'variant': {
        if (!args.length) return this.ex('null', P.primary, 'variant');
        return HANDLERS.variantValue.call(this, args[0], null, node);
      }
      case 'gameState': return this.gameStateInit(args.map(v => ({designator: null, value: v})), node);
      case 'lock': return this.ex('undefined', P.primary, 'lock', {drop: true});
      case 'flags': return this.ex('{}', P.primary, 'flags');
      case 'gameInstance': return this.ex(this.helper('GAME_INSTANCE'), P.call, 'gameInstance');
      case 'unknown': return info.row ? this.unavailable(info.row, node, null) : this.untranslated(node, info.reason || 'construction of an unknown type', null, 'lang.unknown');
      default: return this.untranslated(node, 'construction of ' + info.kind + (info.tag ? ' (' + info.tag + ')' : ''));
    }
  }
  nativeStructProperties(structType, node) {
    if (!structType) return null;
    const cls = this.lookupClass(structType.name, this.current);
    if (!cls) return null;
    const fields = cls.fields.filter(x => !x.static);
    if (!fields.length) return null;
    const props = [];
    for (const fl of fields) {
      const rn = this.rttiName(fl.type, {ns: cls.ns, file: cls.file});
      if (!rn) { this.warn(node, 'native class field ' + cls.q + '::' + fl.name + ' has no RTTI type mapping and was left out'); continue; }
      props.push('{name: ' + JSON.stringify(fl.name) + ', type: ' + JSON.stringify(rn) + '}');
    }
    return props.length ? '[' + props.join(', ') + ']' : null;
  }
  newExpr(node) {
    const info = this.typeInfo(node.targetType, this.current);
    if (node.placement) return this.untranslated(node, 'placement new');
    if (node.arraySize) {
      const n = this.expr(node.arraySize);
      return this.ex('Array.from({length: ' + n.c + '}, () => ' + this.wrap(this.ex(info.def || 'undefined', P.primary), P.assign) + ')', P.call, 'array', {info: {kind: 'array', elem: info}});
    }
    if (info.kind === 'struct') {
      if (node.braced) return this.aggregate(info.cls, node.braced.items, node);
      return this.newPluginObject(info.cls, node.args || [], node);
    }
    if (VALUE_KINDS.has(info.kind) || ['array', 'map', 'set'].includes(info.kind)) return this.constructValue(info, node.args || (node.braced ? node.braced.items.map(i => i.value) : []), node);
    if (info.row) return this.unavailable(info.row, node);
    return this.untranslated(node, 'new of ' + (info.name || info.kind), null, 'lang.unknown');
  }
  throwExpr(node, opts) {
    const f = this.current;
    let value;
    if (!node.arg) value = f.catchVar ? f.catchVar : null;
    else if (node.arg.type === 'Call' && node.arg.callee.type === 'Name' && STD_EXCEPTION.test(this.normName(node.arg.callee.name).replace(/^std::/, ''))) {
      // A std exception object: tagged with its type so typed catch clauses can select it (__cpp2js.isA).
      const type = this.normName(node.arg.callee.name).replace(/^std::/, '');
      const msg = node.arg.args[0] ? this.expr(node.arg.args[0], {asString: true}) : this.ex(JSON.stringify('std::' + type), P.primary, 'string');
      if (msg.untranslated) return msg;
      value = this.helper('stdError') + '(' + JSON.stringify(type) + ', ' + this.wrap(msg, P.assign) + ')';
    } else value = this.wrap(this.expr(node.arg), P.assign);
    if (!value) return this.untranslated(node, 'rethrow outside a catch block');
    if (opts.stmt) return this.ex('throw ' + value, P.assign, 'void', {statement: true});
    return this.ex('(() => { throw ' + value + '; })()', P.call, 'void');
  }

  // ===================== statements =====================
  block(node, level, opts) {
    const f = this.current;
    const scope = new Map();
    f.scopes.push(scope);
    try {
      const body = node.type === 'Block' ? node.body : [node];
      const lines = this.blockLines(body, level, !!(opts && opts.switchBody));
      return '{\n' + lines.join('\n') + (lines.length ? '\n' : '') + pad(level - 1) + '}';
    } finally { f.scopes.pop(); }
  }
  // Statements of a block. A local object whose class has an observable destructor is destroyed when the block
  // ends, as in C++: the statements after its declaration run in try { ... } finally { obj.__destroy(); } (also on
  // return, break, continue and exceptions; the return value is computed before the destructor runs).
  blockLines(stmts, level, switchBody) {
    const f = this.current;
    const lines = [];
    for (let i = 0; i < stmts.length; i++) {
      const s = stmts[i];
      const sd = !switchBody ? this.scopedDtor(s, stmts.slice(i + 1)) : null;
      if (!sd) { const t = this.stmt(s, level); if (t) lines.push(t); continue; }
      const saved = f.dtorLocalOk;
      f.dtorLocalOk = sd.decl;
      let t;
      try { t = this.stmt(s, level); } finally { f.dtorLocalOk = saved; }
      if (t) lines.push(t);
      const local = this.lookupLocal(sd.name, f);
      if (!local || !local.js) { lines.push(...this.blockLines(stmts.slice(i + 1), level, false)); break; }
      const target = sd.chain[0];
      const destroy = target === sd.cls ? local.js + '.__destroy();' : target.js + '.prototype.__destroy.call(' + local.js + ');';
      this.site(sd.decl, 'adapted', {row: 'lang.destructor', reason: '~' + target.short + '() runs when the scope of ' + sd.name + ' ends (try/finally)', code: this.code(sd.decl)});
      const rest = this.blockLines(stmts.slice(i + 1), level + 1, false);
      lines.push(pad(level) + 'try {', ...rest, pad(level) + '} finally {', pad(level + 1) + destroy, pad(level) + '}');
      break;
    }
    return lines;
  }
  // The declaration statement of one local object with an observable destructor that blockLines can destroy at scope
  // end: {decl, name, cls, chain} or null. Returned objects (NRVO), moved-from objects and several destructors in
  // the class chain are left to varDecl, which reports them untranslated.
  scopedDtor(s, rest) {
    if (!s) return null;
    const vds = s.type === 'VarDecl' ? [s] : s.type === 'LocalDecls' ? (s.decls || []) : [];
    if (vds.length !== 1 || vds[0].type !== 'VarDecl' || vds[0].declarators.length !== 1 || (vds[0].spec && vds[0].spec.static)) return null;
    const d = vds[0].declarators[0];
    if (!d.name || d.binding || (d.arrayDims && d.arrayDims.length)) return null;
    const info = this.typeInfo(d.type, this.current);
    if (info.kind !== 'struct' || !info.cls || info.ptr || info.ref || info.smart) return null;
    const chain = this.dtorChain(info.cls);
    if (chain.length !== 1) return null;
    const name = d.name.split('::').pop();
    const escapes = (n, depth) => {
      if (!n || typeof n !== 'object' || depth > 200) return false;
      if (Array.isArray(n)) return n.some(x => escapes(x, depth + 1));
      if (n.type === 'Return' && n.expr) { const r = stripParens(n.expr); if (r && r.type === 'Name' && r.parts.length === 1 && r.parts[0] === name) return true; }
      if (this.isMoveCall(n)) { const a = stripParens(n.args[0]); if (a && a.type === 'Name' && a.parts.length === 1 && a.parts[0] === name) return true; }
      for (const k of Object.keys(n)) if (k !== 'loc' && k !== 'span' && typeof n[k] === 'object' && escapes(n[k], depth + 1)) return true;
      return false;
    };
    if (escapes(rest, 0)) return null;
    return {decl: vds[0], name, cls: info.cls, chain};
  }
  stmt(node, level) {
    const f = this.current;
    const ind = pad(level);
    if (++f.depth > 300) { f.depth--; return ind + this.untranslated(node, 'statement nesting too deep').c + ';'; }
    const counted = node.type !== 'Empty' && node.type !== 'Block';
    if (!f.stmtSites) f.stmtSites = [];
    f.stmtSites.push(0);
    try {
      if (counted) f.statements++;
      f.level = level;
      return this.stmtInner(node, level, ind);
    } finally {
      // A statement is untranslated when any untranslated site was recorded while translating it (its condition,
      // initialiser or any nested expression); nested statements count for themselves.
      const own = f.stmtSites.pop();
      if (own > 0 && counted) f.untranslatedStatements++;
      f.depth--;
    }
  }
  stmtInner(node, level, ind) {
    const f = this.current;
    switch (node.type) {
      case 'Empty': return '';
      case 'Block': return ind + this.block(node, level + 1);
      case 'ExprStmt': {
        let e = this.expr(node.expr, {stmt: true});
        if (!e.untranslated && /^[A-Za-z_$][\w$]*$/.test(e.c)) {
          // A statement reduced to a bare name does nothing in JS: never emit it (a poisoned value must throw).
          if (e.tag === 'poison') e = this.poisonUse(node, e, 'expression statement on');
          else { this.site(node, 'dropped', {row: 'lang.noop', reason: 'expression statement without effect', code: this.code(node)}); e = {...e, drop: true}; }
        }
        if (e.drop) return ind + '// cpp2js: dropped ' + commentSafe(JSON.stringify(this.code(node)).slice(1, -1));
        if (e.statement) return ind + e.c + ';';
        let c = e.c;
        if (/^(\{|function\b|class\b|let\b)/.test(c)) c = '(' + c + ')';
        return ind + c + ';';
      }
      case 'VarDecl': return this.varDecl(node, level, false);
      case 'Return': {
        if (!node.expr) return ind + 'return;';
        let e = node.expr.type === 'InitList' ? this.initList(node.expr, f.retInfo) : this.expr(node.expr, {expect: f.retInfo, asString: f.retInfo && f.retInfo.kind === 'string'});
        if (!e.untranslated && f.retInfo && !f.retInfo.ptr && !f.retInfo.ref) {
          if (e.tag === 'poison') e = this.poisonUse(node, e, 'return of');
          else {
            // By-value return of a member/global/reference/capture is a copy (auto: the type of the returned value).
            if (f.retInfo.kind === 'auto') {
              if (f.retInfo.deduced && !f.deducedRet && e.info) f.deducedRet = {tag: e.tag, info: {...e.info, ref: null}};
              if (e.info) e = this.copyIfNeeded(node.expr, e, {...e.info, ref: null}, {returning: true});
            } else e = this.copyIfNeeded(node.expr, e, f.retInfo, {returning: true});
            if (f.retInfo.kind === 'bool' && isNumTag(e)) e = this.ex('!!(' + e.c + ')', P.unary, 'bool');
            if (f.retInfo.kind === 'number') e = this.storeInt(e, f.retInfo, node.expr); // narrowing on return
          }
        }
        return ind + 'return ' + e.c + ';';
      }
      case 'If': return this.ifStmt(node, level, ind);
      case 'While': {
        if (node.cond.type === 'VarDecl') return ind + this.untranslated(node, 'declaration in a while condition', 'move the declaration before the loop').c + ';';
        return ind + 'while (' + this.toBool(node.cond).c + ') ' + this.block(node.body, level + 1);
      }
      case 'DoWhile': return ind + 'do ' + this.block(node.body, level + 1) + ' while (' + this.toBool(node.cond).c + ');';
      case 'For': {
        const scope = new Map();
        f.scopes.push(scope);
        try {
          let init = '';
          if (node.init) init = node.init.type === 'VarDecl' ? this.varDecl(node.init, 0, false, true).trim().replace(/;$/, '') : this.expr(node.init.expr).c;
          if (node.init && node.init.type === 'VarDecl') this.markCounter(node, scope);
          const cond = node.cond ? (node.cond.type === 'VarDecl' ? this.untranslated(node.cond, 'declaration in a for condition').c : this.toBool(node.cond).c) : '';
          const step = node.step ? this.expr(node.step, {stmt: true}).c : '';
          return ind + 'for (' + init + '; ' + cond + '; ' + step + ') ' + this.block(node.body, level + 1);
        } finally { f.scopes.pop(); }
      }
      case 'ForRange': return this.forRange(node, level, ind);
      case 'Switch': {
        const c = this.expr(node.cond);
        const body = node.body && node.body.type === 'Block' ? node.body : {type: 'Block', body: node.body ? [node.body] : [], loc: node.loc, span: node.span};
        // A variable declared (without initializer) under one case label and used under a later one is legal C++; a
        // JS `let` inside the switch would be in its temporal dead zone there. Such declarations move in front of the
        // switch, inside a wrapper block.
        const hoist = switchHoists(body);
        if (!hoist.length) return ind + 'switch (' + c.c + ') ' + this.block(body, level + 1, {switchBody: true});
        f.scopes.push(new Map());
        try {
          const decls = hoist.map(s => this.stmt(s, level + 1)).filter(Boolean);
          const inner = this.block({...body, body: body.body.filter(s => !hoist.includes(s))}, level + 2, {switchBody: true});
          return ind + '{\n' + decls.join('\n') + '\n' + pad(level + 1) + 'switch (' + c.c + ') ' + inner + '\n' + ind + '}';
        } finally { f.scopes.pop(); }
      }
      case 'Case': {
        const v = this.expr(node.value, {asString: false});
        return pad(level - 1) + 'case ' + v.c + ':';
      }
      case 'Default': return pad(level - 1) + 'default:';
      case 'Break': return ind + 'break;';
      case 'Continue': return ind + 'continue;';
      case 'Try': {
        const body = this.block(node.body, level + 1);
        if (!node.handlers.length) return ind + 'try ' + body + ' finally {}';
        if (node.handlers.length > 1 || node.handlers[0].param) return ind + 'try ' + body + ' ' + this.catchClauses(node, level, ind);
        const h = node.handlers[0];
        const name = h.param && h.param.name ? this.localName(h.param.name) : '__e';
        const scope = new Map();
        if (h.param && h.param.name) scope.set(h.param.name, {name: h.param.name, js: name, tag: 'exception'});
        f.scopes.push(scope);
        const saved = f.catchVar;
        f.catchVar = name;
        let hb;
        try { hb = this.block(h.body, level + 1); } finally { f.scopes.pop(); f.catchVar = saved; }
        return ind + 'try ' + body + ' catch (' + name + ') ' + hb.replace(/^\{/, () => '{\n' + pad(level + 1) + this.rethrowUntranslated(name));
      }
      case 'LocalDecls': {
        const out = [];
        for (const d of node.decls) {
          if (d.type === 'Record') out.push(this.untranslated(d, 'local class/struct definition', 'move it to namespace scope').c + ';');
          else if (d.type === 'Enum') out.push(this.enumCode(d, true));
          else if (d.type === 'UsingNamespace') this.usings.get(f.file).add(d.name);
          else if (d.type === 'VarDecl') out.push(this.varDecl(d, level, false).trim());
          else if (d.type === 'Alias') this.aliases.set([...f.ns, d.name].join('::'), {type: d.aliased, ns: f.ns});
        }
        return out.map(l => ind + l).join('\n');
      }
      case 'Opaque': {
        const rowId = /SEH|__try/.test(node.reason) ? 'lang.seh' : /goto|label/.test(node.reason) ? 'lang.parse' : 'lang.parse';
        const row = this.index.row(rowId);
        if (rowId === 'lang.seh') return ind + this.unavailable(row, node, 'remove the guarded raw memory access').c + ';';
        return ind + this.untranslated(node, node.reason || 'unparsed statement', null, rowId).c + ';';
      }
      default:
        return ind + this.untranslated(node, 'statement ' + node.type).c + ';';
    }
  }
  // JS has one untyped catch: each C++ handler becomes a branch tested in order; nothing matched rethrows.
  catchCondition(h, ev, node, probe) {
    if (!h.param) return {cond: 'true', tag: 'exception'};
    const t = h.param.type || {};
    const n = this.normName(t.name);
    // std exception types: the thrown error carries its std type (helpers and translated throws tag it).
    const sn = n.replace(/^std::filesystem::/, 'std::').replace(/^std::/, '');
    if (STD_EXCEPTION.test(sn) && (/^std::/.test(n) || !this.lookupClass(n, this.current))) return {cond: this.helper('isA') + '(' + ev + ', ' + JSON.stringify(sn) + ')', tag: 'exception', std: true};
    const info = this.typeInfo({...t, ref: null}, this.current);
    if (info.kind === 'struct' && info.cls && !info.ptr) return {cond: ev + ' instanceof ' + info.cls.js, tag: 'struct', cls: info.cls};
    if (info.kind === 'number' && !info.ptr) return {cond: 'typeof ' + ev + ' === "number"', tag: info.float ? 'float' : 'int', info};
    if (info.kind === 'string') return {cond: 'typeof ' + ev + ' === "string"', tag: 'string', info};
    if (info.kind === 'bool') return {cond: 'typeof ' + ev + ' === "boolean"', tag: 'bool', info};
    return {cond: null, tag: 'unknown'};
  }
  catchClauses(node, level, ind) {
    const f = this.current;
    const ev = '__e' + (++this.uid);
    const parts = [];
    let all = false;
    for (const h of node.handlers) {
      const cc = this.catchCondition(h, ev, node, false);
      const cond = cc.cond === null ? this.untranslated(h.body.type ? h.body : node, 'catch clause for ' + (h.param && h.param.type ? h.param.type.name : 'this type') + ' (no JS type test)', 'catch (e) { ... } with an explicit test').c : cc.cond;
      const scope = new Map();
      if (h.param && h.param.name) scope.set(h.param.name, {name: h.param.name, js: ev, tag: cc.tag, cls: cc.cls, info: cc.info});
      f.scopes.push(scope);
      const saved = f.catchVar;
      f.catchVar = ev;
      let hb;
      try { hb = this.block(h.body, level + 2); } finally { f.scopes.pop(); f.catchVar = saved; }
      parts.push({cond, hb});
      if (cond === 'true') { all = true; break; }
    }
    let chain = '';
    parts.forEach((p, i) => {
      if (p.cond === 'true') chain += (i ? ' else ' : '') + p.hb;
      else chain += (i ? ' else ' : '') + 'if (' + p.cond + ') ' + p.hb;
    });
    if (!all) chain += ' else {\n' + pad(level + 2) + 'throw ' + ev + ';\n' + pad(level + 1) + '}';
    return 'catch (' + ev + ') {\n' + pad(level + 1) + this.rethrowUntranslated(ev) + '\n' + pad(level + 1) + chain + '\n' + ind + '}';
  }
  // A C++ catch must never swallow the descriptive error of an untranslated construct.
  rethrowUntranslated(name) {
    return 'if (' + this.helper('isBug') + '(' + name + ')) throw ' + name + '; // untranslated code and translator bugs (TypeError, ReferenceError) are never swallowed';
  }
  ifStmt(node, level, ind) {
    const f = this.current;
    if (node.isConstexpr) {
      const v = this.constValue(node.cond, f);
      if (v !== undefined) {
        this.site(node, 'adapted', {row: 'lang.constexprIf', reason: 'if constexpr folded', code: this.code(node)});
        const branch = v ? node.then : node.otherwise;
        return branch ? ind + this.block(branch, level + 1) : '';
      }
    }
    let pre = '';
    const scope = new Map();
    f.scopes.push(scope);
    try {
      if (node.init) pre = node.init.type === 'VarDecl' ? this.varDecl(node.init, level + 1, false) : pad(level + 1) + this.expr(node.init.expr).c + ';';
      let cond;
      if (node.cond.type === 'VarDecl') {
        pre += (pre ? '\n' : '') + this.varDecl(node.cond, level + 1, false);
        const d = node.cond.declarators[0];
        const local = this.lookupLocal(d.binding ? d.binding[0] : d.name, f);
        cond = local ? this.localRef(local, node.cond, {}) : this.ex('true', P.primary, 'bool');
        if (cond.tag === 'optional') cond = this.ex(cond.c + ' !== undefined', P.eq, 'bool');
      } else cond = this.toBool(node.cond);
      let s = 'if (' + cond.c + ') ' + this.block(node.then, pre ? level + 2 : level + 1);
      if (node.otherwise) {
        if (node.otherwise.type === 'If' && !pre) s += ' else ' + this.ifStmt(node.otherwise, level, '').trim();
        else s += ' else ' + this.block(node.otherwise, pre ? level + 2 : level + 1);
      }
      if (pre) return ind + '{\n' + pre + '\n' + pad(level + 1) + s + '\n' + ind + '}';
      return ind + s;
    } finally { f.scopes.pop(); }
  }
  // for (int i = <const >= 0>; ...; ++i): i is never negative when the loop only counts it up (++, += const >= 0) and
  // never hands it out by reference. Comparisons with unsigned sizes then need no conversion.
  markCounter(node, scope) {
    const d = node.init.declarators;
    if (d.length !== 1 || !d[0].name || !d[0].init) return;
    const entry = scope.get(d[0].name.split('::').pop());
    if (!entry || !entry.info || entry.info.kind !== 'number' || entry.info.float || entry.info.ptr || entry.info.ref) return;
    const i = d[0].init;
    const e = i.kind === '=' ? i.expr : i.kind === '{}' ? (i.expr.items.length === 1 ? i.expr.items[0].value : null) : i.args && i.args.length === 1 ? i.args[0] : null;
    const v = e ? this.constValue(e, this.current) : undefined;
    if (!(typeof v === 'number' && v >= 0)) return;
    const name = entry.name;
    let ok = true;
    const isName = n => { n = stripParens(n); return !!n && n.type === 'Name' && n.parts.length === 1 && n.parts[0] === name; };
    const visit = (n, depth) => {
      if (!ok || !n || typeof n !== 'object' || depth > 200) return;
      if (Array.isArray(n)) { for (const x of n) visit(x, depth + 1); return; }
      if (n.type === 'Assign' && isName(n.left)) {
        const k = this.constValue(n.right, this.current);
        if (!(n.op === '+=' && typeof k === 'number' && k >= 0)) { ok = false; return; }
      }
      if (n.type === 'Unary' && (n.op === '--' || n.op === '&') && isName(n.arg)) { ok = false; return; }
      if (n.type === 'Lambda') { ok = false; return; }
      if (n.type === 'Call' && this.passesByRef(n, isName)) { ok = false; return; }
      for (const k of Object.keys(n)) if (k !== 'loc' && k !== 'span' && typeof n[k] === 'object') visit(n[k], depth + 1);
    };
    visit([node.cond, node.step, node.body], 0);
    if (ok) entry.nonNeg = true;
  }
  // A call that hands an argument matching isName to a plugin function or method parameter of type T& (non-const),
  // which may change it (mapped APIs take values; their out-parameters are written &x).
  passesByRef(n, isName) {
    if (!n.args.some(isName)) return false;
    const c = stripParens(n.callee);
    const cand = [];
    if (c && c.type === 'Name') { const sym = this.lookupSymbol(c.parts, this.current); if (sym && sym.kind === 'func') cand.push(...sym.defs); }
    if (c && (c.type === 'Member' || (c.type === 'Name' && this.current && this.current.cls))) for (const cls of this.classes.values()) { const m = cls.methods.get(c.type === 'Member' ? c.name : c.parts[c.parts.length - 1]); if (m) cand.push(...m); }
    return cand.some(df => n.args.some((a, k) => isName(a) && df.params[k] && df.params[k].type.ref && !(df.params[k].type.quals && df.params[k].type.quals.const)));
  }
  // The loop body writes the variable itself: assignment, ++/--, a member call the mappings turn into an assignment
  // (h.Reset() -> h = null, s.clear() -> s = "", o.reset()), std::move(name), &name, or a T& argument of a plugin function.
  writesSelf(body, name) {
    if (assignsTo(body, name) || selfMutatingCall(body, name)) return true;
    const isName = x => { x = stripParens(x); return !!x && x.type === 'Name' && x.parts.length === 1 && x.parts[0] === name; };
    let hit = false;
    const visit = (n, depth) => {
      if (hit || !n || typeof n !== 'object' || depth > 200) return;
      if (Array.isArray(n)) { for (const x of n) visit(x, depth + 1); return; }
      if ((n.type === 'Unary' && n.op === '&' && isName(n.arg)) || (n.type === 'Call' && this.passesByRef(n, isName))) { hit = true; return; }
      for (const k of Object.keys(n)) if (k !== 'loc' && k !== 'span' && typeof n[k] === 'object') visit(n[k], depth + 1);
    };
    visit(body, 0);
    return hit;
  }
  forRange(node, level, ind) {
    const f = this.current;
    const range = node.range.type === 'InitList' ? this.initList(node.range, null) : this.expr(node.range);
    if (range.untranslated) return ind + range.c + ';';
    const scope = new Map();
    f.scopes.push(scope);
    try {
      const declInfo = this.typeInfo(node.declType, f);
      const rtag = range.tag;
      const byRef = !!node.declType.ref;
      const mutRef = byRef && !node.declType.quals.const;
      const pre = []; // statements emitted before the loop (inside a block)
      let src = this.wrap(range, P.assign);
      // A computed or non-trivial range expression is evaluated once (C++ binds it to a reference).
      const stableSrc = () => {
        if (/^[\w$.]+$/.test(src)) return src;
        const t = '__r' + (++this.uid);
        pre.push('const ' + t + ' = ' + src + ';');
        src = t;
        return t;
      };
      // std::map / std::set iterate in ascending key order; JS Map / Set iterate in insertion order.
      let iterKind = null;
      if (rtag === 'map' || rtag === 'set') {
        if (!range.info) this.warn(node, 'range-for over a map/set of unknown declaration: JS iterates in insertion order (std::map / std::set iterate in sorted key order)', 'type.map.ordered');
        else if (range.info.ordered) {
          const key = rtag === 'map' ? range.info.key : range.info.elem;
          const kind = keyOrderKind(key);
          if (!kind) return ind + this.untranslated(node, 'iteration over an ordered ' + (rtag === 'map' ? 'std::map' : 'std::set') + ' with keys of kind ' + (key ? key.kind : 'unknown') + ' (JS Map / Set iterate in insertion order, std::map / std::set in operator< order)', 'sort the entries explicitly: [...m].sort((a, b) => ...)', 'type.' + rtag + '.ordered').c + ';';
          this.site(node, 'adapted', {row: 'type.' + rtag + '.ordered', reason: 'ordered container iterated in ascending key order (' + kind + ')', code: this.code(node)});
          iterKind = kind;
        }
      }
      const iterOf = x => iterKind ? this.helper(rtag === 'map' ? 'sortedEntries' : 'sortedValues') + '(' + x + ', ' + JSON.stringify(iterKind) + ')' : x;
      let iter = iterOf(src);
      const finish = (head, prefix) => {
        let body = this.block(node.body, level + (pre.length ? 2 : 1));
        if (prefix && prefix.length) body = body.replace(/^\{\n/, () => '{\n' + prefix.map(l => pad(level + (pre.length ? 2 : 1)) + l + '\n').join(''));
        if (!pre.length) return ind + head + ' ' + body;
        return ind + '{\n' + pre.map(l => pad(level + 1) + l).join('\n') + '\n' + pad(level + 1) + head + ' ' + body + '\n' + ind + '}';
      };
      if (node.binding) {
        const names = node.binding.map(n => this.localName(n));
        const isMap = rtag === 'map' && range.info;
        const parts = isMap ? [range.info.key, range.info.val] : rtag === 'array' && range.info && range.info.elem && range.info.elem.kind === 'pair' ? range.info.elem.parts || [] : [];
        node.binding.forEach((n, i) => scope.set(n, {name: n, js: names[i], tag: parts[i] ? this.tagOf(parts[i]) : 'unknown', info: parts[i] || null, cls: parts[i] ? parts[i].cls : null}));
        if (rtag !== 'map' && rtag !== 'array' && rtag !== 'pair') this.warn(node, 'structured binding over a value of unknown kind');
        const written = node.binding.filter(n => writesThrough(node.body, n));
        if (mutRef && written.length) {
          // for (auto& [k, v] : m) v = ...: writes go to the map through m.set(k, ...).
          const valName = node.binding[1];
          if (isMap && node.binding.length === 2 && written.length === 1 && written[0] === valName && parts[1] && VALUE_KINDS.has(parts[1].kind) && !parts[1].ptr) {
            const M = stableSrc();
            iter = iterOf(M);
            const kjs = names[0];
            scope.set(valName, {name: valName, js: names[1], tag: this.tagOf(parts[1]), info: parts[1], aliasExpr: this.ex(M + '.get(' + kjs + ')', P.call, this.tagOf(parts[1]), {info: parts[1], mapSet: {map: M, key: kjs, def: parts[1].def || 'undefined'}})});
            return finish('for (const [' + kjs + ', ' + '__v' + (++this.uid) + '] of ' + iter + ')');
          }
          return ind + this.untranslated(node, 'range-for writing through a structured binding reference (' + written.join(', ') + '): the write would not reach the container element', 'iterate with an index (arr[i] = ...) or m.set(k, v)').c + ';';
        }
        // By value: the bound parts are copies of the element.
        if (!byRef && parts.some(p => this.needsClone(p))) {
          const e = '__e' + (++this.uid);
          return finish('for (const ' + e + ' of ' + iter + ')', ['let [' + names.join(', ') + '] = ' + this.helper('clone') + '(' + e + ');']);
        }
        return finish('for (' + (written.length ? 'let' : 'const') + ' [' + names.join(', ') + '] of ' + iter + ')');
      }
      const js = this.localName(node.name);
      let elem = range.info && range.info.elem ? range.info.elem : null;
      let tag = elem ? this.tagOf(elem) : (rtag === 'map' ? 'pair' : 'unknown');
      const assigned = this.writesSelf(node.body, node.name);
      const mutated = mutRef && assigned;
      if (rtag === 'string') {
        // Characters of a string are numbers (char codes); JS strings cannot be written through a reference.
        if (mutated) return ind + this.untranslated(node, 'range-for writing the characters of a string by reference (JS strings are immutable)', 'build a new string (Array.from(s, ...).join(""))').c + ';';
        scope.set(node.name, {name: node.name, js, tag: 'int', info: CHAR_INFO});
        return finish('for (' + (assigned ? 'let ' : 'const ') + js + ' of ' + this.helper('codeUnits') + '(' + range.c + '))');
      }
      if (rtag === 'map' && range.info) elem = {kind: 'pair', tag: 'pair', parts: [range.info.key, range.info.val], def: null};
      if (declInfo.kind !== 'auto' && declInfo.kind !== 'unknown') { elem = declInfo; tag = this.tagOf(declInfo); }
      if (mutated && rtag === 'array') {
        // The element itself is written (whatever its kind: value, pointer, smart pointer, struct): every use of the
        // loop variable becomes __a[__i], so writes reach the container.
        const i = '__i' + (++this.uid), a = '__a' + this.uid;
        scope.set(node.name, {name: node.name, js: a + '[' + i + ']', alias: a + '[' + i + ']', tag, info: elem && elem.kind ? {...elem, ref: null} : elem, cls: elem && elem.cls});
        if (!elem || elem.kind === 'unknown') this.warn(node, 'range-for variable by reference is written but the element kind is unknown');
        return finish('for (let ' + i + ' = 0, ' + a + ' = ' + this.wrap(range, P.assign) + '; ' + i + ' < ' + a + '.length; ' + i + '++)');
      }
      if (mutRef && rtag === 'map' && writesThrough(node.body, node.name))
        return ind + this.untranslated(node, 'range-for writing through a reference to a map entry (the entry pair is a copy in JS)', 'for (const [k, v] of m) m.set(k, ...)').c + ';';
      if (mutated) return ind + this.untranslated(node, 'range-for writing the loop variable by reference over a range of kind ' + rtag + ' (the write would not reach the element)', 'iterate with an index (arr[i] = ...)').c + ';';
      const entry = {name: node.name, js, tag, info: elem && elem.kind ? {...elem, ref: null} : elem, cls: elem && elem.cls};
      scope.set(node.name, entry);
      // By value: the loop variable is a copy of the element (writes to it never reach the container).
      const copyElem = !byRef && elem && (this.needsClone({...elem, ref: null}) || (elem.kind === 'pair' && (elem.parts || []).some(p => this.needsClone(p))));
      if (copyElem) {
        const e = '__e' + (++this.uid);
        return finish('for (const ' + e + ' of ' + iter + ')', ['let ' + js + ' = ' + this.helper('clone') + '(' + e + ');']);
      }
      return finish('for (' + (mutated || assigned ? 'let ' : 'const ') + js + ' of ' + iter + ')');
    } finally { f.scopes.pop(); }
  }
  // Declarations (local, global, for-init).
  varDecl(node, level, global, forInit) {
    const f = this.current;
    const ind = pad(level);
    const out = [];
    const isStaticLocal = !global && node.spec && node.spec.static;
    for (const d of node.declarators) {
      if (d.binding) {
        const init = d.init ? (d.init.kind === '=' ? this.expr(d.init.expr) : this.initList(d.init.expr, null)) : this.ex('undefined', P.primary);
        const names = d.binding.map(n => this.localName(n));
        const scope = f.scopes[f.scopes.length - 1];
        d.binding.forEach((n, i) => scope.set(n, {name: n, js: names[i], tag: 'unknown'}));
        out.push('const [' + names.join(', ') + '] = ' + this.wrap(init, P.assign) + ';');
        continue;
      }
      const name = d.name.split('::').pop();
      let info = this.typeInfo(d.type, f);
      if (d.arrayDims && d.arrayDims.length) info = this.arrayInfo(info, d.arrayDims);
      const entry = {name, js: global ? null : this.localName(name), info, tag: this.tagOf(info), cls: info.cls};
      if (info.kind === 'lock') {
        this.use(this.index.row('type.lock'), node); // one dropped site per declaration (the row's own reason)
        entry.tag = 'lock';
        f.scopes[f.scopes.length - 1].set(name, entry);
        out.push('/* cpp2js: ' + commentSafe(this.code(node)) + ' removed (single-threaded) */');
        continue;
      }
      if (info.atomic) this.use(info.row || this.index.row('type.atomic'), node);
      // A local object whose class (or a base) has a user destructor: C++ runs it when the scope ends; JS never does.
      if (!global && !isStaticLocal && f.dtorLocalOk !== node && info.kind === 'struct' && info.cls && !info.ptr && !info.ref && !info.smart && this.dtorChain(info.cls).length) {
        const u = this.untranslated(node, 'local object of class ' + info.cls.q + ' with a user-declared destructor that cannot run at scope end here (declared in a switch body or for-init, returned or moved, or several destructors in the class chain); C++ runs ~' + info.cls.short + '() when the scope ends', 'call obj.__destroy() explicitly where the scope ends (try/finally)', 'lang.destructor');
        f.scopes[f.scopes.length - 1].set(name, entry);
        out.push(u.c + ';');
        continue;
      }
      // T& r = <lvalue of a value kind>: r aliases the lvalue, with indices and computed bases evaluated once.
      const initNode = !d.init ? null : d.init.kind === '=' ? d.init.expr : d.init.kind === '()' ? (d.init.args && d.init.args.length === 1 ? d.init.args[0] : null)
        : d.init.kind === '{}' && d.init.expr && d.init.expr.items && d.init.expr.items.length === 1 ? d.init.expr.items[0].value : null;
      if (!global && initNode && initNode.type !== 'InitList' && info.kind !== 'unknown') {
        let candidate = false;
        if (info.kind === 'auto') {
          if (d.type.ref === '&' && !d.type.quals.const) {
            const pk = this.probe(() => this.expr(initNode));
            candidate = !pk.untranslated && !!pk.info && VALUE_KINDS.has(pk.info.kind) && !pk.info.ptr;
          }
        } else candidate = info.ref === '&' && !info.isConst && VALUE_KINDS.has(info.kind) && !info.atomic;
        if (candidate) {
          const ra = this.refAlias(initNode, node);
          if (ra && ra.bad) {
            f.scopes[f.scopes.length - 1].set(name, {...entry, tag: 'poison', poisonInfo: {name, reason: ra.bad.reason, row: ra.bad.row, where: this.where(node)}});
            out.push(ra.bad.c + ';');
            continue;
          }
          if (ra) {
            const e = ra.expr;
            const ai = info.kind === 'auto' ? e.info || null : info;
            f.scopes[f.scopes.length - 1].set(name, {...entry, aliasExpr: {...e, info: e.info || ai}, tag: e.tag, info: ai, cls: e.cls});
            out.push(...ra.pre);
            out.push('/* cpp2js: ' + name + ' is a reference to ' + commentSafe(e.c) + ' */');
            continue;
          }
        }
      }
      let value;
      if (info.kind === 'unknown') {
        value = info.row ? this.unavailable(info.row, node, null) : this.untranslated(node, info.reason || 'declaration of unknown type', null, 'lang.unknown');
        entry.tag = 'poison';
      } else if (info.kind === 'auto') {
        value = this.initValue(d, null, node);
        entry.tag = value.tag === 'box' ? 'unknown' : value.tag;
        entry.info = value.info || null;
        entry.cls = value.cls;
        entry.meta = value.meta;
        if (value.lambdaRet) entry.lambdaRet = value.lambdaRet;
        if (value.tag === 'mapIterPending') entry.tag = 'mapIter';
        if (value.mapCode) entry.mapCode = value.mapCode;
        if (value.valTag) entry.valTag = value.valTag;
        if (d.type.ref === '&' && !d.type.quals.const && VALUE_KINDS.has((value.info && value.info.kind) || '') && this.isLvalue(d.init && d.init.expr)) { entry.alias = value.c; entry.aliasPrec = value.p; }
      } else {
        value = this.initValue(d, info, node);
        if (value.meta) entry.meta = value.meta;
        if (value.tag === 'localClass' || value.tag === 'funcBuilder' || value.tag === 'engineClass' || value.tag === 'classRef' || value.tag === 'fnRef') { entry.tag = value.tag; entry.meta = value.meta; }
        if (info.ref === '&' && !info.isConst && VALUE_KINDS.has(info.kind) && d.init && this.isLvalue(d.init.expr || (d.init.args && d.init.args[0]))) {
          entry.alias = value.c; entry.aliasPrec = value.p;
        }
        if (info.kind === 'object' && value.tag !== 'unknown' && value.tag !== 'null' && value.tag !== info.tag && ['classRef', 'hostRef'].includes(info.tag)) entry.tag = value.tag === 'poison' ? 'poison' : value.tag;
        if (info.kind === 'object' && info.tag === 'funcBuilder' && value.tag === 'funcBuilder') entry.meta = value.meta;
      }
      if (value.untranslated && global) {
        // Poison: throws when the global is used, not when the module loads; uses report the original reason.
        entry.poisonInfo = {name, reason: value.reason, suggestion: value.suggestion, row: value.row, where: this.where(node)};
        const call = value.c.replace(/^__cpp2js\.untranslated\(/, this.helper('poison') + '(');
        value = this.ex(call, P.call, 'poison');
      }
      if (value.big) entry.big = true;
      if (!global && !isStaticLocal && this.needsClone(entry.info)) entry.owned = true;
      const scope = f.scopes[f.scopes.length - 1];
      if (entry.alias) {
        scope.set(name, entry);
        out.push('/* cpp2js: ' + name + ' is a reference to ' + commentSafe(entry.alias) + ' */');
        continue;
      }
      const isConst = (info.isConst || (node.spec && node.spec.constexpr)) && !info.ptr && !info.ref && !forInit && !isStaticLocal && info.kind !== 'struct' && info.kind !== 'array' && info.kind !== 'map' && info.kind !== 'set' && !info.atomic;
      if (isConst && d.init) entry.constNode = {kind: 'var', decl: d, node, ns: f.ns};
      if (isStaticLocal) {
        const hoist = this.jsName('__static_' + (f.jsName || 'fn') + '_' + name);
        entry.js = hoist;
        scope.set(name, entry);
        this.hoisted.push('let ' + hoist + '_init = false, ' + hoist + ';');
        out.push('if (!' + hoist + '_init) { ' + hoist + '_init = true; ' + hoist + ' = ' + this.wrap(value, P.assign) + '; }');
        this.site(node, 'adapted', {row: 'lang.staticLocal', reason: 'static local hoisted to module scope', code: this.code(node)});
        continue;
      }
      if (global) return {value, entry, isConst};
      scope.set(name, entry);
      out.push((isConst ? 'const ' : 'let ') + entry.js + ' = ' + this.wrap(value, P.assign) + ';');
    }
    if (forInit) return out.join(' ').replace(/;\s*(let|const) /g, ', ');
    return out.map(l => ind + l).join('\n');
  }
  arrayInfo(elem, dims) {
    // char/wchar_t buffers are strings.
    if (elem.kind === 'number' && elem.chr) return {kind: 'string', tag: 'string', def: '""', ptr: 0};
    let info = elem;
    for (let i = dims.length - 1; i >= 0; i--) {
      const dim = dims[i];
      const n = dim ? this.constValue(dim, this.current) : undefined;
      const inner = info;
      const def = typeof n === 'number' && n >= 0 && n <= 100000 ? 'Array.from({length: ' + n + '}, () => ' + (inner.def && /^[{\[]/.test(inner.def) ? '(' + inner.def + ')' : (inner.def || 'undefined')) + ')' : '[]';
      info = {kind: 'array', tag: 'array', elem: inner, def, ptr: 0, size: n, array: true};
    }
    return info;
  }
  initValue(d, info, node) {
    const init = d.init;
    if (!init) {
      if (!info) return this.untranslated(node, 'auto without initializer');
      if (info.kind === 'localClass') return this.untranslated(node, 'TTypedClass without a name');
      if (info.noLayout) return this.untranslated(node, 'value of type ' + (info.row ? info.row.id : info.kind) + ' without a known layout', null, info.row ? info.row.id : 'lang.unknown');
      if (info.def === null || info.def === undefined) return this.ex('undefined', P.primary, this.tagOf(info), this.infoExtra(info));
      if (info.kind === 'struct' && info.cls.scriptable && !info.ptr) return this.untranslated(node, 'by-value native IScriptable class ' + info.cls.q);
      if (info.kind === 'struct' && info.cls.ctorCollision && !info.ptr && !info.ref) return this.untranslated(node, 'construction of ' + info.cls.q + ' (several constructors with the same arity)', 'use factory functions');
      return this.ex(info.def, /^[\w$."]+$/.test(info.def) ? P.primary : P.call, this.tagOf(info), this.infoExtra(info));
    }
    // auto x = expr copies the value (also from a function returning a reference); auto& / auto* do not.
    const autoCopy = (n, e) => d.type && !d.type.ref && !d.type.ptr && e.info ? this.copyIfNeeded(n, e, {...e.info, ref: null}) : e;
    if (init.kind === '()') {
      if (!info) return init.args.length === 1 ? autoCopy(init.args[0], this.expr(init.args[0])) : this.untranslated(node, 'auto with constructor arguments');
      return this.constructValue(info, init.args, node);
    }
    const e0 = init.expr;
    if (e0.type === 'InitList') {
      if (!info) return e0.items.length === 1 ? autoCopy(e0.items[0].value, this.expr(e0.items[0].value)) : this.initList(e0, null);
      if (info.kind === 'localClass' || (VALUE_KINDS.has(info.kind) && info.kind !== 'pair' && e0.items.length <= 1 && !e0.items.some(i => typeof i.designator === 'string'))) {
        return e0.items.length ? this.constructValue(info, e0.items.map(i => i.value), node) : this.ex(info.def || 'undefined', P.primary, this.tagOf(info), this.infoExtra(info));
      }
      if (info.kind === 'cname' || info.kind === 'variant') return this.constructValue(info, e0.items.map(i => i.value), node);
      return this.initList(e0, info);
    }
    // T x = expr
    if (info && info.kind === 'cname' && e0.type === 'Str') return this.constructValue(info, [e0], node);
    if (info && info.kind === 'tdbpath' && e0.type === 'Str') return this.ex(JSON.stringify(e0.value), P.primary, 'tdbpath');
    let e = this.expr(e0, {expect: info, asString: info && info.kind === 'string'});
    if (e.tag === 'mapIterPending' || e.untranslated) return e;
    if (e.tag === 'poison') return this.poisonUse(e0, e, 'initialisation from');
    e = info ? this.copyIfNeeded(e0, e, info) : autoCopy(e0, e); // T x = lvalue copies structs and containers
    if (info && info.kind === 'bool' && isNumTag(e)) e = this.ex('!!(' + e.c + ')', P.unary, 'bool');
    if (info && info.kind === 'number' && !info.atomic) e = this.storeInt(e, info, e0);
    if (info && !e.info) e = {...e, info};
    return e;
  }

  // ===================== functions and classes =====================
  enterFunction(key, def, opts = {}) {
    const fr = {key, file: def ? def.file : opts.file, ns: def ? def.ns || [] : opts.ns || [], scopes: [new Map()], cls: opts.cls || null, isStatic: !!opts.isStatic,
      depth: 0, statements: 0, untranslatedStatements: 0, untranslated: 0, warnings: 0, adapted: 0, retInfo: null, jsName: opts.jsName || null, catchVar: null, stmtSites: [], siteStart: this.sites.length};
    // NS::f / Class::m defined out of line: unqualified names are looked up in NS (and Class) first.
    if (def && def.type === 'FuncDef' && def.parts && def.parts.length > 1) fr.ns = [...fr.ns, ...def.parts.slice(0, -1)];
    this.current = fr;
    return fr;
  }
  leaveFunction(fr, def, name, extra = {}) {
    let status = 'translated';
    if (fr.untranslated || fr.warnings || extra.partial) status = 'partial';
    if ((fr.untranslated && fr.statements > 0 && fr.untranslatedStatements >= fr.statements) || extra.untranslated || fr.forceUntranslated) status = 'untranslated';
    this.functions.set(fr.key, {name, file: def ? def.file : fr.file, line: def && def.loc ? def.loc.line : null, status,
      untranslated: fr.untranslated, warnings: fr.warnings, adapted: fr.adapted, statements: fr.statements, untranslatedStatements: fr.untranslatedStatements, ...extra.info});
    this.current = null;
  }
  isNativeSignature(def) {
    return def.params.some(p => this.normName(p.type.name) === 'CStackFrame' && p.type.ptr >= 1);
  }
  // Translates a free function or method definition. Returns JS text (function declaration or method).
  functionCode(def, jsName, opts = {}) {
    // Report key: Class::method (out-of-line definitions already carry the class qualifier), #line for overloads.
    const own = opts.clsName ? (def.isDtor ? '~' + opts.cls.short : (def.parts && def.parts.length ? def.parts[def.parts.length - 1] : def.name || jsName)) : (def.name || jsName);
    let key = (opts.clsName ? opts.clsName + '::' : '') + own;
    if (def.jsSuffix || this.functions.has(key)) key += '#' + def.loc.line;
    const fr = this.enterFunction(key, def, {cls: opts.cls, isStatic: opts.isStatic, jsName});
    if (def.isDtor && opts.cls) fr.ctorCls = opts.cls;
    try {
      if (opts.note) this.warn(def, opts.note);
      if (def.tryBlock || !def.body) {
        const u = this.untranslated(def, def.tryBlock ? 'function-try-block' : 'function without a body');
        return opts.method ? (opts.isStatic ? 'static ' : '') + jsName + '() { ' + u.c + '; }' : 'function ' + jsName + '() { ' + u.c + '; }';
      }
      const scope = fr.scopes[0];
      const native = this.isNativeSignature(def);
      const params = [];
      def.params.forEach((p, i) => {
        if (native) {
          const name = p.name ? p.name.split('::').pop() : '_arg' + i;
          const js = this.localName(name);
          const n = this.normName(p.type.name);
          let entry;
          if (n === 'CStackFrame') entry = {name, js, tag: 'frame'};
          else if (n === 'IScriptable' || n === 'ISerializable') entry = {name, js, tag: 'hostRef'};
          else if (p.type.ptr >= 1) {
            const pointee = this.typeInfo({...p.type, ptr: p.type.ptr - 1}, fr);
            entry = pointee.kind === 'void' ? {name, js, tag: 'rawptr'} : {name, js, tag: this.tagOf(pointee), info: pointee, boxed: true, boxKind: 'ptr', cls: pointee.cls};
          } else entry = {name, js, tag: 'int'};
          scope.set(name, entry);
          params.push(js);
        } else params.push(this.declareParam(p, i, scope));
      });
      if (native) this.site(def, 'adapted', {row: 'fn.create', reason: 'native function signature (aContext, aFrame, aOut, a4): GetParameter reads the impl arguments, *aOut is the return value', code: (def.name || '') + '(...)'});
      fr.retInfo = def.ret ? this.typeInfo(def.ret, fr) : null;
      const body = this.block(def.body, opts.method ? 2 : 1);
      const head = opts.method ? (opts.isStatic ? 'static ' : '') + jsName + '(' + params.join(', ') + ') ' : 'function ' + jsName + '(' + params.join(', ') + ') ';
      const text = head + body;
      // The emitted function must parse on its own; a converter limitation never breaks the whole module.
      const err = jsSyntaxError(opts.method ? '(class { ' + text + '\n})' : '(' + text + '\n)');
      if (err) return this.invalidFunction(def, fr, head, err, opts.method ? 1 : 0);
      return text;
    } finally {
      this.leaveFunction(fr, def, fr.key, {info: {native: this.isNativeSignature(def)}});
    }
  }
  // Replaces a function body that did not produce valid JavaScript by one untranslated call (and its report entries).
  invalidFunction(def, fr, head, err, level) {
    const removed = this.sites.splice(fr.siteStart);
    this.sites.push(...removed.filter(x => x.function !== fr.key));
    fr.untranslated = 0; fr.warnings = 0; fr.adapted = 0;
    const u = this.untranslated(def, 'function body could not be emitted as valid JavaScript (converter limitation: ' + err + ')', 'port this function by hand', 'lang.parse');
    fr.untranslatedStatements = fr.statements;
    fr.forceUntranslated = true;
    return head + '{\n' + pad(level + 1) + u.c + ';\n' + pad(level) + '}';
  }
  classCode(cls) {
    if (cls.scriptable) {
      // Native class declaration: the TTypedClass facade carries it; GetNativeType is dropped.
      const stubs = [];
      for (const [m, defs] of cls.methods) {
        if (m === 'GetNativeType') { this.site(defs[0], 'dropped', {row: 'rtti.TTypedClass', reason: 'GetNativeType dropped (the class facade provides the type)', code: cls.q + '::GetNativeType'}); continue; }
        for (const d of defs) {
          const fr = this.enterFunction(cls.q + '::' + m, d, {});
          const u = this.untranslated(d, 'method of a native IScriptable class', 'register it with cls.RegisterFunction (sdk.rttiSystem) instead');
          this.leaveFunction(fr, d, cls.q + '::' + m, {untranslated: true});
          stubs.push(JSON.stringify(m) + ': () => ' + u.c);
        }
      }
      // Unreachable from translated code (instances come from sdk.rttiSystem); kept so each reported site throws.
      return stubs.length ? '// native IScriptable class ' + commentSafe(cls.q) + ': port its methods to cls.RegisterFunction\nconst ' + cls.js + ' = Object.freeze({' + stubs.join(', ') + '});' : null;
    }
    const lines = [];
    let ext = '';
    let baseCls = null;
    if (cls.bases.length) {
      baseCls = this.lookupClass(cls.bases[0], {ns: cls.ns, file: cls.file});
      if (baseCls) ext = ' extends ' + baseCls.js;
      else {
        // External base: the derived class keeps its own members; anything inherited from the base throws.
        const fr = this.enterFunction(cls.q + '::<bases>', cls.node, {});
        const u = this.untranslated(cls.node, 'external base class ' + cls.bases[0] + ' of ' + cls.q, 'inline the base behaviour');
        this.leaveFunction(fr, cls.node, cls.q + '::<bases>');
        this.helpers.add('poisonBase');
        ext = ' extends ' + u.c.replace(/^__cpp2js\.untranslated\(/, '__cpp2js.poisonBase(');
      }
      if (cls.bases.length > 1) this.warn(cls.node, 'multiple inheritance: only the first base is kept');
    }
    if (cls.hasUnion) this.sites.push({file: cls.file, line: cls.hasUnion.loc ? cls.hasUnion.loc.line : null, kind: 'warning', function: cls.q, row: 'lang.union',
      reason: 'union in ' + cls.q + ': members share storage, every access to a union member is untranslated', code: this.code(cls.hasUnion)});
    lines.push('class ' + cls.js + ext + ' {');
    // Marks plugin structs for __cpp2js.clone (value copies); pointer/reference/handle fields keep their identity.
    lines.push('  static get __cpp2jsStruct() { return true; }');
    const refs = cls.fields.filter(x => !x.static && !x.union).filter(x => {
      const i = this.fieldInfo({cls, field: x});
      return !this.needsClone(i) && !(['number', 'bool', 'string', 'cname', 'tdbpath', 'engineValue', 'optional', 'lock'].includes(i.kind) && !i.ptr && !i.ref);
    }).map(x => this.localName(x.name));
    if (refs.length) lines.push('  static get __cpp2jsRefs() { return ' + JSON.stringify(refs) + '; }');
    // Constructor: field defaults, member initializers, body.
    const fr = this.enterFunction(cls.q + '::<constructor>', cls.ctors[0] || cls.node, {cls, jsName: cls.js});
    fr.ctorCls = cls; // virtual calls during construction bind to this class (see staticBinding)
    let ctorText, ctorCollision = null;
    try {
      const fieldLines = [];
      for (const fl of cls.fields.filter(x => !x.static)) {
        const info = this.fieldInfo({cls, field: fl});
        let v;
        if (fl.init) v = this.initValue({init: fl.init, type: fl.type}, fl.arrayDims && fl.arrayDims.length ? this.arrayInfo(info, fl.arrayDims) : info, fl.node);
        else v = this.initValue({init: null}, fl.arrayDims && fl.arrayDims.length ? this.arrayInfo(info, fl.arrayDims) : info, fl.node);
        if (info.kind === 'lock') continue;
        if (info.kind === 'unknown') this.warn(fl.node, 'field ' + cls.q + '::' + fl.name + ' has an unmapped type (' + (info.reason || 'unknown') + '); it starts as undefined');
        fieldLines.push('this.' + this.localName(fl.name) + ' = ' + this.wrap(v, P.assign) + ';');
      }
      const ctors = cls.ctors.filter(c => c.body || !c.deleted);
      if (ctors.length > 1) {
        const ar = ctors.map(c => c.params.length);
        if (new Set(ar).size !== ar.length) {
          // Overloads told apart only by parameter types: construction throws (never runs several bodies).
          const u = this.untranslated(cls.node, 'several constructors with the same arity in ' + cls.q, 'use factory functions');
          ctorCollision = '  constructor(...__args) {\n    ' + u.c + ';\n  }';
        }
      }
      const branches = [];
      let superArgs = '';
      for (const c of ctors) {
        const scope = new Map();
        fr.scopes.push(scope);
        const params = c.params.map((p, i) => this.declareParam(p, i, scope));
        const inits = [];
        for (const mi of c.inits || []) {
          if (!baseCls && cls.bases.length && (mi.name === cls.bases[0] || mi.name === cls.bases[0].split('::').pop())) { this.warn(c, 'arguments of the external base constructor ' + mi.name + ' are dropped', 'lang.base'); continue; }
          if (baseCls && (mi.name === baseCls.short || mi.name === cls.bases[0])) { superArgs = mi.args.map(a => this.wrap(a.type === 'InitList' ? this.initList(a, null) : this.expr(a), P.assign)).join(', '); continue; }
          const fl = cls.fields.find(x => x.name === mi.name);
          if (!fl) { inits.push(this.untranslated(c, 'member initializer for unknown member ' + mi.name).c + ';'); continue; }
          const info = this.fieldInfo({cls, field: fl});
          const v = mi.args.length === 1 && mi.args[0].type === 'InitList' ? this.initList(mi.args[0], info) : this.constructValue(info, mi.args.map(a => a.type === 'InitList' && a.items.length === 1 ? a.items[0].value : a), c);
          inits.push('this.' + this.localName(fl.name) + ' = ' + this.wrap(v, P.assign) + ';');
        }
        const body = c.body ? this.block(c.body, 4).slice(1, -1).trim() : '';
        fr.scopes.pop();
        branches.push({params, inits, body, argc: c.params.length});
      }
      const inner = [];
      if (ext) inner.push('super(' + superArgs + ');');
      inner.push(...fieldLines);
      let params = '';
      if (branches.length === 1) {
        params = branches[0].params.join(', ');
        inner.push(...branches[0].inits);
        if (branches[0].body) inner.push(branches[0].body.split('\n').map(l => l.replace(/^ {8}/, '')).join('\n'));
      } else if (branches.length > 1) {
        params = '...__args';
        for (const b of branches) inner.push('if (__args.length === ' + b.argc + ') { const [' + b.params.map(p => p.replace(/ = .*/, '')).join(', ') + '] = __args; ' + [...b.inits, b.body].filter(Boolean).join(' ') + ' }');
      }
      ctorText = ctorCollision || '  constructor(' + params + ') {\n' + inner.map(l => '    ' + l).join('\n') + '\n  }';
      const err = jsSyntaxError('(class extends Object {\n' + ctorText + '\n})');
      if (err) ctorText = '  ' + this.invalidFunction(cls.ctors[0] || cls.node, fr, 'constructor(...__args) ', err, 1).replace('{\n', ext ? '{\n    super();\n' : '{\n');
    } finally { this.leaveFunction(fr, cls.ctors[0] || cls.node, cls.q + '::<constructor>', {untranslated: !!ctorCollision}); }
    lines.push(ctorText);
    for (const [m, defs] of cls.methods) {
      for (const d of defs) {
        if (d.pure) { lines.push('  ' + this.localName(m) + (d.jsSuffix || '') + '() { throw new Error("cpp2js: pure virtual ' + cls.q + '::' + m + '"); }'); continue; }
        if (!d.body && !d.tryBlock) continue;
        const isStatic = !!(d.spec && d.spec.static);
        lines.push('  ' + this.functionCode(d, this.localName(m) + (d.jsSuffix || ''), {method: true, cls, isStatic, clsName: cls.q}));
      }
    }
    if (cls.dtor && cls.dtor.body && cls.dtor.body.body.length) {
      lines.push('  ' + this.functionCode(cls.dtor, '__destroy', {method: true, cls, clsName: cls.q,
        note: 'destructor body is not run automatically (garbage collection); call __destroy() explicitly if needed'}));
    }
    for (const op of cls.operators) {
      const opName = String(op.name).split('::').pop();
      const where = {file: op.file || cls.file, line: op.loc ? op.loc.line : null, function: cls.q + '::' + opName, code: this.code(op)};
      if (op.deleted) { this.sites.push({...where, kind: 'warning', row: 'lang.deleted', reason: 'deleted ' + opName + ' (no runtime effect in JS)'}); continue; }
      if (op.defaulted) {
        const eq = /operator\s*==$/.test(opName);
        this.sites.push({...where, kind: eq ? 'adapted' : 'warning', row: eq ? 'lang.defaultedEq' : 'lang.defaulted',
          reason: eq ? 'defaulted operator== becomes a memberwise comparison at each use' : 'defaulted ' + opName + ' (uses other than == and != are untranslated at their site)'});
        continue;
      }
      const fro = this.enterFunction(cls.q + '::' + opName, op, {});
      const u = this.untranslated(op, 'operator overload ' + opName, 'replace operator use with a named method');
      this.leaveFunction(fro, op, cls.q + '::' + opName, {untranslated: true});
      lines.push('  [' + JSON.stringify(opName) + ']() { ' + u.c + '; }');
    }
    lines.push('}');
    return lines.join('\n');
  }
  staticFieldsCode(cls) {
    if (cls.scriptable) return [];
    const out = [];
    for (const fl of cls.fields.filter(x => x.static)) {
      const fr = this.enterFunction('<globals>', fl.node, {file: cls.file, ns: cls.ns});
      try {
        const info = this.fieldInfo({cls, field: fl});
        const v = this.initValue({init: fl.init, type: fl.type}, fl.arrayDims && fl.arrayDims.length ? this.arrayInfo(info, fl.arrayDims) : info, fl.node);
        out.push(cls.js + '.' + this.localName(fl.name) + ' = ' + this.wrap(v, P.assign) + ';');
      } finally { this.globalsDone(fr); }
    }
    return out;
  }
  globalsDone(fr) {
    const g = this.functions.get('<globals>') || {name: '<globals>', file: null, line: null, status: 'translated', untranslated: 0, warnings: 0, adapted: 0, statements: 0, untranslatedStatements: 0};
    g.untranslated += fr.untranslated; g.warnings += fr.warnings; g.adapted += fr.adapted;
    g.statements += fr.statements; g.untranslatedStatements += fr.untranslatedStatements;
    g.status = g.untranslated || g.warnings ? 'partial' : 'translated';
    this.functions.set('<globals>', g);
    this.current = null;
  }
  enumCode(d, local) {
    // Linear in the number of enumerators: the enum record and its items are found through maps.
    const rec = this.enumByNode.get(d) || null;
    const e = d.name ? rec : null;
    const byName = rec ? new Map(rec.items.map(x => [x.name, x])) : new Map();
    const items = [];
    const f = this.current || {ns: d.ns || [], file: d.file, scopes: []};
    // Values are folded in the enum's underlying type (enum class Flag : uint64_t { A = 1ull << 33 } is 2^33).
    const ut = this.enumUnderlying(d, f);
    let next = 0n, nextExpr = null, nextOff = 0;
    for (const it of d.items) {
      let code, val;
      if (it.value) {
        const t = this.constTyped(it.value, f);
        if (t && t.i !== undefined) { val = wrapBig(t.i, ut.bits, ut.unsigned); nextExpr = null; }
        else { const ex = this.current ? this.expr(it.value) : {c: 'undefined'}; nextExpr = ex.c; nextOff = 0; code = ex.c; }
      } else if (nextExpr) { nextOff++; code = '(' + nextExpr + ') + ' + nextOff; }
      else val = next;
      const sym = byName.get(it.name) || null;
      if (val !== undefined) {
        const safe = val >= -MAX_SAFE_BIG && val <= MAX_SAFE_BIG;
        if (safe) code = String(val);
        else {
          code = String(val) + 'n';
          if (this.current) this.warn(d, 'enumerator ' + it.name + ' = ' + String(val) + ' is beyond Number precision: emitted as a BigInt (mixing it with Number arithmetic is untranslated)', 'lang.int64');
        }
        if (sym) { if (safe) { sym.value = Number(val); sym.valueType = ut; } else sym.big = true; }
        next = wrapBig(val + 1n, ut.bits, ut.unsigned);
      }
      items.push({name: it.name, code});
    }
    if (d.name && e) return 'const ' + e.js + ' = Object.freeze({' + items.map(i => this.localName(i.name) + ': ' + i.code).join(', ') + '});';
    return items.map(i => {
      const sym = byName.get(i.name) || this.symbols.get([...(d.ns || []).filter(x => x !== '__anon'), i.name].join('::'));
      return 'const ' + (sym ? sym.js : this.localName(i.name)) + ' = ' + i.code + ';';
    }).join('\n');
  }
}

// ===================== row handlers =====================
const HANDLERS = {
  drop(row, node) { this.use(row, node); return this.ex('void 0', P.unary, 'void', {drop: true}); },
  // std::to_string: integers print as String(x); float/double use the %f format (6 decimals).
  toStringNum(row, node, ctx) {
    const v = ctx.args[0] ? this.expr(ctx.args[0]) : null;
    if (!v) return this.untranslated(node, ctx.name + ' without an argument');
    if (v.untranslated) return v;
    if (v.tag === 'poison') return this.poisonUse(node, v, ctx.name + ' of');
    this.use(row, node);
    if (v.tag === 'float' || (v.info && v.info.kind === 'number' && v.info.float)) return this.ex(this.wrap(v, P.call) + '.toFixed(6)', P.call, 'string');
    if (v.tag === 'bool') return this.ex('String(Number(' + v.c + '))', P.call, 'string');
    if (!isNumTag(v) && !(v.info && v.info.kind === 'number')) this.warn(node, ctx.name + ' of a value of unknown kind printed with String() (floats would need 6 decimals)', 'std.toString');
    return this.ex('String(' + v.c + ')', P.call, 'string');
  },
  identity(row, node, ctx) { this.use(row, node); return ctx.args.length ? this.expr(ctx.args[0]) : this.ex('undefined', P.primary); },
  unavailable(row, node) { return this.unavailable(row, node); },
  field(row, node, ctx) { this.use(row, node); return this.ex(this.wrap(ctx.recv, P.call) + '.' + ctx.name, P.call, row.tag || 'unknown'); },
  constant(row, node, ctx) {
    this.use(row, node);
    const v = row.emit.values[ctx.key];
    if (/^\d+n$/.test(v)) return this.ex(v, P.primary, 'int', {big: true, info: {kind: 'number', tag: 'int', bits: 64, unsigned: true, literal: true}});
    return this.ex(v, /^-/.test(v) ? P.unary : P.primary, row.tag || (v === 'true' || v === 'false' ? 'bool' : 'int'));
  },
  runtimeConstant(row, node, ctx) {
    const key = ctx.key.replace(/^RED4EXT_V1_RUNTIME_VERSION_|^RED4EXT_RUNTIME_/, '');
    const fv = fileVerOf(key);
    if (!fv) return this.untranslated(node, 'unknown runtime version macro ' + ctx.key);
    this.use(row, node);
    return this.ex('Object.freeze(' + fv + ')', P.call, 'fileVer');
  },
  sdkConstant(row, node, ctx) {
    const v = SDK_VERSIONS[ctx.key];
    if (!v) { const m = /^RED4EXT_SDK_(\d+)_(\d+)_(\d+)$/.exec(ctx.key); if (m) return this.ex(JSON.stringify(m.slice(1).join('.')), P.primary, 'string'); return this.untranslated(node, 'unknown SDK version macro ' + ctx.key); }
    this.use(row, node);
    return this.ex(JSON.stringify(v), P.primary, 'string');
  },
  semverObject(row, node, ctx) {
    const f = this.current;
    const vals = ctx.args.map(a => this.constValue(a, f));
    const pre = ctx.args[3] ? prereleaseOf(ctx.args[3]) : 0;
    if (vals.slice(0, 3).some(v => typeof v !== 'number')) {
      const a = ctx.args.map(x => this.expr(x));
      return this.ex('Object.freeze({major: ' + a[0].c + ', minor: ' + a[1].c + ', patch: ' + a[2].c + ', prerelease: {type: ' + (ctx.args[3] ? pre : 0) + ', number: ' + (a[4] ? a[4].c : 0) + '}})', P.call, 'semver');
    }
    return this.ex('Object.freeze({major: ' + vals[0] + ', minor: ' + vals[1] + ', patch: ' + vals[2] + ', prerelease: {type: ' + pre + ', number: ' + (vals[4] || 0) + '}})', P.call, 'semver');
  },
  loggerCall(row, node, ctx) {
    this.use(row, node);
    const args = ctx.args.map((a, i) => this.expr(a, {asString: i === 1}));
    const bad = this.pickBad(args);
    if (bad) return bad;
    let list = args.map(a => this.wrap(a, P.assign));
    if (row.emit.format && ctx.args[1] && ctx.args[1].type === 'Str') {
      const r = rewriteFormat(ctx.args[1].value);
      if (r.error) return this.untranslated(node, 'printf directive ' + r.error + ' has no JS value', 'remove it from the format');
      if (r.pointers.length) {
        this.warn(node, '%p has no meaningful value in JS; printed as "[ptr]"');
        list[1] = JSON.stringify(r.format);
        for (const i of r.pointers) if (list[2 + i] !== undefined) list[2 + i] = '"[ptr]"';
      }
    }
    return this.ex(this.wrap(ctx.recv, P.call) + '.' + ctx.name + '(' + list.join(', ') + ')', P.call, 'void');
  },
  gameStatesAdd(row, node, ctx) {
    this.use(row, node);
    const [h, type, state] = ctx.args;
    const he = this.expr(h), te = this.expr(type);
    let se = state ? this.expr(state) : this.ex('undefined', P.primary);
    if (se.untranslated) return se;
    if (se.tag !== 'gameState') this.warn(node, 'game state argument is not a translated RED4ext::v1::GameState');
    const local = state && state.type === 'Unary' && state.arg.type === 'Name' ? (this.lookupLocal(state.arg.parts[0], this.current) || this.lookupSymbol(state.arg.parts, this.current)) : null;
    const meta = (local && local.meta) || se.meta || {};
    const tv = this.constValue(type, this.current);
    const isShutdown = /Shutdown/.test(this.code(type)) || tv === 3;
    if (meta.hasUpdate && !isShutdown) this.caps.add('runningTicks');
    // nullptr members assigned after construction (state.OnUpdate = nullptr) are dropped here as well.
    return this.ex(this.wrap(ctx.recv, P.call) + '.Add(' + he.c + ', ' + this.wrap(te, P.assign) + ', ' + this.helper('gameState') + '(' + se.c + '))', P.call, 'bool');
  },
  hookAttach(row, node, ctx) {
    const named = this.namedAttach && this.namedAttach.get(ctx.call || node);
    if (!named) return this.unavailable(row, node);
    const nrow = this.index.row('hooking.Attach.named');
    if (!named.detour) return this.untranslated(node, 'named hook without a plain detour function', nrow.js, nrow.id);
    const det = this.expr(named.detour);
    if (det.untranslated) return det;
    this.use(nrow, node);
    const h = this.expr(ctx.args[0]);
    let setter = 'null';
    if (named.original) {
      const o = this.expr(named.original, {lvalue: true});
      if (o.untranslated) return o;
      setter = '__o => ' + o.c + ' = __o';
    }
    return this.ex(this.helper('namedHook') + '(' + [h.c, JSON.stringify(named.className), JSON.stringify(named.methodName), det.c, setter].join(', ') + ')', P.call, 'bool');
  },
  hookDetach(row, node, ctx) {
    const named = this.namedAttach && this.namedAttach.get(ctx.call || node);
    if (!named) return this.unavailable(row, node);
    const nrow = this.index.row('hooking.Detach.named');
    this.use(nrow, node);
    const h = this.expr(ctx.args[0]);
    return this.ex(this.wrap(ctx.recv, P.call) + '.Detach(' + h.c + ', {className: ' + JSON.stringify(named.className) + ', methodName: ' + JSON.stringify(named.methodName) + '})', P.call, 'bool');
  },
  scriptsAdd(row, node, ctx) {
    const [h, p] = ctx.args;
    const he = this.expr(h);
    if (!p || p.type !== 'Str') return this.untranslated(node, 'computed script path', 'sdk.scripts.Add(handle, "assets/' + this.pluginId + '/<file>.redscripts") with the compiled script declared in assets.json', 'scripts.Add');
    this.use(row, node);
    let rel = p.value.replace(/\\/g, '/').replace(/^\.?\//, '').replace(/\/+$/, '');
    if (!rel || rel.split('/').some(s => s === '..' || s === '.')) return this.untranslated(node, 'script path outside the plugin folder', null, 'scripts.Add');
    const compiled = rel.replace(/\.reds$/i, '.redscripts');
    const target = 'assets/' + this.pluginId + '/' + compiled;
    this.scripts.push({file: node.loc.file, line: node.loc.line, source: p.value, target});
    return this.ex(this.wrap(ctx.recv, P.call) + '.Add(' + he.c + ', ' + JSON.stringify(target) + ')', P.call, 'bool');
  },
  registrator(row, node, ctx) {
    this.use(row, node);
    const a = ctx.args.map(x => this.expr(x));
    const bad = this.pickBad(a);
    if (bad) return bad;
    return this.ex('__sdk.rttiSystem.RTTIRegistrator.Add(' + a.map(x => this.wrap(x, P.assign)).join(', ') + ')', P.call, 'bool');
  },
  getClass(row, node, ctx) {
    const na = this.rttiNameArg(ctx.args[0], node);
    if (na.e) return na.e;
    if (na.literal !== undefined) {
      const name = na.literal;
      const local = this.localClassVar(name);
      if (local) { this.use(row, node); return this.ex(local, P.primary, 'localClass', {meta: {name}}); }
      if (name === 'IScriptable') {
        this.site(node, 'adapted', {row: row.id, reason: 'IScriptable is the implicit root of local classes', code: this.code(node)});
        return this.ex(this.helper('engineClass') + '("IScriptable", ' + JSON.stringify(this.where(node)) + ')', P.call, 'engineClass', {meta: {name}});
      }
      const eng = this.index.row('rtti.GetClass.engine');
      this.use(eng, node);
      return this.ex(this.helper('engineClass') + '(' + JSON.stringify(name) + ', ' + JSON.stringify(this.where(node)) + ')', P.call, 'engineClass', {meta: {name}});
    }
    this.use(this.index.row('rtti.GetClass.engine'), node);
    return this.ex(this.helper('getClass') + '(' + na.code + ', ' + JSON.stringify(this.where(node)) + ')', P.call, 'classRef');
  },
  getType(row, node, ctx) {
    const na = this.rttiNameArg(ctx.args[0], node);
    if (na.e) return na.e;
    this.use(row, node);
    if (na.literal !== undefined) return this.ex(this.wrap(ctx.recv, P.call) + '.GetType(' + JSON.stringify(na.literal) + ')', P.call, 'rttiType', {typeName: na.literal});
    return this.ex(this.wrap(ctx.recv, P.call) + '.GetType(' + na.code + ')', P.call, 'rttiType');
  },
  registerType(row, node, ctx) {
    const [c, id] = ctx.args;
    const ce = this.expr(c);
    if (ce.untranslated) return ce;
    if (ce.tag !== 'localClass') return this.untranslated(node, 'RegisterType of a C++-built type (' + ce.tag + ')', 'sdk.rttiSystem.RegisterType({kind:"class"|"enum"|"bitfield", ...})', row.id);
    this.use(row, node);
    let idCode = '';
    if (id) {
      if (id.type === 'Num') this.site(node, 'adapted', {row: row.id, reason: 'literal async type id dropped (RED4ext-MP assigns ids)', code: this.code(id)});
      else { const ie = this.expr(id); idCode = ', ' + ie.c; }
    }
    return this.ex(this.helper('registerType') + '(' + ce.c + idCode + ')', P.call, 'bool');
  },
  facade(row, node, ctx) {
    this.use(row, node);
    if (!ctx.isCall) return this.ex(this.wrap(ctx.recv, P.call) + '.' + ctx.name, P.call, ctx.name === 'parent' ? 'classRef' : ctx.name === 'flags' ? 'flags' : 'unknown');
    const args = ctx.args.map(a => this.expr(a));
    const bad = this.pickBad(args);
    if (bad) return bad;
    const recvTag = this.memberTag(ctx.recv);
    if (recvTag === 'funcBuilder' && (ctx.name === 'SetReturnType' || ctx.name === 'AddParam') && ctx.args[0] && ctx.args[0].type === 'Str') {
      const bm = this.builderMeta(ctx.call.callee.object);
      if (bm && bm.rttiBound && !this.rttiTypeKnown(ctx.args[0].value)) {
        return this.untranslated(node, 'RTTI type "' + ctx.args[0].value + '" is unknown to the RED4ext-MP ' + this.target + ' RTTI registry (sdk.rttiSystem.RegisterFunction would throw "Unknown type")',
          'scalars (Bool, Int32, Float, Double, String, CName, TweakDBID, ...), engine enums, array:<known type>, handle:<class registered by this plugin>, or a TTypedClass of this plugin', 'rtti.unknownType');
      }
    }
    if (recvTag === 'funcBuilder' && (ctx.name === 'SetReturnType' || ctx.name === 'AddParam')) {
      const stub = this.builderStub(ctx.call.callee.object);
      if (stub && ctx.args[0] && ctx.args[0].type === 'Str') {
        const type = ctx.args[0].value, pname = ctx.args[1] && ctx.args[1].type === 'Str' ? ctx.args[1].value : 'arg' + stub.params.length;
        // The stub file is redscript source: only plain names and type names are written into it.
        if (!stubType(type) || (ctx.name === 'AddParam' && !stubName(pname))) {
          if (!stub.invalid) this.warn(node, 'no redscript stub suggested for this native function: the parameter name or type is not a plain identifier', 'fn.engineClassFunction');
          stub.invalid = true;
        } else if (ctx.name === 'SetReturnType') stub.returnType = type;
        else stub.params.push({type, name: pname});
      }
    }
    if ((recvTag === 'engineClass' || recvTag === 'classRef') && ctx.name === 'RegisterFunction') this.use(this.index.row('fn.engineClassFunction'), node);
    let tag = 'unknown';
    if (ctx.name === 'GetFunction') tag = recvTag === 'engineClass' ? 'fnRef' : 'unknownObj';
    if (ctx.name === 'GetProperty') tag = 'unknownObj';
    if (ctx.name === 'RegisterFunction') tag = 'bool';
    if (ctx.name === 'GetName') tag = 'string';
    return this.ex(this.wrap(ctx.recv, P.call) + '.' + ctx.name + '(' + args.map(a => this.wrap(a, P.assign)).join(', ') + ')', P.call, tag);
  },
  createFunction(row, node, ctx) {
    this.use(row, node);
    const kind = ctx.key.startsWith('CGlobal') ? 'global' : ctx.key.startsWith('CClassStatic') ? 'static' : 'member';
    const args = ctx.args.slice();
    let owner = this.ex('null', P.primary);
    if (kind !== 'global') { owner = this.expr(args.shift()); if (owner.untranslated) return owner; }
    if (args.length < 2) return this.untranslated(node, 'unexpected ' + ctx.key + ' arguments');
    const full = this.expr(args[0]), short = args.length >= 3 ? this.expr(args[1]) : full;
    const fnNode = args[args.length - 1];
    const fe = this.expr(fnNode);
    if (fe.untranslated) return fe;
    if (fe.func) {
      const def = fe.func.defs.find(d => d.body);
      if (def && !this.isNativeSignature(def)) this.warn(node, 'registered function does not have the native (aContext, aFrame, aOut, a4) signature');
    }
    // Global builders and functions of a plugin class end in sdk.rttiSystem (types checked against the local
    // registry); engine class functions go to sdk.natives.RegisterClassFunction (type names are not resolved there).
    let meta = {rttiBound: kind === 'global' || owner.tag === 'localClass'};
    if (owner.tag === 'engineClass' && owner.meta && args[0].type === 'Str') {
      const stub = {className: owner.meta.name, methodName: (args.length >= 3 && args[1].type === 'Str' ? args[1].value : args[0].value), static: kind === 'static', params: [], returnType: null, file: node.loc.file, line: node.loc.line};
      // The stub file is redscript source: a class or method name that is not a plain identifier gets no stub.
      if (stubName(stub.className) && stubName(stub.methodName)) this.stubs.push(stub);
      else { stub.invalid = true; this.warn(node, 'no redscript stub suggested for this native function: the class or method name is not a plain identifier', 'fn.engineClassFunction'); }
      meta = {stub, rttiBound: false};
      this.caps.add('nativeFunctionBinding');
    }
    return this.ex(this.helper('createFunction') + '(' + JSON.stringify(kind) + ', ' + owner.c + ', ' + full.c + ', ' + short.c + ', ' + fe.c + ', ' + JSON.stringify(this.where(node)) + ')', P.call, 'funcBuilder', {meta});
  },
  getParameter(row, node, ctx) {
    const [frame, target] = ctx.args;
    const fe = this.expr(frame);
    if (fe.tag !== 'frame') return this.untranslated(node, 'GetParameter outside a native function frame', null, row.id);
    if (!target || target.type !== 'Unary' || target.op !== '&') return this.untranslated(node, 'GetParameter target is not &variable', null, row.id);
    const lv = this.expr(target.arg, {lvalue: true});
    if (lv.untranslated) return lv;
    this.use(row, node);
    this.helpers.add('param');
    return this.ex(lv.c + ' = __cpp2js.param(' + fe.c + ')', P.assign, lv.tag);
  },
  frameCode(row, node, ctx) { return this.unavailable(this.index.row('frame.other'), node, 'read of aFrame->code'); },
  executeGlobalFunction(row, node, ctx) {
    const args = ctx.args.slice();
    if (!args.length) return this.untranslated(node, 'ExecuteGlobalFunction without arguments');
    if (args[0].type !== 'Str') args.shift(); // context form: (context, name, out, args...)
    const nameNode = args.shift();
    if (!nameNode || nameNode.type !== 'Str') return this.untranslated(node, 'ExecuteGlobalFunction with a computed name', 'sdk.natives.ExecuteGlobalFunction("Name", ...args)', row.id);
    const name = nameNode.value.split(';')[0];
    if (name !== nameNode.value) this.site(node, 'adapted', {row: row.id, reason: 'overload signature ";' + nameNode.value.split(';').slice(1).join(';') + '" stripped', code: this.code(nameNode)});
    const outNode = args.shift();
    const rest = [];
    for (const a of args) {
      const e = this.expr(a.type === 'Unary' && a.op === '&' ? a.arg : a);
      if (e.untranslated) return e;
      if (e.tag === 'gameInstance') { this.site(node, 'adapted', {row: row.id, reason: 'ScriptGameInstance argument dropped (CyberMP globals take no game instance; verify live)', code: this.code(a)}); continue; }
      rest.push(this.wrap(e, P.assign));
    }
    this.use(row, node);
    const call = '__sdk.natives.ExecuteGlobalFunction(' + [JSON.stringify(name), ...rest].join(', ') + ')';
    return this.withOut(outNode, call, ctx, node);
  },
  executeFunction(row, node, ctx) {
    const [targetNode, fnNode, outNode, ...restNodes] = ctx.args;
    if (!targetNode || !fnNode) return this.untranslated(node, 'ExecuteFunction with too few arguments');
    const rest = [];
    for (const a of restNodes) {
      const e = this.expr(a.type === 'Unary' && a.op === '&' ? a.arg : a);
      if (e.untranslated) return e;
      if (e.tag === 'gameInstance') continue;
      rest.push(this.wrap(e, P.assign));
    }
    let call;
    if (targetNode.type === 'Str') {
      const cls = targetNode.value;
      if (fnNode.type !== 'Str') return this.untranslated(node, 'static class call with a computed function', null, 'natives.static.unavailable');
      const sysRow = this.index.row('natives.GetSystem');
      if (cls === 'ScriptGameInstance' && /^Get[A-Z]/.test(fnNode.value)) {
        this.use(sysRow, node);
        call = '__sdk.natives.ScriptGameInstance.GetSystem(' + JSON.stringify(fnNode.value.slice(3)) + ')';
      } else if (/System$/.test(cls)) {
        const sys = cls.replace(/^(game|ink|world|vehicle|ui|quest|ai|anim)(?=[A-Z])/, '');
        this.use(sysRow, node, {reason: 'native system class "' + cls + '" resolved through ScriptGameInstance.Get' + sys + '(); verify that getter exists'});
        this.use(row, node);
        call = '__sdk.natives.ExecuteFunction(' + ['__sdk.natives.ScriptGameInstance.GetSystem(' + JSON.stringify(sys) + ')', JSON.stringify(fnNode.value), ...rest].join(', ') + ')';
      } else if (this.index.enabled('natives.ExecuteStaticFunction')) {
        const r = this.index.row('natives.ExecuteStaticFunction');
        this.use(r, node);
        call = '__sdk.natives.ExecuteStaticFunction(' + [JSON.stringify(cls), JSON.stringify(fnNode.value), ...rest].join(', ') + ')';
      } else {
        const u = this.index.row('natives.static.unavailable');
        return this.untranslated(node, u.category + ' ' + cls + '.' + fnNode.value, this.index.future('natives.ExecuteStaticFunction'), u.id);
      }
    } else {
      const t = this.expr(targetNode);
      if (t.untranslated) return t;
      let fname;
      if (fnNode.type === 'Str') fname = JSON.stringify(fnNode.value);
      else { const fe = this.expr(fnNode); if (fe.untranslated) return fe; fname = this.helper('fnName') + '(' + fe.c + ')'; }
      this.use(row, node);
      call = '__sdk.natives.ExecuteFunction(' + [this.wrap(t, P.assign), fname, ...rest].join(', ') + ')';
    }
    return this.withOut(outNode, call, ctx, node);
  },
  fromVariant(row, node, ctx) {
    this.use(row, node);
    const callee = ctx.callee;
    const t = callee && callee.targs && callee.targs[0] && callee.targs[0].kind === 'type' ? callee.targs[0].type : null;
    const v = this.expr(ctx.args[0]);
    if (v.untranslated) return v;
    const inner = t ? this.typeInfo(t, this.current) : null;
    return this.ex('__sdk.natives.Variant.Extract(' + v.c + ')', P.call, 'optional', {info: {kind: 'optional', tag: 'optional', inner}});
  },
  toVariant(row, node, ctx) {
    const callee = ctx.callee;
    const t = callee && callee.targs && callee.targs[0] && callee.targs[0].kind === 'type' ? callee.targs[0].type : null;
    return HANDLERS.variantValue.call(this, ctx.args[0], t, node, row);
  },
  variantValue(valueNode, type, node, row) {
    let t = type;
    let vnode = valueNode;
    if (!t && vnode && vnode.type === 'Cast' && vnode.kind !== 'reinterpret') { t = vnode.targetType; }
    const name = t ? this.rttiName(t, this.current) : null;
    if (!name) return this.untranslated(node, 'Variant of a type without an RTTI name mapping', 'sdk.natives.Variant.Local("<RTTI type>", value)', 'variant.To');
    let v = this.expr(vnode, {asString: name === 'String'});
    if (v.untranslated) return v;
    if (name === 'CName' && v.tag === 'string') v = this.ex('__sdk.hashing.CName.Hash(' + v.c + ')', P.call, 'cname');
    if (/^(Int64|Uint64)$/.test(name)) v = this.ex('String(' + v.c + ')', P.call, 'string');
    this.use(row || this.index.row('variant.type'), node);
    this.caps.add('hashing');
    return this.ex('__sdk.natives.Variant.Local(' + JSON.stringify(name) + ', ' + this.wrap(v, P.assign) + ')', P.call, 'variant', {meta: {typeName: name}});
  },
  variantMember(row, node, ctx) {
    const recv = ctx.recv;
    if (ctx.name === 'Get') { this.use(row, node); return this.ex('__sdk.natives.Variant.Extract(' + recv.c + ')', P.call, 'optional'); }
    if (ctx.name === 'IsEmpty') return this.ex('(' + recv.c + ' == null)', P.primary, 'bool');
    if (ctx.name === 'Set') {
      const callee = ctx.call.callee;
      const t = callee.targs && callee.targs[0] && callee.targs[0].kind === 'type' ? callee.targs[0].type : null;
      const v = HANDLERS.variantValue.call(this, ctx.args[0], t, node, row);
      if (v.untranslated) return v;
      return this.ex(recv.c + ' = ' + v.c, P.assign, 'variant');
    }
    if (ctx.name === 'GetType') return this.ex(this.wrap(recv, P.call) + '.typeName', P.call, 'string');
    return this.untranslated(node, 'Variant member ' + ctx.name);
  },
  cnameMember(row, node, ctx) {
    this.use(row, node);
    const r = ctx.recv;
    if (ctx.name === 'ToString') return this.ex('__sdk.hashing.namePool.Get(' + r.c + ')', P.call, 'string');
    if (ctx.name === 'IsNone') return this.ex('__sdk.hashing.CName.IsNone(' + r.c + ')', P.call, 'bool');
    return r;
  },
  tweakDBID(row, node, ctx) {
    const a = ctx.args;
    if (a.length === 1 && a[0].type === 'Str') { this.use(row, node); return this.ex(JSON.stringify(a[0].value), P.primary, 'tdbpath'); }
    if (a.length === 2 && a[0].type === 'Str' && a[1].type === 'Str') { this.use(row, node); return this.ex(JSON.stringify(a[0].value + a[1].value), P.primary, 'tdbpath'); }
    if (a.length === 1) {
      const e = this.expr(a[0]);
      if (e.untranslated) return e;
      if (e.tag === 'string' || e.tag === 'tdbpath') { this.use(row, node); return {...e, tag: 'tdbpath'}; }
      this.use(row, node);
      return this.ex('__sdk.hashing.TweakDBID.FromU64(' + e.c + ')', P.call, 'tdbhash');
    }
    return this.untranslated(node, 'TweakDBID constructor form', 'sdk.hashing.TweakDBID.Append(base, ".suffix")', row.id);
  },
  crc32(row, node, ctx) {
    const a = ctx.args.map(x => this.expr(x));
    const bad = this.pickBad(a);
    if (bad) return bad;
    if (a[0] && a[0].tag === 'string' && a.length <= 2) { this.use(row, node); return this.ex('__sdk.hashing.CRC32(' + a.map(x => this.wrap(x, P.assign)).join(', ') + ')', P.call, 'int'); }
    return this.untranslated(node, 'CRC32 over a raw byte buffer', 'sdk.hashing.CRC32(string, seed)', row.id);
  },
  tweakdbCall(row, node, ctx) {
    this.use(row, node);
    const recv = this.wrap(ctx.recv, P.call);
    const path = n => {
      if (!n) return 'undefined';
      if (n.type === 'Call' && n.callee.type === 'Name' && this.normName(n.callee.name) === 'TweakDBID' && n.args.length === 1 && n.args[0].type === 'Str') return JSON.stringify(n.args[0].value);
      const e = this.expr(n);
      if (e.tag === 'tdbhash') { this.caps.add('tweakDB'); return '__sdk.game.hashes.fromTweakdbid(' + e.c + ')'; }
      if (e.tag !== 'tdbpath' && e.tag !== 'string') this.warn(n, 'TweakDB id of unknown kind passed unchanged (record path expected)');
      return e.c;
    };
    const typeName = n => {
      if (n && n.type === 'Call' && n.callee.type === 'Member' && n.callee.name === 'GetType' && n.args[0] && n.args[0].type === 'Str') return JSON.stringify(n.args[0].value);
      if (n && n.type === 'Str') return JSON.stringify(n.value);
      return null;
    };
    switch (ctx.name) {
      case 'GetFlatValue': return this.ex(recv + '.GetFlatValue(' + path(ctx.args[0]) + ')', P.call, 'tdbFlat', {path: path(ctx.args[0])});
      case 'GetValue': case 'GetRecord': case 'TryGetRecord': case 'Query': case 'TryQuery': case 'UpdateRecord':
        return this.ex(recv + '.' + ctx.name + '(' + path(ctx.args[0]) + ')', P.call, ctx.name === 'Query' ? 'array' : 'unknown');
      case 'TryGetValue': {
        if (ctx.args.length < 2) return this.ex(recv + '.TryGetValue(' + path(ctx.args[0]) + ')', P.call, 'unknown');
        const out = this.expr(ctx.args[1].type === 'Unary' && ctx.args[1].op === '&' ? ctx.args[1].arg : ctx.args[1], {lvalue: true});
        return this.ex('(() => { const __r = ' + recv + '.TryGetValue(' + path(ctx.args[0]) + '); if (__r.ok) ' + out.c + ' = __r.value; return __r.ok; })()', P.call, 'bool');
      }
      case 'GetRecordsByType': {
        const t = typeName(ctx.args[0]);
        if (!t) return this.untranslated(node, 'GetRecordsByType with a computed type', 'sdk.natives.TweakDB.GetRecordsByType("gamedataX_Record")', row.id);
        return this.ex(recv + '.GetRecordsByType(' + t + ')', P.call, 'array');
      }
      case 'CreateRecord': {
        const t = typeName(ctx.args[1]);
        if (!t) return this.untranslated(node, 'CreateRecord with a computed record type', 'sdk.natives.TweakDB.CreateRecord(path, "gamedataX_Record")', row.id);
        return this.ex(recv + '.CreateRecord(' + path(ctx.args[0]) + ', ' + t + ')', P.call, 'bool');
      }
      default: return this.untranslated(node, 'TweakDB.' + ctx.name, null, row.id);
    }
  },
  tdbFlatValue(row, node, ctx) { this.use(row, node); return {...ctx.recv, c: ctx.recv.c, tag: 'tdbFlat'}; },
  handleMember(row, node, ctx) {
    this.use(row, node);
    const r = ctx.recv;
    if (['instance', 'GetPtr', 'get', 'Lock'].includes(ctx.name)) return {...r, tag: 'hostRef'};
    if (ctx.name === 'Expired') return this.ex(this.wrap(r, P.eq) + ' == null', P.eq, 'bool');
    if (ctx.name === 'Reset') return this.ex(r.c + ' = null', P.assign, 'void');
    return this.untranslated(node, 'Handle member ' + ctx.name);
  },
  stringMember(row, node, ctx) {
    const r = ctx.recv, n = ctx.name;
    const a = () => ctx.args.map(x => this.expr(x, {asString: true}));
    const R = this.wrap(r, P.call);
    switch (n) {
      case 'size': case 'length':
        this.use(row, node);
        if (this.nonAscii && !(r.info && r.info.wide)) this.warn(node, 'std::string ' + n + '() counts UTF-16 code units in JS; C++ counts UTF-8 bytes (the plugin has non-ASCII string literals, where the two differ)', 'lang.utf16');
        return this.ex(R + '.length', P.call, 'int', {info: SIZE_INFO});
      case 'Length': this.use(row, node); return this.ex(this.helper('utf8Length') + '(' + r.c + ')', P.call, 'int');
      case 'empty': return this.ex(R + '.length === 0', P.eq, 'bool');
      case 'c_str': case 'data': case 'ToString': return r;
      case 'substr': case 'find': case 'rfind': {
        // npos (-1 in JS) as the length (substr) or start position (find / rfind) means "to the end".
        if (n !== 'substr' && ctx.args.length > 2) return this.untranslated(node, 'string ' + n + ' with a character count', 'compare s.substr(pos, n) explicitly');
        const v = a();
        const bad = this.pickBad(v);
        if (bad) return bad;
        const list = v.map(x => this.wrap(x, P.assign));
        if (ctx.args[1]) {
          const cv = this.constValue(ctx.args[1], this.current);
          if (isNposNode(ctx.args[1]) || cv === -1) list.length = 1;
          else if (!(typeof cv === 'number' && cv >= 0)) list[1] = this.helper('npos') + '(' + v[1].c + ')';
        }
        const js = n === 'substr' ? 'substr' : n === 'find' ? 'indexOf' : 'lastIndexOf';
        // substr(pos > size()) throws std::out_of_range; a constant 0 position cannot.
        if (n === 'substr' && list.length && this.constValue(ctx.args[0], this.current) !== 0) return this.ex(this.helper('substr') + '(' + [r.c, ...list].join(', ') + ')', P.call, 'string');
        return this.ex(R + '.' + js + '(' + list.join(', ') + ')', P.call, n === 'substr' ? 'string' : 'int', n === 'substr' ? {} : {info: NPOS_INFO});
      }
      case 'starts_with': return this.ex(R + '.startsWith(' + a()[0].c + ')', P.call, 'bool');
      case 'ends_with': return this.ex(R + '.endsWith(' + a()[0].c + ')', P.call, 'bool');
      case 'contains': return this.ex(R + '.includes(' + a()[0].c + ')', P.call, 'bool');
      case 'push_back': case 'append': {
        const args = ctx.args;
        const v = a();
        const bad = this.pickBad(v);
        if (bad) return bad;
        const add = c => this.ex(r.c + ' += ' + c, P.assign, 'string');
        // push_back(c) / append(c): a character. An integer value (int arithmetic such as '0' + d, the result of
        // tolower / toupper, a literal 65) is the character with that code, never its decimal text.
        if (args.length === 1) {
          const ch = this.charFrom(v[0], args[0], node);
          return ch.untranslated ? ch : add(this.wrap(ch, P.assign));
        }
        if (n === 'append' && args.length === 2) {
          const cnt = this.expr(args[0]);
          if (cnt.untranslated) return cnt;
          // append(count, ch): ch repeated count times.
          if (isIntTag(cnt) && cnt.tag !== 'string') {
            const ch = this.charFrom(v[1], args[1], node);
            if (ch.untranslated) return ch;
            return add(this.wrap(ch, P.call) + '.repeat(' + this.wrap(cnt, P.assign) + ')');
          }
          // append(ptr, n): the first n characters.
          if (v[0].tag === 'string' && isIntTag(this.expr(args[1]))) return add(this.wrap(v[0], P.call) + '.slice(0, ' + this.wrap(this.expr(args[1]), P.assign) + ')');
        }
        if (n === 'append' && args.length === 3 && v[0].tag === 'string') {
          // append(str, pos, n): str.substr(pos, n) (n may be npos; pos > size() throws std::out_of_range).
          const pos = this.expr(args[1]), len = this.expr(args[2]);
          if (pos.untranslated) return pos;
          if (len.untranslated) return len;
          const cv = this.constValue(args[2], this.current);
          const lenCode = isNposNode(args[2]) || cv === -1 ? null : typeof cv === 'number' && cv >= 0 ? len.c : this.helper('npos') + '(' + len.c + ')';
          return add(this.helper('substr') + '(' + [v[0].c, pos.c, ...(lenCode === null ? [] : [lenCode])].join(', ') + ')');
        }
        return this.untranslated(node, 'std::string ' + n + ' with ' + args.length + ' argument(s) of these kinds', 's += ... with substr / slice / repeat');
      }
      case 'pop_back': return this.ex(r.c + ' = ' + R + '.slice(0, -1)', P.assign, 'void');
      case 'clear': return this.ex(r.c + ' = ""', P.assign, 'void');
      case 'compare': {
        // compare(str) and compare(pos, len, str) only; other overloads are not guessed.
        const cmp = (x, y) => this.ex('((__a, __b) => (__a < __b ? -1 : __a > __b ? 1 : 0))(' + x + ', ' + y + ')', P.call, 'int');
        if (ctx.args.length === 1) {
          const v = this.expr(ctx.args[0], {asString: true});
          if (v.untranslated) return v;
          if (v.tag !== 'string') return this.untranslated(node, 'std::string compare with a value of kind ' + v.tag, 'compare two strings');
          return cmp(r.c, this.wrap(v, P.assign));
        }
        if (ctx.args.length === 3) {
          const pos = this.expr(ctx.args[0]), len = this.expr(ctx.args[1]), v = this.expr(ctx.args[2], {asString: true});
          const bad = this.pickBad([pos, len, v]);
          if (bad) return bad;
          if (!isIntTag(pos) || !isIntTag(len) || v.tag !== 'string') return this.untranslated(node, 'std::string compare(pos, len, str) with operands of unexpected kinds', 's.substr(pos, len) compared with str');
          const cv = this.constValue(ctx.args[1], this.current);
          const lenCode = isNposNode(ctx.args[1]) || cv === -1 ? null : typeof cv === 'number' && cv >= 0 ? len.c : this.helper('npos') + '(' + len.c + ')';
          return cmp(this.helper('substr') + '(' + [r.c, pos.c, ...(lenCode === null ? [] : [lenCode])].join(', ') + ')', this.wrap(v, P.assign));
        }
        return this.untranslated(node, 'std::string compare with ' + ctx.args.length + ' arguments', 's.substr(pos, len) compared with str.substr(pos2, len2)');
      }
      // Characters are numbers (char codes) except where a string is expected.
      case 'front': return ctx.opts && ctx.opts.asString ? this.ex(R + '.charAt(0)', P.call, 'string') : this.charCode(r, '0');
      case 'back': return ctx.opts && ctx.opts.asString ? this.ex(R + '.charAt(' + R + '.length - 1)', P.call, 'string') : this.charCode(r, R + '.length - 1');
      case 'at': {
        const i = this.expr(ctx.args[0]);
        if (i.untranslated) return i;
        const chk = this.helper('at') + '(' + R + ', ' + i.c + ')'; // throws std::out_of_range like at()
        return ctx.opts && ctx.opts.asString ? this.ex(chk, P.call, 'string') : this.ex(chk + '.charCodeAt(0)', P.call, 'int', {info: CHAR_INFO});
      }
      default: return this.untranslated(node, 'string member ' + n, 'String.prototype methods');
    }
  },
  arrayMember(row, node, ctx) {
    const r = ctx.recv, n = ctx.name, R = this.wrap(r, P.call);
    const elem = r.info && r.info.elem;
    const args = () => ctx.args.map(x => x.type === 'InitList' ? this.initList(x, elem) : this.expr(x, {expect: elem, asString: !!(elem && elem.kind === 'string')}));
    switch (n) {
      case 'push_back': case 'PushBack': case 'emplace_back': case 'EmplaceBack': {
        let v;
        const emplace = n === 'emplace_back' || n === 'EmplaceBack';
        const known = elem && elem.kind !== 'unknown' && elem.kind !== 'auto';
        const valueStruct = known && elem.kind === 'struct' && !elem.ptr && !elem.smart && !elem.ref;
        if (emplace && known && elem.kind === 'struct' && !valueStruct) {
          // Vector of pointers / smart pointers: one argument is the pointer itself (pushed as is, never copied or
          // used to construct the pointee); several arguments construct the pointee like make_shared (smart only).
          if (ctx.args.length === 1) { v = this.expr(ctx.args[0], {expect: elem}); if (!v.untranslated) v = this.copyIfNeeded(ctx.args[0], v, elem); }
          else if (elem.smart && ctx.args.length > 1) v = this.newPluginObject(elem.cls, ctx.args, node);
          else return this.untranslated(node, n + ' with ' + ctx.args.length + ' argument(s) into a vector of raw pointers', 'push the pointer: arr.push(p)');
          if (v.untranslated) return v;
          return this.ex(R + '.push(' + this.wrap(v, P.assign) + ')', P.call, 'void');
        }
        if (emplace && valueStruct) {
          // The arguments construct the element (one argument of the element's own class copies it).
          const one = ctx.args.length === 1 ? this.probe(() => this.expr(ctx.args[0])) : null;
          if (one && one.tag === 'struct' && one.cls === elem.cls) { v = args()[0]; if (!v.untranslated) v = this.copyIfNeeded(ctx.args[0], v, elem); }
          else v = this.newPluginObject(elem.cls, ctx.args, node);
        } else if (emplace && ctx.args.length !== 1) {
          // emplace_back(a, b) constructs T(a, b) like T x(a, b): pair -> [a, b], string(n, c) -> repeat, ...
          if (!known) return this.untranslated(node, n + ' with ' + ctx.args.length + ' constructor argument(s) for an element of unknown type', 'push the constructed value: arr.push(value)');
          v = ctx.args.length ? this.constructValue(elem, ctx.args, node) : this.ex(elem.def || 'undefined', /^[\w$."]+$/.test(elem.def || 'undefined') ? P.primary : P.call, this.tagOf(elem));
        } else v = args()[0] || this.ex(elem && elem.def ? elem.def : 'undefined', P.primary);
        if (v.untranslated) return v;
        if (ctx.args.length === 1 && !(emplace && valueStruct)) v =this.storeInt(this.copyIfNeeded(ctx.args[0], v, elem), elem, ctx.args[0]);
        return this.ex(R + '.push(' + this.wrap(v, P.assign) + ')', P.call, 'void');
      }
      case 'pop_back': return this.ex(R + '.pop()', P.call, 'void');
      case 'size': case 'Size': return this.ex(R + '.length', P.call, 'int', {info: SIZE_INFO});
      case 'empty': case 'IsEmpty': return this.ex(R + '.length === 0', P.eq, 'bool');
      case 'clear': case 'Clear': return this.ex(R + '.length = 0', P.assign, 'void');
      case 'front': return this.ex(R + '[0]', P.call, elem ? this.tagOf(elem) : 'unknown', elem ? this.infoExtra(elem) : {});
      case 'back': return this.ex(R + '[' + R + '.length - 1]', P.call, elem ? this.tagOf(elem) : 'unknown', elem ? this.infoExtra(elem) : {});
      case 'reserve': case 'Reserve': case 'shrink_to_fit': this.use(row, node); return this.ex('void 0', P.unary, 'void', {drop: true});
      case 'at': return this.ex(this.helper('at') + '(' + r.c + ', ' + this.expr(ctx.args[0]).c + ')', P.call, elem ? this.tagOf(elem) : 'unknown', elem ? this.infoExtra(elem) : {});
      case 'contains': case 'Contains': return this.ex(R + '.includes(' + args()[0].c + ')', P.call, 'bool');
      case 'IndexOf': case 'Find': return this.ex(R + '.indexOf(' + args()[0].c + ')', P.call, 'int');
      case 'resize': case 'Resize': {
        const v = ctx.args.map(x => this.expr(x));
        const def = v[1] ? v[1].c : (elem && elem.def ? elem.def : 'undefined');
        return this.ex(this.helper('resize') + '(' + r.c + ', ' + v[0].c + ', () => ' + (/^[{]/.test(def) ? '(' + def + ')' : def) + ')', P.call, 'void');
      }
      case 'RemoveAt': return this.ex(R + '.splice(' + this.expr(ctx.args[0]).c + ', 1)', P.call, 'void');
      case 'fill': {
        // std::array::fill(v): every element becomes a copy of v (structs and containers are cloned per element).
        if (ctx.args.length !== 1) return this.untranslated(node, 'fill with ' + ctx.args.length + ' arguments');
        const v = args()[0];
        if (v.untranslated) return v;
        if (this.needsClone(elem)) return this.ex('((__v, __a) => { for (let __i = 0; __i < __a.length; __i++) __a[__i] = ' + this.helper('clone') + '(__v); })(' + this.wrap(v, P.assign) + ', ' + r.c + ')', P.call, 'void');
        return this.ex(R + '.fill(' + this.wrap(this.storeInt(v, elem, ctx.args[0]), P.assign) + ')', P.call, 'void');
      }
      case 'erase': {
        const a0 = ctx.args[0];
        if (ctx.args.length === 1 && a0.type === 'Binary' && a0.op === '+' && a0.left.type === 'Call' && a0.left.callee.type === 'Member' && a0.left.callee.name === 'begin' && this.code(a0.left.callee.object) === this.code(ctx.call.callee.object)) {
          return this.ex(this.helper('erase') + '(' + r.c + ', ' + this.expr(a0.right).c + ')', P.call, 'int');
        }
        if (ctx.args.length === 1 && a0.type === 'Call' && a0.callee.type === 'Member' && a0.callee.name === 'begin') return this.ex(this.helper('erase') + '(' + r.c + ', 0)', P.call, 'int');
        return this.untranslated(node, 'vector::erase with iterators', 'arr.splice(index, count)');
      }
      default: return this.untranslated(node, 'container member ' + n + ' (iterators)', 'Array methods (indexOf / splice / find)');
    }
  },
  mapMember(row, node, ctx) {
    const r = ctx.recv, n = ctx.name, R = this.wrap(r, P.call);
    const a = () => ctx.args.map(x => this.expr(x));
    const val = r.info && r.info.val;
    switch (n) {
      case 'count': return this.ex('(' + R + '.has(' + a()[0].c + ') ? 1 : 0)', P.primary, 'int');
      case 'contains': return this.ex(R + '.has(' + a()[0].c + ')', P.call, 'bool');
      case 'erase': case 'Remove': return this.ex(R + '.delete(' + a()[0].c + ')', P.call, 'bool');
      case 'size': case 'Size': return this.ex(R + '.size', P.call, 'int', {info: SIZE_INFO});
      case 'empty': return this.ex(R + '.size === 0', P.eq, 'bool');
      case 'clear': case 'Clear': return this.ex(R + '.clear()', P.call, 'void');
      case 'at': return this.ex(this.helper('at') + '(' + r.c + ', ' + a()[0].c + ')', P.call, val ? this.tagOf(val) : 'unknown', val ? this.infoExtra(val) : {});
      case 'Get': this.warn(node, 'HashMap::Get returns the value (undefined when missing) instead of a pointer'); return this.ex(R + '.get(' + a()[0].c + ')', P.call, val ? this.tagOf(val) : 'unknown', val ? this.infoExtra(val) : {});
      case 'insert_or_assign': case 'InsertOrAssign': { const v = a(); return this.ex(R + '.set(' + v[0].c + ', ' + this.wrap(this.copyIfNeeded(ctx.args[1], v[1], val), P.assign) + ')', P.call, 'void'); }
      case 'insert': case 'emplace': case 'try_emplace': case 'Insert': case 'Emplace': {
        let k, v;
        if (ctx.args.length === 1 && ctx.args[0].type === 'InitList' && ctx.args[0].items.length === 2) { k = this.expr(ctx.args[0].items[0].value); v = this.copyIfNeeded(ctx.args[0].items[1].value, this.expr(ctx.args[0].items[1].value, {expect: val}), val); }
        else if (ctx.args.length === 1 && ctx.args[0].type === 'Call' && /make_pair$/.test(ctx.args[0].callee.name || '')) { k = this.expr(ctx.args[0].args[0]); v = this.copyIfNeeded(ctx.args[0].args[1], this.expr(ctx.args[0].args[1], {expect: val}), val); }
        else if (ctx.args.length === 2) { const x = a(); k = x[0]; v = this.copyIfNeeded(ctx.args[1], x[1], val); }
        else return this.untranslated(node, 'map insert form', 'm.set(key, value)');
        if (k.untranslated) return k;
        if (v.untranslated) return v;
        return this.ex('(' + R + '.has(' + k.c + ') ? false : (' + R + '.set(' + k.c + ', ' + this.wrap(v, P.assign) + '), true))', P.primary, 'bool');
      }
      case 'find': {
        // auto it = m.find(k): the iterator becomes the key; it->second / it != m.end() are rewritten.
        const k = a()[0];
        return this.ex(k.c, k.p, 'mapIterPending', {mapCode: R, valTag: val ? this.tagOf(val) : 'unknown'});
      }
      default: return this.untranslated(node, 'map member ' + n + ' (iterators)', 'Map methods');
    }
  },
  setMember(row, node, ctx) {
    const r = ctx.recv, n = ctx.name, R = this.wrap(r, P.call);
    const a = () => ctx.args.map(x => this.expr(x));
    switch (n) {
      case 'insert': case 'emplace': {
        if (ctx.args.length !== 1) return this.untranslated(node, 'set ' + n + ' with ' + ctx.args.length + ' arguments (constructor arguments or iterators)', 's.add(value)');
        return this.ex(R + '.add(' + a()[0].c + ')', P.call, 'void');
      }
      case 'count': return this.ex('(' + R + '.has(' + a()[0].c + ') ? 1 : 0)', P.primary, 'int');
      case 'contains': return this.ex(R + '.has(' + a()[0].c + ')', P.call, 'bool');
      case 'erase': return this.ex(R + '.delete(' + a()[0].c + ')', P.call, 'bool');
      case 'size': return this.ex(R + '.size', P.call, 'int', {info: SIZE_INFO});
      case 'empty': return this.ex(R + '.size === 0', P.eq, 'bool');
      case 'clear': return this.ex(R + '.clear()', P.call, 'void');
      default: return this.untranslated(node, 'set member ' + n + ' (iterators)', 'Set methods');
    }
  },
  optionalMember(row, node, ctx) {
    const r = ctx.recv;
    switch (ctx.name) {
      case 'has_value': return this.ex(this.wrap(r, P.eq + 1) + ' !== undefined', P.eq, 'bool');
      case 'value': return this.ex(this.helper('value') + '(' + r.c + ')', P.call, r.info && r.info.inner ? this.tagOf(r.info.inner) : 'unknown');
      case 'value_or': return this.ex(this.wrap(r, P.or + 1) + ' ?? ' + this.wrap(this.expr(ctx.args[0]), P.or + 1), P.or, 'unknown');
      case 'reset': return this.ex(r.c + ' = undefined', P.assign, 'void');
      case 'emplace': {
        const inner = r.info && r.info.inner;
        if (ctx.args.length !== 1 && !(inner && inner.kind !== 'unknown')) return this.untranslated(node, 'optional emplace with ' + ctx.args.length + ' constructor arguments for a value of unknown type', 'o = value');
        const v = ctx.args.length === 1 ? this.expr(ctx.args[0]) : this.constructValue(inner, ctx.args, node);
        if (v.untranslated) return v;
        return this.ex(r.c + ' = ' + this.wrap(v, P.assign), P.assign, 'unknown');
      }
      default: return this.untranslated(node, 'optional member ' + ctx.name);
    }
  },
  pairMember(row, node, ctx) {
    const r = ctx.recv;
    const i = ctx.name === 'first' ? 0 : 1;
    const part = r.info && r.info.parts ? r.info.parts[i] : null;
    return this.ex(this.wrap(r, P.call) + '[' + i + ']', P.call, part ? this.tagOf(part) : 'unknown', part ? this.infoExtra(part) : {});
  },
  atomicMember(row, node, ctx) {
    this.use(row, node);
    const r = ctx.recv;
    const v = ctx.args[0] && !/^compare_exchange/.test(ctx.name) ? this.expr(ctx.args[0]) : null;
    switch (ctx.name) {
      case 'load': return {...r};
      case 'store': return this.ex(r.c + ' = ' + this.wrap(v, P.assign), P.assign, r.tag);
      case 'fetch_add': return this.ex('(' + r.c + ' += ' + this.wrap(v, P.assign) + ') - ' + this.wrap(v, P.mul), P.add, r.tag);
      case 'fetch_sub': return this.ex('(' + r.c + ' -= ' + this.wrap(v, P.assign) + ') + ' + this.wrap(v, P.mul), P.add, r.tag);
      case 'exchange': return this.ex(this.helper('xchg') + '(() => ' + r.c + ', __v => ' + r.c + ' = __v, ' + this.wrap(v, P.assign) + ')', P.call, r.tag);
      case 'fetch_or': return this.ex(this.helper('xchg') + '(() => ' + r.c + ', __v => ' + r.c + ' = __v, ' + this.wrap(r, P.bor) + ' | ' + this.wrap(v, P.bor + 1) + ')', P.call, r.tag);
      case 'compare_exchange_strong': case 'compare_exchange_weak': {
        const exp = this.expr(ctx.args[0], {lvalue: true}), des = this.expr(ctx.args[1]);
        return this.ex('(' + r.c + ' === ' + this.wrap(exp, P.eq + 1) + ' ? (' + r.c + ' = ' + this.wrap(des, P.assign) + ', true) : (' + exp.c + ' = ' + r.c + ', false))', P.primary, 'bool');
      }
      case 'fetch_and': return this.ex(this.helper('xchg') + '(() => ' + r.c + ', __v => ' + r.c + ' = __v, ' + this.wrap(r, P.band) + ' & ' + this.wrap(v, P.band + 1) + ')', P.call, r.tag);
      default: return this.untranslated(node, 'atomic member ' + ctx.name);
    }
  },
  lockMember(row, node, ctx) {
    this.use(row, node);
    if (ctx.name === 'try_lock') return this.ex('true', P.primary, 'bool');
    return this.ex('void 0', P.unary, 'void', {drop: true});
  },
  manipulator(row, node) { return this.untranslated(node, 'stream manipulator outside a std::cout chain'); },
  math(row, node, ctx) {
    this.use(row, node);
    const name = ctx.name.replace(/f$/, '').replace(/^std::/, '');
    const map = {abs: 'Math.abs', fabs: 'Math.abs', floor: 'Math.floor', ceil: 'Math.ceil', sqrt: 'Math.sqrt', pow: 'Math.pow', sin: 'Math.sin', cos: 'Math.cos', tan: 'Math.tan',
      atan2: 'Math.atan2', atan: 'Math.atan', asin: 'Math.asin', acos: 'Math.acos', exp: 'Math.exp', log: 'Math.log', log10: 'Math.log10', trunc: 'Math.trunc', hypot: 'Math.hypot', min: 'Math.min', max: 'Math.max'};
    let argNodes = ctx.args;
    if (name === 'min' || name === 'max') {
      const list = argNodes[0] && argNodes[0].type === 'InitList';
      // std::min(a, b, comp) / std::min({...}, comp): the comparator decides the order.
      if ((list && argNodes.length > 1) || (!list && argNodes.length > 2)) return this.untranslated(node, 'std::' + name + ' with a comparator', 'reduce the values with the comparator: arr.reduce((m, x) => comp(x, m) ? x : m)');
      if (list) argNodes = argNodes[0].items.map(i => i.value); // std::min({a, b, c}) -> Math.min(a, b, c)
    }
    const a = argNodes.map(x => this.expr(x));
    const bad = this.pickBad(a);
    if (bad) return bad;
    const args = a.map(x => this.wrap(x, P.assign)).join(', ');
    if (name === 'round') return this.ex('Math.sign(' + a[0].c + ') * Math.round(Math.abs(' + a[0].c + '))', P.mul, 'float');
    const fn = map[name] || map[ctx.name];
    if (!fn) return this.untranslated(node, 'math function ' + ctx.name);
    const tag = (name === 'min' || name === 'max' || name === 'abs') && a.every(isIntTag) ? 'int' : 'float';
    return this.ex(fn + '(' + args + ')', P.call, tag);
  },
  parseNumber(row, node, ctx) {
    this.use(row, node);
    const a = ctx.args.map(x => this.expr(x));
    const name = ctx.name.replace(/^std::/, '');
    if (/^(atoi|atol|_wtoi)$/.test(name)) return this.ex('(parseInt(' + a[0].c + ', 10) || 0)', P.primary, 'int');
    if (name === 'atof') return this.ex('(parseFloat(' + a[0].c + ') || 0)', P.primary, 'float');
    if (/^(stof|stod)$/.test(name)) return this.ex(this.helper('stof') + '(' + a[0].c + ')', P.call, 'float');
    if (/^strto/.test(name)) return this.untranslated(node, name + ' with an end pointer', '__cpp2js.stoi(s, base)');
    const base = ctx.args[2] ? ', ' + a[2].c : '';
    if (ctx.args[1] && ctx.args[1].type !== 'Null') return this.untranslated(node, name + ' with a position out-parameter');
    const kind = {stoi: 'i32', stol: 'i32', stoll: 'i64', stoul: 'u32', stoull: 'u64'}[name] || 'i32';
    return this.ex(this.helper('stoi') + '(' + a[0].c + (base || kind !== 'i32' ? (base || ', 10') + ', ' + JSON.stringify(kind) : '') + ')', P.call, 'int');
  },
  eraseIf(row, node, ctx) {
    const c = this.expr(ctx.args[0]);
    if (c.untranslated) return c;
    if (!['array', 'map', 'set'].includes(c.tag)) return this.untranslated(node, ctx.name + ' on a container of unknown kind', 'filter the array by hand');
    this.use(row, node);
    let pred;
    if (/erase$/.test(ctx.name)) { const v = this.expr(ctx.args[1]); pred = '__e => __e === ' + this.wrap(v, P.eq + 1); }
    else { const p = this.expr(ctx.args[1]); if (p.untranslated) return p; pred = this.wrap(p, P.assign); }
    if (c.tag === 'map') this.warn(node, 'erase_if predicate on a Map receives [key, value] arrays (C++ passes a pair)');
    return this.ex(this.helper('eraseIf') + '(' + c.c + ', ' + pred + ')', P.call, 'int');
  },
  strcmp(row, node, ctx) {
    this.use(row, node);
    const a = ctx.args.map(x => this.expr(x));
    const bad = this.pickBad(a);
    if (bad) return bad;
    if (/i?cmp$/.test(ctx.name) && /stricmp|wcsicmp/.test(ctx.name)) return this.ex(this.helper('strcmp') + '(String(' + a[0].c + ').toLowerCase(), String(' + a[1].c + ').toLowerCase())', P.call, 'int');
    return this.ex(this.helper('strcmp') + '(' + a.map(x => this.wrap(x, P.assign)).join(', ') + ')', P.call, 'int');
  },
  sortRange(row, node, ctx) {
    if (/ranges::/.test(ctx.name) && ctx.args.length >= 1) {
      const c = this.expr(ctx.args[0]);
      if (c.untranslated) return c;
      if (c.tag !== 'array') return this.untranslated(node, ctx.name + ' on a range of unknown kind', 'arr.sort(cmp)');
      this.use(row, node);
      if (/reverse$/.test(ctx.name)) return this.ex(this.wrap(c, P.call) + '.reverse()', P.call, 'void');
      if (ctx.args[1]) { const cmp = this.expr(ctx.args[1]); return this.ex(this.wrap(c, P.call) + '.sort((__a, __b) => (' + cmp.c + ')(__a, __b) ? -1 : (' + cmp.c + ')(__b, __a) ? 1 : 0)', P.call, 'void'); }
      return this.ex(this.wrap(c, P.call) + '.sort((__a, __b) => __a < __b ? -1 : __b < __a ? 1 : 0)', P.call, 'void');
    }
    const range = ctx.args.length >= 2 ? this.rangeOf(ctx.args[0], ctx.args[1]) : null;
    if (!range) return this.untranslated(node, ctx.name + ' over an iterator range', 'arr.sort(cmp) / arr.reverse()');
    if (range.tag === 'string') return this.untranslated(node, ctx.name + ' over the characters of a string (JS strings are immutable)', 's = Array.from(s).sort().join("")');
    this.use(row, node);
    if (/reverse$/.test(ctx.name)) return this.ex(this.wrap(range, P.call) + '.reverse()', P.call, 'void');
    if (ctx.args[2]) { const c = this.expr(ctx.args[2]); return this.ex(this.wrap(range, P.call) + '.sort((__a, __b) => (' + c.c + ')(__a, __b) ? -1 : (' + c.c + ')(__b, __a) ? 1 : 0)', P.call, 'void'); }
    return this.ex(this.wrap(range, P.call) + '.sort((__a, __b) => __a < __b ? -1 : __b < __a ? 1 : 0)', P.call, 'void');
  },
  algorithm(row, node, ctx) {
    const name = ctx.name.replace(/^std::/, '');
    if (name === 'size' && ctx.args.length === 1) { const e = this.expr(ctx.args[0]); return this.ex(this.wrap(e, P.call) + '.length', P.call, 'int', {info: SIZE_INFO}); }
    const range = ctx.args.length >= 2 ? this.rangeOf(ctx.args[0], ctx.args[1]) : null;
    if (!range) return this.untranslated(node, 'std::' + name + ' over an iterator range', 'Array methods');
    if (range.tag === 'string' && name === 'fill') return this.untranslated(node, 'std::fill over a string (JS strings are immutable)', 'build a new string');
    this.use(row, node);
    const x = ctx.args[2] ? this.expr(ctx.args[2]) : null;
    const R = this.rangeArray(range); // the characters of a string are char codes, like range-for over a string
    switch (name) {
      case 'any_of': return this.ex(R + '.some(' + x.c + ')', P.call, 'bool');
      case 'all_of': return this.ex(R + '.every(' + x.c + ')', P.call, 'bool');
      case 'none_of': return this.ex('!' + R + '.some(' + x.c + ')', P.unary, 'bool');
      case 'count': return this.ex(R + '.filter(__e => __e === ' + this.wrap(x, P.eq + 1) + ').length', P.call, 'int');
      case 'count_if': return this.ex(R + '.filter(' + x.c + ').length', P.call, 'int');
      case 'accumulate': return this.ex(R + '.reduce(' + (ctx.args[3] ? this.expr(ctx.args[3]).c : '(__a, __b) => __a + __b') + ', ' + x.c + ')', P.call, 'number');
      case 'fill': return this.ex(R + '.fill(' + x.c + ')', P.call, 'void');
      default: return this.untranslated(node, 'std::' + name + ' (iterator result)', 'Array methods (find / indexOf / filter)');
    }
  },
  assertCall(row, node, ctx) {
    this.use(row, node);
    const c = this.toBool(ctx.args[0]);
    return this.ex(this.helper('assert') + '(' + c.c + ', ' + JSON.stringify(this.where(node)) + ', ' + JSON.stringify(this.code(ctx.args[0])) + ')', P.call, 'void');
  },
  makeObject(row, node, ctx) {
    const callee = ctx.callee;
    const t = callee && callee.targs && callee.targs[0] && callee.targs[0].kind === 'type' ? callee.targs[0].type : null;
    const info = t ? this.typeInfo(t, this.current) : null;
    if (info && info.kind === 'struct') { this.use(row, node); return this.newPluginObject(info.cls, ctx.args, node); }
    if (info && ['array', 'map', 'set', 'string', 'number', 'bool'].includes(info.kind)) { this.use(row, node); return this.constructValue(info, ctx.args, node); }
    if (info && info.row) return this.unavailable(info.row, node);
    return this.untranslated(node, ctx.name + ' of a type that is not defined in the plugin', this.index.future('natives.New'), 'natives.New');
  },
  printfLog(row, node, ctx) {
    this.use(row, node);
    const a = ctx.args.map((x, i) => this.expr(x, {asString: i === 0}));
    const bad = this.pickBad(a);
    if (bad) return bad;
    if (/puts$/.test(ctx.name)) return this.ex('__sdk.logger.Info(__handle, ' + this.wrap(a[0], P.assign) + ')', P.call, 'void');
    const list = a.map(x => this.wrap(x, P.assign));
    if (ctx.args[0] && ctx.args[0].type === 'Str') {
      const r = rewriteFormat(ctx.args[0].value.replace(/\n$/, ''));
      if (r.error) return this.untranslated(node, 'printf directive ' + r.error);
      list[0] = JSON.stringify(r.format);
      for (const i of r.pointers) if (list[1 + i] !== undefined) list[1 + i] = '"[ptr]"';
    }
    return this.ex('__sdk.logger.' + (/^w/.test(ctx.name.replace(/^std::/, '')) ? 'InfoWF' : 'InfoF') + '(__handle, ' + list.join(', ') + ')', P.call, 'void');
  },
  fprintfLog(row, node, ctx) {
    const first = ctx.args[0] && ctx.args[0].type === 'Name' ? this.normName(ctx.args[0].name) : null;
    if (first !== 'stderr' && first !== 'stdout') return this.unavailable(this.index.row('native.files'), node, 'fprintf to a file');
    const rest = {...ctx, args: ctx.args.slice(1), name: 'printf'};
    const e = HANDLERS.printfLog.call(this, row, node, rest);
    if (first === 'stderr') e.c = e.c.replace('__sdk.logger.InfoF(', '__sdk.logger.ErrorF(');
    return e;
  },
  sprintf(row, node, ctx) {
    const args = ctx.args;
    if (args.length < 2) return this.untranslated(node, ctx.name + ' with too few arguments');
    const fmtIndex = args[1].type === 'Str' ? 1 : 2;
    const buf = this.expr(args[0], {lvalue: true});
    if (buf.untranslated) return buf;
    if (buf.tag !== 'string') return this.untranslated(node, ctx.name + ' into a non-string buffer', '__cpp2js.sprintf(fmt, ...args)');
    this.use(row, node);
    const rest = args.slice(fmtIndex).map((x, i) => this.wrap(this.expr(x, {asString: i === 0}), P.assign));
    const call = buf.c + ' = ' + this.helper('sprintf') + '(' + rest.join(', ') + ')';
    if (ctx.opts && ctx.opts.stmt) return this.ex(call, P.assign, 'string');
    return this.ex('(' + call + ').length', P.call, 'int');
  },
  spdlog(row, node, ctx) {
    this.use(row, node);
    const level = {trace: 'Trace', debug: 'Debug', info: 'Info', warn: 'Warn', error: 'Error', critical: 'Critical'}[ctx.name] || 'Info';
    const a = ctx.args.map((x, i) => this.expr(x, {asString: i === 0}));
    const bad = this.pickBad(a);
    if (bad) return bad;
    const plain = a.length === 1 && a[0].tag === 'string' && !(ctx.args[0].type === 'Str' && /[{}]/.test(ctx.args[0].value));
    if (!plain) { const fe = this.fmtFormatCheck(ctx.args[0], node); if (fe) return fe; }
    const msg = plain ? a[0].c : this.helper('fmt') + '(' + a.map((x, i) => this.wrap(i === 0 ? x : this.fmtArg(x), P.assign)).join(', ') + ')';
    return this.ex('__sdk.logger.' + level + '(__handle, ' + msg + ')', P.call, 'void');
  }
};

// Out-pointer convention of ExecuteFunction / ExecuteGlobalFunction: `&x` receives the result; the bool result
// becomes `true` (RED4ext-MP throws instead of returning false).
Translator.prototype.withOut = function (outNode, call, ctx, node) {
  if (!outNode || outNode.type === 'Null') return this.ex(call, P.call, 'unknown');
  const target = outNode.type === 'Unary' && outNode.op === '&' ? outNode.arg : null;
  if (!target) return this.untranslated(node, 'result out-parameter is not &variable');
  const lv = this.expr(target, {lvalue: true});
  if (lv.untranslated) return lv;
  const assign = lv.c + ' = ' + call;
  if (ctx.opts && ctx.opts.stmt) return this.ex(assign, P.assign, lv.tag);
  return this.ex('(' + assign + ', true)', P.primary, 'bool');
};
Translator.prototype.localClassVar = function (name) {
  if (this.localClassNames.has(name)) return this.localClassNames.get(name);
  for (const sym of this.symbols.values()) {
    if (sym.kind !== 'var' || !sym.decl || !sym.decl.init) continue;
    const t = this.normName(sym.decl.type.name);
    if (t !== 'TTypedClass' && t !== 'TNativeClass') continue;
    const init = sym.decl.init;
    const arg = init.kind === '()' ? init.args[0] : init.kind === '{}' ? (init.expr.items[0] && init.expr.items[0].value) : null;
    if (arg && arg.type === 'Str' && arg.value === name) { this.localClassNames.set(name, sym.js); return sym.js; }
  }
  return null;
};
Translator.prototype.builderMeta = function (objNode) {
  if (!objNode || objNode.type !== 'Name') return null;
  const local = this.lookupLocal(objNode.parts[0], this.current);
  return local && local.meta ? local.meta : null;
};
Translator.prototype.rttiTypeKnown = function (name, depth = 0) {
  if (typeof name !== 'string' || name.length > 512 || depth > 8) return false;
  if (RTTI_SCALARS.has(name)) return true;
  const m = /^(array|handle|whandle|rRef|raRef|script_ref):(.+)$/.exec(name), f = m ? null : /^(static|native):([1-9][0-9]{0,3}),(.+)$/.exec(name);
  if (m && ['handle', 'whandle', 'rRef', 'raRef'].includes(m[1])) return !!this.localClassVar(m[2]); // the registry requires a class
  if (m || f) return this.rttiTypeKnown(m ? m[2] : f[3], depth + 1);
  return engineEnums().has(name) || !!this.localClassVar(name);
};
Translator.prototype.builderStub = function (objNode) {
  if (!objNode || objNode.type !== 'Name') return null;
  const local = this.lookupLocal(objNode.parts[0], this.current);
  const meta = local ? local.meta : null;
  return meta && meta.stub ? meta.stub : null;
};

// ===================== helpers =====================
// std exception classes known to the runtime (tools/cpp2js/runtime.cjs STD_BASES).
const STD_EXCEPTION = /^(exception|runtime_error|logic_error|invalid_argument|out_of_range|range_error|overflow_error|underflow_error|length_error|domain_error|bad_alloc|bad_cast|bad_optional_access|bad_function_call|future_error|system_error|filesystem_error)$/;
const WIN_INT = new Set(['DWORD', 'UINT', 'ULONG', 'LONG', 'WORD', 'BYTE', 'BOOL', 'INT', 'SHORT', 'USHORT', 'UCHAR']);
// Every value of integer type `s` is representable in integer type `d`.
function intFits(s, d) {
  if (s.bits < d.bits) return !!s.unsigned || !d.unsigned;
  return s.bits === d.bits && !!s.unsigned === !!d.unsigned;
}
const MAX_SAFE_BIG = BigInt(Number.MAX_SAFE_INTEGER);
function wrapBig(v, bits, unsigned) { return unsigned ? BigInt.asUintN(bits, v) : BigInt.asIntN(bits, v); }
function promoteInt(t) { return (t.bits || 32) < 32 ? {bits: 32, unsigned: false} : {bits: t.bits || 32, unsigned: !!t.unsigned}; }
function constTruth(v) { return v.fl !== undefined ? (v.fl !== 0 ? 1 : 0) : (v.i !== 0n ? 1 : 0); }
// Type of an integer literal (MSVC, long = 32 bits): the first of int / unsigned int (hex, octal, binary or u suffix
// only) / long long / unsigned long long that holds the value.
function literalIntType(raw, v) {
  const suffix = /[uUlL]+$/.exec(String(raw).replace(/'/g, ''));
  const s = suffix ? suffix[0] : '';
  const based = /^0[xXbB0-7]/.test(raw) && raw !== '0';
  let bits = /ll/i.test(s) ? 64 : 32, unsigned = /u/i.test(s);
  const value = v.big ? BigInt(v.js.slice(0, -1)) : BigInt(v.value);
  if (bits === 32 && value > (unsigned ? 4294967295n : 2147483647n)) {
    if (!unsigned && based && value <= 4294967295n) unsigned = true;
    else bits = 64;
  }
  if (bits === 64 && !unsigned && value > 9223372036854775807n) unsigned = true;
  return {bits, unsigned};
}
// Value of a character literal: one character is its code; a plain multi-character literal ('AB', 'RIFF') is an int
// packed big-endian as MSVC does (up to 4 chars of 8 bits). Anything else is not folded (undefined).
function charLiteralValue(node) {
  const s = node.value;
  if (!s.length) return 0;
  const cps = Array.from(s);
  if (cps.length === 1) return s.codePointAt(0);
  if (node.prefix || cps.length > 4 || cps.some(c => c.codePointAt(0) > 0xff)) return undefined;
  let v = 0;
  for (const c of cps) v = (v * 256 + c.codePointAt(0)) >>> 0;
  return v | 0;
}
function wrapInt(v, bits, unsigned) {
  const m = 2 ** bits;
  let w = ((v % m) + m) % m;
  if (!unsigned && w >= m / 2) w -= m;
  return w;
}
// C++ integer promotion and usual arithmetic conversions for the result type of a binary operator.
function arithResult(li, ri) {
  const prom = i => !i ? null : (i.bits || 32) < 32 ? {bits: 32, unsigned: false} : {bits: i.bits || 32, unsigned: !!i.unsigned, sizeLike: i.sizeLike};
  const a = prom(li), b = prom(ri);
  if (!a && !b) return null;
  if (!a || !b) { const x = a || b; return {kind: 'number', tag: 'int', bits: x.bits, unsigned: x.unsigned, sizeLike: x.sizeLike}; }
  const bits = Math.max(a.bits, b.bits);
  let unsigned;
  if (a.bits === b.bits) unsigned = a.unsigned || b.unsigned;
  else unsigned = a.bits > b.bits ? a.unsigned : b.unsigned;
  return {kind: 'number', tag: 'int', bits, unsigned, sizeLike: (a.bits === 64 ? a.sizeLike : true) && (b.bits === 64 ? b.sizeLike : true)};
}
// Comparison used to iterate an ordered container: numbers (and bools / enums), strings by UTF-16 code unit, CName hashes as
// unsigned 64-bit values. Other key kinds have no translated operator<.
function keyOrderKind(info) {
  if (!info || info.ptr) return null;
  if (info.kind === 'number' || info.kind === 'bool') return 'num';
  if (info.kind === 'string') return 'str';
  if (info.kind === 'cname') return 'u64';
  return null;
}
// JS code that ends in a call (f(x), __cpp2js.value(o)) is not an assignment target.
function isCallLike(c) {
  let s = String(c).trim();
  for (let k = 0; k < 8 && s.startsWith('(') && s.endsWith(')') && balancedOuter(s); k++) s = s.slice(1, -1).trim();
  return /\)$/.test(s);
}
function balancedOuter(s) {
  let d = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '"' || ch === "'") { const q = ch; for (i++; i < s.length && s[i] !== q; i++) if (s[i] === '\\') i++; continue; }
    if (ch === '(') d++; else if (ch === ')') { d--; if (d === 0 && i < s.length - 1) return false; }
  }
  return true;
}
// Syntax check of generated code (compiled, never run). Returns the error message or null.
function jsSyntaxError(code) {
  try { new vm.Script('"use strict";' + code); return null; } catch (e) { return String(e && e.message || e); }
}
// Declaration statements directly in a switch body, without initializers, whose names are used after a later case /
// default label (they must be declared before the switch in JS).
function switchHoists(block) {
  const list = block.body || [];
  const out = [];
  const names = s => {
    const vds = s.type === 'VarDecl' ? [s] : s.type === 'LocalDecls' ? (s.decls || []).filter(d => d && d.type === 'VarDecl') : [];
    if (!vds.length || (s.type === 'LocalDecls' && vds.length !== s.decls.length)) return null;
    const all = [];
    for (const vd of vds) for (const d of vd.declarators) { if (d.init || d.binding || !d.name) return null; all.push(d.name.split('::').pop()); }
    return all;
  };
  for (let i = 0; i < list.length; i++) {
    const s = list[i];
    if (!s) continue;
    const ns = names(s);
    if (!ns) continue;
    const label = list.findIndex((x, j) => j > i && x && (x.type === 'Case' || x.type === 'Default'));
    if (label < 0) continue;
    const later = freeNames(list.slice(label));
    if (ns.some(n => later.has(n))) out.push(s);
  }
  return out;
}
// No assignment, ++ / --, call, new / delete or throw anywhere in the expression (safe to evaluate twice).
function sideEffectFree(n, depth = 0) {
  if (!n || typeof n !== 'object') return true;
  if (depth > 64) return false;
  if (Array.isArray(n)) return n.every(x => sideEffectFree(x, depth + 1));
  if (n.type === 'Assign' || n.type === 'Call' || n.type === 'New' || n.type === 'Delete' || n.type === 'Throw' || n.type === 'Lambda' || n.type === 'Opaque') return false;
  if (n.type === 'Unary' && (n.op === '++' || n.op === '--')) return false;
  for (const k of Object.keys(n)) if (k !== 'loc' && k !== 'span' && typeof n[k] === 'object' && !sideEffectFree(n[k], depth + 1)) return false;
  return true;
}
function isNposNode(n) { n = stripParens(n); return !!(n && n.type === 'Name' && /(^|::)npos$/.test(n.name)); }
function isStructValue(e) { return !!(e && e.tag === 'struct' && e.cls && e.info && e.info.kind === 'struct' && !e.info.ptr && !e.info.smart); }
function stripParens(n) { while (n && n.type === 'Paren') n = n.expr; return n; }
// x, this, a.b.c, p->q: names only, no index or call (safe to evaluate again).
function isNameChain(n, depth = 0) {
  n = stripParens(n);
  if (!n || depth > 16) return false;
  if (n.type === 'Name' || n.type === 'This') return true;
  return n.type === 'Member' && isNameChain(n.object, depth + 1);
}
// Assignment / ++ / -- whose target is name itself or a member/element of it (x = .., x.f = .., x[i] += ..).
function writesThrough(node, name, depth = 0) {
  if (!node || typeof node !== 'object' || depth > 200) return false;
  if (Array.isArray(node)) return node.some(n => writesThrough(n, name, depth + 1));
  const rooted = t => { for (let k = 0; t && k < 16; k++) { t = stripParens(t); if (t.type === 'Name') return t.parts.length === 1 && t.parts[0] === name; if (t.type === 'Member' || t.type === 'Index') t = t.object; else return false; } return false; };
  if (node.type === 'Assign' && rooted(node.left)) return true;
  if (node.type === 'Unary' && (node.op === '++' || node.op === '--') && rooted(node.arg)) return true;
  if (node.type === 'Call' && node.callee && node.callee.type === 'Member' && rooted(node.callee.object) && /^(push_back|emplace_back|pop_back|clear|insert|erase|resize|append|PushBack|Clear)$/.test(node.callee.name)) return true;
  for (const k of Object.keys(node)) if (k !== 'loc' && k !== 'span' && typeof node[k] === 'object' && writesThrough(node[k], name, depth + 1)) return true;
  return false;
}
// .name for a plain ASCII identifier, otherwise a quoted property key (never raw input text in code position).
function propAccess(name) { return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(String(name)) ? '.' + name : '[' + JSON.stringify(String(name)) + ']'; }
function pad(level) { return '  '.repeat(Math.max(0, level)); }
function isIntTag(e) { return e && (e.tag === 'int' || (e.info && e.info.kind === 'number' && !e.info.float)); }
function isNumTag(e) { return e && (e.tag === 'int' || e.tag === 'float' || e.tag === 'number'); }
function dedupeDefs(list) {
  // Keep definitions with bodies; drop pure prototypes when a definition exists.
  const bodies = list.filter(d => d.body || d.tryBlock || d.pure);
  return bodies.length ? bodies : list.slice(0, 1);
}
// Single-part identifiers referenced in a lambda body (candidates for [=] captures).
function freeNames(node, out = new Set(), depth = 0) {
  if (!node || typeof node !== 'object' || depth > 200) return out;
  if (Array.isArray(node)) { for (const n of node) freeNames(n, out, depth + 1); return out; }
  if (node.type === 'Name' && node.parts.length === 1) out.add(node.parts[0]);
  for (const k of Object.keys(node)) if (k !== 'loc' && k !== 'span' && typeof node[k] === 'object') freeNames(node[k], out, depth + 1);
  return out;
}
function assignsTo(node, name, depth = 0) {
  if (!node || typeof node !== 'object' || depth > 200) return false;
  if (Array.isArray(node)) return node.some(n => assignsTo(n, name, depth + 1));
  if (node.type === 'Assign' && node.left.type === 'Name' && node.left.parts.length === 1 && node.left.parts[0] === name) return true;
  if (node.type === 'Unary' && (node.op === '++' || node.op === '--') && node.arg.type === 'Name' && node.arg.parts[0] === name) return true;
  for (const k of Object.keys(node)) if (k !== 'loc' && k !== 'span' && typeof node[k] === 'object' && assignsTo(node[k], name, depth + 1)) return true;
  return false;
}
// name.m(...) (not name->m) for a member that changes the value itself; for value kinds (strings, handles, optionals,
// smart pointers) the mappings emit an assignment to `name`, which must reach the element in a range-for.
const SELF_MUTATORS = /^(Reset|reset|clear|Clear|append|push_back|pop_back|insert|erase|resize|swap|assign|replace|emplace|emplace_back|PushBack|EmplaceBack|Remove|RemoveAt|Set|fill|store|exchange)$/;
function selfMutatingCall(node, name, depth = 0) {
  if (!node || typeof node !== 'object' || depth > 200) return false;
  if (Array.isArray(node)) return node.some(n => selfMutatingCall(n, name, depth + 1));
  if (node.type === 'Call' && node.callee && node.callee.type === 'Member' && !node.callee.arrow && SELF_MUTATORS.test(node.callee.name)) {
    const o = stripParens(node.callee.object);
    if (o && o.type === 'Name' && o.parts.length === 1 && o.parts[0] === name) return true;
  }
  // std::move(name): the move leaves name empty (see Translator.moveValue).
  if (node.type === 'Call' && node.callee && node.callee.type === 'Name' && /^(std::)?move$/.test(node.callee.name) && node.args.length === 1) {
    const o = stripParens(node.args[0]);
    if (o && o.type === 'Name' && o.parts.length === 1 && o.parts[0] === name) return true;
  }
  for (const k of Object.keys(node)) if (k !== 'loc' && k !== 'span' && typeof node[k] === 'object' && selfMutatingCall(node[k], name, depth + 1)) return true;
  return false;
}
function numberLiteral(raw) {
  let s = String(raw).replace(/'/g, '');
  const isHex = /^0[xX]/.test(s);
  const floatSuffix = !isHex && /[fF]$/.test(s) && /[.eE]/.test(s);
  s = s.replace(isHex ? /[uUlLzZ]+$/ : /[uUlLfFzZ]+$/, '');
  if (/^0[xX][0-9a-fA-F]+$/.test(s) || /^0[bB][01]+$/.test(s)) {
    const big = BigInt(s);
    if (big > BigInt(Number.MAX_SAFE_INTEGER)) return {ok: true, big: true, js: s + 'n'};
    return {ok: true, js: s, value: Number(big)};
  }
  if (/^0[0-7]+$/.test(s)) { const v = parseInt(s, 8); return {ok: true, js: '0o' + s.slice(1), value: v}; }
  if (/^\d+$/.test(s)) {
    const big = BigInt(s);
    if (big > BigInt(Number.MAX_SAFE_INTEGER)) return {ok: true, big: true, js: s + 'n'};
    return {ok: true, js: s, value: Number(s)};
  }
  if (/^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s)) { const v = Number(s); return {ok: true, js: String(v).includes('e') || s.includes('.') || s.includes('e') ? normalizeFloat(s) : s, value: v, float: true}; }
  if (/^0[xX][0-9a-fA-F]*\.?[0-9a-fA-F]*[pP][+-]?\d+$/.test(s)) return {ok: false};
  return {ok: false, float: floatSuffix};
}
function normalizeFloat(s) { const v = Number(s); return Number.isFinite(v) ? (Number.isInteger(v) && !/e/i.test(String(v)) ? String(v) + '.0' : String(v)) : 'NaN'; }
function fileVerOf(key) {
  if (key === 'INDEPENDENT') return '{major: 65535, minor: 65535, build: 65535, revision: 65535}';
  const k = key === 'LATEST' ? RUNTIME_LATEST : key;
  const row = RUNTIME_ROWS.find(r => r[0] === k);
  return row ? '{major: 3, minor: 0, build: ' + row[1] + ', revision: ' + row[2] + '}' : null;
}
function prereleaseOf(node) {
  const name = node.type === 'Name' ? node.parts[node.parts.length - 1] : '';
  const m = /SEMVER_PRERELEASE_TYPE_(NONE|ALPHA|BETA|RC)$/.exec(name);
  return m ? PRERELEASE[m[1]] : 0;
}
// printf directives that log-format.js cannot represent: %p is rewritten, %n / %a / positional refuse.
function rewriteFormat(fmt) {
  const re = /%%|%(\d+\$)?([-+ #0]*)(\d+|\*)?(?:\.(\d*|\*))?(hh|ll|I32|I64|[hlLwjztI])?([a-zA-Z])/g;
  let index = 0, m, error = null;
  const pointers = [];
  let out = fmt;
  while ((m = re.exec(fmt))) {
    if (m[0] === '%%') continue;
    if (m[1]) { error = 'positional ' + m[0]; break; }
    if (m[3] === '*') index++;
    if (m[4] === '*') index++;
    const conv = m[6];
    if (conv === 'n' || conv === 'a' || conv === 'A') { error = m[0]; break; }
    if (conv === 'p') pointers.push(index);
    index++;
  }
  if (pointers.length) out = fmt.replace(/%(?:[-+ #0]*)(?:\d+)?p/g, '%s');
  return {format: out, pointers, error};
}

module.exports = {Translator, HANDLERS, numberLiteral, rewriteFormat, fileVerOf, P};
