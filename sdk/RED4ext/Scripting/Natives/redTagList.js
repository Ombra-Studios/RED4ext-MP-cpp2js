'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/Natives/redTagList.hpp + redTagList-inl.hpp
// (src/Scripting/Natives/redTagList.cpp). MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// Contains / Add / Remove have three overloads each (CName, const DynArray<CName>&, const TagList&), told apart by
// the argument. A string converts to a CName as the implicit CName(const char*) does.
//   operator bool -> toBool()
const L = require('../../../runtime/layout.js');
const {CName} = require('../../CName.js');
require('../../Common.js');
const {DynArray} = require('../../Containers/DynArray.js');

class TagList {
  static NAME = 'redTagList';
  static ALIAS = TagList.NAME;

  constructor() {
    this.tags = new (DynArray.of('CName'))(); // 00
  }

  /** operator bool() const noexcept; */
  toBool() { return !this.IsEmpty(); }

  /** [[nodiscard]] bool IsEmpty() const; */
  IsEmpty() { return this.tags.IsEmpty(); }

  /**
   * [[nodiscard]] bool Contains(CName aTag) const;
   * [[nodiscard]] bool Contains(const DynArray<CName>& aTags) const;
   * [[nodiscard]] bool Contains(const TagList& aTags) const;
   */
  Contains(aTag) {
    if (aTag instanceof TagList) return this.Contains(aTag.tags);
    if (aTag instanceof DynArray) {
      for (const tag of aTag) {
        if (!this.Contains(tag)) return false;
      }

      return true;
    }
    return this.tags.Contains(new CName(aTag));
  }

  /**
   * void Add(CName aTag);
   * void Add(const DynArray<CName>& aTags);
   * void Add(const TagList& aTags);
   */
  Add(aTag) {
    if (aTag instanceof TagList) { this.Add(aTag.tags); return; }
    if (aTag instanceof DynArray) {
      for (const tag of aTag) this.Add(tag);
      return;
    }
    aTag = new CName(aTag);
    if (!this.Contains(aTag)) this.tags.EmplaceBack(aTag);
  }

  /**
   * void Remove(CName aTag);
   * void Remove(const DynArray<CName>& aTags);
   * void Remove(const TagList& aTags);
   */
  Remove(aTag) {
    if (aTag instanceof TagList) { this.Remove(aTag.tags); return; }
    if (aTag instanceof DynArray) {
      for (const tag of aTag) this.Remove(tag);
      return;
    }
    this.tags.Remove(new CName(aTag));
  }

  /** void Clear(); */
  Clear() { this.tags.Clear(); }
}
L.struct(TagList, 'red::TagList', {fields: {tags: ['DynArray<CName>', 0x00]}});
L.RED4EXT_ASSERT_SIZE(TagList, 0x10);

// using TagList = red::TagList;
L.alias('TagList', 'red::TagList', '');

module.exports = {red: {TagList}, TagList};
