'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/worldCompiledNodeInstanceSetupInfoBuffer.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// world::CompiledNodeInstanceSetupInfo ends in a union of two layouts of the same 0x20 bytes: the unnamed struct
// (buffer version 68 and later) and `v62` (older buffers). Every accessor takes the buffer version and picks one.
// In a plain JS object the two layouts are separate members (`nodeIndex` and `v62.nodeIndex` do not share
// storage); over real bytes (bytes.view(CompiledNodeInstanceSetupInfo, pointer)) they overlap as in C++.
// A value stored in a bit-field is cut to the width of the field, as the compiler does.
//   aggregate initialisation -> new CompiledNodeInstanceSetupInfo({...})      copy -> clone()
const L = require('../../../runtime/layout.js');
const {u8, u16, u32} = require('../../../runtime/ints.js');
require('../../Common.js');
require('../../NativeTypes.js');
const Generated = require('./Generated/index.js');
for (const header of ['Transform', 'world/Node', 'world/StreamingDataGroup']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

const f = Math.fround;

/** enum class NodeFlag : uint32_t */
const NodeFlag = L.defineEnum('world::NodeFlag', 'uint32_t', {
  BoostedToPrefabDistance: 1 << 0,
  AllowForceStreamIn: 1 << 1,
  Interior: 1 << 2,
  NoCollision: 1 << 3,
  Quest: 1 << 4,
  PrefabProxyMesh: 1 << 5,
  Building: 1 << 6,
  Decoration: 1 << 7,
  Road: 1 << 8,
  Terrain: 1 << 9,
  VisualFluff: 1 << 10,
  ExludedOnConsole: 1 << 11,
  Is2DCheck: 1 << 12,
  IsCullable: 1 << 13,
  ForceCulledAlways: 1 << 14,
  ForceCulledNearPeripheral: 1 << 15,
  AdvertisementBillboardEntity: 1 << 16,
  GlobalIllumination: 1 << 17,
  FallbackDrop: 1 << 18,
  AllowDistanceBoosting: 1 << 19,
  ExludedOnNextGenConsoles: 1 << 20,
});

class CompiledNodeInstanceSetupInfo {
  constructor(aInit) { L.init(this, CompiledNodeInstanceSetupInfo, aInit); }
  clone() { return new CompiledNodeInstanceSetupInfo(this); }

  /** inline uint32_t GetNodeIndex(uint32_t aBufferVersion) const */
  GetNodeIndex(aBufferVersion) {
    return u32(aBufferVersion >= 68 ? this.nodeIndex : this.v62.nodeIndex);
  }

  /** inline void SetNodeIndex(uint32_t aBufferVersion, uint16_t aIndex) */
  SetNodeIndex(aBufferVersion, aIndex) {
    aIndex = u16(aIndex);
    if (aBufferVersion >= 68) {
      this.nodeIndex = aIndex;
    } else {
      this.v62.nodeIndex = aIndex;
    }
  }

  /** inline uint32_t GetInnerNodeIndex(uint32_t aBufferVersion) const */
  GetInnerNodeIndex(aBufferVersion) {
    return u32(aBufferVersion >= 68 ? this.innerNodeIndex : 0xFFFF);
  }

  /** inline void SetInnerNodeIndex(uint32_t aBufferVersion, uint32_t aIndex) */
  SetInnerNodeIndex(aBufferVersion, aIndex) {
    if (aBufferVersion >= 68) {
      this.innerNodeIndex = u32(aIndex);
    }
  }

  /** inline uint8_t GetStreamingPriority(uint32_t aBufferVersion) const */
  GetStreamingPriority(aBufferVersion) {
    return u8(aBufferVersion >= 68 ? this.streamingPriority : this.v62.streamingPriority);
  }

  /** inline void SetStreamingPriority(uint32_t aBufferVersion, uint8_t aPriority) */
  SetStreamingPriority(aBufferVersion, aPriority) {
    aPriority = u8(aPriority);
    if (aBufferVersion >= 68) {
      this.streamingPriority = aPriority;
    } else {
      this.v62.streamingPriority = aPriority;
    }
  }

  /** inline uint16_t GetTimeOfDayVisibilityMask(uint32_t aBufferVersion) const */
  GetTimeOfDayVisibilityMask(aBufferVersion) {
    return u16(aBufferVersion >= 68 ? this.todvisMask : this.v62.todvisMask);
  }

  /** inline void SetTimeOfDayVisibilityMask(uint32_t aBufferVersion, uint16_t aMask) */
  SetTimeOfDayVisibilityMask(aBufferVersion, aMask) {
    aMask = u16(aMask);
    if (aBufferVersion >= 68) {
      this.todvisMask = aMask;
    } else {
      this.v62.todvisMask = aMask;
    }
  }

  /** inline float GetStreamingDistance(uint32_t aBufferVersion) const */
  GetStreamingDistance(aBufferVersion) {
    return aBufferVersion >= 68 ? this.streamingDistance : this.v62.streamingDistance;
  }

  /** inline void SetStreamingDistance(uint32_t aBufferVersion, float aDistance) */
  SetStreamingDistance(aBufferVersion, aDistance) {
    aDistance = f(aDistance);
    if (aBufferVersion >= 68) {
      this.streamingDistance = aDistance;
    } else {
      this.v62.streamingDistance = aDistance;
    }
  }

  /** inline float GetSecondaryRefPointDistance(uint32_t aBufferVersion) const */
  GetSecondaryRefPointDistance(aBufferVersion) {
    return aBufferVersion >= 68 ? this.secondaryRefPointDistance : this.v62.secondaryRefPointDistance;
  }

  /** inline void SetSecondaryRefPointDistance(uint32_t aBufferVersion, float aDistance) */
  SetSecondaryRefPointDistance(aBufferVersion, aDistance) {
    aDistance = f(aDistance);
    if (aBufferVersion >= 68) {
      this.secondaryRefPointDistance = aDistance;
    } else {
      this.v62.secondaryRefPointDistance = aDistance;
    }
  }

  /** inline StreamingDataGroup GetDataGroup(uint32_t aBufferVersion) const */
  GetDataGroup(aBufferVersion) {
    return aBufferVersion >= 68 ? this.dataGroup : this.v62.dataGroup;
  }

  /** inline void SetDataGroup(uint32_t aBufferVersion, StreamingDataGroup aGroup) */
  SetDataGroup(aBufferVersion, aGroup) {
    if (aBufferVersion >= 68) {
      this.dataGroup = aGroup;
    } else {
      this.v62.dataGroup = aGroup;
    }
  }

  /** inline uint32_t GetFlags(uint32_t aBufferVersion) const */
  GetFlags(aBufferVersion) {
    return u32(aBufferVersion >= 68 ? this.flags : this.v62.flags);
  }

  /** inline void SetFlags(uint32_t aBufferVersion, uint32_t aFlags) */
  SetFlags(aBufferVersion, aFlags) {
    aFlags = u32(aFlags);
    if (aBufferVersion >= 68) {
      this.flags = aFlags & 0x1FFFFF; // uint64_t flags : 21
    } else {
      this.v62.flags = aFlags & 0xFFFFF; // uint64_t flags : 20
    }
  }

  /** inline bool HasFlag(uint32_t aBufferVersion, NodeFlag aFlag) const */
  HasFlag(aBufferVersion, aFlag) {
    const mask = u32(aFlag);
    return ((this.GetFlags(aBufferVersion) & mask) >>> 0) === mask;
  }

  /** inline void SetFlag(uint32_t aBufferVersion, NodeFlag aFlag) */
  SetFlag(aBufferVersion, aFlag) {
    const mask = u32(aFlag);
    this.SetFlags(aBufferVersion, (this.GetFlags(aBufferVersion) | mask) >>> 0);
  }

  /** inline void ClearFlag(uint32_t aBufferVersion, NodeFlag aFlag) */
  ClearFlag(aBufferVersion, aFlag) {
    const mask = u32(aFlag);
    this.SetFlags(aBufferVersion, (this.GetFlags(aBufferVersion) & ~mask) >>> 0);
  }
}
L.struct(CompiledNodeInstanceSetupInfo, 'world::CompiledNodeInstanceSetupInfo', {
  align: 0x10,
  fields: {
    transform: ['Transform', 0x0],
    scale: ['Vector3', 0x20],
    secondaryRefPointPosition: ['Vector3', 0x2C],
    streamingRefPoint: ['Vector3', 0x38],
    preboostStreamingRefPoint: ['Vector3', 0x44],
    node: ['Node*', 0x50],
    globalNodeID: ['uint64_t', 0x58],
    proxyNodeID: ['uint64_t', 0x60],
    unk68: ['ResourcePath', 0x68],
    '(union)': {anonymous: true, offset: 0x70, union: {
      // offsets inside the two structs are relative to the union (70)
      '(struct)': {anonymous: true, struct: {
        nodeIndex: 'uint64_t:19',                          // 70
        flags: 'uint64_t:21',                              // 70
        streamingPriority: 'uint64_t:8',                   // 70
        todvisMask: 'uint64_t:16',                         // 70
        secondaryRefPointDistance: ['float', 0x08],        // 78
        streamingDistance: ['float', 0x0C],                // 7C
        innerNodeIndex: ['uint32_t', 0x10],                // 80
        dataGroup: ['StreamingDataGroup', 0x14],           // 84
        unk85: ['uint8_t[0x90 - 0x85]', 0x15]              // 85
      }},
      v62: {struct: {
        secondaryRefPointDistance: ['float', 0x00],        // 70
        streamingDistance: ['float', 0x04],                // 74
        nodeIndex: 'uint64_t:20',                          // 78
        flags: 'uint64_t:20',                              // 78
        streamingPriority: 'uint64_t:8',                   // 78
        todvisMask: 'uint64_t:16',                         // 78
        dataGroup: ['StreamingDataGroup', 0x10],           // 80
        unk81: ['uint8_t[0x90 - 0x81]', 0x11]              // 81
      }}
    }}
  }
});
L.RED4EXT_ASSERT_SIZE(CompiledNodeInstanceSetupInfo, 0x90);
L.RED4EXT_ASSERT_OFFSET(CompiledNodeInstanceSetupInfo, 'node', 0x50);
L.RED4EXT_ASSERT_OFFSET(CompiledNodeInstanceSetupInfo, 'globalNodeID', 0x58);
L.RED4EXT_ASSERT_OFFSET(CompiledNodeInstanceSetupInfo, 'proxyNodeID', 0x60);
L.RED4EXT_ASSERT_OFFSET(CompiledNodeInstanceSetupInfo, 'secondaryRefPointDistance', 0x78);
L.RED4EXT_ASSERT_OFFSET(CompiledNodeInstanceSetupInfo, 'streamingDistance', 0x7C);
L.RED4EXT_ASSERT_OFFSET(CompiledNodeInstanceSetupInfo, 'innerNodeIndex', 0x80);

class CompiledNodeInstanceSetupInfoBuffer {
  static NAME = "worldCompiledNodeInstanceSetupInfoBuffer";
  static ALIAS = CompiledNodeInstanceSetupInfoBuffer.NAME;
  constructor() { L.zeroInit(this, CompiledNodeInstanceSetupInfoBuffer); }
}
L.struct(CompiledNodeInstanceSetupInfoBuffer, 'world::CompiledNodeInstanceSetupInfoBuffer', {
  fields: {
    nodeSetups: ['TDataBuffer<CompiledNodeInstanceSetupInfo>', 0x0],
    version: ['uint32_t', 0x28],
    unk2C: ['uint8_t[0x30 - 0x2C]', 0x2C]
  }
});
L.RED4EXT_ASSERT_SIZE(CompiledNodeInstanceSetupInfoBuffer, 0x30);

// using worldCompiledNodeInstanceSetupInfo = world::CompiledNodeInstanceSetupInfo;
L.alias('worldCompiledNodeInstanceSetupInfo', 'world::CompiledNodeInstanceSetupInfo', '');
// using worldCompiledNodeInstanceSetupInfoBuffer = world::CompiledNodeInstanceSetupInfoBuffer;
L.alias('worldCompiledNodeInstanceSetupInfoBuffer', 'world::CompiledNodeInstanceSetupInfoBuffer', '');
// using worldNodeFlag = world::NodeFlag;
L.alias('worldNodeFlag', 'world::NodeFlag', '');

module.exports = {world: {NodeFlag, CompiledNodeInstanceSetupInfo, CompiledNodeInstanceSetupInfoBuffer},
  worldCompiledNodeInstanceSetupInfo: CompiledNodeInstanceSetupInfo, worldCompiledNodeInstanceSetupInfoBuffer: CompiledNodeInstanceSetupInfoBuffer, worldNodeFlag: NodeFlag};
