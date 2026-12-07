'use strict';
// Translated from RED4ext.SDK include/RED4ext/TLS.hpp + TLS-inl.hpp (src/TLS.cpp).
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
const L = require('../runtime/layout.js');

// The thread-local block of the JS thread. A JS runtime has no game thread, so by default there is none; a host
// that runs jobs itself (it calls the handlers the job dispatcher would call) provides one with $js.setThreadBlock.
let threadBlock = null;

class TLS {
  constructor() { L.zeroInit(this, TLS); }

  /**
   * return *reinterpret_cast<TLS**>(__readgsqword(0x58));
   * Reads the thread-local storage pointer of the current Windows thread (TEB + 0x58). A JS runtime has no
   * thread environment block, so there is nothing to read unless the host provided a block.
   */
  static Get() {
    if (threadBlock !== null) return threadBlock;
    throw new Error('TLS::Get: __readgsqword(0x58) reads the Windows thread environment block of a game thread; a JS runtime has none ' +
      '(a host that runs jobs itself can provide a block: $js.setThreadBlock(new TLS()))');
  }
}
L.struct(TLS, 'TLS', {fields: {
  unk00: ['uint8_t[0x19A]', 0x00],
  jobParam: ['uint8_t', 0x19A],
}});
L.RED4EXT_ASSERT_SIZE(TLS, 0x19B);
L.RED4EXT_ASSERT_OFFSET(TLS, 'jobParam', 0x19A);

module.exports = {TLS, $js: {
  /** Gives TLS::Get() the block to return (a TLS), or takes it away (null). */
  setThreadBlock(aBlock) {
    if (aBlock !== null && !(aBlock instanceof TLS)) throw new TypeError('setThreadBlock expects a TLS or null');
    threadBlock = aBlock;
  },
  threadBlock: () => threadBlock,
}};
