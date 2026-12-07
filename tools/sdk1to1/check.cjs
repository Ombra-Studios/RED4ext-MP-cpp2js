#!/usr/bin/env node
'use strict';
// 1:1 parity report between the headers of RED4ext.SDK and their translation in sdk/RED4ext. Usage:
//   node tools/sdk1to1/check.cjs <path-to-RED4ext.SDK> [--json] [--list] [--isolated]
// Reads header text only (tools/sdk1to1/scan.cjs); nothing from the SDK is compiled, executed or evaluated.
//
// What it checks:
//   files         every hand-written header has its module and every module its header; sdk/RED4ext/headers.js and
//                 Scripting/Natives.js match the #include lines of the SDK; RED4ext.js includes what RED4ext.hpp does
//   generated     the tables of Scripting/Natives/Generated are what tools/sdk1to1/gen-natives.cjs produces now
//   declarations  every struct, enum, alias, function, variable and macro that a hand-written header declares is
//                 reachable from the exports of its module, and every field, method and constant of a struct exists
//                 on its class (operators and conversions under their translated names, see docs/SDK-1TO1.md)
//   stubs         no function body is left untranslated (`TODO(1to1)`)
//   layout        the translated RED4EXT_ASSERT_SIZE / RED4EXT_ASSERT_OFFSET hold, and the layout engine disagrees with
//                 upstream offset comments only where docs/SDK-1TO1.md lists an upstream inconsistency
//   --isolated    also loads every module as the first module of a fresh process (include cycles must resolve)
// --list prints every missing name; --json prints the whole report. The exit code is 1 when anything is missing or
// unexpected.
const fs = require('node:fs');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {scan} = require('./scan.cjs');

const REPO = path.join(__dirname, '..', '..');
const JS_ROOT = path.join(REPO, 'sdk', 'RED4ext');
const GENERATED = 'Scripting/Natives/Generated/';

// Layout findings that come from the SDK itself (see docs/SDK-1TO1.md, "Upstream inconsistencies"). Anything else
// that verify() reports is a defect of the translation.
const KNOWN_LAYOUT = new Set([
  'CEvaluatorColorMultiCurve|unresolved|field curves: ChannelCurve:Float',
  'CEvaluatorVectorMultiCurve|unresolved|field curves: ChannelCurve:Float',
  'HeadlessGameEngine|offset|unk320',
  'HeadlessGameEngine|size|',
  'rend::RenderMorphTargetMeshBlobTextureData|offset|targetDiffsDataOffset',
  'rend::RenderMorphTargetMeshBlobTextureData|offset|targetDiffsDataSize',
  'rend::RenderMorphTargetMeshBlobTextureData|offset|targetDiffsWidth',
  'rend::RenderMorphTargetMeshBlobTextureData|offset|targetDiffsMipLevelCounts',
  'rend::RenderMorphTargetMeshBlobTextureData|offset|unkB4',
]);

// operator -> the method names a translated class may use for it
const OPERATORS = {
  '==': ['eq'], '!=': ['ne'], '<': ['lt'], '<=': ['le'], '>': ['gt'], '>=': ['ge'], '<=>': ['cmp'],
  '[]': ['get', 'set'], '()': ['call'], '=': ['assign', 'moveAssign'], '->': ['ptr'],
  '*': ['deref', 'mul', 'value'], '+': ['add'], '-': ['sub', 'neg'], '/': ['div'],
  '+=': ['iadd'], '-=': ['isub'], '*=': ['imul'], '/=': ['idiv'],
  '|': ['or'], '|=': ['ior'], '&': ['and'], '&=': ['iand'], '^': ['xor'], '^=': ['ixor'], '~': ['not'], '!': ['not'],
  '++': ['inc', 'postInc'], '--': ['dec', 'postDec'], '<<': ['shl'], '>>': ['shr'],
};

// Macros that have no JS form: the reason is part of the report.
const MACROS_WITHOUT_JS_FORM = {
  RED4EXT_INLINE: 'a function specifier (inline in header-only builds)',
  RED4EXT_TDB_FLAT_VALUE_GETTER: 'a helper of TweakDB::FlatValue that declares its members (they are checked)',
  RED4EXT_TDB_FLAT_VALUE_IMPL: 'a helper of TweakDB::FlatValueImpl that declares its members (they are checked)',
};

function fail(message) { const e = Error(message); e.code = 'SDK1TO1_CHECK'; throw e; }

function walkJs(dir, rel, out) {
  for (const entry of fs.readdirSync(dir).sort()) {
    const full = path.join(dir, entry);
    if (fs.statSync(full).isDirectory()) { if (rel + entry !== 'Scripting/Natives/Generated') walkJs(full, rel + entry + '/', out); }
    else if (entry.endsWith('.js')) out.push(rel + entry);
  }
  return out;
}

// ---- declarations -------------------------------------------------------------------------------------------
const isClass = v => typeof v === 'function';
const own = (o, name) => o !== null && o !== undefined && Object.prototype.hasOwnProperty.call(o, name);

// A member of a JS class: {value, own}. Statics and prototype members, own first, then the ones of base classes.
function member(cls, name) {
  let first = true;
  for (let c = cls; c && c !== Function.prototype; c = Object.getPrototypeOf(c), first = false) {
    for (const holder of [c.prototype, c]) {
      if (!own(holder, name)) continue;
      const d = Object.getOwnPropertyDescriptor(holder, name);
      return {value: d.get || d.set ? d : d.value, own: first};
    }
  }
  return null;
}
const hasMember = (cls, name) => member(cls, name) !== null;

// A template that is translated as a function returning the class (Memory::Allocator(T), HashMapHash(T),
// UniversalRelocFunc(hash)): its members are looked up in the source of that function.
const isFactory = cls => !/^class[\s{]/.test(Function.prototype.toString.call(cls));
const inSource = (cls, name, call) => new RegExp('(^|[^A-Za-z0-9_$])' + name.replace(/[$]/g, '\\$&') + (call ? '\\s*\\(' : '\\b')).test(Function.prototype.toString.call(cls));

function fieldNames(L, cls) {
  const names = new Set();
  let entry = null;
  try { entry = L.registry.get(L.nameOf(cls)); } catch (_) { /* not registered */ }
  const collect = fields => {
    for (const [key, raw] of Object.entries(fields || {})) {
      const f = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : null;
      if (f && (f.union || f.struct)) { if (!f.anonymous) names.add(key); collect(f.union || f.struct); } else names.add(key);
    }
  };
  if (entry && entry.spec) { collect(entry.spec.fields); collect(entry.spec.union); }
  return names;
}

// `NAME(a, b)` written in a class body, for a macro `#define NAME(x, y) body`: the members the body declares.
function expandMacro(macro, source) {
  const open = source.indexOf('(');
  const inner = open < 0 ? '' : source.slice(open + 1, source.lastIndexOf(')'));
  const args = [];
  let depth = 0, cur = '';
  for (const ch of inner) {
    if (ch === '<' || ch === '(' || ch === '[') depth++;
    if (ch === '>' || ch === ')' || ch === ']') depth--;
    if (ch === ',' && depth === 0) { args.push(cur.trim()); cur = ''; } else cur += ch;
  }
  if (cur.trim() || args.length) args.push(cur.trim());
  let body = macro.body;
  (macro.params || []).forEach((p, k) => { body = body.replace(new RegExp('\\b' + p + '\\b', 'g'), args[k] === undefined ? '' : args[k]); });
  return body.replace(/\s*##\s*/g, '');
}

function checkHeader(header, text, inlText, L, exported, macros, anywhere, report) {
  const o = scan(text, header + '.hpp');
  for (const p of o.problems) report.problems.push(header + '.hpp: ' + p.message);
  // member functions that have a body: in the class, or out of line in the -inl.hpp
  const defined = new Set();
  if (inlText !== null) {
    const inl = scan(inlText, header + '-inl.hpp');
    for (const d of inl.definitions) defined.add((d.scope || d.owner || '') + '::' + d.name);
  }
  for (const d of o.definitions) defined.add((d.scope || d.owner || '') + '::' + d.name);

  const count = (kind, ok, name) => {
    const c = report.declarations[kind] || (report.declarations[kind] = {total: 0, found: 0, missing: []});
    c.total++;
    if (ok) c.found++; else c.missing.push(header + ': ' + name);
  };
  // 'RED4ext::rtti::IType' -> ['rtti', 'IType']; a name outside namespace RED4ext lives under $global
  const pathOf = qualified => {
    const parts = qualified.split('::').filter(Boolean);
    if (parts[0] === 'RED4ext') return parts.slice(1);
    return ['$global'].concat(parts);
  };
  const lookup = parts => {
    let v = exported;
    for (const p of parts) {
      if (v === null || v === undefined) return undefined;
      v = v[p];
    }
    return v;
  };
  const findValue = (scope, name) => lookup(pathOf(scope ? scope + '::' + name : name));
  const short = q => String(q).replace(/^RED4ext::/, '');

  const classes = new Map(); // qualified -> JS class

  function checkMembers(s, cls, fields, methods, constants, viaMacro) {
    const own_ = fieldNames(L, cls);
    const factory = isFactory(cls);
    const source = Function.prototype.toString.call(cls);
    for (const f of fields) {
      if (!f.name) continue;
      const ok = own_.has(f.name) || hasMember(cls, f.name) || new RegExp('this\\.' + f.name.replace(/[$]/g, '\\$&') + '\\b').test(source) || (factory && inSource(cls, f.name, false));
      count('field', ok, s.name + '::' + f.name);
    }
    for (const c of constants) count('constant', hasMember(cls, c.name) || (factory && inSource(cls, c.name, false)), s.name + '::' + c.name);
    for (const m of methods) {
      if (m.deleted) { report.skipped.deleted++; continue; }
      if (m.name === s.name || m.name === '~' + s.name) { report.skipped.constructors++; continue; } // the JS constructor / destroy()
      if (m.name === 'requires') continue; // a requires-clause, not a member
      const macro = !viaMacro && macros.get(m.name);
      if (macro) {
        // a macro that declares members (RED4EXT_DECLARE_TYPE, RED4EXT_IMPL_NATIVE_TYPE, ...): check what it expands to
        const expansion = scan('struct __Expansion\n{\n' + expandMacro(macro, m.src || '') + '\n};\n', header + '.hpp (' + m.name + ')');
        const e = expansion.structs[0];
        if (e) checkMembers(s, cls, e.fields, e.methods, e.constants, true);
        report.skipped.macroUses++;
        continue;
      }
      if (m.isOperator) {
        const op = m.name.replace(/^operator\s*/, '');
        const names = OPERATORS[op];
        let ok;
        if (names) ok = names.some(n => hasMember(cls, n)) || (factory && (op === '()' || names.some(n => inSource(cls, n, true))));
        // a conversion operator (`operator bool`, `operator T*`, `operator T` that dereferences) is a to...() method
        // or deref(); a factory function returns the converted value itself
        else ok = factory || Object.getOwnPropertyNames(cls.prototype).some(n => /^to[A-Z]/.test(n)) || hasMember(cls, 'deref') || hasMember(cls, 'valueOf');
        count('operator', ok, s.name + '::' + m.name);
        continue;
      }
      const found = member(cls, m.name);
      if (!found) { count('method', factory && inSource(cls, m.name, true), s.name + '::' + m.name); continue; }
      count('method', true, s.name + '::' + m.name);
      // A function with a body upstream must not be left as the stub of an engine virtual. When the name is
      // overloaded and one overload is declared without a body (a pure virtual next to a helper), the helper has its
      // own JS name and the stub is the virtual: that cannot be told apart by name, so it is only counted.
      const overloads = methods.filter(x => x.name === m.name && !x.deleted);
      const hasBody = x => x.hasBody || defined.has(s.qualified + '::' + x.name);
      if (typeof found.value === 'function' && found.value.engineVirtual === true && hasBody(m)) {
        if (overloads.every(hasBody)) report.untranslated.push(header + ': ' + s.name + '::' + m.name);
        else report.skipped.renamedOverloads++;
      }
    }
  }

  const structs = o.structs.slice();
  // `template<...> requires C<...> struct X {...}` reaches the scanner as a variable whose type ends in `struct`
  for (const v of o.variables) if (/^requires\b/.test(v.type || '') && /struct\s*$/.test(v.type)) structs.push({name: v.name, qualified: (v.scope ? v.scope + '::' : '') + v.name, owner: null, fields: [], methods: [], constants: []});
  // A template that is only declared (`template<...> class Callback;`) and defined through specialisations has
  // one JS class: every specialisation is checked against it. Where the template itself is defined, its
  // specialisations are cases of the translated template.
  const primaries = new Set(structs.filter(s => !s.specialization && s.qualified).map(s => s.qualified));
  for (const s of structs) {
    if (s.specialization && primaries.has(s.qualified)) continue;
    if (!s.name || !s.qualified) { report.skipped.anonymous++; continue; } // `struct { ... } v62;`: its members are fields of the owner
    let cls = lookup(pathOf(s.qualified));
    if (s.specialization && cls === undefined) {
      // an explicit specialisation of a template that another header declares (HashMapHash<CName> in CName.hpp): the
      // translated template must answer for that type, by its spelling and by its class
      const same = /std::is_same_v<\s*T\s*,\s*([^>]+?)\s*>/.exec(s.specialization);
      const template = anywhere(pathOf(s.qualified));
      let ok = false;
      if (same && typeof template === 'function') {
        const T = L.classOf(same[1], '');
        try { ok = typeof template(same[1]) === 'function' && (!T || typeof template(T) === 'function'); } catch (_) { ok = false; }
      }
      count('specialisation', ok, short(s.qualified) + '<' + (same ? same[1] : s.specialization) + '>');
      continue;
    }
    if (!isClass(cls) && s.owner) {
      // a nested struct is a static member of its outer class
      const outer = classes.get(s.owner);
      if (outer && isClass(outer[s.name])) cls = outer[s.name];
    }
    const reachable = isClass(cls) || (cls !== undefined && cls !== null && typeof cls === 'object');
    count('struct', reachable, short(s.qualified));
    if (!isClass(cls)) continue;
    classes.set(s.qualified, cls);
    checkMembers(s, cls, s.fields, s.methods, s.constants, false);
  }
  for (const e of o.enums) {
    if (!e.name) { report.skipped.unnamedEnums++; continue; }
    let v = findValue(e.scope, e.name);
    if (v === undefined && e.owner) { const outer = classes.get(e.owner); if (outer) v = outer[e.name]; }
    count('enum', v !== undefined && v !== null, short((e.scope ? e.scope + '::' : '') + e.name));
  }
  for (const a of o.aliases) {
    if (a.owner) {
      const outer = classes.get(a.owner);
      const table = lookup(pathOf(a.owner)); // a template translated as a table of its specialisations
      // a class-scope alias (`using AllocatorType = ...`) is a static member, or a type name of the layout registry
      const ok = L.has(short(a.owner) + '::' + a.name) || (!!outer && hasMember(outer, a.name)) ||
        (table !== null && typeof table === 'object' && Object.values(table).some(v => own(v, a.name)));
      count('class alias', ok, short(a.owner) + '::' + a.name);
      continue;
    }
    count('alias', findValue(a.scope, a.name) !== undefined, short((a.scope ? a.scope + '::' : '') + a.name));
  }
  for (const f of o.functions) {
    if (f.isOperator) { report.skipped.freeOperators++; continue; } // translated as a method of the operand class
    if (f.owner) continue; // an out-of-line definition of a member
    count('function', typeof findValue(f.scope, f.name) === 'function', short((f.scope ? f.scope + '::' : '') + f.name));
  }
  for (const v of o.variables) {
    if (/^requires\b/.test(v.type || '')) continue; // handled above (a struct) or a specialisation
    count('variable', findValue(v.scope, v.name) !== undefined, short((v.scope ? v.scope + '::' : '') + v.name));
  }
  for (const m of o.macros) {
    // macros are global names: an export of the module, whatever the namespace
    if (MACROS_WITHOUT_JS_FORM[m.name]) { report.skipped.macros.push(m.name); continue; }
    count('macro', exported[m.name] !== undefined, m.name);
  }
}

// ---- the report ---------------------------------------------------------------------------------------------
function run(sdkRoot, options = {}) {
  const includeRoot = path.join(sdkRoot, 'include', 'RED4ext');
  if (!fs.existsSync(includeRoot)) fail('SDK headers not found: ' + includeRoot);
  const report = {files: {}, generated: {}, declarations: {}, skipped: {deleted: 0, constructors: 0, freeOperators: 0, unnamedEnums: 0, anonymous: 0, macroUses: 0, renamedOverloads: 0, macros: []}, untranslated: [], problems: [],
    stubs: {total: 0, files: []}, layout: {}, load: {}, ok: true};

  // files
  const headersGen = require('./gen-headers.cjs');
  const gen = headersGen.generate(sdkRoot, JS_ROOT); // throws when a header has no module or a module no header
  const stale = [];
  for (const [rel, text] of gen.files) {
    const file = path.join(JS_ROOT, rel);
    if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n') !== text) stale.push(rel);
  }
  const umbrellaSource = fs.readFileSync(path.join(JS_ROOT, 'RED4ext.js'), 'utf8');
  const umbrella = [...umbrellaSource.matchAll(/^include\('([^']+)'\);/gm)].map(m => m[1]);
  report.files = {headers: gen.stats.handWritten + 1, modules: gen.stats.handWritten + 1, stale, umbrellaMatches: JSON.stringify(umbrella) === JSON.stringify(gen.umbrella),
    nativesCpp: gen.stats.nativesCore + gen.stats.nativesGenerated};

  // generated tables
  const nativesGen = require('./gen-natives.cjs');
  const natives = nativesGen.generate(sdkRoot);
  const staleGenerated = [];
  for (const [rel, text] of natives.files) {
    const file = path.join(JS_ROOT, 'Scripting', 'Natives', 'Generated', rel);
    if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n') !== text) staleGenerated.push(rel);
  }
  report.generated = Object.assign({stale: staleGenerated}, natives.stats);

  // declarations
  const L = require(path.join(REPO, 'sdk', 'runtime', 'layout.js'));
  const HEADERS = require(path.join(JS_ROOT, 'headers.js'));
  // a name looked up in the exports of every module (for templates that are specialised in other headers)
  const anywhere = parts => {
    for (const h of Object.keys(HEADERS)) {
      let v;
      try { v = HEADERS[h].load(); } catch (_) { continue; }
      for (const part of parts) { if (v === null || v === undefined) break; v = v[part]; }
      if (v !== undefined && v !== null) return v;
    }
    return undefined;
  };
  const texts = new Map();
  const macros = new Map(); // every function-like macro of the SDK, for macros used inside class bodies
  for (const header of Object.keys(HEADERS)) {
    const text = fs.readFileSync(path.join(includeRoot, header + '.hpp'), 'utf8');
    texts.set(header, text);
    for (const m of scan(text, header + '.hpp').macros) if (m.params) macros.set(m.name, m);
  }
  for (const header of Object.keys(HEADERS)) {
    const inl = path.join(includeRoot, header + '-inl.hpp');
    let exported;
    try { exported = HEADERS[header].load(); }
    catch (e) { report.problems.push(header + '.js does not load: ' + e.message); continue; }
    checkHeader(header, texts.get(header), fs.existsSync(inl) ? fs.readFileSync(inl, 'utf8') : null, L, exported, macros, anywhere, report);
  }

  // stubs
  for (const rel of walkJs(JS_ROOT, '', [])) {
    const n = (fs.readFileSync(path.join(JS_ROOT, rel), 'utf8').match(/TODO\(1to1\)/g) || []).length;
    if (n) { report.stubs.total += n; report.stubs.files.push(rel + ': ' + n); }
  }

  // layout: everything loaded, generated declarations included
  const Generated = require(path.join(JS_ROOT, 'Scripting', 'Natives', 'Generated', 'index.js'));
  // the generated declarations enter the registry when they are asked for by name
  const v = L.verify({names: [...new Set([...L.registry.keys(), ...Generated.names()])]});
  const issueKey = i => i.type + '|' + i.kind + '|' + (i.kind === 'unresolved' ? i.what : i.field || '');
  const unexpected = v.layouts.issues.filter(i => !KNOWN_LAYOUT.has(issueKey(i)));
  const seen = new Set(v.layouts.issues.map(issueKey));
  report.layout = {asserts: v.asserts.total, failedAsserts: v.asserts.failed, layouts: v.layouts.total, knownUpstream: v.layouts.issues.length - unexpected.length,
    unexpected, gone: [...KNOWN_LAYOUT].filter(k => !seen.has(k))};

  // every module as the first module of a process
  if (options.isolated) {
    const failures = [], cycles = [];
    const modules = walkJs(JS_ROOT, '', []);
    for (const rel of modules) {
      const r = spawnSync(process.execPath, ['-e', 'require(process.argv[1])', path.join(JS_ROOT, rel)], {encoding: 'utf8'});
      if (r.status !== 0) failures.push(rel + ': ' + String(r.stderr).split('\n').find(l => /Error/.test(l)));
      else if (/circular dependency/.test(r.stderr)) cycles.push(rel + ': ' + String(r.stderr).split('\n').find(l => /circular dependency/.test(l)));
    }
    report.load = {modules: modules.length, failures, cycles};
  }

  const missing = Object.values(report.declarations).reduce((n, c) => n + c.missing.length, 0);
  report.ok = !stale.length && !staleGenerated.length && report.files.umbrellaMatches && !missing && !report.untranslated.length && !report.problems.length && !report.stubs.total &&
    !v.asserts.failed.length && !unexpected.length && !report.layout.gone.length && !(report.load.failures || []).length && !(report.load.cycles || []).length;
  return report;
}

function print(report, list) {
  const line = (label, text) => console.log((label + ':').padEnd(15) + text);
  line('files', report.files.headers + ' hand-written headers, ' + report.files.modules + ' modules; headers.js and Natives.js ' +
    (report.files.stale.length ? 'STALE (' + report.files.stale.join(', ') + ')' : 'up to date') + '; RED4ext.js ' +
    (report.files.umbrellaMatches ? 'includes what RED4ext.hpp includes' : 'DIFFERS from RED4ext.hpp') + '; Natives.cpp: ' + report.files.nativesCpp + ' includes');
  line('generated', report.generated.headers + ' headers (' + report.generated.structs + ' structs, ' + report.generated.enums + ' enums, ' + report.generated.bitfields +
    ' bitfields, ' + report.generated.overrides + ' overrides, ' + report.generated.fields + ' fields); tables ' +
    (report.generated.stale.length ? 'STALE (' + report.generated.stale.join(', ') + ')' : 'up to date'));
  for (const [kind, c] of Object.entries(report.declarations)) {
    line(kind, c.found + ' of ' + c.total + (c.missing.length ? '  MISSING ' + c.missing.length : ''));
    if (list) for (const m of c.missing) console.log('    ' + m);
  }
  line('not counted', report.skipped.constructors + ' constructors and destructors (the JS constructor, destroy()), ' + report.skipped.deleted + ' deleted functions, ' +
    report.skipped.freeOperators + ' free operators (methods of their operand), ' + report.skipped.unnamedEnums + ' unnamed enums, ' +
    report.skipped.anonymous + ' unnamed structs and unions (their members are fields of the owner), ' + report.skipped.macroUses +
    ' macro uses in class bodies (the members they declare are counted), ' + report.skipped.renamedOverloads +
    ' overloads with a body whose name is also a pure virtual (they have their own JS name)');
  for (const name of [...new Set(report.skipped.macros)]) line('  no JS form', name + ': ' + MACROS_WITHOUT_JS_FORM[name]);
  line('bodies', report.untranslated.length ? report.untranslated.length + ' member functions with a body upstream are engine stubs here' :
    'every member function that has a body upstream has one here');
  if (list) for (const u of report.untranslated) console.log('    ' + u);
  line('stubs', report.stubs.total ? report.stubs.total + ' untranslated bodies: ' + report.stubs.files.join(', ') : 'none');
  line('layout', report.layout.asserts + ' asserts, ' + report.layout.failedAsserts.length + ' failed; ' + report.layout.layouts + ' layouts, ' +
    report.layout.knownUpstream + ' findings that are upstream inconsistencies, ' + report.layout.unexpected.length + ' unexpected');
  for (const a of report.layout.failedAsserts) console.log('    ASSERT ' + a.kind + ' ' + a.type + ' ' + (a.member || '') + ' expected ' + a.expected + ' actual ' + (a.actual !== undefined ? a.actual : a.error));
  for (const i of report.layout.unexpected) console.log('    ' + JSON.stringify(i));
  for (const g of report.layout.gone) console.log('    listed as upstream inconsistency but no longer reported: ' + g);
  if (report.load.modules !== undefined) {
    line('isolated load', report.load.modules + ' modules, ' + report.load.failures.length + ' failures, ' + report.load.cycles.length + ' unresolved include cycles');
    for (const f of report.load.failures.concat(report.load.cycles)) console.log('    ' + f);
  }
  for (const p of report.problems) console.log('PROBLEM ' + p);
  console.log(report.ok ? 'OK' : 'NOT OK');
}

function main(argv) {
  const args = argv.slice();
  let sdk = null, json = false, list = false, isolated = false;
  while (args.length) {
    const a = args.shift();
    if (a === '--json') json = true;
    else if (a === '--list') list = true;
    else if (a === '--isolated') isolated = true;
    else if (!sdk) sdk = a;
    else fail('unexpected argument ' + a);
  }
  if (!sdk) fail('usage: node tools/sdk1to1/check.cjs <path-to-RED4ext.SDK> [--json] [--list] [--isolated]');
  const report = run(sdk, {isolated});
  if (json) console.log(JSON.stringify(report, (k, v) => typeof v === 'bigint' ? v.toString() : v, 1)); else print(report, list);
  if (!report.ok) process.exitCode = 1;
}

if (require.main === module) {
  try { main(process.argv.slice(2)); }
  catch (e) { console.error('check: ' + e.message); process.exitCode = 1; }
}

module.exports = {run, KNOWN_LAYOUT, OPERATORS};
