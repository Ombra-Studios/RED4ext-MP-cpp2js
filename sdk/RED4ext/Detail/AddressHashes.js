'use strict';
// Translated from RED4ext.SDK include/RED4ext/Detail/AddressHashes.hpp (MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt).
// namespace RED4ext::Detail::AddressHashes : hashes that the RED4ext loader resolves to addresses in the game
// executable. In JS they only name engine functions and data (see Relocation.js).
const AddressHashes = {
  // region CBaseFunction
  CBaseFunction_Handlers: 0x5A7D28A9,
  CBaseFunction_ExecuteScripted: 0xE1F920D6,
  CBaseFunction_ExecuteNative: 0xE1321AEB,
  CBaseFunction_InternalExecute: 0x1817231D,
  // region CBaseRTTIType
  CBaseRTTIType_sub_80: 0xE46F169E,
  CBaseRTTIType_sub_88: 0x15BE1744,
  CBaseRTTIType_sub_90: 0xA45935A1,
  CBaseRTTIType_sub_98: 0xAEA91F1D,
  CBaseRTTIType_sub_A0: 0x8ED61BC2,
  // region CBitfield
  CBitfield_Unserialize: 0xA6981914,
  CBitfield_ToString: 0x54231404,
  CBitfield_FromString: 0xA09B15A8,
  // region CClass
  CClass_Unserialize: 0xE4AA0CAD,
  CClass_ToString: 409015031,
  CClass_sub_80: 0x11D11B0C,
  CClass_sub_88: 0x4BDF1BB2,
  CClass_sub_90: 0xA26D374E,
  CClass_sub_98: 0x48C020CA,
  CClass_sub_A0: 0x15F21D6F,
  CClass_sub_B0: 0xA0911974,
  CClass_sub_C0: 3523744305,
  CClass_GetMaxAlignment: 0xD14E1230,
  CClass_sub_D0: 0x37750EBF,
  CClass_CreateInstance: 0x5A800F1D,
  CClass_GetProperty: 0x8F031512,
  CClass_GetProperties: 1652956141,
  CClass_ClearScriptedData: 0x31F20E93,
  CClass_InitializeProperties: 2257327441,
  CClass_AssignDefaultValuesToProperties: 0x97DF1590,
  // region CClassFunction
  CClassFunction_ctor: 0x602D29F3,
  // region CClassStaticFunction
  CClassStaticFunction_ctor: 2920426135,
  // region CEnum
  CEnum_Unserialize: 0x40D317A6,
  CEnum_ToString: 0x41A1296,
  CEnum_FromString: 0x21CA1EC1,
  // region CGameEngine
  CGameEngine: 0x97F209D6,
  // region CGlobalFunction
  CGlobalFunction_ctor: 0xFA6B24D0,
  // region CNamePool
  CNamePool_AddCstr: 0xA00C9B,
  CNamePool_AddCString: 0xFFD61709,
  CNamePool_AddPair: 0xD9840BD8,
  CNamePool_Get: 0x68DF07DC,
  // region CommandListContext
  GetFreeCommandList: 1926836641,
  CommandListContext_dtor: 4228123904,
  CommandListContext_AddPendingBarrier: 2814122829,
  CommandListContext_Close: 1163138096,
  CommandListContext_FlushPendingBarriers: 2786924000,
  // region CRTTIRegistrator
  CRTTIRegistrator_RTTIAsyncId: 0xDDBD19E8,
  // region CRTTIScriptReferenceType
  CRTTIScriptReferenceType_ctor: 0xCB8A115C,
  CRTTIScriptReferenceType_Set: 0x22EE172F,
  // region CRTTISystem
  CRTTISystem_Get: 0x4A610F64,
  // region CStack
  CStack_vtbl: 0x349A0EE1,
  CStackFrame_dtor: 0x952E09D3,
  // region CString
  CString_ctor_str: 0xC81F0AAB,
  CString_ctor_span: 0x7B210877,
  CString_copy: 0xE8B40B51,
  CString_dtor: 0x5405072C,
  // region DeviceData
  g_DeviceData: 1239944840,
  // region DynArray
  DynArray_Realloc: 0x7AA013D2,
  // region D3D12MA
  Allocator_CreateResource: 2508272872,
  // region Handle
  Handle_ctor: 0xBA0C115D,
  Handle_DecWeakRef: 0x333B1404,
  // region IRenderProxy
  IRenderProxy_sub_00: 302583262,
  IRenderProxy_sub_08: 3505328647,
  IRenderProxy_sub_18: 2756580845,
  IRenderProxy_sub_58: 2462126272,
  IRenderProxy_sub_60: 3491501770,
  IRenderProxy_sub_78: 2542474580,
  IRenderProxy_sub_80: 510274732,
  IRenderProxy_sub_88: 3724941976,
  IRenderProxy_sub_90: 1894391003,
  IRenderProxy_sub_98: 3516862860,
  IRenderProxy_sub_A8: 4096926792,
  IRenderProxy_sub_B0: 1468405902,
  // region IScriptable
  IScriptable_sub_D8: 0xF8E41DDF,
  IScriptable_DestructValueHolder: 0x3521331,
  // region ISerializable
  ISerializable_sub_30: 0x6D63649,
  ISerializable_sub_40: 0x88B30FF9,
  ISerializable_sub_78: 0xA1D93993,
  ISerializable_sub_A0: 0xED221B32,
  ISerializable_sub_C0: 0xDBE91251,
  ISerializable_Counter: 2630817091,
  ISerializable_Unregister: 1884624092,
  // region JobDispatcher
  JobDispatcher: 1508445968,
  JobDispatcher_DispatchJob: 2621709954,
  JobDispatcher_DispatchParallelJob: 4117243690,
  // region JobHandle
  JobHandle_dtor: 0x9E480A2E,
  JobHandle_Join: 0x9C9C097C,
  // region JobInternalHandle
  JobInternalHandle_Acquire: 0x6EFF1BD2,
  // region JobQueue
  JobQueue_ctor_FromGroup: 0xE750D4B,
  JobQueue_ctor_FromParams: 0x82BD14F8,
  JobQueue_dtor: 0x5AF4077C,
  JobQueue_Capture: 0x41D12C4,
  JobQueue_SyncWait: 3651996672,
  // region Memory
  Memory_Vault: 0x1B530DEC,
  Memory_Vault_Alloc: 0x902A14E0,
  Memory_Vault_AllocAligned: 0x516917DD,
  Memory_Vault_Realloc: 0x770A17AC,
  Memory_Vault_ReallocAligned: 0x56961AA9,
  Memory_Vault_Free: 0x33421332,
  Memory_Vault_Unk1: 0x19EC1367,
  Memory_PoolStorage_OOM: 0xD54F163A,
  Memory_PoolScript_vtbl: 0x600407D7,
  // region OpcodeHandlers
  OpcodeHandlers: 0x39532858,
  // region ObjectPackageExtractor
  ObjectPackageExtractor_Initialize: 2318998714,
  ObjectPackageExtractor_ExtractSync: 2038372664,
  ObjectPackageExtractor_ExtractAsync: 3819248393,
  // region ObjectPackageReader
  ObjectPackageReader_ctor: 3628731410,
  ObjectPackageReader_OnReadHeader: 1632836642,
  ObjectPackageReader_ReadHeader: 1285757088,
  // region BasePackageReader
  BasePackageReader_ReadHeader: 3410956665,
  // region ResourceDepot
  ResourceDepot: 0x659A0FC7,
  // region ResourceLoader
  ResourceLoader: 0x783C1034,
  ResourceLoader_FindTokenFast: 0xC86F39B7,
  ResourceLoader_IssueLoadingRequest: 2365013187,
  ResourceLoader_IssueLoadingRequestByPath: 1250309504,
  // region ResourceBank
  ResourceBank_GetResource: 3341491448,
  // region ResourceReference
  ResourceReference_Load: 0xEB0DA9,
  ResourceReference_Fetch: 0xB69D158E,
  ResourceReference_Reset: 0x2308246B,
  // region ResourceToken
  ResourceToken_dtor: 0x9A5F0A0D,
  ResourceToken_Fetch: 0x8C0918CA,
  ResourceToken_OnLoaded: 0xEB4B25AB,
  ResourceToken_CancelUnk38: 0xF6E20CE6,
  ResourceToken_DestructUnk38: 0xE4551DBE,
  // region TTypedClass
  TTypedClass_IsEqual: 0x58630EE8,
  // region TweakDB
  TweakDB_Get: 0x36800DE4,
  TweakDB_CreateRecord: 0x3201127A,
  // region UpdateRegistrar
  UpdateRegistrar_RegisterGroupUpdate: 0xFDDF4607,
  UpdateRegistrar_RegisterBucketUpdate: 0x197D4EA4,
  // region DeferredDataBuffer
  DeferredDataBuffer_LoadAsync: 4125893577,
  DeferredDataBuffer_LoadRefAsync: 3857663888,
  // region LaunchParameters
  LaunchParameters: 677908004,
};
Object.freeze(AddressHashes);

// Reverse lookup for messages: hash -> name (the first name wins when two names share a hash).
const names = new Map();
for (const [name, hash] of Object.entries(AddressHashes)) if (!names.has(hash)) names.set(hash, name);
const NameOf = hash => names.get(hash >>> 0) || null;

module.exports = {Detail: {AddressHashes, AddressHashNameOf: NameOf}};
