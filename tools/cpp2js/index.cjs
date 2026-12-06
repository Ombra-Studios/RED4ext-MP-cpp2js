'use strict';
// cpp2js entry point: RED4ext C++ plugin sources -> RED4ext-MP JS plugin module + report.
// Pure text processing. Input files are read by the caller (tools/migrate.cjs) and never executed.
const vm = require('node:vm');
const {lex, LexError} = require('./lexer.cjs');
const {Preprocessor} = require('./preprocess.cjs');
const {parse, collectTypeNames} = require('./parser.cjs');
const {Translator} = require('./translate.cjs');
const {emitModule} = require('./emit.cjs');
const {buildReport, markdown, stubsFile} = require('./report.cjs');

const LIMITS = Object.freeze({files: 512, fileBytes: 2 * 1024 * 1024, totalBytes: 16 * 1024 * 1024});
const SOURCE_EXT = /\.(cpp|cc|cxx|c\+\+|hpp|hh|hxx|h|inl|ipp)$/i;

// files: [{path (relative, forward slashes), text}]
function convertProject(files, options = {}) {
  const pluginId = options.pluginId;
  if (typeof pluginId !== 'string' || !/^[a-z][a-z0-9_]{0,30}$/.test(pluginId)) throw Error('Plugin id must match [a-z][a-z0-9_]{0,30}');
  if (!Array.isArray(files)) throw Error('Expected a file list');
  if (files.length > LIMITS.files) throw Error('cpp2js: too many source files (limit ' + LIMITS.files + ')');
  let total = 0;
  for (const f of files) {
    if (!f || typeof f.path !== 'string' || typeof f.text !== 'string') throw Error('cpp2js: invalid source entry');
    if (f.text.length > LIMITS.fileBytes) throw Error('cpp2js: ' + f.path + ' exceeds ' + LIMITS.fileBytes + ' bytes');
    total += f.text.length;
    if (total > LIMITS.totalBytes) throw Error('cpp2js: sources exceed ' + LIMITS.totalBytes + ' bytes in total');
  }
  const runtimeVersion = options.runtimeVersion || '0.2.0';
  const target = options.target || runtimeVersion;
  // Headers first so their macros and declarations are known (approximation of #include order).
  const ordered = files.slice().sort((a, b) => headerRank(a.path) - headerRank(b.path) || (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const lexed = [], parseErrors = [];
  const allDefined = new Set();
  for (const f of ordered) {
    try {
      const {tokens, text} = lex(f.text, f.path);
      for (const t of tokens) { if (t.t === 'pp') { const m = /^define\s+([A-Za-z_]\w*)/.exec(t.v); if (m) allDefined.add(m[1]); } }
      lexed.push({path: f.path, tokens, text});
    } catch (e) {
      if (!(e instanceof LexError)) throw e;
      parseErrors.push({file: f.path, message: e.message});
    }
  }
  const pp = new Preprocessor({allDefined});
  const typeNames = new Set();
  const prepared = [];
  for (const f of lexed) {
    let tokens;
    try { tokens = pp.run(f.tokens); }
    catch (e) { parseErrors.push({file: f.path, message: 'preprocessor: ' + e.message}); continue; }
    collectTypeNames(tokens, typeNames);
    prepared.push({path: f.path, tokens, text: f.text});
  }
  const parsed = prepared.map(f => ({...f, ast: parse(f.tokens, {typeNames})}));
  // A file the lexer or preprocessor rejected is never silently dropped: the translator reports it (all of its lines
  // count as untranslated statements) and Main throws the untranslated error on load.
  const lineCount = new Map(files.map(f => [f.path, f.text.split('\n').length]));
  // Sources the caller did not read (symlink, outside the tree, too large): reported like unparsed files.
  const skippedSources = (options.skippedSources || []).map(s => ({file: String(s.path), reason: String(s.reason || 'not read')}));
  const tr = new Translator(parsed, {pluginId, target, parseErrors: parseErrors.map(p => ({...p, lines: lineCount.get(p.file) || 1})), skippedSources});
  const side = 'client';
  const modulePath = 'plugins/' + pluginId + '/' + side + '.js';
  const {code} = emitModule(tr, {pluginId, side, runtimeVersion, sourceFiles: parsed.map(f => f.path)});
  // The generated module must be a single valid expression (tools/build.cjs wraps it the same way).
  try { new vm.Script('(' + code + '\n)', {filename: modulePath}); }
  catch (e) { throw Error('cpp2js produced invalid JavaScript (converter bug): ' + e.message); }
  const report = buildReport(tr, {module: modulePath, sources: parsed.map(f => f.path), preprocessor: pp.issues, preprocessorOmitted: pp.issuesOmitted || 0, includes: pp.includes, parseErrors, skippedSources});
  const stubFile = 'redscript-stubs/' + pluginId + '.reds';
  return {
    code, modulePath, report,
    markdown: markdown(report, {id: pluginId, stubFile}),
    stubs: report.redscriptStubs.length ? {path: stubFile, text: stubsFile(report, pluginId)} : null
  };
}

// Convenience API: input is {"Main.cpp": "..."} or {files: {...}} or {files: [{path, text}]} (or a single source string).
// Returns {modules: {client}, report, markdown, stubs, modulePath}.
function convert(input, opts = {}) {
  const files = normalizeInput(input);
  const r = convertProject(files, {pluginId: opts.id || opts.pluginId, target: opts.target, runtimeVersion: opts.runtimeVersion});
  return {modules: {client: r.code}, report: r.report, markdown: r.markdown, stubs: r.stubs, modulePath: r.modulePath};
}
function normalizeInput(input) {
  if (typeof input === "string") return [{path: "Main.cpp", text: input}];
  if (!input || typeof input !== "object") throw Error("cpp2js: expected C++ sources");
  const src = Object.prototype.hasOwnProperty.call(input, "files") ? input.files : input;
  if (Array.isArray(src)) return src.map(f => ({path: String(f && f.path), text: f && f.text}));
  if (src && typeof src === "object") return Object.keys(src).map(k => ({path: k, text: src[k]}));
  throw Error("cpp2js: expected C++ sources");
}

function headerRank(p) { return /\.(h|hpp|hh|hxx|inl|ipp)$/i.test(p) ? (/version|config|common|stdafx|pch/i.test(p) ? 0 : 1) : 2; }

module.exports = {convert, convertProject, LIMITS, SOURCE_EXT};
