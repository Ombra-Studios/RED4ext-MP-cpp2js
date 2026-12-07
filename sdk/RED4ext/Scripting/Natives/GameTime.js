'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/GameTime.hpp + GameTime-inl.hpp
// (src/Scripting/Natives/GameTime.cpp). MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// The three constructors are told apart by the number of arguments. `seconds` is private upstream; the arithmetic
// is uint32_t (it wraps).
const L = require('../../../runtime/layout.js');
const {u32, mul32} = require('../../../runtime/ints.js');
require('../../Common.js');

class GameTime {
  static OneSecond = 1;                         // static constexpr uint32_t OneSecond = 1;
  static OneMinute = 60 * GameTime.OneSecond;   // static constexpr uint32_t OneMinute = 60 * OneSecond;
  static OneHour = 60 * GameTime.OneMinute;     // static constexpr uint32_t OneHour = 60 * OneMinute;
  static OneDay = 24 * GameTime.OneHour;        // static constexpr uint32_t OneDay = 24 * OneHour;

  /**
   * GameTime(uint32_t aSeconds = 0);
   * GameTime(uint32_t aHour, uint32_t aMinute, uint32_t aSecond);                  : GameTime(0, aHour, aMinute, aSecond)
   * GameTime(uint32_t aDay, uint32_t aHour, uint32_t aMinute, uint32_t aSecond);
   */
  constructor(a1 = 0, a2, a3, a4) {
    this.seconds = 0; // 00  uint32_t
    if (a1 instanceof GameTime) this.seconds = a1.seconds; // implicit copy constructor
    else if (a2 === undefined) this.seconds = u32(a1);
    else if (a4 === undefined) this.SetTime(0, a1, a2, a3);
    else this.SetTime(a1, a2, a3, a4);
  }
  clone() { return new GameTime(this); }

  /** const std::string ToString() const; */
  ToString() {
    // result << GetDay() << " " << std::setfill('0') << std::setw(2) << GetHour() << ":" << std::setw(2) << GetMinute() << ":" << std::setw(2) << GetSecond();
    const two = n => String(n).padStart(2, '0');
    return this.GetDay() + ' ' + two(this.GetHour()) + ':' + two(this.GetMinute()) + ':' + two(this.GetSecond());
  }

  /** const uint32_t ToSeconds() const; */
  ToSeconds() { return this.seconds; }

  /** const uint32_t GetDay() const; */
  GetDay() { return Math.floor(this.seconds / GameTime.OneDay); }

  /** const uint32_t GetHour() const; */
  GetHour() { return Math.floor((this.seconds % GameTime.OneDay) / GameTime.OneHour); }

  /** const uint32_t GetMinute() const; */
  GetMinute() { return Math.floor((this.seconds % GameTime.OneHour) / GameTime.OneMinute); }

  /** const uint32_t GetSecond() const; */
  GetSecond() { return this.seconds % GameTime.OneMinute; }

  /** void SetDay(uint32_t aDay); */
  SetDay(aDay) { this.SetTime(aDay, this.GetHour(), this.GetMinute(), this.GetSecond()); }

  /** void SetHour(uint32_t aHour); */
  SetHour(aHour) { this.SetTime(this.GetDay(), aHour, this.GetMinute(), this.GetSecond()); }

  /** void SetMinute(uint32_t aMinute); */
  SetMinute(aMinute) { this.SetTime(this.GetDay(), this.GetHour(), aMinute, this.GetSecond()); }

  /** void SetSecond(uint32_t aSecond); */
  SetSecond(aSecond) { this.SetTime(this.GetDay(), this.GetHour(), this.GetMinute(), aSecond); }

  /** void SetTime(uint32_t aDay, uint32_t aHour, uint32_t aMinute, uint32_t aSecond); */
  SetTime(aDay, aHour, aMinute, aSecond) {
    this.seconds = 0;
    this.AddDays(aDay);
    this.AddHours(aHour);
    this.AddMinutes(aMinute);
    this.AddSeconds(aSecond);
  }

  /** void AddDays(uint32_t aDays); */
  AddDays(aDays) { this.seconds = (this.seconds + mul32(u32(aDays), GameTime.OneDay)) >>> 0; }

  /** void AddHours(uint32_t aHours); */
  AddHours(aHours) { this.seconds = (this.seconds + mul32(u32(aHours), GameTime.OneHour)) >>> 0; }

  /** void AddMinutes(uint32_t aMinutes); */
  AddMinutes(aMinutes) { this.seconds = (this.seconds + mul32(u32(aMinutes), GameTime.OneMinute)) >>> 0; }

  /** void AddSeconds(uint32_t aSeconds); */
  AddSeconds(aSeconds) { this.seconds = (this.seconds + u32(aSeconds)) >>> 0; }
}
L.struct(GameTime, 'GameTime', {fields: {seconds: 'uint32_t'}});
L.RED4EXT_ASSERT_SIZE(GameTime, 0x4);

module.exports = {GameTime};
