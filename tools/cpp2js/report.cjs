'use strict';
// Conversion report: JSON (machine readable, merged into migration-report.json) and Markdown (for review).
const {commentSafe, stubName, stubType} = require('./text.cjs');
// A stub is written into redscript source only when every name and type in it is a plain identifier / type name.
const validStub = s => !s.invalid && stubName(s.className) && stubName(s.methodName) && (s.returnType == null || stubType(s.returnType)) &&
  s.params.every(p => stubName(p.name) && stubType(p.type));

function buildReport(tr, extra) {
  const entries = new Map(tr.functions);
  // Sites recorded outside a function frame (deleted / defaulted operators, union notes of a class) get their own
  // entry, so that the per-function counts add up to the summary.
  for (const s of tr.sites) {
    if ((s.kind !== 'warning' && s.kind !== 'untranslated') || !s.function || entries.has(s.function)) continue;
    const own = tr.sites.filter(x => x.function === s.function);
    const u = own.filter(x => x.kind === 'untranslated').length, w = own.filter(x => x.kind === 'warning').length;
    entries.set(s.function, {name: s.function, file: s.file, line: s.line, status: u ? 'untranslated' : 'partial', untranslated: u, warnings: w,
      adapted: own.filter(x => x.kind === 'adapted' || x.kind === 'dropped').length, statements: 0, untranslatedStatements: 0});
  }
  const functions = [...entries.values()].map(f => ({name: f.name, file: f.file, line: f.line, status: f.status,
    untranslated: f.untranslated, warnings: f.warnings, adapted: f.adapted, statements: f.statements || 0, untranslatedStatements: f.untranslatedStatements || 0,
    ...(f.native ? {native: true} : {})}));
  const sum = k => functions.reduce((n, f) => n + (f[k] || 0), 0);
  const count = s => functions.filter(f => f.status === s).length;
  // Dropped / adapted constructs: one entry per (file, line, row, code) (a declaration seen by two passes counts once).
  // Untranslated sites and warnings are listed one by one: each is its own throwing call or limitation.
  const pick = kind => {
    const seen = new Set();
    const once = kind === 'dropped' || kind === 'adapted';
    return tr.sites.filter(s => s.kind === kind).filter(s => { if (!once) return true; const k = [s.file, s.line, s.row, s.code, kind === 'adapted' ? s.reason : ''].join('\u0000'); if (seen.has(k)) return false; seen.add(k); return true; })
      .map(s => ({file: s.file, line: s.line, function: s.function, row: s.row || null, reason: s.reason, code: s.code || '', ...(s.suggestion ? {suggestion: s.suggestion} : {})}));
  };
  const omitted = tr.sitesOmitted || {};
  const omittedTotal = Object.values(omitted).reduce((n, v) => n + v, 0);
  const ppOmitted = extra.preprocessorOmitted || 0;
  const issues = tr.issues.slice();
  if (omittedTotal) issues.push({kind: 'report', message: omittedTotal + ' site(s) past the first ' + tr.sites.length + ' are not listed one by one (' + Object.entries(omitted).map(([k, v]) => v + ' ' + k).join(', ') + '); every untranslated one still throws in the module'});
  if (ppOmitted) issues.push({kind: 'report', message: ppOmitted + ' preprocessor note(s) past the first ' + (extra.preprocessor || []).length + ' are not listed'});
  const rows = new Map();
  for (const s of tr.sites) if (s.row) rows.set(s.row, (rows.get(s.row) || 0) + 1);
  return {
    target: tr.target,
    module: extra.module,
    sources: extra.sources,
    summary: {functions: functions.length, translated: count('translated'), partial: count('partial'), untranslated: count('untranslated'),
      untranslatedSites: tr.sites.filter(s => s.kind === 'untranslated').length + (omitted.untranslated || 0), warnings: tr.sites.filter(s => s.kind === 'warning').length + (omitted.warning || 0),
      sitesNotListed: omittedTotal,
      statements: sum('statements'), untranslatedStatements: sum('untranslatedStatements'),
      parseErrors: (extra.parseErrors || []).length,
      skippedSources: (extra.skippedSources || []).length,
      // true only when every function translated and every source file was read and parsed
      complete: count('partial') === 0 && count('untranslated') === 0 && !(extra.parseErrors || []).length && !(extra.skippedSources || []).length && !omittedTotal},
    requiresCapabilities: [...tr.caps].sort(),
    functions,
    untranslated: pick('untranslated'),
    warnings: pick('warning'),
    adapted: pick('adapted'),
    dropped: pick('dropped'),
    rowsUsed: Object.fromEntries([...rows].sort()),
    scripts: tr.scripts,
    redscriptStubs: tr.stubs.filter(validStub).map(s => ({className: s.className, methodName: s.methodName, static: s.static, params: s.params, returnType: s.returnType, file: s.file, line: s.line})),
    preprocessor: extra.preprocessor || [],
    includes: extra.includes || [],
    parseErrors: extra.parseErrors || [],
    skippedSources: extra.skippedSources || [],
    issues
  };
}

// Table cells: | splits cells, < > would be read as HTML tags (<globals>, <constructor>).
const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
// Inside code spans entities are not decoded: only | and line breaks are escaped.
const escCode = s => String(s == null ? '' : s).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
const tick = s => '`' + String(s).replace(/`/g, "'") + '`';

function markdown(report, meta) {
  const L = [];
  const s = report.summary;
  L.push('# Raport de conversie C++ → JS: ' + meta.id, '');
  L.push('Generat de `tools/cpp2js` pentru RED4ext-MP ' + report.target + '. Conversia este text-la-text: sursele nu au fost compilate, încărcate sau executate.', '');
  L.push('Modulul generat: ' + tick(report.module) + ' (rămâne `enabled:false` în `plugins.fragment.json`).', '');
  L.push('## Rezumat', '');
  L.push('| Funcții | Traduse | Parțiale | Netraduse | Locuri netraduse | Avertismente | Instrucțiuni | Instrucțiuni netraduse |', '|---|---|---|---|---|---|---|---|');
  L.push('| ' + [s.functions, s.translated, s.partial, s.untranslated, s.untranslatedSites, s.warnings, s.statements, s.untranslatedStatements].join(' | ') + ' |', '');
  L.push('Capabilități cerute în `Query().requiresCapabilities`: ' + (report.requiresCapabilities.length ? report.requiresCapabilities.map(tick).join(', ') : '(niciuna)') + '.', '');
  L.push('Fiecare loc netradus este emis ca apel `__cpp2js.untranslated(...)`, care aruncă o eroare descriptivă exact când execuția ajunge acolo.', '');
  L.push('## Funcții', '');
  L.push('| Funcție | Fișier:linie | Stare | Instrucțiuni netraduse / total | Locuri netraduse | Avertismente |', '|---|---|---|---|---|---|');
  const label = {translated: 'tradusă', partial: 'parțială', untranslated: 'netradusă'};
  for (const f of report.functions) L.push('| ' + esc(f.name) + ' | ' + esc((f.file || '') + (f.line ? ':' + f.line : '')) + ' | ' + label[f.status] + ' | ' + f.untranslatedStatements + ' / ' + f.statements + ' | ' + f.untranslated + ' | ' + f.warnings + ' |');
  L.push('');
  L.push('## Locuri netraduse', '');
  if (!report.untranslated.length) L.push('Niciunul.', '');
  else {
    L.push('| Fișier:linie | Funcție | Motiv | Cod original | API RED4ext-MP sugerat |', '|---|---|---|---|---|');
    for (const u of report.untranslated) L.push('| ' + esc(u.file + ':' + u.line) + ' | ' + esc(u.function) + ' | ' + esc(u.reason) + ' | ' + (u.code ? tick(escCode(u.code)) : '') + ' | ' + esc(u.suggestion || '') + ' |');
    L.push('');
  }
  L.push('## Avertismente (traduceri cu semantică restrânsă)', '');
  if (!report.warnings.length) L.push('Niciunul.', '');
  else {
    L.push('| Fișier:linie | Funcție | Detaliu |', '|---|---|---|');
    for (const w of report.warnings) L.push('| ' + esc((w.file || '') + ':' + (w.line || '')) + ' | ' + esc(w.function) + ' | ' + esc(w.reason) + ' |');
    L.push('');
  }
  L.push('## Adaptări aplicate', '');
  const byRow = new Map();
  for (const a of report.adapted.concat(report.dropped)) { const k = a.row || '(fără rând)'; byRow.set(k, (byRow.get(k) || 0) + 1); }
  if (!byRow.size) L.push('Niciuna.', '');
  else { for (const [k, n] of [...byRow].sort()) L.push('- ' + tick(k) + ': ' + n); L.push(''); }
  if (report.scripts.length) {
    L.push('## Scripturi redscript', '');
    L.push('Apelurile `scripts->Add` au fost rescrise spre asseturi precompilate. Compilează offline fișierele `.reds`, pune rezultatul la calea indicată și declară-l în `assets.json`:', '');
    for (const sc of report.scripts) L.push('- ' + tick(sc.source) + ' → ' + tick(sc.target) + ' (' + sc.file + ':' + sc.line + ')');
    L.push('');
  }
  if (report.redscriptStubs.length) {
    L.push('## Stub-uri redscript sugerate', '');
    L.push('Funcțiile native înregistrate pe clase ale motorului folosesc `sdk.natives.RegisterClassFunction`, care are nevoie de o metodă stub precompilată. Vezi ' + tick(meta.stubFile) + '.', '');
  }
  if ((report.skippedSources || []).length) {
    L.push('## Surse necitite', '');
    L.push('Fișierele de mai jos nu au fost citite, deci nu sunt în modul; Main aruncă eroarea „untranslated” la încărcare:', '');
    for (const s of report.skippedSources) L.push('- ' + tick(escCode(s.file)) + ': ' + esc(s.reason));
    L.push('');
  }
  if (report.preprocessor.length || report.parseErrors.length || report.issues.length) {
    L.push('## Note despre preprocesor și analiză', '');
    for (const p of report.preprocessor) L.push('- ' + esc(p.file + ':' + p.line) + ': ' + esc(p.message));
    for (const p of report.parseErrors) L.push('- ' + esc(p.file) + ': ' + esc(p.message) + ' — **fișierul nu a fost convertit**; Main aruncă eroarea „untranslated” la încărcare');
    for (const i of report.issues) L.push('- ' + esc(i.message));
    L.push('');
  }
  L.push('## Pașii următori', '');
  L.push('1. Rezolvă fiecare loc netradus, de sus în jos, folosind API-ul sugerat.');
  L.push('2. Verifică avertismentele: semantica JS diferă (întregi pe 64 de biți, copii de structuri, lambda-uri, registru RTTI local).');
  L.push('3. Rulează `npm run build`, `npm run verify`, `npm test`, apoi un test live în CyberMP, și abia după aceea activează modulul.');
  return L.join('\n') + '\n';
}

function stubsFile(report, id) {
  const L = ['// Suggested redscript stubs for native functions bound with sdk.natives.RegisterClassFunction (cpp2js).',
    '// Compile offline to .redscripts, declare the result in assets.json and load it with',
    '// sdk.scripts.Add(handle, "assets/' + id + '/<file>.redscripts") before the bindings are used.', ''];
  const rs = t => ({Bool: 'Bool', Int32: 'Int32', Uint32: 'Uint32', Int64: 'Int64', Uint64: 'Uint64', Float: 'Float', Double: 'Double', String: 'String', CName: 'CName', Int8: 'Int8', Uint8: 'Uint8', Int16: 'Int16', Uint16: 'Uint16'}[t] || t);
  const def = t => ({Bool: 'false', String: '""', CName: 'n""', Float: '0.0', Double: '0.0'}[t] || '0');
  for (const s of report.redscriptStubs) {
    if (!validStub(s)) continue;
    const params = s.params.map(p => p.name + ': ' + rs(p.type)).join(', ');
    const ret = s.returnType ? ' -> ' + rs(s.returnType) : '';
    L.push('// from ' + commentSafe(s.file) + ':' + s.line);
    L.push('@addMethod(' + s.className + ')');
    L.push('public ' + (s.static ? 'static ' : '') + 'func ' + s.methodName + '(' + params + ')' + ret + ' {' + (s.returnType ? ' return ' + def(s.returnType) + '; ' : ' ') + '}', '');
  }
  return L.join('\n');
}

module.exports = {buildReport, markdown, stubsFile};
