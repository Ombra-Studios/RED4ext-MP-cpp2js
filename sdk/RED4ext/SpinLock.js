'use strict';
// Translated from RED4ext.SDK include/RED4ext/SpinLock.hpp + SpinLock-inl.hpp (src/SpinLock.cpp).
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// A JS runtime runs one thread, so the Interlocked* operations are plain reads and writes. Lock() on a lock that
// is already held can never succeed (no other thread will release it): upstream would spin forever, here it throws.
const L = require('../runtime/layout.js');

class SpinLock {
  constructor() {
    this.state = 0; // volatile char
  }
  // SpinLock(const SpinLock&) = delete; SpinLock(SpinLock&&) = delete; operator= deleted: a lock is never copied.

  /** return InterlockedExchange8(&state, 1) == 0; */
  TryLock() {
    const previous = this.state;
    this.state = 1;
    return previous === 0;
  }

  Lock() {
    let loopCount = 0;
    while (true) {
      if (this.TryLock()) break;
      // if (loopCount >= 16) SwitchToThread();  -- there is no other thread to switch to
      if (loopCount >= 16) throw new Error('SpinLock::Lock: the lock is already held and a JS runtime has a single thread (upstream would spin forever)');
      ++loopCount;
    }
  }

  /** InterlockedExchange8(&state, 0); */
  Unlock() { this.state = 0; }

  try_lock() { return this.TryLock(); }
  lock() { this.Lock(); }
  unlock() { this.Unlock(); }
}
L.struct(SpinLock, 'SpinLock', {fields: {state: 'char'}});
L.RED4EXT_ASSERT_SIZE(SpinLock, 1);

module.exports = {SpinLock};
