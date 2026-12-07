'use strict';
// Translated from RED4ext.SDK include/RED4ext/Mutex.hpp + Mutex-inl.hpp (src/Mutex.cpp).
// MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// The C++ struct wraps a Win32 CRITICAL_SECTION, which the owning thread may enter recursively. A JS runtime has
// one thread, which is always the owner: Lock() counts entries and never blocks.
const L = require('../runtime/layout.js');

class Mutex {
  /** InitializeCriticalSection(&m_cs); */
  constructor() {
    // private: CRITICAL_SECTION m_cs;  (only the recursion count has a meaning here)
    this.m_cs = {RecursionCount: 0};
  }
  // copy / move constructors and assignments are deleted upstream.

  /** EnterCriticalSection(&m_cs); */
  Lock() { this.m_cs.RecursionCount++; }

  /** LeaveCriticalSection(&m_cs); */
  Unlock() {
    if (this.m_cs.RecursionCount <= 0) throw new Error('Mutex::Unlock: the mutex is not locked (LeaveCriticalSection without EnterCriticalSection is undefined behaviour)');
    this.m_cs.RecursionCount--;
  }

  lock() { this.Lock(); }
  unlock() { this.Unlock(); }
}
L.struct(Mutex, 'Mutex', {fields: {m_cs: 'CRITICAL_SECTION'}});
L.RED4EXT_ASSERT_SIZE(Mutex, 40);

module.exports = {Mutex};
