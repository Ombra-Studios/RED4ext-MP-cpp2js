'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/physicsFilterData.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// GetNativeType() comes from RED4EXT_IMPL_NATIVE_TYPE(): it asks the RTTI system of the engine for the class named
// by NAME, so without an engine it throws a RelocationError.
const L = require('../../../runtime/layout.js');
require('../../CName.js');
require('../../Common.js');
require('../../Handle.js');
const {RED4EXT_IMPL_NATIVE_TYPE} = require('../../ISerializable.js');
require('../../RTTISystem.js');
const Generated = require('./Generated/index.js');
for (const header of ['physics/CustomFilterData', 'physics/QueryFilter', 'physics/SimulationFilter']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

class FilterData extends L.baseClass('ISerializable', 'physics') {
  static NAME = "physicsFilterData";
  static ALIAS = FilterData.NAME;
  constructor() { super(); L.zeroInit(this, FilterData); }
}
RED4EXT_IMPL_NATIVE_TYPE(FilterData); // RED4EXT_IMPL_NATIVE_TYPE();  CClass* GetNativeType() override { return CRTTISystem::Get()->GetClass(NAME); }
L.struct(FilterData, 'physics::FilterData', {
  base: 'ISerializable',
  fields: {
    queryFilter: ['QueryFilter', 0x30],
    simulationFilter: ['SimulationFilter', 0x40],
    preset: ['CName', 0x50],
    customFilterData: ['Handle<CustomFilterData>', 0x58]
  }
});
L.RED4EXT_ASSERT_SIZE(FilterData, 0x68);

L.alias('physicsFilterData', 'physics::FilterData', '');

module.exports = {physics: {FilterData}};

// `using` names of the header
module.exports.physicsFilterData = FilterData; // using physicsFilterData = physics::FilterData;
