'use strict';
// Translated from RED4ext.SDK include/RED4ext/Memory/Allocators.hpp (MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt).
//
// Upstream declares AllocationResult, IAllocator, Allocator<T> and then one empty struct per engine pool:
//   struct XAllocator : Allocator<PoolX> {};
// Those are defined here from the list of (allocator, pool) names, in upstream order
// (tools/sdk1to1/gen-pools.cjs keeps the list).
const L = require('../../runtime/layout.js');
const {u64} = require('../../runtime/ints.js');
const {Detail: {AddressHashes}} = require('../Detail/AddressHashes.js');
const {UniversalRelocFunc} = require('../Relocation.js');
const {Memory: Pools} = require('./Pools.js');

class AllocationResult {
  constructor() {
    this.memory = null; // void*
    this.size = 0n;     // size_t
  }
}
L.struct(AllocationResult, 'Memory::AllocationResult', {fields: {memory: 'void*', size: 'size_t'}});
L.RED4EXT_ASSERT_SIZE(AllocationResult, 0x10);

class IAllocator {
  /**
   * virtual AllocationResult Alloc(uint64_t aSize) const = 0;                                  // 00
   * template<typename T> [[nodiscard]] T* Alloc() const { auto result = Alloc(sizeof(T)); return static_cast<T*>(result.memory); }
   * Called with a class or a C++ type spelling, this is the template: it allocates sizeof(T) and returns the
   * memory (a MemoryBlock token; JS cannot reinterpret it as a T).
   */
  Alloc(T) {
    if (typeof T === 'function' || typeof T === 'string') {
      const result = this.Alloc(L.sizeOf(T));
      return result.memory;
    }
    throw new L.LayoutError('Memory::IAllocator::Alloc is a pure virtual function');
  }

  /**
   * virtual void Free(AllocationResult& aAllocation) const = 0;                                // 20
   * void Free(void* aMemory) const { AllocationResult allocation; allocation.memory = aMemory; allocation.size = 0; Free(allocation); }
   */
  Free(aMemory) {
    if (aMemory instanceof AllocationResult) throw new L.LayoutError('Memory::IAllocator::Free is a pure virtual function');
    const allocation = new AllocationResult();
    allocation.memory = aMemory;
    allocation.size = 0n;
    this.Free(allocation);
  }
}
L.struct(IAllocator, 'Memory::IAllocator', {vtable: {
  Alloc: 0x00,
  AllocAligned: 0x08,   // virtual AllocationResult AllocAligned(uint64_t aSize, uint32_t aAlignment) const = 0;
  Realloc: 0x10,        // virtual AllocationResult Realloc(AllocationResult& aAllocation, uint64_t aSize) const = 0;
  ReallocAligned: 0x16, // virtual AllocationResult ReallocAligned(AllocationResult&, uint64_t, uint32_t) const = 0; ("16" upstream)
  Free: 0x20,
  sub_28: 0x28,         // virtual void sub_28(void* a1) const = 0;
  GetHandle: 0x30,      // virtual const uint32_t GetHandle() const = 0;
}});
L.RED4EXT_ASSERT_SIZE(IAllocator, 0x8);

const instantiations = new Map(); // pool class -> Allocator<T>

/**
 * template<typename T> struct Allocator : IAllocator
 * `Allocator(PoolX)` is the class Allocator<PoolX> (one per pool class).
 */
function Allocator(T) {
  if (instantiations.has(T)) return instantiations.get(T);
  // static_assert(std::is_base_of_v<TPoolInfo<T>, T>, "An allocator must inherit from 'TPoolInfo'");
  if (typeof T !== 'function' || !(T.prototype instanceof Pools.TPoolInfo)) throw new TypeError("An allocator must inherit from 'TPoolInfo'");
  let allocator = null;

  const cls = class extends IAllocator {
    /** static Allocator<T>* Get() { static Allocator<T> allocator; return &allocator; } */
    static Get() {
      if (!allocator) allocator = new cls();
      return allocator;
    }

    Alloc(aSize) {
      if (typeof aSize === 'function' || typeof aSize === 'string') return super.Alloc(aSize); // using IAllocator::Alloc;
      const alloc = UniversalRelocFunc(AddressHashes.Memory_Vault_Alloc);
      const pool = T.Get();
      const storage = pool.storage.GetAllocatorStorage();
      const result = new AllocationResult();
      alloc(storage, result, u64(aSize));
      if (!result.memory) this.OOM(aSize, 8);
      return result;
    }

    AllocAligned(aSize, aAlignment) {
      const alloc = UniversalRelocFunc(AddressHashes.Memory_Vault_AllocAligned);
      const pool = T.Get();
      const storage = pool.storage.GetAllocatorStorage();
      const result = new AllocationResult();
      alloc(storage, result, u64(aSize), aAlignment >>> 0);
      if (!result.memory) this.OOM(aSize, aAlignment);
      return result;
    }

    Realloc(aAllocation, aSize) {
      const realloc = UniversalRelocFunc(AddressHashes.Memory_Vault_Realloc);
      const pool = T.Get();
      const storage = pool.storage.GetAllocatorStorage();
      const result = new AllocationResult();
      realloc(storage, result, aAllocation, u64(aSize));
      if (!result.memory && u64(aSize)) this.OOM(aSize, 8);
      return result;
    }

    ReallocAligned(aAllocation, aSize, aAlignment) {
      const realloc = UniversalRelocFunc(AddressHashes.Memory_Vault_ReallocAligned);
      const pool = T.Get();
      const storage = pool.storage.GetAllocatorStorage();
      const result = new AllocationResult();
      realloc(storage, result, aAllocation, u64(aSize), aAlignment >>> 0);
      if (!result.memory && u64(aSize)) this.OOM(aSize, aAlignment);
      return result;
    }

    Free(aAllocation) {
      if (!(aAllocation instanceof AllocationResult)) return super.Free(aAllocation); // using IAllocator::Free;
      const func = UniversalRelocFunc(AddressHashes.Memory_Vault_Free);
      const pool = T.Get();
      const storage = pool.storage.GetAllocatorStorage();
      func(storage, aAllocation);
    }

    sub_28(a2) {
      const func = UniversalRelocFunc(AddressHashes.Memory_Vault_Unk1);
      const pool = T.Get();
      const storage = pool.storage.GetAllocatorStorage();
      func(storage, a2);
    }

    GetHandle() {
      const pool = T.Get();
      return pool.handle;
    }

    // protected: Allocator() = default; ~Allocator() = default;

    /** private: inline void OOM(uint64_t aSize, uint32_t aAlignment) const */
    OOM(aSize, aAlignment) {
      const oom = UniversalRelocFunc(AddressHashes.Memory_PoolStorage_OOM);
      const pool = T.Get();
      oom(pool.storage, u64(aSize), aAlignment >>> 0);
    }
  };
  Object.defineProperty(cls, 'name', {value: 'Allocator<' + T.name + '>'});
  Object.defineProperty(cls, 'PoolType', {value: T}); // JS only: the template argument
  instantiations.set(T, cls);
  return cls;
}
// Every instantiation has the layout of IAllocator (a vtable pointer).
L.template('Memory::Allocator', () => [8, 8]);

function defineAllocator(name, poolName) {
  const pool = Pools[poolName];
  if (!pool) throw new Error('Allocator ' + name + ' names the unknown pool ' + poolName);
  const cls = {[name]: class extends Allocator(pool) {}}[name];
  L.struct(cls, 'Memory::' + name, {base: 'IAllocator'});
  return cls;
}

// <generated:allocators> (tools/sdk1to1/gen-pools.cjs)
const ALLOCATORS = [
  ["GamepadObserverPoolAllocator","GamepadObserverPool"], ["InputInternalAllocator","PoolInputInternal"],
  ["RootAllocator","PoolRoot"], ["CPUAllocator","PoolCPU"], ["DefaultAllocator","PoolDefault"],
  ["LegacyOperatorAllocator","PoolLegacyOperator"], ["FrameAllocator","PoolFrame"],
  ["DoubleBufferedFrameAllocator","PoolDoubleBufferedFrame"], ["EngineAllocator","PoolEngine"],
  ["RefCountAllocator","PoolRefCount"], ["GPUAllocator","PoolGPU"], ["BackendAllocator","PoolBackend"],
  ["DebugAllocator","PoolDebug"], ["CoreAllocator","PoolCore"], ["ScriptAllocator","PoolScript"],
  ["StreamingAllocator","PoolStreaming"], ["StreamingNodeProxyAllocator","PoolStreamingNodeProxy"],
  ["StreamingResourceAllocator","PoolStreamingResource"], ["StreamingDataAllocator","PoolStreamingData"],
  ["ScriptCompilerAllocator","PoolScriptCompiler"], ["ScriptDebuggerAllocator","PoolScriptDebugger"],
  ["LibTreeAllocator","PoolLibTree"], ["AIAllocator","PoolAI"], ["TelemetryAllocator","PoolTelemetry"],
  ["PhysicsAllocator","PoolPhysics"], ["PhysicsFilterDataAllocator","PoolPhysicsFilterData"],
  ["PhysicsQueriesAllocator","PoolPhysicsQueries"], ["PhysicsQueriesInternalAllocator","PoolPhysicsQueriesInternal"],
  ["PhysicsAsyncQueryTokenAllocator","PoolPhysicsAsyncQueryToken"],
  ["PhysicsAsyncQueryTokenNAllocator","PoolPhysicsAsyncQueryTokenN"], ["PhysXAllocator","PoolPhysX"],
  ["PhysicsDestructionAllocator","PoolPhysicsDestruction"], ["PhysicsCollisionAllocator","PoolPhysicsCollision"],
  ["PhysicsProxiesAllocator","PoolPhysicsProxies"], ["PhysicsRagdollAllocator","PoolPhysicsRagdoll"],
  ["PhysicsInternalAllocator","PoolPhysicsInternal"],
  ["PhysicsTransformBufferAllocator","PoolPhysicsTransformBuffer"],
  ["PhysicsIDLookupAllocator","PoolPhysicsIDLookup"],
  ["PhysicsSystemResourcesAllocator","PoolPhysicsSystemResources"],
  ["PhysicsSystemBodyAllocator","PoolPhysicsSystemBody"], ["PhysicsColliderAllocator","PoolPhysicsCollider"],
  ["PhysicsClothAllocator","PoolPhysicsCloth"], ["RTTIAllocator","PoolRTTI"],
  ["RTTIFunctionAllocator","PoolRTTIFunction"], ["RTTIPropertyAllocator","PoolRTTIProperty"],
  ["TriggersAllocator","PoolTriggers"], ["SplineAllocator","PoolSpline"], ["CurvesAllocator","PoolCurves"],
  ["AreasAllocator","PoolAreas"], ["EffectAllocator","PoolEffect"], ["IDRegistryAllocator","PoolIDRegistry"],
  ["EventsAllocator","PoolEvents"], ["EventAllocator","PoolEvent"], ["EventBrokerAllocator","PoolEventBroker"],
  ["SerializableAllocator","PoolSerializable"], ["ResourceAllocator","PoolResource"],
  ["ResourceLoadingJobsAllocator","PoolResourceLoadingJobs"], ["InteropAllocator","PoolInterop"],
  ["StringAllocator","PoolString"], ["NetworkServicesAllocator","PoolNetworkServices"], ["UIAllocator","PoolUI"],
  ["InkAllocator","PoolInk"], ["Ink_UncategorizedAllocator","PoolInk_Uncategorized"],
  ["Ink_WidgetsAllocator","PoolInk_Widgets"], ["Ink_LibraryAllocator","PoolInk_Library"],
  ["Ink_EventsAllocator","PoolInk_Events"], ["Ink_BindingAllocator","PoolInk_Binding"],
  ["Ink_AnimationsAllocator","PoolInk_Animations"], ["Ink_RenderingAllocator","PoolInk_Rendering"],
  ["Ink_EffectsAllocator","PoolInk_Effects"], ["Ink_BrushesAllocator","PoolInk_Brushes"],
  ["Ink_StylesAllocator","PoolInk_Styles"], ["Ink_ControllersAllocator","PoolInk_Controllers"],
  ["Ink_LayersAllocator","PoolInk_Layers"], ["Ink_Layers_StateMachineAllocator","PoolInk_Layers_StateMachine"],
  ["Ink_Layers_WorldLayerAllocator","PoolInk_Layers_WorldLayer"],
  ["Ink_Layers_MenuLayerAllocator","PoolInk_Layers_MenuLayer"],
  ["Ink_Layers_LoadingScreenAllocator","PoolInk_Layers_LoadingScreen"],
  ["Ink_Layers_SystemNotificatiAllocator","PoolInk_Layers_SystemNotificati"],
  ["Ink_Layers_GameNotificationAllocator","PoolInk_Layers_GameNotification"],
  ["Ink_Layers_ViewportWrapperAllocator","PoolInk_Layers_ViewportWrapper"],
  ["Ink_Layers_EventBrokerAllocator","PoolInk_Layers_EventBroker"], ["Ink_JobsAllocator","PoolInk_Jobs"],
  ["Ink_TextAllocator","PoolInk_Text"], ["Ink_HitTestAllocator","PoolInk_HitTest"],
  ["Ink_SystemAllocator","PoolInk_System"], ["Ink_ScriptsAllocator","PoolInk_Scripts"],
  ["Ink_MappinsAllocator","PoolInk_Mappins"], ["Ink_MinimapGeometryAllocator","PoolInk_MinimapGeometry"],
  ["Ink_OffscreenAllocator","PoolInk_Offscreen"], ["Ink_SpawningAllocator","PoolInk_Spawning"],
  ["Ink_ResourcesAllocator","PoolInk_Resources"], ["Ink_VideosAllocator","PoolInk_Videos"],
  ["Ink_BackendAllocator","PoolInk_Backend"], ["Ink_DebugAllocator","PoolInk_Debug"],
  ["NetworkSessionRecordingToolAllocator","PoolNetworkSessionRecordingTool"], ["NetworkAllocator","PoolNetwork"],
  ["MultiplayerAllocator","PoolMultiplayer"], ["TextureAllocator","PoolTexture"], ["MeshAllocator","PoolMesh"],
  ["BinkAllocator","PoolBink"], ["FontAllocator","PoolFont"], ["FreeTypeAllocator","PoolFreeType"],
  ["FontCacheAllocator","PoolFontCache"], ["GlyphCacheAllocator","PoolGlyphCache"],
  ["RenderDebugAllocator","PoolRenderDebug"], ["GIDebugAllocator","PoolGIDebug"],
  ["GPUProfilingAllocator","PoolGPUProfiling"], ["Rendering_Allocator","PoolRendering_"],
  ["FrameRenderingAllocator","PoolFrameRendering"],
  ["DoubleBufferedFrameRenderinAllocator","PoolDoubleBufferedFrameRenderin"],
  ["RenderingCoreAllocator","PoolRenderingCore"], ["SurfaceCacheAllocator","PoolSurfaceCache"],
  ["ShaderCacheAllocator","PoolShaderCache"], ["ShaderCacheShadersAllocator","PoolShaderCacheShaders"],
  ["ShaderCacheDataAllocator","PoolShaderCacheData"], ["ShaderCompilationAllocator","PoolShaderCompilation"],
  ["PSOAllocator","PoolPSO"], ["ShaderCacheData_ShaderBinarAllocator","PoolShaderCacheData_ShaderBinar"],
  ["RenderProxyAllocator","PoolRenderProxy"], ["RenderProxyInternals_MeshAllocator","PoolRenderProxyInternals_Mesh"],
  ["RenderProxy_CustomDataAllocator","PoolRenderProxy_CustomData"],
  ["RenderProxy_InstanceDataAllocator","PoolRenderProxy_InstanceData"],
  ["RenderProxy_HandlesAllocator","PoolRenderProxy_Handles"], ["RenderResourcesAllocator","PoolRenderResources"],
  ["RenderMeshAllocator","PoolRenderMesh"], ["RenderDynamicTextureAllocator","PoolRenderDynamicTexture"],
  ["MaterialsAllocator","PoolMaterials"], ["RenderMaterialAllocator","PoolRenderMaterial"],
  ["MaterialTechniquesAllocator","PoolMaterialTechniques"],
  ["MaterialStagePassDataAllocator","PoolMaterialStagePassData"],
  ["MaterialStagePassCacheAllocator","PoolMaterialStagePassCache"],
  ["RenderMaterialParamsAllocator","PoolRenderMaterialParams"],
  ["MaterialExtractedDataAllocator","PoolMaterialExtractedData"],
  ["MaterialModifierAllocator","PoolMaterialModifier"], ["DecalsAllocator","PoolDecals"],
  ["ParticleDataAllocator","PoolParticleData"], ["RenderGraphAllocator","PoolRenderGraph"],
  ["FlowAllocator","PoolFlowAllocator"], ["VideoPlayerAllocator","PoolVideoPlayer"],
  ["RenderDataAllocator","PoolRenderData"], ["GIAllocator","PoolGI"], ["RenderBlobsAllocator","PoolRenderBlobs"],
  ["RenderBlobsBuffersAllocator","PoolRenderBlobsBuffers"], ["RenderSceneAllocator","PoolRenderScene"],
  ["RenderScene_ProxiesAllocator","PoolRenderScene_Proxies"],
  ["RenderScene_ProxyDataAllocator","PoolRenderScene_ProxyData"],
  ["RenderScene_PendingOpsAllocator","PoolRenderScene_PendingOps"],
  ["RenderScene_RuntimeSystemAllocator","PoolRenderScene_RuntimeSystem"], ["VisBVHAllocator","PoolVisBVH"],
  ["SkinningDataAllocator","PoolSkinningData"], ["FrameInfoAllocator","PoolFrameInfo"],
  ["FoliageAllocator","PoolFoliage"], ["BatchersAllocator","PoolBatchers"],
  ["RenderCommandHandlerAllocator","PoolRenderCommandHandler"],
  ["PostProcessAndEffectsAllocator","PoolPostProcessAndEffects"], ["EnvironmentAllocator","PoolEnvironment"],
  ["ImageProcessingAllocator","PoolImageProcessing"], ["RenderingUIAllocator","PoolRenderingUI"],
  ["ReflectionProbesAllocator","PoolReflectionProbes"], ["LightingAllocator","PoolLighting"],
  ["DataRegistryAllocator","PoolDataRegistry"], ["CamerasAllocator","PoolCameras"],
  ["RaytraceAllocator","PoolRaytrace"], ["VisibilitySystemAllocator","PoolVisibilitySystem"],
  ["VisibilitySceneAllocator","PoolVisibilityScene"], ["OccluderShapesAllocator","PoolOccluderShapes"],
  ["InkRenderingAllocator","PoolInkRendering"],
  ["InkRendering_UncategorizedAllocator","PoolInkRendering_Uncategorized"],
  ["InkRendering_OneFrameRenderAllocator","PoolInkRendering_OneFrameRender"],
  ["InkRendering_EffectsAllocator","PoolInkRendering_Effects"],
  ["InkRendering_MathAllocator","PoolInkRendering_Math"], ["InkRendering_TextAllocator","PoolInkRendering_Text"],
  ["InkRendering_WorldAllocator","PoolInkRendering_World"],
  ["InkRendering_TexturesAllocator","PoolInkRendering_Textures"],
  ["InkRendering_FSCCompositionAllocator","PoolInkRendering_FSCComposition"],
  ["InkRendering_CompositionAllocator","PoolInkRendering_Composition"],
  ["InkRendering_DrawStackAllocator","PoolInkRendering_DrawStack"], ["AI_BehaviourAllocator","PoolAI_Behaviour"],
  ["AI_InstancesAllocator","PoolAI_Instances"], ["AI_ScriptAllocator","PoolAI_Script"],
  ["AI_SystemsAllocator","PoolAI_Systems"], ["AI_AttitudesAllocator","PoolAI_Attitudes"],
  ["AI_InfluenceMapAllocator","PoolAI_InfluenceMap"], ["AI_SmartObjectsAllocator","PoolAI_SmartObjects"],
  ["AI_SensesAllocator","PoolAI_Senses"], ["AI_ComponentsAllocator","PoolAI_Components"],
  ["ComponentAllocator","PoolComponent"], ["AI_MovementAllocator","PoolAI_Movement"],
  ["AI_MovementPoliciesAllocator","PoolAI_MovementPolicies"], ["AI_WorkspotsAllocator","PoolAI_Workspots"],
  ["AI_GuardAreasAllocator","PoolAI_GuardAreas"], ["AI_TargetTrackingAllocator","PoolAI_TargetTracking"],
  ["AI_TweakActionsAllocator","PoolAI_TweakActions"], ["AI_VehiclesAllocator","PoolAI_Vehicles"],
  ["AI_LegacyAllocator","PoolAI_Legacy"], ["AI_SORuntimeDataAllocator","PoolAI_SORuntimeData"],
  ["AI_SOCompiledResourcesAllocator","PoolAI_SOCompiledResources"], ["AI_SOCoversAllocator","PoolAI_SOCovers"],
  ["AI_SOAnimDBAllocator","PoolAI_SOAnimDB"], ["AI_SONodesAllocator","PoolAI_SONodes"],
  ["AI_SORawResourcesAllocator","PoolAI_SORawResources"], ["_DebugContextsAllocator","Pool_DebugContexts"],
  ["JSONAllocator","PoolJSON"], ["ScenesAllocator","PoolScenes"], ["SceneSystemAllocator","PoolSceneSystem"],
  ["SceneResourcesAllocator","PoolSceneResources"], ["HTTPAllocator","PoolHTTP"],
  ["HTTP_CurlAllocator","PoolHTTP_Curl"], ["HTTP_UWPAllocator","PoolHTTP_UWP"], ["HTTP_PS4Allocator","PoolHTTP_PS4"],
  ["NodeAllocator","PoolNode"], ["TicketAllocator","PoolTicket"], ["FoliageNodeAllocator","PoolFoliageNode"],
  ["InteriorMapAllocator","PoolInteriorMap"], ["MinimapAllocator","PoolMinimap"], ["WeatherAllocator","PoolWeather"],
  ["MarkerAllocator","PoolMarker"], ["NodeSourceAllocator","PoolNodeSource"],
  ["NodeInstanceAllocator","PoolNodeInstance"], ["IDPathRegistryAllocator","PoolIDPathRegistry"],
  ["IDStringRegistryAllocator","PoolIDStringRegistry"], ["IDStringBufferAllocator","PoolIDStringBuffer"],
  ["CompiledSetupInfoAllocator","PoolCompiledSetupInfo"],
  ["MeshLocalBoundsCacheAllocator","PoolMeshLocalBoundsCache"], ["StreamingQueryAllocator","PoolStreamingQuery"],
  ["SaveDataAllocator","PoolSaveData"], ["GameServicesAllocator","PoolGameServices"],
  ["MultiplayerServerAllocator","PoolMultiplayerServer"], ["ArchiveAllocator","PoolArchive"],
  ["EntityResourceAllocator","PoolEntityResource"], ["EntityAssemblerAllocator","PoolEntityAssembler"],
  ["EntityAppearanceAllocator","PoolEntityAppearance"], ["EntityParametersAllocator","PoolEntityParameters"],
  ["EntityParameterGarmentAllocator","PoolEntityParameterGarment"],
  ["EntityParameterCorpseAllocator","PoolEntityParameterCorpse"],
  ["EntityParameterHitRepresentAllocator","PoolEntityParameterHitRepresent"], ["EntityAllocator","PoolEntity"],
  ["DismembermentAllocator","PoolDismemberment"], ["Dismemberment_DataBaseAllocator","PoolDismemberment_DataBase"],
  ["Dismemberment_LookupAllocator","PoolDismemberment_Lookup"],
  ["Dismemberment_RenderDataAllocator","PoolDismemberment_RenderData"], ["NavigationAllocator","PoolNavigation"],
  ["NavmeshNavigationAllocator","PoolNavmeshNavigation"],
  ["PathfindingNavigationAllocator","PoolPathfindingNavigation"],
  ["TrafficNavigationAllocator","PoolTrafficNavigation"],
  ["InfluenceMapNavigationAllocator","PoolInfluenceMapNavigation"],
  ["OffmeshlinkNavigationAllocator","PoolOffmeshlinkNavigation"],
  ["NavigationComponentsAllocator","PoolNavigationComponents"],
  ["NavigationScriptsAllocator","PoolNavigationScripts"], ["TrafficLanesAllocator","PoolTrafficLanes"],
  ["TrafficStaticCollisionsAllocator","PoolTrafficStaticCollisions"],
  ["TrafficDynamicCollisionsAllocator","PoolTrafficDynamicCollisions"],
  ["TrafficCrowdAvoidanceAllocator","PoolTrafficCrowdAvoidance"],
  ["TrafficCrowdPathsAllocator","PoolTrafficCrowdPaths"], ["TrafficCrowdMarblesAllocator","PoolTrafficCrowdMarbles"],
  ["TrafficCrowdLocomotionAllocator","PoolTrafficCrowdLocomotion"], ["TrafficSlotsAllocator","PoolTrafficSlots"],
  ["TrafficSpotsAllocator","PoolTrafficSpots"], ["TrafficGridAllocator","PoolTrafficGrid"],
  ["TrafficNullAreasAllocator","PoolTrafficNullAreas"],
  ["TrafficPersistentLanesAllocator","PoolTrafficPersistentLanes"],
  ["TrafficCollisionMapAllocator","PoolTrafficCollisionMap"], ["TrafficLookupAllocator","PoolTrafficLookup"],
  ["TrafficDynamicMovementAllocator","PoolTrafficDynamicMovement"],
  ["TrafficDynamicMovement_PedeAllocator","PoolTrafficDynamicMovement_Pede"],
  ["TrafficDynamicMovement_VehiAllocator","PoolTrafficDynamicMovement_Vehi"],
  ["TDM_V_RepresentationAllocator","TDM_V_Representation"], ["TDM_V_SegmentsAllocator","TDM_V_Segments"],
  ["TDM_V_LookupsAllocator","TDM_V_Lookups"], ["TDM_P_RepresentationAllocator","TDM_P_Representation"],
  ["NavigationDebugAllocator","PoolNavigationDebug"], ["TrafficDebugAllocator","PoolTrafficDebug"],
  ["TextAllocator","PoolText"], ["Text_RichDecoratorAllocator","PoolText_RichDecorator"],
  ["Text_MarkupAllocator","PoolText_Markup"], ["Text_LayoutAllocator","PoolText_Layout"],
  ["Text_Layout_BreakAllocator","PoolText_Layout_Break"], ["Text_Layout_BlockAllocator","PoolText_Layout_Block"],
  ["Text_Layout_ModelAllocator","PoolText_Layout_Model"], ["Text_Layout_ViewAllocator","PoolText_Layout_View"],
  ["Text_Layout_DirectionAllocator","PoolText_Layout_Direction"], ["Text_ShaperAllocator","PoolText_Shaper"],
  ["Text_TypographyAllocator","PoolText_Typography"], ["Text_FontAllocator","PoolText_Font"],
  ["Text_FormatterAllocator","PoolText_Formatter"], ["Text_ParamsAllocator","PoolText_Params"],
  ["Text_HBAllocator","PoolText_HB"], ["Text_HB_InternalAllocator","PoolText_HB_Internal"],
  ["Text_ICUAllocator","PoolText_ICU"], ["Text_ICU_InternalAllocator","PoolText_ICU_Internal"],
  ["Text_ICU_Data_PackagaeAllocator","PoolText_ICU_Data_Packagae"], ["Text_RunAllocator","PoolText_Run"],
  ["Text_GlyphCacheAllocator","PoolText_GlyphCache"], ["Text_UTF16Allocator","PoolText_UTF16"],
  ["GMPL_ObjectsAllocator","PoolGMPL_Objects"], ["GMPLAllocator","PoolGMPL"],
  ["GMPL_ComponentsAllocator","PoolGMPL_Components"],
  ["GMPL_Components_ScriptableCAllocator","PoolGMPL_Components_ScriptableC"],
  ["GMPL_Components_EntitySpawnAllocator","PoolGMPL_Components_EntitySpawn"],
  ["GMPL_AbstractAllocator","PoolGMPL_Abstract"], ["GMPL_PopulationAllocator","PoolGMPL_Population"],
  ["GMPL_Population_PuppetsAllocator","PoolGMPL_Population_Puppets"],
  ["GMPL_Population_CommunityAllocator","PoolGMPL_Population_Community"],
  ["GMPL_Population_DataAllocator","PoolGMPL_Population_Data"],
  ["GMPL_Population_StreamableDAllocator","PoolGMPL_Population_StreamableD"],
  ["GMPL_Population_SystemAllocator","PoolGMPL_Population_System"],
  ["GMPL_Population_Community_SAllocator","PoolGMPL_Population_Community_S"],
  ["GMPL_Population_CrowdAllocator","PoolGMPL_Population_Crowd"],
  ["GMPL_Population_DistantCrowAllocator","PoolGMPL_Population_DistantCrow"],
  ["GMPL_VehiclesAllocator","PoolGMPL_Vehicles"], ["GMPL_Vehicles_ObjectAllocator","PoolGMPL_Vehicles_Object"],
  ["GMPL_Vehicles_SystemAllocator","PoolGMPL_Vehicles_System"],
  ["GMPL_Vehicles_AudioAllocator","PoolGMPL_Vehicles_Audio"],
  ["GMPL_Vehicles_BaseObjectAllocator","PoolGMPL_Vehicles_BaseObject"],
  ["GMPL_Vehicles_ComponentsAllocator","PoolGMPL_Vehicles_Components"],
  ["GMPL_Vehicles_DestructionAllocator","PoolGMPL_Vehicles_Destruction"],
  ["GMPL_Vehicles_FXAllocator","PoolGMPL_Vehicles_FX"],
  ["GMPL_Vehicles_PhysicsAllocator","PoolGMPL_Vehicles_Physics"],
  ["GMPL_Vehicles_AutopilotAllocator","PoolGMPL_Vehicles_Autopilot"],
  ["GMPL_Vehicle_CamerasAllocator","PoolGMPL_Vehicle_Cameras"],
  ["GMPL_Vehicle_Cameras_ManageAllocator","PoolGMPL_Vehicle_Cameras_Manage"],
  ["GMPL_Vehicle_Cameras_TPPComAllocator","PoolGMPL_Vehicle_Cameras_TPPCom"],
  ["GMPL_ItemsAllocator","PoolGMPL_Items"], ["GMPL_Items_InventoryAllocator","PoolGMPL_Items_Inventory"],
  ["GMPL_Items_ObjectAllocator","PoolGMPL_Items_Object"], ["GMPL_Items_LootAllocator","PoolGMPL_Items_Loot"],
  ["GMPL_Items_FactoryAllocator","PoolGMPL_Items_Factory"],
  ["GMPL_Items_AttachmentSlotsAllocator","PoolGMPL_Items_AttachmentSlots"],
  ["GMPL_ScriptAllocator","PoolGMPL_Script"],
  ["GMPL_Script_ScriptableSysteAllocator","PoolGMPL_Script_ScriptableSyste"],
  ["GMPL_Script_ScripsOptimizatAllocator","PoolGMPL_Script_ScripsOptimizat"], ["GMPL_RPGAllocator","PoolGMPL_RPG"],
  ["GMPL_RPG_StatsAllocator","PoolGMPL_RPG_Stats"], ["GMPL_RPG_StatPoolsAllocator","PoolGMPL_RPG_StatPools"],
  ["GMPL_RPG_StatsBundlesAllocator","PoolGMPL_RPG_StatsBundles"],
  ["GMPL_RPG_StatDepotAllocator","PoolGMPL_RPG_StatDepot"],
  ["GMPL_RPG_StatModifiersAllocator","PoolGMPL_RPG_StatModifiers"],
  ["GMPL_RPG_StatsCallbacksAllocator","PoolGMPL_RPG_StatsCallbacks"],
  ["GMPL_RPG_StatWrappersAllocator","PoolGMPL_RPG_StatWrappers"],
  ["GMPL_RPG_StatPoolRequestsAllocator","PoolGMPL_RPG_StatPoolRequests"],
  ["GMPL_RPG_StatPoolListenersAllocator","PoolGMPL_RPG_StatPoolListeners"],
  ["GMPL_RPG_StatPoolDataAllocator","PoolGMPL_RPG_StatPoolData"],
  ["GMPL_RPG_EffectorsAllocator","PoolGMPL_RPG_Effectors"], ["GMPL_RPG_WeakspotsAllocator","PoolGMPL_RPG_Weakspots"],
  ["GMPL_RPG_GameplayLogicPackaAllocator","PoolGMPL_RPG_GameplayLogicPacka"],
  ["GMPL_DevicesAllocator","PoolGMPL_Devices"], ["GMPL_Devices_ActionsAllocator","PoolGMPL_Devices_Actions"],
  ["GMPL_Devices_DataAllocator","PoolGMPL_Devices_Data"],
  ["GMPL_Devices_Data_CookAllocator","PoolGMPL_Devices_Data_Cook"],
  ["GMPL_Devices_Data_HMapAllocator","PoolGMPL_Devices_Data_HMap"],
  ["GMPL_Devices_MiscAllocator","PoolGMPL_Devices_Misc"],
  ["GMPL_Devices_VisibilityAllocator","PoolGMPL_Devices_Visibility"],
  ["GMPL_InteractionsAllocator","PoolGMPL_Interactions"], ["GMPL_MappinAllocator","PoolGMPL_Mappin"],
  ["GMPL_MappinStaticAllocator","PoolGMPL_MappinStatic"], ["GMPL_MappinDynamicAllocator","PoolGMPL_MappinDynamic"],
  ["GMPL_MappinGPSAllocator","PoolGMPL_MappinGPS"], ["GMPL_MappinOtherAllocator","PoolGMPL_MappinOther"],
  ["GMPL_PSAllocator","PoolGMPL_PS"], ["GMPL_QuestAllocator","PoolGMPL_Quest"],
  ["GMPL_QuestStaticAllocator","PoolGMPL_QuestStatic"], ["GMPL_QuestDynamicAllocator","PoolGMPL_QuestDynamic"],
  ["GMPL_QuestJournalAllocator","PoolGMPL_QuestJournal"], ["GMPL_QuestFDBAllocator","PoolGMPL_QuestFDB"],
  ["GMPL_SaveAllocator","PoolGMPL_Save"], ["GMPL_TDBAllocator","PoolGMPL_TDB"],
  ["GMPL_TDB_LoaderAllocator","PoolGMPL_TDB_Loader"], ["GMPL_TDB_DataAllocator","PoolGMPL_TDB_Data"],
  ["GMPL_TDB_RecordsAllocator","PoolGMPL_TDB_Records"], ["GMPL_TDB_FlatMapAllocator","PoolGMPL_TDB_FlatMap"],
  ["GMPL_TDB_RecordMapAllocator","PoolGMPL_TDB_RecordMap"],
  ["GMPL_TDB_RecordTypeMapAllocator","PoolGMPL_TDB_RecordTypeMap"],
  ["GMPL_TDB_QueryToRecordMapAllocator","PoolGMPL_TDB_QueryToRecordMap"],
  ["GMPL_TDB_GroupTagsMapAllocator","PoolGMPL_TDB_GroupTagsMap"], ["GMPL_SmallAllocator","PoolGMPL_Small"],
  ["GMPL_BlackboardsAllocator","PoolGMPL_Blackboards"], ["GMPL_EffectAllocator","PoolGMPL_Effect"],
  ["GMPL_TimeAllocator","PoolGMPL_Time"], ["GMPL_Time_DilationAllocator","PoolGMPL_Time_Dilation"],
  ["GMPL_Time_DelayAllocator","PoolGMPL_Time_Delay"], ["GMPL_Time_SystemAllocator","PoolGMPL_Time_System"],
  ["GMPL_DynamicIDAllocator","PoolGMPL_DynamicID"], ["GMPL_InputAllocator","PoolGMPL_Input"],
  ["GMPL_SpatialQueryAllocator","PoolGMPL_SpatialQuery"], ["GMPL_CameraAllocator","PoolGMPL_Camera"],
  ["GMPL_DestructionAllocator","PoolGMPL_Destruction"], ["GMPL_HitAllocator","PoolGMPL_Hit"],
  ["GMPL_MountingAllocator","PoolGMPL_Mounting"], ["GMPL_MovingPlatformAllocator","PoolGMPL_MovingPlatform"],
  ["GMPL_PrereqAllocator","PoolGMPL_Prereq"], ["GMPL_ProjectileAllocator","PoolGMPL_Projectile"],
  ["GMPL_ScanningAllocator","PoolGMPL_Scanning"], ["GMPL_TransformAnimAllocator","PoolGMPL_TransformAnim"],
  ["GMPL_TransformAnim_PlayDataAllocator","PoolGMPL_TransformAnim_PlayData"],
  ["GMPL_TransformAnim_PersisteAllocator","PoolGMPL_TransformAnim_Persiste"],
  ["GMPL_TargetingAllocator","PoolGMPL_Targeting"], ["GMPL_Targeting_SystemAllocator","PoolGMPL_Targeting_System"],
  ["GMPL_Targeting_System_MainAllocator","PoolGMPL_Targeting_System_Main"],
  ["GMPL_Targeting_System_TickAllocator","PoolGMPL_Targeting_System_Tick"],
  ["GMPL_Targeting_ComponentsAllocator","PoolGMPL_Targeting_Components"],
  ["GMPL_Targeting_FilterAllocator","PoolGMPL_Targeting_Filter"],
  ["GMPL_Targeting_AimAssistAllocator","PoolGMPL_Targeting_AimAssist"],
  ["GMPL_Targeting_SmartGunAllocator","PoolGMPL_Targeting_SmartGun"],
  ["GMPL_Targeting_TargetStructAllocator","PoolGMPL_Targeting_TargetStruct"],
  ["GMPL_Targeting_UserAllocator","PoolGMPL_Targeting_User"], ["GMPL_VisionModeAllocator","PoolGMPL_VisionMode"],
  ["GMPL_WeaponAllocator","PoolGMPL_Weapon"], ["GMPL_SpawnAllocator","PoolGMPL_Spawn"],
  ["GMPL_LightAllocator","PoolGMPL_Light"], ["GMPL_FxAllocator","PoolGMPL_Fx"],
  ["GMPL_MicroAllocator","PoolGMPL_Micro"], ["GMPL_PlayerSystemAllocator","PoolGMPL_PlayerSystem"],
  ["GMPL_PSMAllocator","PoolGMPL_PSM"], ["GMPL_PingSystemAllocator","PoolGMPL_PingSystem"],
  ["GMPL_AIDirectorAllocator","PoolGMPL_AIDirector"], ["GMPL_CooldownSystemAllocator","PoolGMPL_CooldownSystem"],
  ["GMPL_EnvironmentDamageSysteAllocator","PoolGMPL_EnvironmentDamageSyste"],
  ["GMPL_PhotoModeAllocator","PoolGMPL_PhotoMode"], ["GMPL_LevelAssignmentAllocator","PoolGMPL_LevelAssignment"],
  ["GMPL_FootstepSystemAllocator","PoolGMPL_FootstepSystem"],
  ["GMPL_NarrationPlateAllocator","PoolGMPL_NarrationPlate"],
  ["GMPL_CharacterCustomizationAllocator","PoolGMPL_CharacterCustomization"],
  ["GMPL_PhantomAllocator","PoolGMPL_Phantom"], ["GMPL_ObjectCarrySystemAllocator","PoolGMPL_ObjectCarrySystem"],
  ["GOGRewardsAllocator","PoolGOGRewards"], ["AnimSystemAllocator","PoolAnimSystem"],
  ["AnimResourcesAllocator","PoolAnimResources"], ["AnimInstancesAllocator","PoolAnimInstances"],
  ["AnimMiscAllocator","PoolAnimMisc"], ["AnimBufferStreamingAllocator","PoolAnimBufferStreaming"],
  ["AnimBuffersAllocator","PoolAnimBuffers"], ["AnimBuffers_DecompressedAllocator","PoolAnimBuffers_Decompressed"],
  ["AnimBuffers_CompressedAllocator","PoolAnimBuffers_Compressed"], ["AnimGraphsAllocator","PoolAnimGraphs"],
  ["AnimFacialAllocator","PoolAnimFacial"], ["AnimSetsAllocator","PoolAnimSets"],
  ["AnimMotionExtractionAllocator","PoolAnimMotionExtraction"], ["AnimRigsAllocator","PoolAnimRigs"],
  ["AnimSetsEventsAllocator","PoolAnimSetsEvents"], ["AnimStreamingAllocator","PoolAnimStreaming"],
  ["AnimFallbackFrameAllocator","PoolAnimFallbackFrame"], ["AnimGraphInstancesAllocator","PoolAnimGraphInstances"],
  ["AnimObjectsAllocator","PoolAnimObjects"], ["AnimComponentsAllocator","PoolAnimComponents"],
  ["AnimWrapperManagerAllocator","PoolAnimWrapperManager"], ["AnimMetaPosesAllocator","PoolAnimMetaPoses"],
  ["AnimMetaRigsAllocator","PoolAnimMetaRigs"], ["AnimPoseAndEventsCacheAllocator","PoolAnimPoseAndEventsCache"],
  ["AnimRuntimeSystemAllocator","PoolAnimRuntimeSystem"], ["AnimPosesAllocator","PoolAnimPoses"],
  ["AnimRagdollAllocator","PoolAnimRagdoll"], ["AnimGraphUpdateAllocator","PoolAnimGraphUpdate"],
  ["AnimDanglesAllocator","PoolAnimDangles"], ["AnimDatabasesAllocator","PoolAnimDatabases"],
  ["AnimCommunicationAllocator","PoolAnimCommunication"], ["AnimFeaturesAllocator","PoolAnimFeatures"],
  ["AnimLookAtsAllocator","PoolAnimLookAts"], ["AnimTargetsAllocator","PoolAnimTargets"],
  ["AnimIKAllocator","PoolAnimIK"], ["AnimSplineAllocator","PoolAnimSpline"],
  ["AnimExtraDataAllocator","PoolAnimExtraData"], ["AnimCommandsAllocator","PoolAnimCommands"],
  ["AnimWorkspotsAllocator","PoolAnimWorkspots"], ["AnimMemoryAllocator","PoolAnimMemory"],
  ["AnimMotionProviderAllocator","PoolAnimMotionProvider"],
  ["AnimGraphResourceContainerAllocator","PoolAnimGraphResourceContainer"],
  ["AnimUncategorizedAllocator","PoolAnimUncategorized"], ["AnimDebugAllocator","PoolAnimDebug"],
  ["GalaxyAllocator","PoolGalaxy"], ["FunctionalTestsAllocator","PoolFunctionalTests"],
  ["MultiplayerGameplayAllocator","PoolMultiplayerGameplay"], ["WorkspotsAllocator","PoolWorkspots"],
  ["WorkspotSocketCacheAllocator","PoolWorkspotSocketCache"], ["WorkspotSystemAllocator","PoolWorkspotSystem"],
  ["WorkspotSystemCommandsAllocator","PoolWorkspotSystemCommands"],
  ["WorkspotInstancesAllocator","PoolWorkspotInstances"],
  ["WorkspotInstIeratorsAllocator","PoolWorkspotInstIerators"], ["WorkspotDefaultAllocator","PoolWorkspotDefault"],
  ["WorkspotResourcesAllocator","PoolWorkspotResources"], ["WorkspotResTreeAllocator","PoolWorkspotResTree"],
  ["WorkspotResTreeEntriesAllocator","PoolWorkspotResTreeEntries"],
  ["WorkspotResTreeDataAllocator","PoolWorkspotResTreeData"], ["WorkspotResGraphAllocator","PoolWorkspotResGraph"],
  ["LocLocalizedTextAllocator","PoolLocLocalizedText"], ["AudioAllocator","PoolAudio"],
  ["ReplicatedEntitySystemAllocator","PoolReplicatedEntitySystem"], ["WwiseAllocator","PoolWwise"],
  ["AudioMetadataAllocator","PoolAudioMetadata"], ["AudioGeometryAllocator","PoolAudioGeometry"],
  ["AudioSystemsAllocator","PoolAudioSystems"], ["AudioSystemsGroupItemsAllocator","PoolAudioSystemsGroupItems"],
  ["AudioEmittersAllocator","PoolAudioEmitters"], ["AudioDecoratorsAllocator","PoolAudioDecorators"],
  ["AudioPropertyStreamAllocator","PoolAudioPropertyStream"],
  ["AudioPositionStreamAllocator","PoolAudioPositionStream"], ["LocalizationAndVoAllocator","PoolLocalizationAndVo"],
  ["AudioAmbientsAllocator","PoolAudioAmbients"], ["AudioGroupingAllocator","PoolAudioGrouping"],
  ["AudioSystemInterfacesAllocator","PoolAudioSystemInterfaces"], ["AudioWeaponsAllocator","PoolAudioWeapons"],
  ["AudioMusicAndRadioAllocator","PoolAudioMusicAndRadio"], ["SoundComponentAllocator","PoolSoundComponent"],
  ["AudioMixingAndSceneAllocator","PoolAudioMixingAndScene"], ["AudioReverbAllocator","PoolAudioReverb"],
  ["AudioAcousticNodesAllocator","PoolAudioAcousticNodes"],
  ["AudioAcousticNodeConnectionAllocator","PoolAudioAcousticNodeConnection"],
  ["AudioAcousticNodeOctreesAllocator","PoolAudioAcousticNodeOctrees"],
  ["AudioAcousticsPathfindingAllocator","PoolAudioAcousticsPathfinding"],
  ["AudioAcousticZonesAllocator","PoolAudioAcousticZones"],
  ["AudioAcousticStreamingAllocator","PoolAudioAcousticStreaming"], ["ReplicationAllocator","PoolReplication"],
  ["ReplicationProfilerAllocator","PoolReplicationProfiler"], ["ReplicationRTTIAllocator","PoolReplicationRTTI"],
  ["InputAllocator","PoolInput"], ["InGameConfigAllocator","PoolInGameConfig"],
  ["InGameConfigResourceAllocator","PoolInGameConfigResource"], ["ImageAllocator","PoolImage"],
  ["CompressionAllocator","PoolCompression"], ["AsyncIOAllocator","PoolAsyncIO"], ["Jobs2Allocator","PoolJobs2"],
  ["Jobs2DebugAllocator","PoolJobs2Debug"], ["Jobs2DispatcherAllocator","PoolJobs2Dispatcher"],
  ["Jobs2QueueLowPriorityAllocator","PoolJobs2QueueLowPriority"],
  ["Jobs2QueueNormalPriorityAllocator","PoolJobs2QueueNormalPriority"],
  ["Jobs2QueueHighPriorityAllocator","PoolJobs2QueueHighPriority"],
  ["Jobs2QueueBackgroundPrioritAllocator","PoolJobs2QueueBackgroundPriorit"],
  ["Jobs2CountersAllocator","PoolJobs2Counters"], ["Jobs2WaitingListEntriesAllocator","PoolJobs2WaitingListEntries"],
  ["Jobs2ParallelForSharedCountAllocator","PoolJobs2ParallelForSharedCount"],
  ["Jobs2ParallelForJobEntriesAllocator","PoolJobs2ParallelForJobEntries"], ["Jobs2DataAllocator","PoolJobs2Data"],
  ["JobScopeAllocator","PoolJobScope"], ["GPUTexturesAllocator","PoolGPUTextures"],
  ["GPUBuffersAllocator","PoolGPUBuffers"], ["GPUInPlaceRenderDataAllocator","PoolGPUInPlaceRenderData"],
  ["GpuApiAllocator","PoolGpuApi"], ["TinyAllocator","PoolTiny"], ["DeviceDataAllocator","PoolDeviceData"],
  ["RenderStateCacheAllocator","PoolRenderStateCache"], ["VendorApiAllocator","PoolVendorApi"],
  ["CommandListsAllocator","PoolCommandLists"], ["CommandListCBAllocator","PoolCommandListCB"],
  ["ResRefExtraAllocator","PoolResRefExtra"], ["QueriesAllocator","PoolQueries"],
  ["ResidencyMgrAllocator","PoolResidencyMgr"], ["PSOCacheAllocator","PoolPSOCache"],
  ["D3D12Allocator","PoolD3D12Allocator"], ["SmallBuffersPoolsAllocator","PoolSmallBuffersPools"],
  ["BreadcrumbsAllocator","PoolBreadcrumbs"], ["Breadcrumbs_MarkersAllocator","PoolBreadcrumbs_Markers"],
  ["Breadcrumbs_MarkersUsedAllocator","PoolBreadcrumbs_MarkersUsed"], ["GPUMirrorAllocator","PoolGPUMirror"],
  ["MirrorTexturesAllocator","PoolMirrorTextures"], ["GPUM_TG_UnknownAllocator","GPUM_TG_Unknown"],
  ["MirrorTexturesGenericAllocator","PoolMirrorTexturesGeneric"],
  ["GPUM_TG_Generic_ColorAllocator","GPUM_TG_Generic_Color"],
  ["GPUM_TG_Generic_GrayscaleAllocator","GPUM_TG_Generic_Grayscale"],
  ["GPUM_TG_Generic_NormalAllocator","GPUM_TG_Generic_Normal"],
  ["GPUM_TG_Generic_DataAllocator","GPUM_TG_Generic_Data"], ["GPUM_TG_Generic_UIAllocator","GPUM_TG_Generic_UI"],
  ["GPUM_TG_Generic_FontAllocator","GPUM_TG_Generic_Font"], ["GPUM_TG_Generic_LUTAllocator","GPUM_TG_Generic_LUT"],
  ["GPUM_TG_Generic_MorphBlendAllocator","GPUM_TG_Generic_MorphBlend"],
  ["MirrorTexturesMultilayerAllocator","PoolMirrorTexturesMultilayer"],
  ["GPUM_TG_Multilayer_ColorAllocator","GPUM_TG_Multilayer_Color"],
  ["GPUM_TG_Multilayer_NormalAllocator","GPUM_TG_Multilayer_Normal"],
  ["GPUM_TG_Multilayer_GrayscaleAllocator","GPUM_TG_Multilayer_Grayscale"],
  ["GPUM_TG_Multilayer_MicroblendAllocator","GPUM_TG_Multilayer_Microblend"],
  ["GPUM_TG_Multilayer_MLMaskAllocator","GPUM_TG_Multilayer_MLMask"],
  ["MirrorTexturesSystemAllocator","PoolMirrorTexturesSystem"],
  ["GPUM_TG_System_GenericAllocator","GPUM_TG_System_Generic"],
  ["GPUM_TG_System_RenderTargetAllocator","GPUM_TG_System_RenderTarget"],
  ["GPUM_TG_System_RenderTargetFlowAllocator","GPUM_TG_System_RenderTargetFlow"],
  ["GPUM_TG_System_RenderTargetUIAllocator","GPUM_TG_System_RenderTargetUI"],
  ["GPUM_TG_System_RenderTargetUI_AAllocator","GPUM_TG_System_RenderTargetUI_A"],
  ["GPUM_TG_System_RenderTargetUI_PAllocator","GPUM_TG_System_RenderTargetUI_P"],
  ["GPUM_TG_System_RenderTargetUI_MAllocator","GPUM_TG_System_RenderTargetUI_M"],
  ["GPUM_TG_System_RenderTargetUI_HAllocator","GPUM_TG_System_RenderTargetUI_H"],
  ["GPUM_TG_System_RenderTargetUI_CAllocator","GPUM_TG_System_RenderTargetUI_C"],
  ["GPUM_TG_System_RayTracingAllocator","GPUM_TG_System_RayTracing"],
  ["GPUM_TG_System_GameplayFXAllocator","GPUM_TG_System_GameplayFX"],
  ["GPUM_TG_System_PostProcessAllocator","GPUM_TG_System_PostProcess"],
  ["GPUM_TG_System_EnvironmentAllocator","GPUM_TG_System_Environment"],
  ["GPUM_TG_System_EnvProbeAllocator","GPUM_TG_System_EnvProbe"],
  ["GPUM_TG_System_ShadowsAllocator","GPUM_TG_System_Shadows"],
  ["GPUM_TG_System_TerrainAllocator","GPUM_TG_System_Terrain"], ["GPUM_TG_System_GIAllocator","GPUM_TG_System_GI"],
  ["GPUM_TG_System_MultilayerProxyAllocator","GPUM_TG_System_MultilayerProxy"],
  ["GPUM_TG_System_VideoAllocator","GPUM_TG_System_Video"],
  ["GPUM_TG_System_GarmentAllocator","GPUM_TG_System_Garment"],
  ["GPUM_TG_System_MorphTargetsAllocator","GPUM_TG_System_MorphTargets"],
  ["MirrorBuffersAllocator","PoolMirrorBuffers"], ["GPUM_Buffer_UnknownAllocator","GPUM_Buffer_Unknown"],
  ["GPUM_Buffer_SystemAllocator","GPUM_Buffer_System"],
  ["GPUM_Buffer_MeshResourceAllocator","GPUM_Buffer_MeshResource"],
  ["GPUM_Buffer_MeshCustomAllocator","GPUM_Buffer_MeshCustom"],
  ["GPUM_Buffer_AutoSpawnerAllocator","GPUM_Buffer_AutoSpawner"], ["GPUM_Buffer_DebugAllocator","GPUM_Buffer_Debug"],
  ["GPUM_Buffer_DPLAllocator","GPUM_Buffer_DPL"], ["GPUM_Buffer_WeatherAllocator","GPUM_Buffer_Weather"],
  ["GPUM_Buffer_ReflectionProbeAllocator","GPUM_Buffer_ReflectionProbe"],
  ["GPUM_Buffer_SkinningAllocator","GPUM_Buffer_Skinning"], ["GPUM_Buffer_LightsAllocator","GPUM_Buffer_Lights"],
  ["GPUM_Buffer_VideoAllocator","GPUM_Buffer_Video"], ["GPUM_Buffer_ParticlesAllocator","GPUM_Buffer_Particles"],
  ["GPUM_Buffer_GIAllocator","GPUM_Buffer_GI"], ["GPUM_Buffer_GIManagerAllocator","GPUM_Buffer_GIManager"],
  ["GPUM_Buffer_GIManagerLitProbesAllocator","GPUM_Buffer_GIManagerLitProbes"],
  ["GPUM_Buffer_GIManagerLookupAllocator","GPUM_Buffer_GIManagerLookup"],
  ["GPUM_Buffer_GIManagerInterpolatAllocator","GPUM_Buffer_GIManagerInterpolat"],
  ["GPUM_Buffer_GIManagerLitBricksAllocator","GPUM_Buffer_GIManagerLitBricks"],
  ["GPUM_Buffer_GIManagerLightsAllocator","GPUM_Buffer_GIManagerLights"],
  ["GPUM_Buffer_GIManagerEnvVolumeAllocator","GPUM_Buffer_GIManagerEnvVolume"],
  ["GPUM_Buffer_GIProxyAllocator","GPUM_Buffer_GIProxy"],
  ["GPUM_Buffer_GIProxyBrickAllocator","GPUM_Buffer_GIProxyBrick"],
  ["GPUM_Buffer_GIProxySurfelAllocator","GPUM_Buffer_GIProxySurfel"],
  ["GPUM_Buffer_GIProxyProbesAllocator","GPUM_Buffer_GIProxyProbes"],
  ["GPUM_Buffer_GIProxyFactorsAllocator","GPUM_Buffer_GIProxyFactors"],
  ["GPUM_Buffer_GIProxyAccelerationAllocator","GPUM_Buffer_GIProxyAcceleration"],
  ["GPUM_Buffer_RaytracingAllocator","GPUM_Buffer_Raytracing"],
  ["GPUM_Buffer_RaytracingUploadAllocator","GPUM_Buffer_RaytracingUpload"],
  ["GPUM_Buffer_RaytracingASAllocator","GPUM_Buffer_RaytracingAS"],
  ["GPUM_Buffer_DecalsAllocator","GPUM_Buffer_Decals"], ["GPUM_Buffer_InstancesAllocator","GPUM_Buffer_Instances"],
  ["GPUM_Buffer_MaterialsAllocator","GPUM_Buffer_Materials"],
  ["GPUM_Buffer_MultilayerAllocator","GPUM_Buffer_Multilayer"],
  ["GPUM_Buffer_FrameResourcesAllocator","GPUM_Buffer_FrameResources"],
  ["GPUM_Buffer_MiscAllocator","GPUM_Buffer_Misc"], ["GPUM_Buffer_MorphTargetsAllocator","GPUM_Buffer_MorphTargets"],
];
// </generated:allocators>

const Memory = {AllocationResult, IAllocator, Allocator};
for (const [name, poolName] of ALLOCATORS) Memory[name] = defineAllocator(name, poolName);

module.exports = {Memory, $js: {ALLOCATORS: Object.freeze(ALLOCATORS.map(a => Object.freeze(a.slice())))}};
