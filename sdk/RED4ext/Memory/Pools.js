'use strict';
// Translated from RED4ext.SDK include/RED4ext/Memory/Pools.hpp (MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt).
//
// Upstream declares TPoolInfo<T> and then one struct per engine memory pool, all of the same shape:
//   struct PoolX : TPoolInfo<PoolX> { static constexpr auto Name = "PoolX"; inline static auto Get() { return TPoolInfo::Get(Name); } };
// The same classes are defined here from the list of pool names (kept in upstream order by
// tools/sdk1to1/gen-pools.cjs).
const L = require('../../runtime/layout.js');
const {Memory: {PoolInfo}} = require('./Pool.js');
const {Memory: {Vault}, $js: {registerLocalPool}} = require('./Vault.js');

const resolved = new Map(); // `static auto pool` of each TPoolInfo<T>::Get instantiation

/** template<typename T> struct TPoolInfo : PoolInfo */
class TPoolInfo extends PoolInfo {
  // protected: TPoolInfo() = default; ~TPoolInfo() = default;

  /**
   * protected: inline static T* Get(const char* aName)
   *   static auto pool = Vault::Get()->poolRegistry.Get<T>(aName); return pool;
   * `T` is the pool class (the template argument); the registry node is cached per class like the static local.
   */
  static Get(T, aName) {
    if (resolved.has(T)) return resolved.get(T);
    const pool = Vault.Get().poolRegistry.Get(aName);
    resolved.set(T, pool);
    return pool;
  }
}
L.struct(TPoolInfo, 'Memory::TPoolInfo', {template: ['T'], base: 'PoolInfo'});

function definePool(name) {
  const holder = {[name]: class extends TPoolInfo {
    static Get() { return TPoolInfo.Get(holder[name], holder[name].Name); }
  }};
  const cls = holder[name];
  Object.defineProperty(cls, 'Name', {value: name, enumerable: true});
  L.struct(cls, 'Memory::' + name, {base: 'PoolInfo'});
  registerLocalPool(name); // JS only: the local Vault knows every pool declared here
  return cls;
}

// <generated:pools> (tools/sdk1to1/gen-pools.cjs)
const POOL_NAMES = [
  "GamepadObserverPool", "PoolInputInternal", "PoolRoot", "PoolCPU", "PoolDefault", "PoolLegacyOperator",
  "PoolFrame", "PoolDoubleBufferedFrame", "PoolEngine", "PoolRefCount", "PoolGPU", "PoolBackend", "PoolDebug",
  "PoolCore", "PoolScript", "PoolStreaming", "PoolStreamingNodeProxy", "PoolStreamingResource", "PoolStreamingData",
  "PoolScriptCompiler", "PoolScriptDebugger", "PoolLibTree", "PoolAI", "PoolTelemetry", "PoolPhysics",
  "PoolPhysicsFilterData", "PoolPhysicsQueries", "PoolPhysicsQueriesInternal", "PoolPhysicsAsyncQueryToken",
  "PoolPhysicsAsyncQueryTokenN", "PoolPhysX", "PoolPhysicsDestruction", "PoolPhysicsCollision", "PoolPhysicsProxies",
  "PoolPhysicsRagdoll", "PoolPhysicsInternal", "PoolPhysicsTransformBuffer", "PoolPhysicsIDLookup",
  "PoolPhysicsSystemResources", "PoolPhysicsSystemBody", "PoolPhysicsCollider", "PoolPhysicsCloth", "PoolRTTI",
  "PoolRTTIFunction", "PoolRTTIProperty", "PoolTriggers", "PoolSpline", "PoolCurves", "PoolAreas", "PoolEffect",
  "PoolIDRegistry", "PoolEvents", "PoolEvent", "PoolEventBroker", "PoolSerializable", "PoolResource",
  "PoolResourceLoadingJobs", "PoolInterop", "PoolString", "PoolNetworkServices", "PoolUI", "PoolInk",
  "PoolInk_Uncategorized", "PoolInk_Widgets", "PoolInk_Library", "PoolInk_Events", "PoolInk_Binding",
  "PoolInk_Animations", "PoolInk_Rendering", "PoolInk_Effects", "PoolInk_Brushes", "PoolInk_Styles",
  "PoolInk_Controllers", "PoolInk_Layers", "PoolInk_Layers_StateMachine", "PoolInk_Layers_WorldLayer",
  "PoolInk_Layers_MenuLayer", "PoolInk_Layers_LoadingScreen", "PoolInk_Layers_SystemNotificati",
  "PoolInk_Layers_GameNotification", "PoolInk_Layers_ViewportWrapper", "PoolInk_Layers_EventBroker", "PoolInk_Jobs",
  "PoolInk_Text", "PoolInk_HitTest", "PoolInk_System", "PoolInk_Scripts", "PoolInk_Mappins",
  "PoolInk_MinimapGeometry", "PoolInk_Offscreen", "PoolInk_Spawning", "PoolInk_Resources", "PoolInk_Videos",
  "PoolInk_Backend", "PoolInk_Debug", "PoolNetworkSessionRecordingTool", "PoolNetwork", "PoolMultiplayer",
  "PoolTexture", "PoolMesh", "PoolBink", "PoolFont", "PoolFreeType", "PoolFontCache", "PoolGlyphCache",
  "PoolRenderDebug", "PoolGIDebug", "PoolGPUProfiling", "PoolRendering_", "PoolFrameRendering",
  "PoolDoubleBufferedFrameRenderin", "PoolRenderingCore", "PoolSurfaceCache", "PoolShaderCache",
  "PoolShaderCacheShaders", "PoolShaderCacheData", "PoolShaderCompilation", "PoolPSO",
  "PoolShaderCacheData_ShaderBinar", "PoolRenderProxy", "PoolRenderProxyInternals_Mesh",
  "PoolRenderProxy_CustomData", "PoolRenderProxy_InstanceData", "PoolRenderProxy_Handles", "PoolRenderResources",
  "PoolRenderMesh", "PoolRenderDynamicTexture", "PoolMaterials", "PoolRenderMaterial", "PoolMaterialTechniques",
  "PoolMaterialStagePassData", "PoolMaterialStagePassCache", "PoolRenderMaterialParams", "PoolMaterialExtractedData",
  "PoolMaterialModifier", "PoolDecals", "PoolParticleData", "PoolRenderGraph", "PoolFlowAllocator",
  "PoolVideoPlayer", "PoolRenderData", "PoolGI", "PoolRenderBlobs", "PoolRenderBlobsBuffers", "PoolRenderScene",
  "PoolRenderScene_Proxies", "PoolRenderScene_ProxyData", "PoolRenderScene_PendingOps",
  "PoolRenderScene_RuntimeSystem", "PoolVisBVH", "PoolSkinningData", "PoolFrameInfo", "PoolFoliage", "PoolBatchers",
  "PoolRenderCommandHandler", "PoolPostProcessAndEffects", "PoolEnvironment", "PoolImageProcessing",
  "PoolRenderingUI", "PoolReflectionProbes", "PoolLighting", "PoolDataRegistry", "PoolCameras", "PoolRaytrace",
  "PoolVisibilitySystem", "PoolVisibilityScene", "PoolOccluderShapes", "PoolInkRendering",
  "PoolInkRendering_Uncategorized", "PoolInkRendering_OneFrameRender", "PoolInkRendering_Effects",
  "PoolInkRendering_Math", "PoolInkRendering_Text", "PoolInkRendering_World", "PoolInkRendering_Textures",
  "PoolInkRendering_FSCComposition", "PoolInkRendering_Composition", "PoolInkRendering_DrawStack",
  "PoolAI_Behaviour", "PoolAI_Instances", "PoolAI_Script", "PoolAI_Systems", "PoolAI_Attitudes",
  "PoolAI_InfluenceMap", "PoolAI_SmartObjects", "PoolAI_Senses", "PoolAI_Components", "PoolComponent",
  "PoolAI_Movement", "PoolAI_MovementPolicies", "PoolAI_Workspots", "PoolAI_GuardAreas", "PoolAI_TargetTracking",
  "PoolAI_TweakActions", "PoolAI_Vehicles", "PoolAI_Legacy", "PoolAI_SORuntimeData", "PoolAI_SOCompiledResources",
  "PoolAI_SOCovers", "PoolAI_SOAnimDB", "PoolAI_SONodes", "PoolAI_SORawResources", "Pool_DebugContexts", "PoolJSON",
  "PoolScenes", "PoolSceneSystem", "PoolSceneResources", "PoolHTTP", "PoolHTTP_Curl", "PoolHTTP_UWP", "PoolHTTP_PS4",
  "PoolNode", "PoolTicket", "PoolFoliageNode", "PoolInteriorMap", "PoolMinimap", "PoolWeather", "PoolMarker",
  "PoolNodeSource", "PoolNodeInstance", "PoolIDPathRegistry", "PoolIDStringRegistry", "PoolIDStringBuffer",
  "PoolCompiledSetupInfo", "PoolMeshLocalBoundsCache", "PoolStreamingQuery", "PoolSaveData", "PoolGameServices",
  "PoolMultiplayerServer", "PoolArchive", "PoolEntityResource", "PoolEntityAssembler", "PoolEntityAppearance",
  "PoolEntityParameters", "PoolEntityParameterGarment", "PoolEntityParameterCorpse",
  "PoolEntityParameterHitRepresent", "PoolEntity", "PoolDismemberment", "PoolDismemberment_DataBase",
  "PoolDismemberment_Lookup", "PoolDismemberment_RenderData", "PoolNavigation", "PoolNavmeshNavigation",
  "PoolPathfindingNavigation", "PoolTrafficNavigation", "PoolInfluenceMapNavigation", "PoolOffmeshlinkNavigation",
  "PoolNavigationComponents", "PoolNavigationScripts", "PoolTrafficLanes", "PoolTrafficStaticCollisions",
  "PoolTrafficDynamicCollisions", "PoolTrafficCrowdAvoidance", "PoolTrafficCrowdPaths", "PoolTrafficCrowdMarbles",
  "PoolTrafficCrowdLocomotion", "PoolTrafficSlots", "PoolTrafficSpots", "PoolTrafficGrid", "PoolTrafficNullAreas",
  "PoolTrafficPersistentLanes", "PoolTrafficCollisionMap", "PoolTrafficLookup", "PoolTrafficDynamicMovement",
  "PoolTrafficDynamicMovement_Pede", "PoolTrafficDynamicMovement_Vehi", "TDM_V_Representation", "TDM_V_Segments",
  "TDM_V_Lookups", "TDM_P_Representation", "PoolNavigationDebug", "PoolTrafficDebug", "PoolText",
  "PoolText_RichDecorator", "PoolText_Markup", "PoolText_Layout", "PoolText_Layout_Break", "PoolText_Layout_Block",
  "PoolText_Layout_Model", "PoolText_Layout_View", "PoolText_Layout_Direction", "PoolText_Shaper",
  "PoolText_Typography", "PoolText_Font", "PoolText_Formatter", "PoolText_Params", "PoolText_HB",
  "PoolText_HB_Internal", "PoolText_ICU", "PoolText_ICU_Internal", "PoolText_ICU_Data_Packagae", "PoolText_Run",
  "PoolText_GlyphCache", "PoolText_UTF16", "PoolGMPL_Objects", "PoolGMPL", "PoolGMPL_Components",
  "PoolGMPL_Components_ScriptableC", "PoolGMPL_Components_EntitySpawn", "PoolGMPL_Abstract", "PoolGMPL_Population",
  "PoolGMPL_Population_Puppets", "PoolGMPL_Population_Community", "PoolGMPL_Population_Data",
  "PoolGMPL_Population_StreamableD", "PoolGMPL_Population_System", "PoolGMPL_Population_Community_S",
  "PoolGMPL_Population_Crowd", "PoolGMPL_Population_DistantCrow", "PoolGMPL_Vehicles", "PoolGMPL_Vehicles_Object",
  "PoolGMPL_Vehicles_System", "PoolGMPL_Vehicles_Audio", "PoolGMPL_Vehicles_BaseObject",
  "PoolGMPL_Vehicles_Components", "PoolGMPL_Vehicles_Destruction", "PoolGMPL_Vehicles_FX",
  "PoolGMPL_Vehicles_Physics", "PoolGMPL_Vehicles_Autopilot", "PoolGMPL_Vehicle_Cameras",
  "PoolGMPL_Vehicle_Cameras_Manage", "PoolGMPL_Vehicle_Cameras_TPPCom", "PoolGMPL_Items", "PoolGMPL_Items_Inventory",
  "PoolGMPL_Items_Object", "PoolGMPL_Items_Loot", "PoolGMPL_Items_Factory", "PoolGMPL_Items_AttachmentSlots",
  "PoolGMPL_Script", "PoolGMPL_Script_ScriptableSyste", "PoolGMPL_Script_ScripsOptimizat", "PoolGMPL_RPG",
  "PoolGMPL_RPG_Stats", "PoolGMPL_RPG_StatPools", "PoolGMPL_RPG_StatsBundles", "PoolGMPL_RPG_StatDepot",
  "PoolGMPL_RPG_StatModifiers", "PoolGMPL_RPG_StatsCallbacks", "PoolGMPL_RPG_StatWrappers",
  "PoolGMPL_RPG_StatPoolRequests", "PoolGMPL_RPG_StatPoolListeners", "PoolGMPL_RPG_StatPoolData",
  "PoolGMPL_RPG_Effectors", "PoolGMPL_RPG_Weakspots", "PoolGMPL_RPG_GameplayLogicPacka", "PoolGMPL_Devices",
  "PoolGMPL_Devices_Actions", "PoolGMPL_Devices_Data", "PoolGMPL_Devices_Data_Cook", "PoolGMPL_Devices_Data_HMap",
  "PoolGMPL_Devices_Misc", "PoolGMPL_Devices_Visibility", "PoolGMPL_Interactions", "PoolGMPL_Mappin",
  "PoolGMPL_MappinStatic", "PoolGMPL_MappinDynamic", "PoolGMPL_MappinGPS", "PoolGMPL_MappinOther", "PoolGMPL_PS",
  "PoolGMPL_Quest", "PoolGMPL_QuestStatic", "PoolGMPL_QuestDynamic", "PoolGMPL_QuestJournal", "PoolGMPL_QuestFDB",
  "PoolGMPL_Save", "PoolGMPL_TDB", "PoolGMPL_TDB_Loader", "PoolGMPL_TDB_Data", "PoolGMPL_TDB_Records",
  "PoolGMPL_TDB_FlatMap", "PoolGMPL_TDB_RecordMap", "PoolGMPL_TDB_RecordTypeMap", "PoolGMPL_TDB_QueryToRecordMap",
  "PoolGMPL_TDB_GroupTagsMap", "PoolGMPL_Small", "PoolGMPL_Blackboards", "PoolGMPL_Effect", "PoolGMPL_Time",
  "PoolGMPL_Time_Dilation", "PoolGMPL_Time_Delay", "PoolGMPL_Time_System", "PoolGMPL_DynamicID", "PoolGMPL_Input",
  "PoolGMPL_SpatialQuery", "PoolGMPL_Camera", "PoolGMPL_Destruction", "PoolGMPL_Hit", "PoolGMPL_Mounting",
  "PoolGMPL_MovingPlatform", "PoolGMPL_Prereq", "PoolGMPL_Projectile", "PoolGMPL_Scanning", "PoolGMPL_TransformAnim",
  "PoolGMPL_TransformAnim_PlayData", "PoolGMPL_TransformAnim_Persiste", "PoolGMPL_Targeting",
  "PoolGMPL_Targeting_System", "PoolGMPL_Targeting_System_Main", "PoolGMPL_Targeting_System_Tick",
  "PoolGMPL_Targeting_Components", "PoolGMPL_Targeting_Filter", "PoolGMPL_Targeting_AimAssist",
  "PoolGMPL_Targeting_SmartGun", "PoolGMPL_Targeting_TargetStruct", "PoolGMPL_Targeting_User", "PoolGMPL_VisionMode",
  "PoolGMPL_Weapon", "PoolGMPL_Spawn", "PoolGMPL_Light", "PoolGMPL_Fx", "PoolGMPL_Micro", "PoolGMPL_PlayerSystem",
  "PoolGMPL_PSM", "PoolGMPL_PingSystem", "PoolGMPL_AIDirector", "PoolGMPL_CooldownSystem",
  "PoolGMPL_EnvironmentDamageSyste", "PoolGMPL_PhotoMode", "PoolGMPL_LevelAssignment", "PoolGMPL_FootstepSystem",
  "PoolGMPL_NarrationPlate", "PoolGMPL_CharacterCustomization", "PoolGMPL_Phantom", "PoolGMPL_ObjectCarrySystem",
  "PoolGOGRewards", "PoolAnimSystem", "PoolAnimResources", "PoolAnimInstances", "PoolAnimMisc",
  "PoolAnimBufferStreaming", "PoolAnimBuffers", "PoolAnimBuffers_Decompressed", "PoolAnimBuffers_Compressed",
  "PoolAnimGraphs", "PoolAnimFacial", "PoolAnimSets", "PoolAnimMotionExtraction", "PoolAnimRigs",
  "PoolAnimSetsEvents", "PoolAnimStreaming", "PoolAnimFallbackFrame", "PoolAnimGraphInstances", "PoolAnimObjects",
  "PoolAnimComponents", "PoolAnimWrapperManager", "PoolAnimMetaPoses", "PoolAnimMetaRigs",
  "PoolAnimPoseAndEventsCache", "PoolAnimRuntimeSystem", "PoolAnimPoses", "PoolAnimRagdoll", "PoolAnimGraphUpdate",
  "PoolAnimDangles", "PoolAnimDatabases", "PoolAnimCommunication", "PoolAnimFeatures", "PoolAnimLookAts",
  "PoolAnimTargets", "PoolAnimIK", "PoolAnimSpline", "PoolAnimExtraData", "PoolAnimCommands", "PoolAnimWorkspots",
  "PoolAnimMemory", "PoolAnimMotionProvider", "PoolAnimGraphResourceContainer", "PoolAnimUncategorized",
  "PoolAnimDebug", "PoolGalaxy", "PoolFunctionalTests", "PoolMultiplayerGameplay", "PoolWorkspots",
  "PoolWorkspotSocketCache", "PoolWorkspotSystem", "PoolWorkspotSystemCommands", "PoolWorkspotInstances",
  "PoolWorkspotInstIerators", "PoolWorkspotDefault", "PoolWorkspotResources", "PoolWorkspotResTree",
  "PoolWorkspotResTreeEntries", "PoolWorkspotResTreeData", "PoolWorkspotResGraph", "PoolLocLocalizedText",
  "PoolAudio", "PoolReplicatedEntitySystem", "PoolWwise", "PoolAudioMetadata", "PoolAudioGeometry",
  "PoolAudioSystems", "PoolAudioSystemsGroupItems", "PoolAudioEmitters", "PoolAudioDecorators",
  "PoolAudioPropertyStream", "PoolAudioPositionStream", "PoolLocalizationAndVo", "PoolAudioAmbients",
  "PoolAudioGrouping", "PoolAudioSystemInterfaces", "PoolAudioWeapons", "PoolAudioMusicAndRadio",
  "PoolSoundComponent", "PoolAudioMixingAndScene", "PoolAudioReverb", "PoolAudioAcousticNodes",
  "PoolAudioAcousticNodeConnection", "PoolAudioAcousticNodeOctrees", "PoolAudioAcousticsPathfinding",
  "PoolAudioAcousticZones", "PoolAudioAcousticStreaming", "PoolReplication", "PoolReplicationProfiler",
  "PoolReplicationRTTI", "PoolInput", "PoolInGameConfig", "PoolInGameConfigResource", "PoolImage", "PoolCompression",
  "PoolAsyncIO", "PoolJobs2", "PoolJobs2Debug", "PoolJobs2Dispatcher", "PoolJobs2QueueLowPriority",
  "PoolJobs2QueueNormalPriority", "PoolJobs2QueueHighPriority", "PoolJobs2QueueBackgroundPriorit",
  "PoolJobs2Counters", "PoolJobs2WaitingListEntries", "PoolJobs2ParallelForSharedCount",
  "PoolJobs2ParallelForJobEntries", "PoolJobs2Data", "PoolJobScope", "PoolGPUTextures", "PoolGPUBuffers",
  "PoolGPUInPlaceRenderData", "PoolGpuApi", "PoolTiny", "PoolDeviceData", "PoolRenderStateCache", "PoolVendorApi",
  "PoolCommandLists", "PoolCommandListCB", "PoolResRefExtra", "PoolQueries", "PoolResidencyMgr", "PoolPSOCache",
  "PoolD3D12Allocator", "PoolSmallBuffersPools", "PoolBreadcrumbs", "PoolBreadcrumbs_Markers",
  "PoolBreadcrumbs_MarkersUsed", "PoolGPUMirror", "PoolMirrorTextures", "GPUM_TG_Unknown",
  "PoolMirrorTexturesGeneric", "GPUM_TG_Generic_Color", "GPUM_TG_Generic_Grayscale", "GPUM_TG_Generic_Normal",
  "GPUM_TG_Generic_Data", "GPUM_TG_Generic_UI", "GPUM_TG_Generic_Font", "GPUM_TG_Generic_LUT",
  "GPUM_TG_Generic_MorphBlend", "PoolMirrorTexturesMultilayer", "GPUM_TG_Multilayer_Color",
  "GPUM_TG_Multilayer_Normal", "GPUM_TG_Multilayer_Grayscale", "GPUM_TG_Multilayer_Microblend",
  "GPUM_TG_Multilayer_MLMask", "PoolMirrorTexturesSystem", "GPUM_TG_System_Generic", "GPUM_TG_System_RenderTarget",
  "GPUM_TG_System_RenderTargetFlow", "GPUM_TG_System_RenderTargetUI", "GPUM_TG_System_RenderTargetUI_A",
  "GPUM_TG_System_RenderTargetUI_P", "GPUM_TG_System_RenderTargetUI_M", "GPUM_TG_System_RenderTargetUI_H",
  "GPUM_TG_System_RenderTargetUI_C", "GPUM_TG_System_RayTracing", "GPUM_TG_System_GameplayFX",
  "GPUM_TG_System_PostProcess", "GPUM_TG_System_Environment", "GPUM_TG_System_EnvProbe", "GPUM_TG_System_Shadows",
  "GPUM_TG_System_Terrain", "GPUM_TG_System_GI", "GPUM_TG_System_MultilayerProxy", "GPUM_TG_System_Video",
  "GPUM_TG_System_Garment", "GPUM_TG_System_MorphTargets", "PoolMirrorBuffers", "GPUM_Buffer_Unknown",
  "GPUM_Buffer_System", "GPUM_Buffer_MeshResource", "GPUM_Buffer_MeshCustom", "GPUM_Buffer_AutoSpawner",
  "GPUM_Buffer_Debug", "GPUM_Buffer_DPL", "GPUM_Buffer_Weather", "GPUM_Buffer_ReflectionProbe",
  "GPUM_Buffer_Skinning", "GPUM_Buffer_Lights", "GPUM_Buffer_Video", "GPUM_Buffer_Particles", "GPUM_Buffer_GI",
  "GPUM_Buffer_GIManager", "GPUM_Buffer_GIManagerLitProbes", "GPUM_Buffer_GIManagerLookup",
  "GPUM_Buffer_GIManagerInterpolat", "GPUM_Buffer_GIManagerLitBricks", "GPUM_Buffer_GIManagerLights",
  "GPUM_Buffer_GIManagerEnvVolume", "GPUM_Buffer_GIProxy", "GPUM_Buffer_GIProxyBrick", "GPUM_Buffer_GIProxySurfel",
  "GPUM_Buffer_GIProxyProbes", "GPUM_Buffer_GIProxyFactors", "GPUM_Buffer_GIProxyAcceleration",
  "GPUM_Buffer_Raytracing", "GPUM_Buffer_RaytracingUpload", "GPUM_Buffer_RaytracingAS", "GPUM_Buffer_Decals",
  "GPUM_Buffer_Instances", "GPUM_Buffer_Materials", "GPUM_Buffer_Multilayer", "GPUM_Buffer_FrameResources",
  "GPUM_Buffer_Misc", "GPUM_Buffer_MorphTargets",
];
// </generated:pools>

const Memory = {TPoolInfo};
for (const name of POOL_NAMES) Memory[name] = definePool(name);

module.exports = {Memory, $js: {POOL_NAMES: Object.freeze(POOL_NAMES.slice())}};
