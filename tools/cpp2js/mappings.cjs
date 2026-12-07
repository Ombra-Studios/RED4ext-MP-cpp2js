'use strict';
// The single data table of C++ -> RED4ext-MP mappings used by translate.cjs.
//
// Row fields:
//   id        stable identifier (reported per site)
//   kind      call (free/static function, normalized name) | member ("<tag>.<name>") | ident (constant/global name)
//             | type (normalized type name -> value kind) | prefix (namespace prefix for whole families)
//   keys      normalized names: RED4ext:: and v1:: are stripped, std:: is kept
//   status    direct | adapted | dropped | unavailable
//   emit      template ($recv, $0..$9, $args, $rest1, $rest2, $S = sdk, $H = handle, $T0 = first template arg as RTTI
//             name, $loc) or {fn:'<handler in translate.cjs>', ...options}
//   tag       semantic tag of the produced value (drives later member lookups)
//   caps      Capabilities the generated Query requires when the row is used
//   since     RED4ext-MP version that provides the API; rows newer than the conversion target are skipped and
//             only contribute their js text as the suggestion of the fallback row
//   limited   true when the mapping is accepted but semantically narrower (function becomes "partial")
//   category / suggestion / note / cite  report data
// Adding an API from a newer runtime is a new row with a newer `since`.

const R = [];
const row = (r) => { R.push({since: '0.2.0', caps: [], status: 'adapted', ...r}); };
const S = '$S', H = '$H';

// ---- Plugin entry points (consumed by the entry analysis in translate.cjs) ----
row({id: 'entry.query', kind: 'entry', keys: ['Query'], status: 'adapted', cpp: 'Query(PluginInfo* aInfo) { aInfo->field = <const>; }', js: 'Query: () => ({id, side:"client", name, author, version, runtime, sdk, requiresCapabilities})', cite: 'sdk/red4ext-mp.d.ts:21,37; src/plugin-loader.js:95-150'});
row({id: 'entry.query.draft', kind: 'entry', keys: ['Query'], status: 'adapted', cpp: 'Query with control flow', js: 'Query(aInfo) { aInfo.field = ...; }', note: 'Draft object from the loader; unknown fields throw (src/plugin-loader.js:62-72).'});
row({id: 'entry.supports', kind: 'entry', keys: ['Supports'], status: 'direct', cpp: 'Supports() { return RED4EXT_API_VERSION_1; }', js: 'Supports: () => 1', cite: 'src/sdk-values.js:72-73'});
row({id: 'entry.main', kind: 'entry', keys: ['Main'], status: 'direct', cpp: 'Main(PluginHandle, EMainReason, const Sdk*)', js: 'Main(handle, reason, sdk)', note: 'Handle is the plugin id string; Main must stay synchronous.', cite: 'src/core.js:663-716'});
row({id: 'entry.legacy', kind: 'entry', keys: ['Load', 'PostLoad', 'Unload'], status: 'adapted', limited: true, cpp: 'RED4ext 0.x Load(PluginHandle, const IRED4ext*) / PostLoad() / Unload()', js: 'Main(handle, reason, sdk) calling Load/PostLoad on reason 0 and Unload on reason 1', note: 'The IRED4ext interface has no 1:1 equivalent; PostLoad runs right after Load.'});
row({id: 'entry.dllmain', kind: 'entry', keys: ['DllMain'], status: 'adapted', limited: true, cpp: 'DllMain(HMODULE, DWORD, LPVOID)', js: 'DllMain(null, 1) before Main(Load), DllMain(null, 0) after Main(Unload)', note: 'No DLL on CyberMP; the module handle is null.'});
row({id: 'entry.unused', kind: 'call', keys: ['RED4EXT_UNUSED_PARAMETER', 'UNREFERENCED_PARAMETER', 'DisableThreadLibraryCalls'], status: 'dropped', cpp: 'RED4EXT_UNUSED_PARAMETER(x) / DisableThreadLibraryCalls(h)', js: '(dropped)', emit: {fn: 'drop'}});

// ---- Constants ----
row({id: 'const.mainReason', kind: 'ident', keys: ['EMainReason::Load', 'EMainReason::Unload'], status: 'direct', cpp: 'EMainReason::Load / ::Unload', js: '0 / 1', emit: {fn: 'constant', values: {'EMainReason::Load': '0 /* EMainReason.Load */', 'EMainReason::Unload': '1 /* EMainReason.Unload */'}}, tag: 'int'});
row({id: 'const.gameStateType', kind: 'ident', keys: ['EGameStateType::BaseInitialization', 'EGameStateType::Initialization', 'EGameStateType::Running', 'EGameStateType::Shutdown'], status: 'direct', cpp: 'EGameStateType::<T>', js: '0 / 1 / 2 / 3 (sdk.gameStates.Type)', emit: {fn: 'constant', values: {'EGameStateType::BaseInitialization': '0 /* BaseInitialization */', 'EGameStateType::Initialization': '1 /* Initialization */', 'EGameStateType::Running': '2 /* Running */', 'EGameStateType::Shutdown': '3 /* Shutdown */'}}, tag: 'int'});
row({id: 'const.apiVersion', kind: 'ident', keys: ['RED4EXT_API_VERSION_1', 'RED4EXT_API_VERSION_LATEST', 'RED4EXT_API_VERSION_1_COMPAT_0', 'RED4EXT_API_VERSION_0'], status: 'direct', cpp: 'RED4EXT_API_VERSION_*', js: '1 / 0', emit: {fn: 'constant', values: {RED4EXT_API_VERSION_1: '1', RED4EXT_API_VERSION_LATEST: '1', RED4EXT_API_VERSION_1_COMPAT_0: '0', RED4EXT_API_VERSION_0: '0'}}, tag: 'int'});
row({id: 'const.win32', kind: 'ident', keys: ['DLL_PROCESS_ATTACH', 'DLL_PROCESS_DETACH', 'DLL_THREAD_ATTACH', 'DLL_THREAD_DETACH', 'TRUE', 'FALSE'], status: 'direct', cpp: 'DLL_PROCESS_ATTACH / TRUE / FALSE', js: '1 / true / false', emit: {fn: 'constant', values: {DLL_PROCESS_ATTACH: '1 /* DLL_PROCESS_ATTACH */', DLL_PROCESS_DETACH: '0 /* DLL_PROCESS_DETACH */', DLL_THREAD_ATTACH: '2 /* DLL_THREAD_ATTACH */', DLL_THREAD_DETACH: '3 /* DLL_THREAD_DETACH */', TRUE: 'true', FALSE: 'false'}}});
row({id: 'const.nullopt', kind: 'ident', keys: ['std::nullopt'], status: 'adapted', cpp: 'std::nullopt', js: 'undefined', emit: 'undefined', tag: 'optional'});
row({id: 'const.npos', kind: 'ident', keys: ['std::string::npos', 'std::wstring::npos', 'std::string_view::npos', 'std::wstring_view::npos', 'npos'], status: 'adapted', cpp: 'std::string::npos', js: '-1 (as a length / position argument of substr, find, rfind: Infinity through __cpp2js.npos)', emit: '-1', tag: 'int'});
row({id: 'const.gameTime', kind: 'ident', keys: ['GameTime::OneDay', 'GameTime::OneHour', 'GameTime::OneMinute', 'GameTime::OneSecond'], status: 'direct', cpp: 'GameTime::OneDay', js: 'sdk.values.GameTime.OneDay', emit: {fn: 'constant', values: {'GameTime::OneDay': '86400', 'GameTime::OneHour': '3600', 'GameTime::OneMinute': '60', 'GameTime::OneSecond': '1'}}, tag: 'int'});
row({id: 'const.limits', kind: 'ident', keys: ['SIZE_MAX', 'UINT64_MAX', 'INT32_MAX', 'INT32_MIN', 'UINT32_MAX', 'INT_MAX', 'INT_MIN', 'UINT_MAX', 'UINT8_MAX', 'UINT16_MAX', 'INT16_MAX', 'INT8_MAX', 'FLT_MAX', 'DBL_MAX', 'FLT_EPSILON', 'DBL_EPSILON', 'MAX_PATH', 'M_PI'], status: 'direct', cpp: 'INT32_MAX / FLT_MAX / MAX_PATH / M_PI / SIZE_MAX', js: 'numeric literal (SIZE_MAX / UINT64_MAX: the BigInt 2^64 - 1; mixing it with Number arithmetic is untranslated)', emit: {fn: 'constant', values: {SIZE_MAX: '18446744073709551615n', UINT64_MAX: '18446744073709551615n', INT32_MAX: '2147483647', INT32_MIN: '-2147483648', UINT32_MAX: '4294967295', INT_MAX: '2147483647', INT_MIN: '-2147483648', UINT_MAX: '4294967295', UINT8_MAX: '255', UINT16_MAX: '65535', INT16_MAX: '32767', INT8_MAX: '127', FLT_MAX: '3.4028234663852886e+38', DBL_MAX: 'Number.MAX_VALUE', FLT_EPSILON: '1.1920928955078125e-7', DBL_EPSILON: 'Number.EPSILON', MAX_PATH: '260', M_PI: 'Math.PI'}}, tag: 'number'});

// ---- Version macros outside Query (literal objects: module-level tables are evaluated before Main) ----
row({id: 'macro.semver', kind: 'call', keys: ['RED4EXT_V1_SEMVER', 'RED4EXT_SEMVER', 'RED4EXT_V1_SEMVER_EX', 'RED4EXT_SEMVER_EX'], status: 'direct', cpp: 'RED4EXT_V1_SEMVER(M,m,p)', js: '{major, minor, patch, prerelease:{type, number}}', emit: {fn: 'semverObject'}, cite: 'src/core.js:10-21'});
row({id: 'macro.filever', kind: 'call', keys: ['RED4EXT_V1_FILEVER', 'RED4EXT_FILEVER'], status: 'direct', cpp: 'RED4EXT_V1_FILEVER(a,b,c,d)', js: '{major, minor, build, revision}', emit: 'Object.freeze({major: $0, minor: $1, build: $2, revision: $3})'});
row({id: 'macro.runtime', kind: 'ident', keys: ['RED4EXT_V1_RUNTIME_VERSION_*', 'RED4EXT_RUNTIME_*'], status: 'direct', cpp: 'RED4EXT_V1_RUNTIME_VERSION_2_31', js: 'Object.freeze({major:3, minor:0, build, revision}) from Runtime.hpp', emit: {fn: 'runtimeConstant'}, cite: 'src/sdk-values.js:81-90'});
row({id: 'macro.sdk', kind: 'ident', keys: ['RED4EXT_V1_SDK_VERSION_CURRENT', 'RED4EXT_V1_SDK_VERSION_1_0_0_COMPAT_0_5_0', 'RED4EXT_SDK_LATEST'], status: 'adapted', cpp: 'RED4EXT_V1_SDK_VERSION_*', js: '"1.0.0" / "0.5.0"', emit: {fn: 'sdkConstant'}, cite: 'src/sdk-values.js:74-79'});

// ---- Sdk table ----
row({id: 'sdk.logger', kind: 'member', keys: ['sdk.logger'], status: 'direct', cpp: 'aSdk->logger', js: 'sdk.logger', emit: '$recv.logger', tag: 'logger'});
row({id: 'sdk.hooking', kind: 'member', keys: ['sdk.hooking'], status: 'direct', cpp: 'aSdk->hooking', js: 'sdk.hooking', emit: '$recv.hooking', tag: 'hooking'});
row({id: 'sdk.gameStates', kind: 'member', keys: ['sdk.gameStates'], status: 'direct', cpp: 'aSdk->gameStates', js: 'sdk.gameStates', emit: '$recv.gameStates', tag: 'gameStates'});
row({id: 'sdk.scripts', kind: 'member', keys: ['sdk.scripts'], status: 'direct', cpp: 'aSdk->scripts', js: 'sdk.scripts', emit: '$recv.scripts', tag: 'scripts'});
row({id: 'sdk.runtime', kind: 'member', keys: ['sdk.runtime'], status: 'adapted', limited: true, cpp: 'aSdk->runtime (const SemVer*)', js: 'sdk.runtimeVersion', emit: '$recv.runtimeVersion', tag: 'semver', note: 'null before onGameLoaded on the client, for hotfix builds and on the server (d.ts:99-104).'});
row({id: 'semver.fields', kind: 'member', keys: ['semver.major', 'semver.minor', 'semver.patch', 'fileVer.major', 'fileVer.minor', 'fileVer.build', 'fileVer.revision'], status: 'direct', cpp: 'SemVer fields', js: 'same fields', emit: {fn: 'field'}, tag: 'int'});

// ---- Logger ----
const LOG = ['Trace', 'Debug', 'Info', 'Warn', 'Error', 'Critical'];
row({id: 'logger.plain', kind: 'member', keys: [...LOG, ...LOG.map(n => n + 'W')].map(n => 'logger.' + n), status: 'direct', cpp: 'logger->Info(handle, "text") / InfoW', js: 'sdk.logger.Info(handle, text)', emit: {fn: 'loggerCall'}, cite: 'src/core.js:449-454'});
row({id: 'logger.format', kind: 'member', keys: [...LOG.map(n => n + 'F'), ...LOG.map(n => n + 'WF')].map(n => 'logger.' + n), status: 'direct', cpp: 'logger->InfoF(handle, fmt, ...)', js: 'sdk.logger.InfoF(handle, fmt, ...args)', emit: {fn: 'loggerCall', format: true}, note: '%p is rewritten to "[ptr]"; 64-bit values must be safe integers, BigInt or decimal strings.', cite: 'src/log-format.js:3-4'});

// ---- Game states ----
row({id: 'gameStates.Add', kind: 'member', keys: ['gameStates.Add'], status: 'adapted', cpp: 'gameStates->Add(handle, EGameStateType::T, &state)', js: 'sdk.gameStates.Add(handle, T, {OnEnter, OnUpdate, OnExit})', emit: {fn: 'gameStatesAdd'}, caps: ['gameLifecycle'], note: 'Client: Running=onGameLoaded (OnUpdate result ignored), Shutdown=resourceStop; callbacks receive no CGameApplication.', cite: 'src/core.js:590-604,738-818'});
row({id: 'gameState.struct', kind: 'type', keys: ['GameState'], status: 'direct', cpp: 'RED4ext::v1::GameState {OnEnter, OnUpdate, OnExit}', js: '{OnEnter, OnUpdate, OnExit} (nullptr members omitted)', typeKind: 'gameState'});
row({id: 'gameState.fields', kind: 'member', keys: ['gameState.OnEnter', 'gameState.OnUpdate', 'gameState.OnExit'], status: 'direct', cpp: 'state.OnEnter = &Fn', js: 'state.OnEnter = Fn', emit: {fn: 'field'}, tag: 'function'});

// ---- Hooking (address-based only in the corpus) ----
row({id: 'hooking.Attach.named', kind: 'internal', keys: [], status: 'adapted', limited: true, caps: ['namedHooks'], cpp: 'hooking->Attach(handle, rtti->GetClass("C")->GetFunction("M"), &Detour, &Original)', js: '__cpp2js.namedHook(handle, "C", "M", Detour, o => Original = o) -> sdk.hooking.Attach(handle, {className:"C", methodName:"M", mode:"override"}, cb, original)', note: 'Named override hook installed at onInit; the call convention of original.call(...) is inferred and must be verified live.', cite: 'src/core.js:489-530'});
row({id: 'hooking.Detach.named', kind: 'internal', keys: [], status: 'adapted', caps: ['namedHooks'], cpp: 'hooking->Detach(handle, <named target>)', js: 'sdk.hooking.Detach(handle, {className, methodName})', cite: 'src/core.js:532-543'});
row({id: 'hooking.Attach.address', kind: 'member', keys: ['hooking.Attach'], status: 'unavailable', category: 'address hook', cpp: 'hooking->Attach(handle, address, &Detour, &Original)', js: '__cpp2js.untranslated(...)', emit: {fn: 'hookAttach'}, suggestion: 'sdk.hooking.Attach(handle, {className, methodName, mode:"before"|"after"|"override"}, fn, original) on a script-visible class method', cite: 'src/core.js:517-519; docs/COMPATIBILITY.md:30'});
row({id: 'hooking.Detach.address', kind: 'member', keys: ['hooking.Detach'], status: 'unavailable', category: 'address unhook', cpp: 'hooking->Detach(handle, address)', js: '__cpp2js.untranslated(...)', emit: {fn: 'hookDetach'}, suggestion: 'sdk.hooking.Detach(handle, token) for a named hook; all hooks are released at unload', cite: 'src/core.js:534'});
row({id: 'hooking.trampoline', kind: 'internal', keys: [], status: 'unavailable', category: 'hook trampoline call', cpp: 'g_original(args...) through a function pointer whose address was handed to a hook', js: '__cpp2js.untranslated(...)', suggestion: 'original.call(...) inside an override hook (sdk.hooking.Attach with an original holder)'});

// ---- Scripts ----
row({id: 'scripts.Add', kind: 'member', keys: ['scripts.Add'], status: 'adapted', cpp: 'scripts->Add(handle, L"path")', js: 'sdk.scripts.Add(handle, "assets/<id>/<path>.redscripts")', emit: {fn: 'scriptsAdd'}, note: 'Only precompiled .redscript(s) declared in assets.json load (src/core.js:641-653).'});
row({id: 'scripts.refTypes', kind: 'member', keys: ['scripts.RegisterNeverRefType', 'scripts.RegisterMixedRefType'], status: 'adapted', limited: true, cpp: 'scripts->RegisterNeverRefType("T")', js: 'sdk.scripts.RegisterNeverRefType("T")', emit: '$recv.$name($0)', tag: 'bool', note: 'Metadata only (no script compiler).'});

// ---- RTTI system (mp-local registry) ----
row({id: 'rtti.Get', kind: 'call', keys: ['CRTTISystem::Get', 'CRTTISystem::Get()'], status: 'adapted', cpp: 'CRTTISystem::Get()', js: 'sdk.rttiSystem', emit: S + '.rttiSystem', tag: 'rtti', caps: ['rttiSystem'], note: 'Local registry, invisible to REDengine and redscript (docs/RTTI-REGISTRY.md).'});
row({id: 'rtti.callbacks', kind: 'member', keys: ['rtti.AddRegisterCallback', 'rtti.AddPostRegisterCallback'], status: 'direct', cpp: 'rtti->AddRegisterCallback(fn)', js: 'sdk.rttiSystem.AddRegisterCallback(fn)', emit: '$recv.$name($0)', tag: 'bool', note: 'Run when the local registry seals after every Main(Load).'});
row({id: 'rtti.registrator', kind: 'call', keys: ['RTTIRegistrator::Add'], status: 'adapted', cpp: 'RTTIRegistrator::Add(RegisterTypes, PostRegisterTypes)', js: 'sdk.rttiSystem.RTTIRegistrator.Add(RegisterTypes, PostRegisterTypes)', emit: {fn: 'registrator'}, caps: ['rttiSystem'], tag: 'bool'});
row({id: 'rtti.nextId', kind: 'call', keys: ['RTTIRegistrator::GetNextId'], status: 'direct', cpp: 'RTTIRegistrator::GetNextId()', js: 'sdk.rttiSystem.RTTIRegistrator.GetNextId()', emit: S + '.rttiSystem.RTTIRegistrator.GetNextId()', caps: ['rttiSystem'], tag: 'int'});
row({id: 'rtti.GetClass', kind: 'member', keys: ['rtti.GetClass'], status: 'adapted', cpp: 'rtti->GetClass("Name")', js: 'plugin class: the TTypedClass facade; engine class: __cpp2js.engineClass(name) (RegisterFunction/GetFunction only)', emit: {fn: 'getClass'}});
row({id: 'rtti.GetClass.engine', kind: 'internal', keys: [], status: 'adapted', limited: true, cpp: 'rtti->GetClass("<engine class>")', js: '__cpp2js.engineClass("<name>")', note: 'Engine classes are not in the local registry; the facade only supports RegisterFunction (sdk.natives.RegisterClassFunction) and GetFunction (for ExecuteFunction). Anything else throws.'});
row({id: 'natives.GetClass', kind: 'internal', keys: [], since: '0.3.0', status: 'direct', cpp: 'rtti->GetClass("<engine class>") for reflection', js: 'sdk.natives.GetClass(name)', caps: ['gameCalls', 'classCatalog']});
row({id: 'rtti.unknownType', kind: 'internal', keys: [], status: 'unavailable', category: 'RTTI type unknown to the local registry', cpp: 'func->AddParam("Vector4", "v") / func->SetReturnType("<engine struct>")', js: '__cpp2js.untranslated(...)', suggestion: 'scalars, engine enums, array:/handle: of known types, or a TTypedClass of this plugin', cite: 'src/rtti-registry.js:126-147'});
row({id: 'rtti.GetType', kind: 'member', keys: ['rtti.GetType'], status: 'adapted', limited: true, cpp: 'rtti->GetType("Name")', js: 'sdk.rttiSystem.GetType("Name") (local types only)', emit: {fn: 'getType'}});
row({id: 'rtti.GetEnum', kind: 'member', keys: ['rtti.GetEnum'], status: 'direct', cpp: 'rtti->GetEnum("gamedataStatType")', js: 'sdk.rttiSystem.GetEnum(name)', emit: '$recv.GetEnum($0)', tag: 'unknownObj'});
row({id: 'rtti.GetFunction', kind: 'member', keys: ['rtti.GetFunction'], status: 'adapted', limited: true, cpp: 'rtti->GetFunction("Name")', js: 'sdk.rttiSystem.GetFunction(name) (local functions only)', emit: '$recv.GetFunction($0)', tag: 'unknownObj'});
row({id: 'rtti.RegisterType', kind: 'member', keys: ['rtti.RegisterType'], status: 'adapted', limited: true, cpp: 'rtti->RegisterType(&cls[, asyncId])', js: '__cpp2js.registerType(cls) -> sdk.rttiSystem.RegisterType({kind:"class", ...})', emit: {fn: 'registerType'}, note: 'Local only, not visible to redscript; literal async ids are dropped.'});
row({id: 'rtti.RegisterFunction', kind: 'member', keys: ['rtti.RegisterFunction'], status: 'adapted', limited: true, cpp: 'rtti->RegisterFunction(CGlobalFunction*)', js: '__cpp2js.registerGlobalFunction(fn) -> sdk.rttiSystem.RegisterFunction({name, params, returnType, flags, impl})', emit: '__cpp2js.registerGlobalFunction($0)', note: 'Local only: not callable from redscript on CyberMP. Move it to a stub class + sdk.natives.RegisterNativeFunction for game use.'});
row({id: 'rtti.enumerate', kind: 'member', keys: ['rtti.types', 'rtti.funcs', 'rtti.GetClasses', 'rtti.GetEnums', 'rtti.GetNativeTypes', 'rtti.GetGlobalFunctions'], status: 'unavailable', category: 'engine RTTI enumeration', cpp: 'rtti->types.for_each(...) / GetClasses', js: '__cpp2js.untranslated(...)', emit: {fn: 'unavailable'}, suggestion: 'sdk.rttiSystem.GetNativeTypes / GetClasses / Dump.ToJSON (mp-local scope only)'});
row({id: 'rtti.TTypedClass', kind: 'type', keys: ['TTypedClass', 'TNativeClass', 'CClass'], status: 'adapted', limited: true, cpp: 'TTypedClass<T> cls("Name")', js: '__cpp2js.localClass("Name") facade; RegisterType -> sdk.rttiSystem.RegisterType', typeKind: 'localClass', caps: ['rttiSystem']});
row({id: 'rtti.class.facade', kind: 'member', keys: ['localClass.RegisterFunction', 'localClass.GetFunction', 'localClass.GetProperty', 'localClass.CreateInstance', 'localClass.flags', 'localClass.parent', 'localClass.name', 'localClass.GetName',
  'classRef.RegisterFunction', 'classRef.GetFunction', 'classRef.flags', 'classRef.parent', 'classRef.GetName',
  'engineClass.RegisterFunction', 'engineClass.GetFunction', 'engineClass.GetName'], status: 'adapted', cpp: 'cls.RegisterFunction(fn) / cls->GetFunction("M") / cls.flags / cls.parent', js: 'same member on the __cpp2js class facade', emit: {fn: 'facade'}});
row({id: 'rtti.engine.property', kind: 'member', keys: ['engineClass.GetProperty', 'engineClass.GetProperties', 'engineClass.CreateInstance', 'engineClass.props', 'engineClass.funcs', 'engineClass.staticFuncs', 'engineClass.GetFunctions'], status: 'unavailable', category: 'engine property access', cpp: 'engineCls->GetProperty("p")->GetValue<T>(inst)', js: '__cpp2js.untranslated(...)', emit: {fn: 'unavailable'}, suggestion: 'call a script getter/setter through sdk.natives.ExecuteFunction(obj, "GetX")'});
row({id: 'rtti.CNamePool', kind: 'call', keys: ['CNamePool::Add'], status: 'adapted', cpp: 'CNamePool::Add("Name")', js: 'sdk.hashing.namePool.Add("Name")', emit: S + '.hashing.namePool.Add($0)', caps: ['hashing'], tag: 'cname', note: 'Per-plugin pool (limit 4096).'});
row({id: 'rtti.CNamePool.Get', kind: 'call', keys: ['CNamePool::Get'], status: 'adapted', cpp: 'CNamePool::Get(name)', js: 'sdk.hashing.namePool.Get(name)', emit: S + '.hashing.namePool.Get($0)', caps: ['hashing'], tag: 'string'});

// ---- Function registration ----
row({id: 'fn.create', kind: 'call', keys: ['CGlobalFunction::Create', 'CClassFunction::Create', 'CClassStaticFunction::Create'], status: 'adapted', cpp: 'CGlobalFunction::Create("N", "N", &Fn) / CClassFunction::Create(cls, ...)', js: '__cpp2js.createFunction(kind, owner, "N", Fn) builder with AddParam / SetReturnType / flags', emit: {fn: 'createFunction'}, tag: 'funcBuilder'});
row({id: 'fn.builder', kind: 'member', keys: ['funcBuilder.AddParam', 'funcBuilder.SetReturnType', 'funcBuilder.flags', 'funcBuilder.GetName', 'funcBuilder.fullName', 'funcBuilder.shortName'], status: 'direct', cpp: 'func->AddParam("Int32", "x") / SetReturnType("Bool") / flags = {...}', js: 'same member on the builder', emit: {fn: 'facade'}});
row({id: 'fn.engineClassFunction', kind: 'internal', keys: [], status: 'adapted', caps: ['nativeFunctionBinding'], cpp: 'engineCls->RegisterFunction(CClassFunction*)', js: 'sdk.natives.RegisterClassFunction({className, methodName, params, impl})', note: 'Needs a precompiled redscript stub declared in assets.json (see redscript-stubs/).', cite: 'src/game-natives.js:419-459'});
row({id: 'fn.getParameter', kind: 'call', keys: ['GetParameter'], status: 'adapted', cpp: 'RED4ext::GetParameter(aFrame, &x)', js: 'x = __cpp2js.param(aFrame)', emit: {fn: 'getParameter'}});
row({id: 'frame.code', kind: 'member', keys: ['frame.code'], status: 'dropped', cpp: 'aFrame->code++ (skip ParamEnd)', js: '(dropped)', emit: {fn: 'frameCode'}});
row({id: 'frame.other', kind: 'internal', keys: [], status: 'unavailable', category: 'script VM stack', cpp: 'aFrame->func / ->localVars / StepOver / OpcodeHandlers', js: '__cpp2js.untranslated(...)', suggestion: 'read parameters with GetParameter only'});
row({id: 'fn.flagsFields', kind: 'member', keys: ['flags.*'], status: 'direct', cpp: 'flags.isNative / flags.isStatic', js: 'same property of the flags object', emit: {fn: 'field'}, tag: 'bool'});
row({id: 'fn.flagsType', kind: 'type', keys: ['CBaseFunction::Flags', 'CClass::Flags', 'CProperty::Flags'], status: 'direct', cpp: 'CBaseFunction::Flags flags = {.isNative = true}', js: '{isNative: true}', typeKind: 'flags'});

// ---- Game calls ----
row({id: 'natives.ExecuteGlobalFunction', kind: 'call', keys: ['ExecuteGlobalFunction'], status: 'adapted', cpp: 'ExecuteGlobalFunction("Name;Sig", &out, gameInstance, args...)', js: 'out = sdk.natives.ExecuteGlobalFunction("Name", ...args)', emit: {fn: 'executeGlobalFunction'}, caps: ['gameCalls'], note: ';Sig stripped and the ScriptGameInstance argument dropped (verify live); throws instead of returning false.', cite: 'src/game-natives.js:362-368'});
row({id: 'natives.ExecuteFunction', kind: 'call', keys: ['ExecuteFunction'], status: 'adapted', cpp: 'ExecuteFunction(instance, "M" | func, &out, args...)', js: 'out = sdk.natives.ExecuteFunction(instance, "M", ...args)', emit: {fn: 'executeFunction'}, caps: ['gameCalls'], cite: 'src/game-natives.js:369-377'});
row({id: 'natives.GetSystem', kind: 'internal', keys: [], status: 'adapted', caps: ['scriptGameInstance'], cpp: 'ExecuteFunction("ScriptGameInstance", "GetX", &out, &gi) / ExecuteFunction("gameXSystem", ...)', js: 'sdk.natives.ScriptGameInstance.GetSystem("X")', note: 'System getter derived from the native class name; verify that ScriptGameInstance.Get<Name> exists.'});
row({id: 'natives.ExecuteStaticFunction', kind: 'internal', keys: [], since: '0.3.0', status: 'adapted', caps: ['gameCalls', 'staticCalls'], cpp: 'ExecuteFunction("<Class>", "M", &out, args...) static call', js: 'sdk.natives.ExecuteStaticFunction("<Class>", "M", ...args)', note: 'Needs the MpClasses catalog packaged with the resource (npm run gen:mpclasses, then npm run build): the class and the static must be listed in it, and the call works once the game has loaded. Throws instead of returning false.', cite: 'src/natives-classes.js'});
row({id: 'natives.static.unavailable', kind: 'internal', keys: [], status: 'unavailable', category: 'static class call', cpp: 'ExecuteFunction("<Class>", "M", ...)', js: '__cpp2js.untranslated(...)'});
row({id: 'natives.New', kind: 'internal', keys: [], since: '0.3.0', status: 'direct', caps: ['gameCalls', 'constructors'], cpp: 'MakeHandle<EngineT>() / CreateInstance on engine classes', js: 'sdk.natives.New(className, init)'});
row({id: 'natives.gameInstance', kind: 'type', keys: ['ScriptGameInstance'], status: 'adapted', cpp: 'RED4ext::ScriptGameInstance gi;', js: 'dropped as a native argument; anything else throws (use sdk.natives.ScriptGameInstance.Get())', typeKind: 'gameInstance'});
row({id: 'natives.hostHandle', kind: 'type', keys: ['Handle', 'WeakHandle', 'IScriptable'], status: 'adapted', cpp: 'Handle<IScriptable> h; h.instance; if (h)', js: 'plain JS reference (null default)', typeKind: 'hostRef'});
row({id: 'natives.handle.members', kind: 'member', keys: ['hostRef.instance', 'hostRef.GetPtr', 'hostRef.get', 'hostRef.Lock', 'hostRef.Expired', 'hostRef.Reset'], status: 'adapted', cpp: 'h.instance / h.GetPtr() / w.Lock() / h.Reset()', js: 'h / h == null / h = null', emit: {fn: 'handleMember'}});
row({id: 'natives.engineMember', kind: 'internal', keys: [], status: 'unavailable', category: 'engine object member access', cpp: 'host->field / host->Method()', js: '__cpp2js.untranslated(...)', suggestion: 'sdk.natives.ExecuteFunction(obj, "Method", ...args)'});
row({id: 'natives.fnRef', kind: 'member', keys: ['fnRef.GetName', 'fnRef.shortName', 'fnRef.fullName'], status: 'adapted', cpp: 'func->GetName()', js: 'facade member', emit: {fn: 'facade'}});

// ---- Variants ----
row({id: 'variant.To', kind: 'call', keys: ['ToVariant'], status: 'adapted', cpp: 'ToVariant<T>(value)', js: 'sdk.natives.Variant.Local("<RTTI T>", value)', emit: {fn: 'toVariant'}, tag: 'variant', note: 'Validated by the local RTTI; pass the result to natives through sdk.natives.Variant.ToVariant(value, type).'});
row({id: 'variant.From', kind: 'call', keys: ['FromVariant'], status: 'adapted', cpp: 'FromVariant<T>(v) (std::optional)', js: 'sdk.natives.Variant.Extract(v)', emit: {fn: 'fromVariant'}, tag: 'optional'});
row({id: 'variant.type', kind: 'type', keys: ['Variant'], status: 'adapted', cpp: 'RED4ext::Variant v(value) / v.Set<T>(x) / v.Get<T>()', js: 'sdk.natives.Variant.Local(type, value) / sdk.natives.Variant.Extract(v)', typeKind: 'variant'});
row({id: 'variant.members', kind: 'member', keys: ['variant.Get', 'variant.Set', 'variant.IsEmpty', 'variant.GetType'], status: 'adapted', cpp: 'v.Get<T>() / v.Set<T>(x) / v.IsEmpty()', js: 'Extract / reassignment / == null', emit: {fn: 'variantMember'}});

// ---- Hashing and IDs ----
row({id: 'hash.cname', kind: 'call', keys: ['CName'], status: 'direct', cpp: 'CName("Foo")', js: 'sdk.hashing.CName.Hash("Foo")', emit: S + '.hashing.CName.Hash($0)', caps: ['hashing'], tag: 'cname', note: 'Canonical uint64 decimal string; compare with ===.'});
row({id: 'hash.cname.type', kind: 'type', keys: ['CName'], status: 'direct', cpp: 'CName n = "Foo"', js: 'sdk.hashing.CName.Hash("Foo")', typeKind: 'cname', caps: ['hashing']});
row({id: 'hash.cname.members', kind: 'member', keys: ['cname.ToString', 'cname.IsNone', 'cname.hash', 'cname.GetHash'], status: 'adapted', cpp: 'n.ToString() / n.IsNone() / n.hash', js: 'sdk.hashing.namePool.Get(n) / sdk.hashing.CName.IsNone(n) / n', emit: {fn: 'cnameMember'}, caps: ['hashing']});
row({id: 'hash.tweakdbid', kind: 'call', keys: ['TweakDBID'], status: 'adapted', cpp: 'TweakDBID("Items.X")', js: '"Items.X" (record path, used by sdk.natives.TweakDB) or sdk.hashing.TweakDBID.FromName(path).value', emit: {fn: 'tweakDBID'}, caps: ['hashing']});
row({id: 'hash.tweakdbid.type', kind: 'type', keys: ['TweakDBID'], status: 'adapted', cpp: 'TweakDBID id', js: 'record path string', typeKind: 'tdbpath'});
row({id: 'hash.resource', kind: 'call', keys: ['ResourcePath'], status: 'direct', cpp: 'ResourcePath("base\\\\x.ent")', js: 'sdk.hashing.ResourcePath.Hash(path)', emit: S + '.hashing.ResourcePath.Hash($0)', caps: ['hashing'], tag: 'string'});
row({id: 'hash.functions', kind: 'call', keys: ['FNV1a64', 'FNV1a32', 'Murmur3_32'], status: 'direct', cpp: 'FNV1a64(s) / FNV1a32 / Murmur3_32', js: 'sdk.hashing.<name>(s)', emit: S + '.hashing.$name($args)', caps: ['hashing'], tag: 'string'});
row({id: 'hash.crc32', kind: 'call', keys: ['CRC32'], status: 'adapted', cpp: 'CRC32(data, length, seed)', js: 'sdk.hashing.CRC32(string, seed)', emit: {fn: 'crc32'}, caps: ['hashing'], tag: 'int'});

// ---- TweakDB ----
row({id: 'tweakdb.Get', kind: 'call', keys: ['TweakDB::Get'], status: 'direct', cpp: 'TweakDB::Get()', js: 'sdk.natives.TweakDB', emit: S + '.natives.TweakDB', tag: 'tweakdb', caps: ['tweakDB']});
row({id: 'tweakdb.read', kind: 'member', keys: ['tweakdb.GetFlatValue', 'tweakdb.GetValue', 'tweakdb.TryGetValue', 'tweakdb.GetRecord', 'tweakdb.TryGetRecord', 'tweakdb.GetRecordsByType', 'tweakdb.Query', 'tweakdb.TryQuery', 'tweakdb.CreateRecord', 'tweakdb.UpdateRecord'], status: 'adapted', cpp: 'tdb->GetFlatValue(id) / GetRecord / Query / CreateRecord / UpdateRecord', js: 'sdk.natives.TweakDB.<same>(path, ...)', emit: {fn: 'tweakdbCall'}, caps: ['tweakDB'], note: 'Record paths instead of hashes; results are JS values/arrays.', cite: 'src/game-natives.js:547-574'});
row({id: 'tweakdb.flat', kind: 'member', keys: ['tdbFlat.GetValue'], status: 'adapted', cpp: 'flat->GetValue<T>()', js: 'the value (wrapper removed); *... = v -> sdk.natives.TweakDB.SetFlat(path, v)', emit: {fn: 'tdbFlatValue'}});
row({id: 'tweakdb.unavailable', kind: 'member', keys: ['tweakdb.AddQuery', 'tweakdb.ReplaceQuery', 'tweakdb.HasQuery', 'tweakdb.AddFlat', 'tweakdb.AddFlats', 'tweakdb.RemoveFlat', 'tweakdb.RemoveRecord', 'tweakdb.CreateFlatValue', 'tweakdb.GetDefaultFlatValue', 'tweakdb.AddGroupTag', 'tweakdb.ReplaceGroupTag', 'tweakdb.HasGroupTag'], status: 'unavailable', category: 'TweakDB write API not documented by CyberMP', cpp: 'tdb->AddFlat / RemoveRecord / ...', js: '__cpp2js.untranslated(...)', emit: {fn: 'unavailable'}, suggestion: 'sdk.natives.TweakDB.SetFlat / CreateRecord / UpdateRecord'});

// ---- Resources ----
row({id: 'resource.loading', kind: 'call', keys: ['ResourceLoader::Get', 'ResourceDepot::Get', 'RaRef', 'ResourceReference', 'ResourceAsyncReference'], status: 'unavailable', category: 'resource loading', cpp: 'ResourceLoader::Get()->LoadAsync(...)', js: '__cpp2js.untranslated(...)', emit: {fn: 'unavailable'}, suggestion: 'sdk.hashing.ResourcePath.Hash / ResourceReference for ids only; archive loading is not available on CyberMP'});

// ---- Engine internals and native code ----
const NATIVE = ['UniversalRelocBase::Resolve', 'UniversalRelocFunc', 'UniversalRelocPtr', 'RelocFunc', 'RelocPtr', 'RED4EXT_OFFSET_TO_ADDR', 'GameReflection::Dump',
  'CGameEngine::Get', 'Memory::Allocate', 'GetModuleHandle', 'GetModuleHandleA', 'GetModuleHandleW', 'GetModuleHandleExW', 'GetModuleHandleExA', 'GetModuleFileNameW', 'GetModuleFileNameA',
  'GetProcAddress', 'VirtualProtect', 'VirtualAlloc', 'VirtualFree', 'VirtualQuery', 'ReadProcessMemory', 'WriteProcessMemory', 'FlushInstructionCache', 'memcpy', 'memset', 'memcmp', 'memmove',
  'std::memcpy', 'std::memset', 'std::memcmp', 'std::memmove', 'AddVectoredExceptionHandler', 'RemoveVectoredExceptionHandler', 'SetUnhandledExceptionFilter', 'GetFileVersionInfoW',
  'GetFileVersionInfoSizeW', 'VerQueryValueW', 'GetFileAttributesW', 'GetLastError', 'MessageBox', 'MessageBoxW', 'MessageBoxA', 'GetAsyncKeyState', 'GetKeyState', 'GetCurrentProcess',
  'GetCurrentProcessId', 'GetCurrentThreadId', 'CloseHandle', 'IsBadReadPtr', 'DetourAttach', 'DetourDetach', 'DetourTransactionBegin', 'DetourTransactionCommit', 'DetourUpdateThread',
  'MH_Initialize', 'MH_CreateHook', 'MH_EnableHook', 'MH_DisableHook', 'MH_Uninitialize', 'LoadLibraryW', 'LoadLibraryA', 'FreeLibrary', 'GetSystemDirectoryW', 'SHGetKnownFolderPath'];
row({id: 'native.memory', kind: 'call', keys: NATIVE, status: 'unavailable', category: 'native memory/Win32', cpp: 'Resolve/Reloc/VirtualProtect/GetModuleHandle/MessageBox/memcpy ...', js: '__cpp2js.untranslated(...)', emit: {fn: 'unavailable'}, suggestion: 'no equivalent on CyberMP: port the behaviour to named hooks, sdk.config or assets', cite: 'docs/COMPATIBILITY.md:202-206,216-217,251-266'});
row({id: 'native.win32consts', kind: 'prefix', keys: ['EXCEPTION_', 'IMAGE_', 'INVALID_HANDLE_VALUE', 'MB_', 'TH32CS_', 'THREAD_', 'PAGE_', 'MEM_', 'VK_', 'HIWORD', 'LOWORD', 'VS_', 'CONTEXT_', 'STATUS_', 'ERROR_', 'GENERIC_', 'FILE_', 'OPEN_EXISTING', 'CREATE_ALWAYS', 'HKEY_', 'KEY_', 'MAKEINTRESOURCE', 'WM_', 'SW_', 'PIMAGE_', 'PEXCEPTION_', 'IMAGE_FIRST_SECTION'], status: 'unavailable', category: 'native memory/Win32', cpp: 'Win32 constants and macros (EXCEPTION_*, IMAGE_*, MB_*, HIWORD ...)', js: '__cpp2js.untranslated(...)', suggestion: 'no equivalent on CyberMP'});
const THREADS = ['CreateThread', 'CreateToolhelp32Snapshot', 'Thread32First', 'Thread32Next', 'OpenThread', 'SuspendThread', 'ResumeThread', 'Sleep', 'std::this_thread::sleep_for',
  'std::this_thread::yield', 'std::async', 'std::thread', 'std::jthread', '_beginthreadex', 'WaitForSingleObject'];
row({id: 'native.threads', kind: 'call', keys: THREADS, status: 'unavailable', category: 'threading', cpp: 'std::thread / CreateThread / SuspendThread / Sleep', js: '__cpp2js.untranslated(...)', emit: {fn: 'unavailable'}, suggestion: 'sdk.jobs.CreateQueue(handle) or a gameStates OnUpdate tick'});
const FILES = ['fopen', '_wfopen', '_wfopen_s', 'fopen_s', 'fgets', 'fgetws', 'fputs', 'fread', 'fwrite', 'fclose', 'fseek', 'ftell', 'fflush', 'CreateFileW', 'CreateFileA', 'ReadFile',
  'WriteFile', 'CreateDirectoryW', 'DeleteFileW', 'GetPrivateProfileIntW', 'GetPrivateProfileStringW', 'swprintf_s', '_snwprintf_s', 'wcscpy_s', 'wcscat_s', 'strcpy_s', 'strcat_s', 'wcsncpy_s', 'wcsrchr', 'strrchr', 'wcslen', 'strlen'];
row({id: 'native.files', kind: 'call', keys: FILES, status: 'unavailable', category: 'file IO / C string buffers', cpp: 'fopen / _wfopen_s / fgets / swprintf_s / strcpy_s', js: '__cpp2js.untranslated(...)', emit: {fn: 'unavailable'}, suggestion: 'sdk.config (read-only plugin config) on the client; sdk.fileStreams on the server only'});
row({id: 'native.prefixes', kind: 'prefix', keys: ['std::filesystem::', 'std::ifstream', 'std::ofstream', 'std::fstream', 'std::wofstream', 'std::wifstream', 'std::stringstream', 'std::ostringstream', 'std::istringstream', 'std::wstringstream', 'std::chrono::'], status: 'unavailable', category: 'std file/stream/chrono API', cpp: 'std::filesystem / std::ofstream / std::stringstream / std::chrono', js: '__cpp2js.untranslated(...)', suggestion: 'sdk.config, string concatenation, Date.now()'});
row({id: 'native.thirdParty', kind: 'prefix', keys: ['Poco::', 'nlohmann::', 'YAML::', 'toml::', 'Json::', 'rapidjson::', 'httplib::', 'curl_', 'Red::', 'RedLib::'], status: 'unavailable', category: 'third-party library', cpp: 'Poco / nlohmann::json / yaml-cpp / RedLib', js: '__cpp2js.untranslated(...)', suggestion: 'JSON.parse / JSON.stringify, sdk.rpc or sdk.services; RedLib needs a manual port'});
row({id: 'native.engineTypes', kind: 'prefix', keys: ['game::', 'world::', 'ink::', 'ent::', 'anim::', 'vehicle::', 'red::', 'rtti::', 'CBaseRTTIType', 'CGameApplication', 'CBaseEngine', 'GameInstance', 'CStack', 'OpcodeHandlers', 'JobQueue', 'JobHandle', 'SharedPtr', 'UniquePtr', 'CResource', 'ResourceToken', 'ResourceRequest', 'CurveData', 'HDRColor', 'DynArray<Variant>'], status: 'unavailable', category: 'engine class layout', cpp: 'generated engine classes and engine-internal types', js: '__cpp2js.untranslated(...)', suggestion: 'script-visible methods through sdk.natives.ExecuteFunction'});

// ---- Logging outside the SDK ----
row({id: 'log.printf', kind: 'call', keys: ['printf', 'std::printf', 'wprintf', 'std::wprintf', 'puts', 'std::puts'], status: 'adapted', cpp: 'printf("fmt", ...)', js: 'sdk.logger.InfoF(handle, "fmt", ...args)', emit: {fn: 'printfLog'}, note: 'stdout is not visible in the game.'});
row({id: 'log.fprintf', kind: 'call', keys: ['fprintf', 'std::fprintf', 'fwprintf'], status: 'adapted', cpp: 'fprintf(stderr, "fmt", ...)', js: 'sdk.logger.ErrorF(handle, "fmt", ...args)', emit: {fn: 'fprintfLog'}});
row({id: 'log.sprintf', kind: 'call', keys: ['sprintf', 'sprintf_s', 'snprintf', 'std::snprintf', 'std::sprintf', 'swprintf', '_snprintf', 'vsnprintf'], status: 'adapted', cpp: 'snprintf(buf, n, "fmt", ...)', js: 'buf = __cpp2js.sprintf("fmt", ...args)', emit: {fn: 'sprintf'}});
row({id: 'log.debugString', kind: 'call', keys: ['OutputDebugStringA', 'OutputDebugStringW', 'OutputDebugString'], status: 'adapted', cpp: 'OutputDebugStringW(s)', js: 'sdk.logger.Debug(handle, s)', emit: S + '.logger.Debug(' + H + ', $0)'});
row({id: 'log.stream', kind: 'internal', keys: ['std::cout', 'std::wcout', 'std::cerr', 'std::wcerr', 'std::clog'], status: 'adapted', cpp: 'std::cout << a << b << std::endl', js: 'sdk.logger.Info(handle, String(a) + String(b))', note: 'std::endl/std::flush dropped; std::boolalpha/std::hex/std::dec handled.'});
row({id: 'log.fmt', kind: 'call', keys: ['fmt::format', 'std::format'], status: 'adapted', cpp: 'fmt::format("{} {:x}", ...)', js: '__cpp2js.fmt("{} {:x}", ...args)', emit: '__cpp2js.fmt($args)', tag: 'string', fmtArgs: true});
row({id: 'log.spdlog', kind: 'call', keys: ['spdlog::trace', 'spdlog::debug', 'spdlog::info', 'spdlog::warn', 'spdlog::error', 'spdlog::critical'], status: 'adapted', cpp: 'spdlog::info("fmt {}", args)', js: 'sdk.logger.Info(handle, __cpp2js.fmt(fmt, ...args))', emit: {fn: 'spdlog'}});
row({id: 'log.spdlogSetup', kind: 'call', keys: ['spdlog::set_level', 'spdlog::set_pattern', 'spdlog::flush_on', 'spdlog::set_default_logger', 'spdlog::register_logger', 'spdlog::shutdown', 'spdlog::flush_every', 'spdlog::drop_all'], status: 'dropped', cpp: 'spdlog setup', js: '(dropped: sdk.logger replaces it)', emit: {fn: 'drop'}});
row({id: 'log.fmtPrint', kind: 'call', keys: ['fmt::print', 'std::print', 'std::println'], status: 'adapted', cpp: 'fmt::print("{}", x)', js: 'sdk.logger.Info(handle, __cpp2js.fmt(...))', emit: S + '.logger.Info(' + H + ', __cpp2js.fmt($args))', fmtArgs: true});

// ---- std:: library ----
row({id: 'semver.prerelease', kind: 'member', keys: ['semver.prerelease'], status: 'direct', cpp: 'SemVer::prerelease {type, number}', js: 'same object', emit: {fn: 'field'}, tag: 'prerelease'});
row({id: 'semver.prerelease.fields', kind: 'member', keys: ['prerelease.type', 'prerelease.number'], status: 'direct', cpp: 'SemVer::prerelease.type / .number', js: 'same fields', emit: {fn: 'field'}, tag: 'int'});
row({id: 'std.toString', kind: 'call', keys: ['std::to_string', 'std::to_wstring'], status: 'adapted', cpp: 'std::to_string(x)', js: 'String(x); float/double: x.toFixed(6) (the %f format of std::to_string)', emit: {fn: 'toStringNum'}, tag: 'string'});
row({id: 'std.math', kind: 'call', keys: ['std::min', 'std::max', 'std::abs', 'std::fabs', 'std::floor', 'std::ceil', 'std::round', 'std::sqrt', 'std::pow', 'std::sin', 'std::cos', 'std::tan', 'std::atan2', 'std::atan', 'std::asin', 'std::acos', 'std::exp', 'std::log', 'std::log10', 'std::trunc', 'std::hypot',
  'abs', 'fabs', 'floor', 'ceil', 'round', 'sqrt', 'pow', 'sin', 'cos', 'tan', 'atan2', 'fabsf', 'floorf', 'sqrtf', 'powf', 'roundf', 'min', 'max'], status: 'adapted', cpp: 'std::min / std::abs / std::sqrt ...', js: 'Math.<name>(...)', emit: {fn: 'math'}, tag: 'number'});
row({id: 'std.clamp', kind: 'call', keys: ['std::clamp'], status: 'adapted', cpp: 'std::clamp(x, lo, hi)', js: 'Math.min(Math.max(x, lo), hi)', emit: 'Math.min(Math.max($0, $1), $2)', tag: 'number'});
row({id: 'std.fmod', kind: 'call', keys: ['std::fmod', 'fmod', 'fmodf'], status: 'adapted', cpp: 'std::fmod(a, b)', js: '(a % b)', emit: '($0 % $1)', tag: 'number', prec: 20});
row({id: 'std.identity', kind: 'call', keys: ['std::move', 'std::forward', 'std::ref', 'std::cref', 'std::as_const'], status: 'adapted', cpp: 'std::move(x)', js: 'x', emit: {fn: 'identity'}});
row({id: 'std.makeObject', kind: 'call', keys: ['std::make_shared', 'std::make_unique', 'MakeHandle', 'MakeShared', 'MakeUnique'], status: 'adapted', cpp: 'std::make_shared<T>(args)', js: 'new T(args) for plugin types', emit: {fn: 'makeObject'}});
row({id: 'std.pair', kind: 'call', keys: ['std::make_pair', 'std::make_tuple', 'std::tie'], status: 'adapted', cpp: 'std::make_pair(a, b)', js: '[a, b]', emit: '[$args]', tag: 'pair'});
row({id: 'std.swap', kind: 'call', keys: ['std::swap'], status: 'adapted', cpp: 'std::swap(a, b)', js: '[a, b] = [b, a]', emit: '[$0, $1] = [$1, $0]', prec: 3});
row({id: 'std.parse', kind: 'call', keys: ['std::stoi', 'std::stol', 'std::stoll', 'std::stoul', 'std::stoull', 'atoi', 'atol', '_wtoi', 'std::stof', 'std::stod', 'atof', 'std::strtol', 'strtol', 'strtoul'], status: 'adapted', cpp: 'std::stoi(s) / atof(s)', js: '__cpp2js.stoi(s) / __cpp2js.stof(s)', emit: {fn: 'parseNumber'}, tag: 'number'});
row({id: 'std.sort', kind: 'call', keys: ['std::sort', 'std::stable_sort', 'std::reverse', 'std::ranges::sort', 'std::ranges::stable_sort', 'std::ranges::reverse'], status: 'adapted', cpp: 'std::sort(v.begin(), v.end()[, cmp])', js: 'v.sort(...) / v.reverse()', emit: {fn: 'sortRange'}});
row({id: 'std.eraseIf', kind: 'call', keys: ['std::erase_if', 'std::erase'], status: 'adapted', cpp: 'std::erase_if(container, pred) / std::erase(vec, value)', js: '__cpp2js.eraseIf(container, pred)', emit: {fn: 'eraseIf'}, tag: 'int'});
row({id: 'std.strcmp', kind: 'call', keys: ['std::strcmp', 'strcmp', 'std::wcscmp', 'wcscmp', '_stricmp', '_wcsicmp'], status: 'adapted', cpp: 'std::strcmp(a, b)', js: '__cpp2js.strcmp(a, b)', emit: {fn: 'strcmp'}, tag: 'int'});
row({id: 'std.algorithms', kind: 'call', keys: ['std::find', 'std::find_if', 'std::any_of', 'std::all_of', 'std::none_of', 'std::count', 'std::count_if', 'std::accumulate', 'std::remove', 'std::remove_if', 'std::transform', 'std::copy', 'std::fill', 'std::distance', 'std::advance', 'std::begin', 'std::end', 'std::size'], status: 'adapted', cpp: 'std::find_if(v.begin(), v.end(), pred) ...', js: 'array methods (find / some / every / filter / reduce)', emit: {fn: 'algorithm'}});
row({id: 'std.assert', kind: 'call', keys: ['assert', 'RED4EXT_ASSERT', 'RED4EXT_ASSERT_ESCAPE', 'RED4EXT_ASSERT_MSG'], status: 'adapted', cpp: 'assert(cond)', js: '__cpp2js.assert(cond, loc, text)', emit: {fn: 'assertCall'}});
row({id: 'std.chars', kind: 'call', keys: ['std::tolower', 'std::toupper', 'tolower', 'toupper', 'towlower', 'towupper', 'std::isdigit', 'isdigit', 'std::isspace', 'isspace', 'std::isalpha', 'isalpha'], status: 'adapted', cpp: 'std::tolower(c)', js: '__cpp2js.ctype.<name>(c)', emit: '__cpp2js.ctype.$base($0)', tag: 'int'});

// ---- Value types ----
const STRING_TYPES = ['std::string', 'std::wstring', 'std::string_view', 'std::wstring_view', 'std::u8string', 'std::u16string', 'CString', 'StringView', 'std::basic_string'];
row({id: 'type.string', kind: 'type', keys: STRING_TYPES, status: 'adapted', cpp: 'std::string / std::wstring / CString', js: 'JS string', typeKind: 'string', note: 'Lengths are UTF-16 code units.'});
row({id: 'string.members', kind: 'member', keys: ['size', 'length', 'empty', 'c_str', 'data', 'substr', 'find', 'rfind', 'append', 'push_back', 'pop_back', 'clear', 'starts_with', 'ends_with', 'compare', 'front', 'back', 'at', 'contains', 'Length', 'insert', 'erase', 'replace', 'find_first_of', 'find_last_of', 'ToString'].map(n => 'string.' + n), status: 'adapted', cpp: 's.size() / s.c_str() / s.substr / s.find', js: '.length / s / .substr / .indexOf (npos = -1)', emit: {fn: 'stringMember'}});
row({id: 'type.number', kind: 'type', keys: ['size_t', 'ptrdiff_t', 'intptr_t', 'uintptr_t', 'int8_t', 'uint8_t', 'int16_t', 'uint16_t', 'int32_t', 'uint32_t', 'int64_t', 'uint64_t', 'std::size_t', 'std::int8_t', 'std::uint8_t', 'std::int16_t', 'std::uint16_t', 'std::int32_t', 'std::uint32_t', 'std::int64_t', 'std::uint64_t', 'std::uintptr_t', 'std::intptr_t', 'DWORD', 'UINT', 'ULONG', 'LONG', 'WORD', 'BYTE', 'DWORD64', 'SIZE_T', 'BOOL', 'HRESULT'], status: 'adapted', cpp: 'fixed-width integers', js: 'Number (64-bit values above 2^53 lose precision)', typeKind: 'number'});
row({id: 'type.array', kind: 'type', keys: ['std::vector', 'std::array', 'std::deque', 'std::list', 'DynArray', 'StaticArray', 'std::initializer_list', 'std::span', 'Span'], status: 'adapted', cpp: 'std::vector<T> / DynArray<T> / std::array<T,N>', js: 'JS Array', typeKind: 'array'});
row({id: 'array.members', kind: 'member', keys: ['push_back', 'emplace_back', 'PushBack', 'EmplaceBack', 'pop_back', 'size', 'Size', 'empty', 'IsEmpty', 'clear', 'Clear', 'front', 'back', 'reserve', 'Reserve', 'shrink_to_fit', 'at', 'contains', 'Contains', 'resize', 'Resize', 'data', 'begin', 'end', 'erase', 'insert', 'Remove', 'RemoveAt', 'Insert', 'IndexOf', 'Find', 'swap', 'assign', 'cbegin', 'cend', 'rbegin', 'rend', 'fill'].map(n => 'array.' + n), status: 'adapted', cpp: 'v.push_back / v.size() / v.clear() / DynArray::PushBack', js: 'push / .length / .length = 0 / std::array fill', emit: {fn: 'arrayMember'}});
row({id: 'type.map', kind: 'type', keys: ['std::unordered_map', 'HashMap'], status: 'adapted', cpp: 'std::unordered_map<K,V> / HashMap', js: 'JS Map (64-bit keys as strings)', typeKind: 'map'});
// Ordered containers iterate in ascending key order (operator<); JS Map/Set keep insertion order, so range-for over them
// goes through __cpp2js.sortedEntries / sortedValues (number, string and CName keys only, otherwise untranslated).
row({id: 'type.map.ordered', kind: 'type', keys: ['std::map', 'std::multimap', 'Map'], status: 'adapted', cpp: 'std::map<K,V>', js: 'JS Map; iteration through __cpp2js.sortedEntries(m, keyKind)', typeKind: 'map', ordered: true});
row({id: 'map.members', kind: 'member', keys: ['find', 'count', 'contains', 'erase', 'size', 'empty', 'clear', 'at', 'insert', 'emplace', 'insert_or_assign', 'try_emplace', 'Get', 'Insert', 'InsertOrAssign', 'Emplace', 'Remove', 'Size', 'Clear', 'begin', 'end'].map(n => 'map.' + n), status: 'adapted', cpp: 'm.find(k) != m.end() / m.count(k) / m.erase(k) / m[k]', js: 'm.has(k) / m.delete(k) / __cpp2js.mapIndex(m, k, init)', emit: {fn: 'mapMember'}});
row({id: 'type.set', kind: 'type', keys: ['std::unordered_set', 'HashSet'], status: 'adapted', cpp: 'std::unordered_set<T> / HashSet', js: 'JS Set', typeKind: 'set'});
row({id: 'type.set.ordered', kind: 'type', keys: ['std::set', 'std::multiset'], status: 'adapted', cpp: 'std::set<T>', js: 'JS Set; iteration through __cpp2js.sortedValues(s, keyKind)', typeKind: 'set', ordered: true});
row({id: 'set.members', kind: 'member', keys: ['insert', 'emplace', 'count', 'contains', 'erase', 'size', 'empty', 'clear', 'find', 'end', 'begin'].map(n => 'set.' + n), status: 'adapted', cpp: 's.insert(x) / s.count(x)', js: 's.add(x) / s.has(x)', emit: {fn: 'setMember'}});
row({id: 'type.optional', kind: 'type', keys: ['std::optional'], status: 'adapted', cpp: 'std::optional<T>', js: 'value | undefined', typeKind: 'optional'});
row({id: 'optional.members', kind: 'member', keys: ['optional.has_value', 'optional.value', 'optional.value_or', 'optional.reset', 'optional.emplace'], status: 'adapted', cpp: 'o.has_value() / o.value() / o.value_or(d)', js: 'o !== undefined / __cpp2js.value(o) / o ?? d', emit: {fn: 'optionalMember'}});
row({id: 'type.pair', kind: 'type', keys: ['std::pair', 'std::tuple'], status: 'adapted', cpp: 'std::pair<A,B>', js: '[a, b]', typeKind: 'pair'});
row({id: 'pair.members', kind: 'member', keys: ['pair.first', 'pair.second'], status: 'adapted', cpp: 'p.first / p.second', js: 'p[0] / p[1]', emit: {fn: 'pairMember'}});
row({id: 'type.function', kind: 'type', keys: ['std::function', 'function-pointer', 'function-type', 'Callback'], status: 'adapted', cpp: 'std::function / function pointer', js: 'JS function', typeKind: 'function'});
row({id: 'type.atomic', kind: 'type', keys: ['std::atomic', 'std::atomic_bool', 'std::atomic_int', 'std::atomic_uint32_t', 'std::atomic_uint64_t'], status: 'adapted', cpp: 'std::atomic<T>', js: 'plain variable (single-threaded JS)', typeKind: 'atomic'});
row({id: 'atomic.members', kind: 'member', keys: ['load', 'store', 'fetch_add', 'fetch_sub', 'exchange', 'fetch_or', 'fetch_and', 'compare_exchange_strong', 'compare_exchange_weak'].map(n => 'atomic.' + n), status: 'adapted', cpp: 'a.load() / a.store(v) / a.fetch_add(n)', js: 'a / a = v / ((a += n) - n)', emit: {fn: 'atomicMember'}});
row({id: 'type.lock', kind: 'type', keys: ['std::mutex', 'std::recursive_mutex', 'std::shared_mutex', 'std::lock_guard', 'std::scoped_lock', 'std::unique_lock', 'std::shared_lock', 'SharedSpinLock', 'SpinLock', 'std::condition_variable', 'CRITICAL_SECTION', 'std::once_flag'], status: 'dropped', cpp: 'std::mutex / std::lock_guard / SharedSpinLock', js: '(removed: plugin code runs on one JS thread)', typeKind: 'lock'});
row({id: 'lock.members', kind: 'member', keys: ['lock', 'unlock', 'try_lock', 'lock_shared', 'unlock_shared', 'Lock', 'Unlock', 'LockShared', 'UnlockShared', 'notify_all', 'notify_one'].map(n => 'lock.' + n), status: 'dropped', cpp: 'm.lock() / m.unlock()', js: '(removed)', emit: {fn: 'lockMember'}});
row({id: 'type.memoryOrder', kind: 'ident', keys: ['std::memory_order_relaxed', 'std::memory_order_acquire', 'std::memory_order_release', 'std::memory_order_acq_rel', 'std::memory_order_seq_cst', 'std::memory_order::relaxed'], status: 'dropped', cpp: 'std::memory_order_*', js: '(ignored)', emit: '0', tag: 'int'});
row({id: 'stream.manip', kind: 'ident', keys: ['std::endl', 'std::flush', 'std::boolalpha', 'std::noboolalpha', 'std::hex', 'std::dec', 'std::oct', 'std::uppercase', 'std::nouppercase'], status: 'adapted', cpp: 'std::endl / std::hex', js: 'stream manipulator handled by the << translation', emit: {fn: 'manipulator'}});
row({id: 'type.engineValue', kind: 'type', keys: ['GameTime', 'Vector2', 'Vector3', 'Vector4', 'Quaternion', 'EulerAngles', 'Transform', 'WorldPosition', 'ItemID', 'EntityID', 'Box', 'Color', 'EngineTime'], status: 'adapted', limited: true, cpp: 'RED4ext::GameTime / Vector4 / ItemID values', js: 'opaque host value (null default); methods untranslated', typeKind: 'engineValue'});
row({id: 'engineValue.members', kind: 'internal', keys: [], status: 'unavailable', category: 'engine value type method', cpp: 'gameTime.AddHours(10) / v.X', js: '__cpp2js.untranslated(...)', suggestion: 'sdk.values.GameTime.* / sdk.values.Vector4.* (immutable values: reassign the result)'});
row({id: 'type.version', kind: 'type', keys: ['FileVer'], status: 'adapted', cpp: 'RED4ext::v1::FileVer value', js: 'plain {major, minor, build, revision} object (value-initialised to zeros, copied by value); == uses sdk.versions.CompareFileVer', typeKind: 'fileVer'});
row({id: 'type.semver', kind: 'type', keys: ['SemVer'], status: 'adapted', cpp: 'RED4ext::v1::SemVer value', js: 'plain {major, minor, patch, prerelease: {type, number}} object (value-initialised to zeros, copied by value); == uses sdk.versions.CompareSemVer', typeKind: 'semver'});
row({id: 'type.smartPtr', kind: 'type', keys: ['std::shared_ptr', 'std::unique_ptr'], status: 'adapted', cpp: 'std::shared_ptr<T> / std::unique_ptr<T> over a plugin class', js: 'plain object reference (null when empty); get() is the object, reset() sets null', typeKind: 'smartPtr', note: 'Ownership and destructors are not modelled (garbage collected).'});
row({id: 'type.bool', kind: 'type', keys: ['bool', 'BOOLEAN'], status: 'direct', cpp: 'bool', js: 'boolean', typeKind: 'bool'});

// ---- C++ language constructs (reported, not looked up) ----
row({id: 'lang.reinterpret', kind: 'internal', keys: [], status: 'unavailable', category: 'reinterpret_cast (raw memory)', cpp: 'reinterpret_cast<T>(x)', js: '__cpp2js.untranslated(...)', suggestion: 'no raw memory on CyberMP'});
row({id: 'lang.pointer', kind: 'internal', keys: [], status: 'unavailable', category: 'pointer arithmetic / raw pointer', cpp: '*(T*)(base + offset)', js: '__cpp2js.untranslated(...)'});
row({id: 'lang.seh', kind: 'internal', keys: [], status: 'unavailable', category: 'MSVC structured exception handling', cpp: '__try { } __except (...) { }', js: '__cpp2js.untranslated(...)'});
row({id: 'lang.template', kind: 'internal', keys: [], status: 'unavailable', category: 'template declaration', cpp: 'template <typename T> ...', js: '__cpp2js.untranslated(...)', suggestion: 'instantiate manually as plain JS functions'});
row({id: 'lang.parse', kind: 'internal', keys: [], status: 'unavailable', category: 'unparsed C++', cpp: '(syntax the converter does not parse)', js: '__cpp2js.untranslated(...)'});
row({id: 'lang.unknown', kind: 'internal', keys: [], status: 'unavailable', category: 'unknown external API', cpp: 'a function, type or identifier that is neither defined in the plugin sources nor in this table', js: '__cpp2js.untranslated(...)'});
row({id: 'lang.int64', kind: 'internal', keys: [], status: 'adapted', limited: true, cpp: 'int64_t / uint64_t arithmetic and bitwise operators', js: 'Number arithmetic checked at run time (__cpp2js.u64 / i64 throw beyond 2^53); | & ^ ~ through BigInt (__cpp2js.bit64)', note: 'Use BigInt (sdk.hashing.*Big) where exact 64-bit values matter.'});
row({id: 'lang.move', kind: 'internal', keys: [], status: 'adapted', cpp: 'T b = std::move(a) / new T(std::move(a)) / v.push_back(std::move(a))', js: '__cpp2js.moveFrom(a) (containers, structs: a is emptied in place) / __cpp2js.take(a, a = "" | null | undefined) (strings, smart pointers, handles, optionals)', note: 'the moved-from object is left empty, as the C++ move constructors leave it'});
row({id: 'lang.float', kind: 'internal', keys: [], status: 'adapted', cpp: 'float f = x; f += y; return f; 0.1f', js: 'Math.fround(...) on every store into a float and on float literals', note: 'intermediate float expressions are evaluated in double precision (C++ evaluates them in float)'});
row({id: 'lang.globalCtor', kind: 'internal', keys: [], status: 'adapted', cpp: 'global objects with constructors', js: 'module-level let initialised when the module is evaluated'});

const ROWS = Object.freeze(R.map(r => Object.freeze(r)));

// Runtime.hpp table (identical to src/sdk-values.js:81-90; tests/cpp2js-smoke.test.cjs compares them).
const RUNTIME_ROWS = Object.freeze([['1_50', 58, 35694], ['1_50_HOTFIX_1', 58, 60196], ['1_50_HOTFIX_2', 58, 63411], ['1_52', 59, 40169], ['1_52_HOTFIX_1', 60, 1056],
  ['1_60', 64, 38113], ['1_61', 66, 28510], ['1_61_HOTFIX_1', 68, 49653], ['1_62', 70, 58535], ['1_62_HOTFIX_1', 71, 13361], ['1_63', 72, 45053],
  ['1_63_HOTFIX_1', 72, 54038], ['2_00', 74, 53121], ['2_01', 74, 63017], ['2_02', 75, 25522], ['2_10', 76, 4238], ['2_11', 76, 41558], ['2_12', 76, 55031],
  ['2_12_HOTFIX_1', 76, 64179], ['2_13', 77, 64623], ['2_20', 78, 41888], ['2_21', 78, 57301], ['2_30', 80, 33925], ['2_31', 80, 51928], ['2_50', 88, 46235]]);
const RUNTIME_LATEST = '2_50';
const SDK_VERSIONS = Object.freeze({RED4EXT_V1_SDK_VERSION_CURRENT: '1.0.0', RED4EXT_V1_SDK_VERSION_1_0_0_COMPAT_0_5_0: '0.5.0', RED4EXT_SDK_LATEST: '1.0.0', RED4EXT_SDK_CURRENT: '1.0.0'});
const PRERELEASE = Object.freeze({NONE: 0, ALPHA: 1, BETA: 2, RC: 3});
// C++ type name -> RTTI type name (AddParam, ToVariant<T>, DefineClass properties).
const RTTI_NAMES = Object.freeze({bool: 'Bool', int8_t: 'Int8', uint8_t: 'Uint8', int16_t: 'Int16', uint16_t: 'Uint16', int32_t: 'Int32', uint32_t: 'Uint32', int: 'Int32', 'unsigned int': 'Uint32',
  int64_t: 'Int64', uint64_t: 'Uint64', float: 'Float', double: 'Double', CString: 'String', 'std::string': 'String', 'std::wstring': 'String', CName: 'CName', TweakDBID: 'TweakDBID', short: 'Int16', 'unsigned short': 'Uint16',
  char: 'Int8', 'unsigned char': 'Uint8', 'long long': 'Int64', 'unsigned long long': 'Uint64', long: 'Int32', 'unsigned long': 'Uint32', size_t: 'Uint64'});

function versionLess(a, b) {
  const pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) < (pb[i] || 0);
  return false;
}

// Index: kind:key -> rows. Wildcard keys (ending with *) are matched by prefix.
function createIndex(target = '0.2.0') {
  const exact = new Map(), wild = [], prefixes = [];
  for (const r of ROWS) {
    if (r.kind === 'internal' || r.kind === 'entry') continue;
    for (const k of r.keys) {
      if (r.kind === 'prefix') { prefixes.push({key: k, row: r}); continue; }
      if (k.endsWith('*')) { wild.push({kind: r.kind, key: k.slice(0, -1), row: r}); continue; }
      const key = r.kind + ':' + k;
      if (!exact.has(key)) exact.set(key, []);
      exact.get(key).push(r);
    }
  }
  const enabled = r => !versionLess(target, r.since);
  const byId = new Map(ROWS.map(r => [r.id, r]));
  return {
    target,
    lookup(kind, key) {
      const list = exact.get(kind + ':' + key) || [];
      const ok = list.filter(enabled);
      if (ok.length) return ok[0];
      for (const w of wild) if (w.kind === kind && key.startsWith(w.key) && enabled(w.row)) return w.row;
      return null;
    },
    prefix(name) {
      for (const p of prefixes) if (name.startsWith(p.key) || name === p.key) return p.row;
      return null;
    },
    row(id) { return byId.get(id) || null; },
    enabled(id) { const r = byId.get(id); return !!r && enabled(r); },
    // Suggestion text from a newer-runtime row when it is not enabled for this target.
    future(id) { const r = byId.get(id); return r && !enabled(r) ? r.js + ' (RED4ext-MP ' + r.since + ')' : null; }
  };
}

module.exports = {ROWS, RUNTIME_ROWS, RUNTIME_LATEST, SDK_VERSIONS, PRERELEASE, RTTI_NAMES, createIndex, versionLess};
