'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/entAnimationControllerComponent.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../../../runtime/layout.js');
require('../../Common.js');
require('../../Handle.js');
require('../../NativeTypes.js');
const Generated = require('./Generated/index.js');
for (const header of ['anim/AnimDatabaseCollection', 'anim/IKTargetParams_Update', 'anim/IKTargetRef', 'anim/LookAtParams_UpdatePositions', 'anim/LookAtRef', 'ent/IComponent', 'ent/IOrientationProvider', 'ent/IPositionProvider']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>

class IKTargetController {
  constructor() { L.zeroInit(this, IKTargetController); }
}
L.struct(IKTargetController, 'ent::IKTargetController', {
  fields: {
    animationControllerComponent: ['AnimationControllerComponent*', 0x0],
    unk08: ['uint8_t[0x10 - 0x8]', 0x8],
    targetData: ['DynArray<IKTargetData>', 0x10],
    ikParams: ['Handle<anim::IKTargetParams_Update>', 0x20]
  }
});
L.RED4EXT_ASSERT_SIZE(IKTargetController, 0x30);
L.RED4EXT_ASSERT_OFFSET(IKTargetController, 'animationControllerComponent', 0x0);
L.RED4EXT_ASSERT_OFFSET(IKTargetController, 'targetData', 0x10);
L.RED4EXT_ASSERT_OFFSET(IKTargetController, 'ikParams', 0x20);

class IKTargetController_IKTargetData {
  constructor() { L.zeroInit(this, IKTargetController_IKTargetData); }
}
L.struct(IKTargetController_IKTargetData, 'ent::IKTargetController::IKTargetData', {
  fields: {
    targetReference: ['anim::IKTargetRef', 0x0],
    positionProvider: ['Handle<IPositionProvider>', 0x10],
    orientationProvider: ['Handle<IOrientationProvider>', 0x20]
  }
});
L.RED4EXT_ASSERT_SIZE(IKTargetController_IKTargetData, 0x30);
L.RED4EXT_ASSERT_OFFSET(IKTargetController_IKTargetData, 'targetReference', 0x0);
L.RED4EXT_ASSERT_OFFSET(IKTargetController_IKTargetData, 'positionProvider', 0x10);
L.RED4EXT_ASSERT_OFFSET(IKTargetController_IKTargetData, 'orientationProvider', 0x20);
IKTargetController.IKTargetData = IKTargetController_IKTargetData;

class LookAtController {
  constructor() { L.zeroInit(this, LookAtController); }
}
L.struct(LookAtController, 'ent::LookAtController', {
  fields: {
    animationControllerComponent: ['AnimationControllerComponent*', 0x0],
    unk08: ['uint8_t[0x18 - 0x08]', 0x8],
    usingTPPCamera: ['bool', 0x18],
    lookAtData: ['DynArray<LookAtData>', 0x20],
    additionalLookAtData: ['DynArray<AdditionalLookAtData>', 0x30],
    lookAtParams: ['Handle<anim::LookAtParams_UpdatePositions>', 0x40],
    unk50: ['uint8_t[0x88 - 0x50]', 0x50]
  }
});
L.RED4EXT_ASSERT_SIZE(LookAtController, 0x88);
L.RED4EXT_ASSERT_OFFSET(LookAtController, 'animationControllerComponent', 0x0);
L.RED4EXT_ASSERT_OFFSET(LookAtController, 'lookAtData', 0x20);
L.RED4EXT_ASSERT_OFFSET(LookAtController, 'additionalLookAtData', 0x30);
L.RED4EXT_ASSERT_OFFSET(LookAtController, 'lookAtParams', 0x40);

class LookAtController_LookAtData {
  constructor() { L.zeroInit(this, LookAtController_LookAtData); }
}
L.struct(LookAtController_LookAtData, 'ent::LookAtController::LookAtData', {
  fields: {
    lookAtRef: ['anim::LookAtRef', 0x0],
    positionProvider: ['Handle<IPositionProvider>', 0x10],
    unk20: ['uint32_t', 0x20]
  }
});
L.RED4EXT_ASSERT_SIZE(LookAtController_LookAtData, 0x28);
L.RED4EXT_ASSERT_OFFSET(LookAtController_LookAtData, 'lookAtRef', 0x0);
L.RED4EXT_ASSERT_OFFSET(LookAtController_LookAtData, 'positionProvider', 0x10);
LookAtController.LookAtData = LookAtController_LookAtData;

class LookAtController_AdditionalLookAtData {
  constructor() { L.zeroInit(this, LookAtController_AdditionalLookAtData); }
}
L.struct(LookAtController_AdditionalLookAtData, 'ent::LookAtController::AdditionalLookAtData', {
  fields: {
    partName: ['CName', 0x0],
    lookAtRefs: ['DynArray<anim::LookAtRef>', 0x8]
  }
});
L.RED4EXT_ASSERT_SIZE(LookAtController_AdditionalLookAtData, 0x18);
L.RED4EXT_ASSERT_OFFSET(LookAtController_AdditionalLookAtData, 'partName', 0x0);
L.RED4EXT_ASSERT_OFFSET(LookAtController_AdditionalLookAtData, 'lookAtRefs', 0x8);
LookAtController.AdditionalLookAtData = LookAtController_AdditionalLookAtData;

class AnimationControllerComponent extends L.baseClass('ent::IComponent', 'ent') {
  static NAME = "entAnimationControllerComponent";
  static ALIAS = "AnimationControllerComponent";
  constructor() { super(); L.zeroInit(this, AnimationControllerComponent); }
}
L.struct(AnimationControllerComponent, 'ent::AnimationControllerComponent', {
  base: 'ent::IComponent',
  fields: {
    unk90: ['uint8_t[0xF8 - 0x90]', 0x90],
    actionAnimDatabaseRef: ['Ref<anim::ActionAnimDatabase>', 0xF8],
    animDatabaseCollection: ['anim::AnimDatabaseCollection', 0x110],
    lookAtController: ['LookAtController', 0x120],
    ikTargetController: ['IKTargetController', 0x1A8],
    unk1D8: ['bool', 0x1D8],
    controlBinding: ['Handle<ent::AnimationControlBinding>', 0x1E0]
  }
});
L.RED4EXT_ASSERT_SIZE(AnimationControllerComponent, 0x1F0);
L.RED4EXT_ASSERT_OFFSET(AnimationControllerComponent, 'actionAnimDatabaseRef', 0xF8);
L.RED4EXT_ASSERT_OFFSET(AnimationControllerComponent, 'animDatabaseCollection', 0x110);
L.RED4EXT_ASSERT_OFFSET(AnimationControllerComponent, 'lookAtController', 0x120);
L.RED4EXT_ASSERT_OFFSET(AnimationControllerComponent, 'ikTargetController', 0x1A8);
L.RED4EXT_ASSERT_OFFSET(AnimationControllerComponent, 'controlBinding', 0x1E0);

module.exports = {ent: {IKTargetController, LookAtController, AnimationControllerComponent}};
