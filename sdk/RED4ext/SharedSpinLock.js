'use strict';
// Translated from RED4ext.SDK include/RED4ext/SharedSpinLock.hpp + SharedSpinLock-inl.hpp (src/SharedSpinLock.cpp).
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// state: 0 = free, -1 = locked exclusively, n > 0 = n shared owners. A JS runtime runs one thread, so the
// interlocked operations are plain reads and writes; a Lock that cannot succeed throws instead of spinning forever.
const L = require('../runtime/layout.js');
const {i8} = require('../runtime/ints.js');

class SharedSpinLock {
  constructor() {
    this.state = 0; // volatile char
  }
  // copy / move constructors and assignments are deleted upstream.

  /** return _InterlockedCompareExchange8(&state, -1, 0) == 0; */
  TryLock() {
    const previous = this.state;
    if (previous === 0) this.state = -1;
    return previous === 0;
  }

  Lock() {
    let loopCount = 0;
    while (true) {
      if (this.TryLock()) break;
      ++loopCount;
      if (loopCount === 0x4000) loopCount = 0;
      // else if (!(loopCount & 511)) SwitchToThread();  -- there is no other thread to switch to
      else if (!(loopCount & 511)) throw new Error('SharedSpinLock::Lock: the lock is already held and a JS runtime has a single thread (upstream would spin forever)');
    }
  }

  /** InterlockedExchange8(&state, 0); */
  Unlock() { this.state = 0; }

  TryLockShared() {
    const currentState = this.state;
    if (currentState !== -1) {
      // return _InterlockedCompareExchange8(&state, currentState + 1, currentState) == currentState;
      this.state = i8(currentState + 1);
      return true;
    }
    return false;
  }

  LockShared() {
    let loopCount = 0;
    while (true) {
      if (this.TryLockShared()) break;
      ++loopCount;
      if (loopCount === 0x4000) loopCount = 0;
      else if (!(loopCount & 511)) throw new Error('SharedSpinLock::LockShared: the lock is held exclusively and a JS runtime has a single thread (upstream would spin forever)');
    }
  }

  /** _InterlockedExchangeAdd8(&state, -1); */
  UnlockShared() { this.state = i8(this.state - 1); }

  try_lock() { return this.TryLock(); }
  lock() { this.Lock(); }
  unlock() { this.Unlock(); }
  try_lock_shared() { return this.TryLockShared(); }
  lock_shared() { this.LockShared(); }
  unlock_shared() { this.UnlockShared(); }
}
L.struct(SharedSpinLock, 'SharedSpinLock', {fields: {state: 'char'}});
L.RED4EXT_ASSERT_SIZE(SharedSpinLock, 1);

module.exports = {SharedSpinLock};
