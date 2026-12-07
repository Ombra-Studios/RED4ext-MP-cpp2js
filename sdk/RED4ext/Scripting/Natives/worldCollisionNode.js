'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/worldCollisionNode.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// world::CollisionDataView cuts the compiled data of a collision node into nine consecutive arrays. The spans
// point into the bytes of the data buffer (`aDataBuffer.buffer.data` must have bytes behind it: a memory block or
// a typed array), so their elements read and write the buffer. A buffer without data (nullptr) is treated as
// zero bytes: the spans can be built, as in C++, and reading an element fails.
const L = require('../../../runtime/layout.js');
const B = require('../../../runtime/bytes.js');
const {Span} = require('../../Containers/Span.js');
require('../../NativeTypes.js');
const Generated = require('./Generated/index.js');
for (const header of ['Vector4', 'WorldTransform', 'physics/GeometryKey', 'world/Node']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

class CollisionActor {
  constructor() { L.zeroInit(this, CollisionActor); }
}
L.struct(CollisionActor, 'world::CollisionActor', {
  fields: {
    transform: ['WorldTransform', 0x0],
    shapeStartIndex: ['uint16_t', 0x20],
    numShapes: ['uint16_t', 0x22],
    scaleIndex: ['int16_t', 0x24],
    unk26: ['uint8_t[0x30 - 0x26]', 0x26]
  }
});
L.RED4EXT_ASSERT_SIZE(CollisionActor, 0x30);

class CollisionShape {
  constructor() { L.zeroInit(this, CollisionShape); }
}
L.struct(CollisionShape, 'world::CollisionShape', {
  fields: {
    geometryKey: ['physics::GeometryKey', 0x0],
    materialStartIndex: ['uint16_t', 0x10],
    numMaterials: ['uint16_t', 0x12],
    positionIndex: ['int16_t', 0x14],
    rotationIndex: ['int16_t', 0x16],
    presetIndex: ['uint8_t', 0x18],
    unk19: ['uint8_t[0x20 - 0x19]', 0x19]
  }
});
L.RED4EXT_ASSERT_SIZE(CollisionShape, 0x20);

const NO_DATA = new Uint8Array(0); // the bytes behind a null data pointer

class CollisionDataView {
  /**
   * CollisionDataView(const DataBuffer& aDataBuffer, uint32_t aDataOffset, uint16_t aNumActors, uint16_t aNumShapeInfos,
   *                   uint16_t aNumShapePositions, uint16_t aNumShapeRotations, uint16_t aNumScales,
   *                   uint16_t aNumMaterials, uint16_t aNumPresets, uint16_t aNumShapeIndices,
   *                   uint16_t aNumMaterialIndices)
   */
  constructor(aDataBuffer, aDataOffset, aNumActors, aNumShapeInfos, aNumShapePositions, aNumShapeRotations, aNumScales, aNumMaterials, aNumPresets,
    aNumShapeIndices, aNumMaterialIndices) {
    const data = aDataBuffer.buffer.data === null ? NO_DATA : aDataBuffer.buffer.data;
    // actors(reinterpret_cast<CollisionActor*>(reinterpret_cast<uintptr_t>(aDataBuffer.buffer.data) + aDataOffset), aNumActors)
    this.actors = new Span(B.ptr(data, CollisionActor, aDataOffset), aNumActors);
    // shapes(reinterpret_cast<CollisionShape*>(actors.End().Base()), aNumShapeInfos)
    this.shapes = new Span(this.actors.End().Base().cast(CollisionShape), aNumShapeInfos);
    // shapePositions(reinterpret_cast<Vector3*>(shapes.End().Base()), aNumShapePositions)
    this.shapePositions = new Span(this.shapes.End().Base().cast('Vector3'), aNumShapePositions);
    // shapeRotations(reinterpret_cast<Quaternion*>(shapePositions.End().Base()), aNumShapeRotations)
    this.shapeRotations = new Span(this.shapePositions.End().Base().cast('Quaternion'), aNumShapeRotations);
    // scales(reinterpret_cast<Vector3*>(shapeRotations.End().Base()), aNumScales)
    this.scales = new Span(this.shapeRotations.End().Base().cast('Vector3'), aNumScales);
    // materials(reinterpret_cast<CName*>(scales.End().Base()), aNumMaterials)
    this.materials = new Span(this.scales.End().Base().cast('CName'), aNumMaterials);
    // presets(reinterpret_cast<CName*>(materials.End().Base()), aNumPresets)
    this.presets = new Span(this.materials.End().Base().cast('CName'), aNumPresets);
    // shapeIndices(reinterpret_cast<uint32_t*>(presets.End().Base()), aNumShapeIndices)
    this.shapeIndices = new Span(this.presets.End().Base().cast('uint32_t'), aNumShapeIndices);
    // materialIndices(reinterpret_cast<uint8_t*>(shapeIndices.End().Base()), aNumMaterialIndices)
    this.materialIndices = new Span(this.shapeIndices.End().Base().cast('uint8_t'), aNumMaterialIndices);
  }
}
L.struct(CollisionDataView, 'world::CollisionDataView', {
  fields: {
    actors: 'Span<CollisionActor>',
    shapes: 'Span<CollisionShape>',
    shapePositions: 'Span<Vector3>',
    shapeRotations: 'Span<Quaternion>',
    scales: 'Span<Vector3>',
    materials: 'Span<CName>',
    presets: 'Span<CName>',
    shapeIndices: 'Span<uint32_t>',
    materialIndices: 'Span<uint8_t>'
  }
});

class CollisionNode extends L.baseClass('Node', 'world') {
  static NAME = "worldCollisionNode";
  static ALIAS = CollisionNode.NAME;
  constructor() { super(); L.zeroInit(this, CollisionNode); }
  /** CollisionDataView GetCollisionDataView() const noexcept */
  GetCollisionDataView() {
    return new CollisionDataView(this.compiledData, 0, this.numActors, this.numShapeInfos, this.numShapePositions,
      this.numShapeRotations, this.numScales, this.numMaterials, this.numPresets, this.numShapeIndices,
      this.numMaterialIndices);
  }
}
L.struct(CollisionNode, 'world::CollisionNode', {
  base: 'Node',
  align: 0x10,
  fields: {
    actorsOffset: ['uint32_t', 0x38],
    shapeInfosOffset: ['uint32_t', 0x3C],
    shapePositionsOffset: ['uint32_t', 0x40],
    shapeRotationsOffset: ['uint32_t', 0x44],
    scalesOffset: ['uint32_t', 0x48],
    materialsOffset: ['uint32_t', 0x4C],
    presetsOffset: ['uint32_t', 0x50],
    shapeIndicesOffset: ['uint32_t', 0x54],
    materialIndicesOffset: ['uint32_t', 0x58],
    compiledData: ['DataBuffer', 0x60],
    sectorHash: ['uint64_t', 0x88],
    numActors: ['uint16_t', 0x90],
    numShapeInfos: ['uint16_t', 0x92],
    numShapePositions: ['uint16_t', 0x94],
    numShapeRotations: ['uint16_t', 0x96],
    numScales: ['uint16_t', 0x98],
    numMaterials: ['uint16_t', 0x9A],
    numPresets: ['uint16_t', 0x9C],
    numShapeIndices: ['uint16_t', 0x9E],
    numMaterialIndices: ['uint16_t', 0xA0],
    lod: ['uint8_t', 0xA2],
    resourceVersion: ['uint8_t', 0xA3],
    unkA4: ['uint8_t[0xB0 - 0xA4]', 0xA4],
    extents: ['Vector4', 0xB0]
  }
});
L.RED4EXT_ASSERT_SIZE(CollisionNode, 0xC0);

L.alias('worldCollisionNode', 'world::CollisionNode', '');

module.exports = {world: {CollisionActor, CollisionShape, CollisionDataView, CollisionNode}, worldCollisionNode: CollisionNode};
