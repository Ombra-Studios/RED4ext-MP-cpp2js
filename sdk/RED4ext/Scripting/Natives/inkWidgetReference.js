'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/inkWidgetReference.hpp.
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// Upstream both virtuals are declared with an empty body, `virtual CClass* GetNativeType() {};`: a function that
// returns a pointer and has no return statement (undefined behaviour in C++ if it is ever called). The empty
// bodies are kept, so here they return undefined.
const L = require('../../../runtime/layout.js');
require('../../Common.js');
require('../../Handle.js');

class WidgetReference {
  static NAME = "inkWidgetReference";
  static ALIAS = "inkWidgetRef";
  constructor() { L.zeroInit(this, WidgetReference); }
  /** virtual CClass* GetNativeType() {}; // 00 */
  GetNativeType() {}
  /** virtual CClass* GetType() {};       // 08 */
  GetType() {}
}
L.struct(WidgetReference, 'ink::WidgetReference', {
  vtable: {
    GetNativeType: 0x0,
    GetType: 0x8
  },
  fields: {
    widget: ['WeakHandle<Widget>', 0x8]
  }
});
L.RED4EXT_ASSERT_SIZE(WidgetReference, 0x18);

module.exports = {ink: {WidgetReference}};
