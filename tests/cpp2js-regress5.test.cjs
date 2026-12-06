'use strict';
// Regression tests for the two report gaps found in the final measurement of the cpp2js converter:
//  r5-1/2/3: native function parameter / return types the RED4ext-MP 0.2.0 RTTI registry cannot resolve
//            (Vector4 and other engine structs) were reported as translated while RegisterFunction threw at runtime.
//  r5-4:     sites past the 20 000 listed entries were dropped from the report without saying so.
// All inputs are synthetic and inline; nothing here compiles or executes C++ input.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');

const {convert} = require('../tools/cpp2js/index.cjs');

const HEAD = '#include <RED4ext/RED4ext.hpp>\n';
const NATIVE = 'void Fn(RED4ext::IScriptable* aContext, RED4ext::CStackFrame* aFrame, void* aOut, int64_t a4) { aFrame->code++; }\n';
function conv(body) {
  const out = convert({'Main.cpp': HEAD + NATIVE + body}, {id: 'regress'});
  assert.doesNotThrow(() => new vm.Script('"use strict";(' + out.modules.client + '\n)'), 'module must parse');
  return out;
}
const unknownSites = r => r.untranslated.filter(u => u.row === 'rtti.unknownType');

test('r5-1: a global native function with an engine struct parameter is untranslated, not translated', () => {
  const out = conv(`
RED4EXT_C_EXPORT void RED4EXT_CALL PostRegisterTypes() {
  auto rtti = RED4ext::CRTTISystem::Get();
  auto func = RED4ext::CGlobalFunction::Create("Fn", "Fn", &Fn);
  func->AddParam("Float", "a");
  func->AddParam("Vector4", "b");
  func->SetReturnType("WorldTransform");
  rtti->RegisterFunction(func);
}`);
  const sites = unknownSites(out.report);
  assert.deepEqual(sites.map(s => s.code), ['func->AddParam("Vector4", "b")', 'func->SetReturnType("WorldTransform")']);
  assert.ok(sites.every(s => /unknown to the RED4ext-MP 0\.2\.0 RTTI registry/.test(s.reason)));
  assert.equal(out.report.summary.complete, false);
  const fn = out.report.functions.find(f => f.name === 'PostRegisterTypes');
  assert.equal(fn.status, 'partial');
  assert.match(out.modules.client, /__cpp2js\.untranslated\("Main\.cpp:\d+", "RTTI type \\"Vector4\\" is unknown/);
  assert.doesNotMatch(out.modules.client, /func\.AddParam\("Vector4"/);
});

test('r5-2: types the 0.2.0 registry resolves are not flagged', () => {
  const out = conv(`
RED4ext::TTypedClass<RED4ext::IScriptable> cls("MyPluginClass");
RED4EXT_C_EXPORT void RED4EXT_CALL PostRegisterTypes() {
  auto rtti = RED4ext::CRTTISystem::Get();
  auto func = RED4ext::CGlobalFunction::Create("Fn", "Fn", &Fn);
  func->AddParam("Float", "a");
  func->AddParam("array:Int32", "b");
  func->AddParam("static:4,Uint8", "c");
  func->AddParam("AIArgumentType", "d");
  func->AddParam("handle:MyPluginClass", "e");
  func->AddParam("MyPluginClass", "f");
  func->SetReturnType("CName");
  rtti->RegisterFunction(func);
}`);
  assert.deepEqual(unknownSites(out.report), []);
});

test('r5-3: handle: of a class the plugin does not register and functions on engine classes', () => {
  const out = conv(`
RED4EXT_C_EXPORT void RED4EXT_CALL PostRegisterTypes() {
  auto rtti = RED4ext::CRTTISystem::Get();
  auto g = RED4ext::CGlobalFunction::Create("Fn", "Fn", &Fn);
  g->AddParam("handle:PlayerPuppet", "p");
  rtti->RegisterFunction(g);
  auto cls = rtti->GetClass("PlayerPuppet");
  auto m = RED4ext::CClassFunction::Create(cls, "Fn", "Fn", &Fn);
  m->AddParam("Vector4", "v");
  cls->RegisterFunction(m);
}`);
  // The global builder ends in sdk.rttiSystem: handle: needs a class of this plugin. The engine class function goes
  // to sdk.natives.RegisterClassFunction, which does not resolve type names, so Vector4 is not flagged there.
  assert.deepEqual(unknownSites(out.report).map(s => s.code), ['g->AddParam("handle:PlayerPuppet", "p")']);
});

test('r5-4: sites past the listed 20 000 are counted, announced and keep complete=false', () => {
  const n = 20050;
  let src = '#include <cstdint>\nvoid Big() {\n';
  for (let i = 0; i < n; i++) src += '  auto v' + i + ' = reinterpret_cast<uintptr_t>(&Big);\n';
  src += '}\n';
  const out = convert({'big.cpp': src}, {id: 'cap'});
  const r = out.report;
  assert.equal(r.untranslated.length, 20000);
  assert.equal(r.summary.untranslatedSites, n);
  assert.equal(r.summary.sitesNotListed, 50);
  assert.equal(r.summary.complete, false);
  assert.ok(r.issues.some(i => i.kind === 'report' && /^50 site\(s\) past the first 20000 are not listed/.test(i.message)));
  assert.equal(r.functions.reduce((a, f) => a + f.untranslated, 0), r.summary.untranslatedSites);
  assert.match(out.markdown, /50 site\(s\) past the first 20000 are not listed/);
  // The last site is still a throwing call in the module.
  assert.match(out.modules.client, new RegExp('__cpp2js\\.untranslated\\("big\\.cpp:' + (n + 2) + '"'));
});
