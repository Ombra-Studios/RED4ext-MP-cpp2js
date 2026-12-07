#!/usr/bin/env node
'use strict';
// Skeleton generator for the 1:1 JS translation of a RED4ext.SDK header unit. Usage:
//   node tools/sdk1to1/scaffold.cjs <path-to-RED4ext.SDK> <unit> [--write] [--force]
// <unit> is the path below include/RED4ext without extension (e.g. Scripting/Natives/entEntity).
//
// It writes what can be copied mechanically from the header text: the requires that mirror the includes, enums,
// classes with their base, constants, field lists with offsets, vtable lists, size / offset asserts, aliases and
// the export object. Every function that has a body upstream becomes a stub that throws, with the C++ source in
// a `TODO(1to1)` comment above it: those bodies are translated by hand. A header without bodies is complete as
// generated. Reads header text only; nothing from the SDK is compiled or executed.
const fs = require('node:fs');
const path = require('node:path');
const {scan, intValue} = require('./scan.cjs');
const {listUnits} = require('./units.cjs');

const OPERATORS = {'operator==': 'eq', 'operator!=': 'ne', 'operator<': 'lt', 'operator<=': 'le', 'operator>': 'gt', 'operator>=': 'ge', 'operator<=>': 'cmp',
  'operator[]': 'get', 'operator()': 'call', 'operator=': 'assign', 'operator+': 'add', 'operator-': 'sub', 'operator*': 'mul', 'operator/': 'div',
  'operator+=': 'iadd', 'operator-=': 'isub', 'operator*=': 'imul', 'operator/=': 'idiv', 'operator bool': 'toBool', 'operator->': 'ptr', 'operator!': 'not',
  'operator|': 'or', 'operator&': 'and', 'operator^': 'xor', 'operator~': 'inv', 'operator|=': 'ior', 'operator&=': 'iand', 'operator<<': 'shl', 'operator>>': 'shr',
  'operator++': 'inc', 'operator--': 'dec'};

const strip = s => String(s || '').replace(/^RED4ext(?:::|$)/, '');
const hex = n => '0x' + n.toString(16).toUpperCase();
const q = s => "'" + String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
const ident = s => /^[A-Za-z_$][\w$]*$/.test(s) ? s : q(s);
const comment = src => src.replace(/\*\//g, '*​/').split(/\r?\n/).map(l => '   * ' + l.replace(/\s+$/, '')).join('\n');

function methodName(m) {
  if (m.name.startsWith('~')) return 'destroy';
  if (OPERATORS[m.name]) return OPERATORS[m.name];
  if (m.isOperator) return 'to' + m.name.replace(/^operator\s*/, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '').replace(/^./, c => c.toUpperCase());
  return m.name;
}
const params = m => m.params.map((p, i) => p.name || 'a' + (i + 1)).join(', ');

function fieldSpec(f, indent) {
  if (f.record) {
    const kind = f.record.kind === 'union' ? 'union' : 'struct';
    const inner = f.record.fields.map(x => indent + '    ' + ident(x.name || '_anon') + ': ' + fieldSpec(x, indent + '  ')).join(',\n');
    const extra = (f.record.pack ? ', pack: ' + f.record.pack : '') + (f.offset !== null ? ', offset: ' + hex(f.offset) : '') + (f.countValue ? ', count: ' + f.countValue : '');
    return '{' + kind + ': {\n' + inner + '\n' + indent + '  }' + extra + '}';
  }
  let type = f.type;
  if (f.count !== null) type += '[' + f.count.replace(/-/g, ' - ').replace(/\s+/g, ' ') + ']';
  if (f.bits !== null) return q(type + ':' + f.bits);
  if (f.align !== null) return '{type: ' + q(type) + (f.offset !== null ? ', offset: ' + hex(f.offset) : '') + ', align: ' + f.align + '}';
  return f.offset !== null ? '[' + q(type) + ', ' + hex(f.offset) + ']' : q(type);
}

function enumBody(e) {
  let next = 0, known = true;
  const seen = new Map();
  const parts = [];
  for (const m of e.members) {
    let value = null;
    if (m.expr === null) value = known ? next : null;
    else {
      const toks = m.expr.match(/0[xX][0-9A-Fa-f]+|\d+|<<|[A-Za-z_]\w*|[-+|()~]/g) || [];
      const direct = intValue(toks.filter(t => !/^[uUlL]+$/.test(t)));
      if (direct !== null && toks.length <= 3) value = direct;
      else if (/^\(?\s*1\s*<<\s*\d+\s*\)?$/.test(m.expr.replace(/[uUlL]/g, ''))) value = 2 ** Number(/<<\s*(\d+)/.exec(m.expr)[1]);
      else if (seen.has(m.expr)) value = seen.get(m.expr);
    }
    if (value === null) { parts.push(ident(m.name) + ': undefined /* TODO(1to1): ' + m.expr + ' */'); known = false; continue; }
    known = true; next = value + 1; seen.set(m.name, value);
    parts.push(ident(m.name) + ': ' + (m.expr && /^0[xX]/.test(m.expr.trim()) ? hex(value) : value));
  }
  return parts.join(', ');
}

function scaffold(sdkRoot, unitName) {
  const unit = listUnits(sdkRoot).find(u => u.unit === unitName);
  if (!unit) throw Error('Unknown unit ' + unitName);
  const read = rel => fs.readFileSync(path.join(sdkRoot, ...rel.split('/')), 'utf8');
  const hdr = unit.headers.length ? scan(read(unit.headers[0]), unit.headers[0]) : null;
  const inl = unit.inl.length ? scan(read(unit.inl[0]), unit.inl[0]) : null;
  const depth = unitName.split('/').length - 1;
  const up = depth ? '../'.repeat(depth) : './';
  const out = [];
  const todo = [];
  out.push("'use strict';");
  out.push('// Translated from RED4ext.SDK ' + unit.headers.concat(unit.inl).join(' + ') + (unit.sources.length ? ' (' + unit.sources.join(', ') + ')' : '') + '.');
  out.push('// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.');
  out.push('const L = require(' + q(up + '../runtime/layout.js') + ');');
  // requires that mirror the includes. Upstream spells some include paths with another letter case
  // (RED4ext/rtti/IType.hpp for RTTI/IType.hpp): unit names are matched without regard to case.
  const canonical = new Map(listUnits(sdkRoot).map(u => [u.unit.toLowerCase(), u.unit]));
  const generated = [];
  const requiresOf = list => {
    const lines = [];
    const seen = new Set();
    for (const inc of list) {
      const m = /^RED4ext\/(.+)\.hpp$/.exec(inc);
      if (!m) continue;
      let target = m[1];
      if (/^Scripting\/Natives\/Generated\//i.test(target)) { const g = target.slice('Scripting/Natives/Generated/'.length); if (!generated.includes(g)) generated.push(g); continue; }
      if (target.endsWith('-inl')) target = target.slice(0, -4);
      target = canonical.get(target.toLowerCase()) || target;
      if (target === unitName || seen.has(target)) continue;
      seen.add(target);
      let rel = path.posix.relative(path.posix.dirname(unitName), target);
      if (!rel.startsWith('.')) rel = './' + rel;
      lines.push('require(' + q(rel + '.js') + ');');
    }
    return lines;
  };
  const top = requiresOf(hdr ? hdr.includes : []);
  // The -inl.hpp is included at the end of the header upstream: what only it includes is required after
  // module.exports, so that include cycles between implementations resolve as they do in C++.
  const bottom = requiresOf(inl ? inl.includes : []).filter(l => !top.includes(l));
  out.push(...top);
  if (generated.length) {
    // #include <RED4ext/Scripting/Natives/Generated/x.hpp>: the loader builds what that header declares
    let rel = path.posix.relative(path.posix.dirname(unitName), 'Scripting/Natives/Generated/index');
    if (!rel.startsWith('.')) rel = './' + rel;
    out.push('const Generated = require(' + q(rel + '.js') + ');');
    out.push('for (const header of [' + generated.map(q).join(', ') + ']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>');
  }
  out.push('');
  const exportsTree = {};
  const exportAt = (scope, name, value) => {
    let node = exportsTree;
    for (const part of strip(scope).split('::').filter(Boolean)) node = node[part] = node[part] || {};
    node[name] = value || name;
  };
  const definitions = inl ? inl.definitions : [];
  const all = [hdr, inl].filter(Boolean);
  const classIds = new Map(); // qualified -> js identifier

  for (const o of all) for (const e of o.enums) {
    if (!e.name) continue;
    const scope = strip(e.owner || e.scope);
    const id = e.owner ? strip(e.owner).split('::').pop() + '_' + e.name : e.name;
    out.push('const ' + id + ' = L.defineEnum(' + q((scope ? scope + '::' : '') + e.name) + ', ' + q(e.underlying || 'int32_t') + ', {' + enumBody(e) + '});');
    if (!e.owner) exportAt(e.scope, e.name, id); else classIds.set('enum:' + strip(e.owner) + '::' + e.name, id);
    out.push('');
  }

  for (const o of all) for (const s of o.structs) {
    if (!s.name || s.specialization) { if (s.specialization) todo.push('specialisation ' + s.name + '<' + s.specialization + '>'); continue; }
    const qualified = strip(s.qualified);
    const scope = strip(s.scope);
    if (classIds.has(qualified)) continue;
    const nested = !!s.owner;
    const id = nested ? strip(s.owner).split('::').pop() + '_' + s.name : s.name;
    classIds.set(qualified, id);
    const base = s.bases[0] || null;
    const ownName = s.name.split('::').pop();
    const methods = [];
    const vtable = [];
    const seen = new Set();
    const ctorSources = [];
    for (const m of s.methods) {
      if (m.deleted) { methods.push('  // ' + m.src.replace(/\s+/g, ' ')); continue; }
      const isCtor = m.name === ownName;
      const def = !m.hasBody ? definitions.find(d => d.name === m.name && strip(d.qualifier).endsWith(s.name) && d.params.length === m.params.length) : null;
      const body = m.hasBody ? m.src : def ? def.src : null;
      if (m.virtual && !isCtor) vtable.push([m.name.startsWith('~') ? '~' + ownName : methodName(m), m.vtableOffset]);
      if (isCtor) { if (body && !m.defaulted) ctorSources.push(body); else if (!m.defaulted) ctorSources.push(m.src); continue; }
      if (m.defaulted || !body) {
        if (!m.virtual && !m.defaulted) methods.push('  // declared without a definition upstream: ' + m.src.replace(/\s+/g, ' '));
        continue;
      }
      const name = methodName(m);
      const dup = seen.has(name + (m.static ? '$s' : ''));
      seen.add(name + (m.static ? '$s' : ''));
      todo.push(qualified + '::' + m.name);
      methods.push('  /* TODO(1to1)' + (dup ? ' overload of ' + name : '') + '\n' + comment(body) + '\n   */');
      if (!dup) methods.push('  ' + (m.static ? 'static ' : '') + name + '(' + params(m) + ') { throw new Error(' + q('TODO(1to1): ' + qualified + '::' + m.name + ' is not translated yet') + '); }');
    }
    out.push('class ' + id + (base ? ' extends L.baseClass(' + q(base) + ', ' + q(scope) + ')' : '') + ' {');
    if (ctorSources.length) { todo.push(qualified + ' constructors'); out.push('  /* TODO(1to1) constructors\n' + comment(ctorSources.join('\n')) + '\n   */'); }
    // static class fields: they define own properties, also when a generated base class already has NAME / ALIAS
    for (const c of s.constants) {
      const literal = c.init !== null && (/^"(?:[^"\\]|\\.)*"$/.test(c.init) || /^(?:0[xX][0-9A-Fa-f]+|\d+)[uUlL]*$/.test(c.init) || /^(true|false)$/.test(c.init));
      if (literal) out.push('  static ' + c.name + ' = ' + (/^"/.test(c.init) ? c.init : c.init.replace(/[uUlL]+$/, '')) + ';');
      else if (c.init === 'NAME') out.push('  static ' + c.name + ' = ' + id + '.NAME;');
      else { todo.push(qualified + '::' + c.name + ' constant'); out.push('  // TODO(1to1): static ' + c.name + ' = ' + c.init + ';'); }
    }
    out.push('  constructor() { ' + (base ? 'super(); ' : '') + 'L.zeroInit(this, ' + id + '); }');
    out.push(...methods);
    out.push('}');
    const spec = [];
    if (base) spec.push('base: ' + q(base));
    if (s.template) spec.push('template: [' + s.template.split(',').map(p => q(p.trim().split(/\s+/).pop().replace(/=.*$/, ''))).join(', ') + ']');
    if (s.align) spec.push('align: ' + hex(s.align));
    if (s.pack) spec.push('pack: ' + s.pack);
    if (vtable.length) {
      const names = new Set();
      spec.push('vtable: {\n' + vtable.filter(([n]) => !names.has(n) && names.add(n)).map(([n, off]) => '    ' + ident(n) + ': ' + (off === null ? 'null' : hex(off))).join(',\n') + '\n  }');
    }
    const key = s.kind === 'union' ? 'union' : 'fields';
    if (s.fields.length) spec.push(key + ': {\n' + s.fields.map(f => '    ' + ident(f.name || '_anon') + ': ' + fieldSpec(f, '    ')).join(',\n') + '\n  }');
    out.push('L.struct(' + id + ', ' + q(qualified) + ', {' + (spec.length ? '\n  ' + spec.join(',\n  ') + '\n' : '') + '});');
    for (const a of o.asserts) {
      const t = strip(a.type);
      if (t !== s.name && t !== qualified && strip((a.scope ? a.scope + '::' : '') + a.type) !== qualified) continue;
      const v = a.value === null ? a.expr : hex(a.value);
      out.push(a.kind === 'size' ? 'L.RED4EXT_ASSERT_SIZE(' + id + ', ' + v + ');' : 'L.RED4EXT_ASSERT_OFFSET(' + id + ', ' + q(a.member) + ', ' + v + ');');
      a.used = true;
    }
    if (nested) out.push(strip(s.owner).split('::').pop() + '.' + s.name + ' = ' + id + ';');
    else exportAt(s.scope, s.name, id);
    out.push('');
  }
  // nested enums become static members of their class
  for (const [k, id] of classIds) if (k.startsWith('enum:')) { const parts = k.slice(5).split('::'); out.push(parts[parts.length - 2] + '.' + parts[parts.length - 1] + ' = ' + id + ';'); }

  for (const o of all) for (const a of o.asserts) if (!a.used) {
    const v = a.value === null ? a.expr : hex(a.value);
    out.push(a.kind === 'size' ? 'L.RED4EXT_ASSERT_SIZE(' + q(strip(a.type)) + ', ' + v + ');' : 'L.RED4EXT_ASSERT_OFFSET(' + q(strip(a.type)) + ', ' + q(a.member) + ', ' + v + ');');
  }
  for (const o of all) for (const a of o.aliases) {
    if (a.owner) continue;
    const scope = strip(a.scope);
    out.push('L.alias(' + q((scope ? scope + '::' : '') + a.name) + ', ' + q(a.target) + ', ' + q(scope) + (a.template ? ', [' + a.template.split(',').map(p => q(p.trim().split(/\s+/).pop())).join(', ') + ']' : '') + ');');
  }
  for (const o of all) for (const v of o.variables) {
    todo.push('variable ' + v.name);
    out.push('// TODO(1to1): ' + v.type + ' ' + v.name + (v.init !== null ? ' = ' + v.init : '') + ';');
  }
  for (const o of all) for (const f of o.functions) {
    if (!f.hasBody) { out.push('// declared without a definition here: ' + f.src.replace(/\s+/g, ' ')); continue; }
    todo.push('function ' + f.name);
    out.push('/* TODO(1to1)\n' + comment(f.src) + '\n */');
    out.push('function ' + methodName(f) + '(' + params(f) + ') { throw new Error(' + q('TODO(1to1): ' + f.name + ' is not translated yet') + '); }');
    exportAt(f.scope, methodName(f));
  }
  // definitions whose class is not declared in this unit (rare)
  for (const d of definitions) {
    const owner = strip(d.qualifier);
    if ([...classIds.keys()].some(k => owner === k || owner.endsWith('::' + k) || k.endsWith('::' + owner) || owner.endsWith(k))) continue;
    todo.push('definition ' + owner + '::' + d.name);
    out.push('/* TODO(1to1) definition of ' + owner + '::' + d.name + '\n' + comment(d.src) + '\n */');
  }
  const render = (node, indent) => '{' + Object.entries(node).map(([k, v]) => typeof v === 'string' ? (k === v ? k : k + ': ' + v) : k + ': ' + render(v, indent)).join(', ') + '}';
  out.push('');
  out.push('module.exports = ' + render(exportsTree, '') + ';');
  if (bottom.length) { out.push('', '// included by the -inl.hpp (after the declarations above)'); out.push(...bottom); }
  return {text: out.join('\n').replace(/\n{3,}/g, '\n\n') + '\n', todo, js: unit.js};
}

function main(argv) {
  const flags = argv.filter(a => a.startsWith('--'));
  const [sdk, ...units] = argv.filter(a => !a.startsWith('--'));
  if (!sdk || !units.length) throw Error('usage: node tools/sdk1to1/scaffold.cjs <path-to-RED4ext.SDK> <unit>... [--write] [--force]');
  const repo = path.join(__dirname, '..', '..');
  for (const unit of units) {
    const r = scaffold(path.resolve(sdk), unit);
    if (!flags.includes('--write')) { process.stdout.write(r.text); continue; }
    const file = path.join(repo, ...r.js.split('/'));
    if (fs.existsSync(file) && !flags.includes('--force')) { console.log('exists ' + r.js); continue; }
    fs.mkdirSync(path.dirname(file), {recursive: true});
    fs.writeFileSync(file, r.text);
    console.log((r.todo.length ? 'TODO ' + r.todo.length : 'done  ') + ' ' + r.js + (r.todo.length ? '  [' + r.todo.slice(0, 6).join('; ') + (r.todo.length > 6 ? '; ...' : '') + ']' : ''));
  }
  return 0;
}

module.exports = {scaffold, main};
if (require.main === module) {
  try { process.exitCode = main(process.argv.slice(2)); }
  catch (e) { console.error(String(e && e.stack || e)); process.exitCode = 1; }
}
