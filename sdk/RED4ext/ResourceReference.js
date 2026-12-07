'use strict';
// Translated from RED4ext.SDK include/RED4ext/ResourceReference.hpp (MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt).
//
// ResourceReference<T = CResource> and ResourceAsyncReference<T = CResource>: T only types the handle, so each is
// one JS class. Loading goes through ResourceLoader (the engine).
//   copy constructor -> new X(aOther) or clone()      move constructor -> X.movedFrom(aOther)
//   operator=        -> assign(aRhs) / moveAssign(aRhs)      operator== / != -> eq / ne      ~X() -> destroy()
//   template<typename T = CResource> using Ref = ResourceReference<T>;  using RaRef = ResourceAsyncReference<T>;
const L = require('../runtime/layout.js');
require('./Common.js');
require('./Handle.js');
const {SharedPtr} = require('./Memory/SharedPtr.js');
const {ResourcePath} = require('./ResourcePath.js');

/** template<typename T = CResource> struct ResourceReference */
class ResourceReference {
  /**
   * ResourceReference() = default;
   * ResourceReference(ResourcePath aPath) noexcept : path(aPath) { LoadAsync(); }
   * ResourceReference(const ResourceReference& aOther) noexcept : path(aOther.path), token(aOther.token)
   */
  constructor(aPath) {
    if (aPath instanceof ResourceReference) {
      const aOther = aPath;
      this.path = new ResourcePath(aOther.path); // 00
      this.token = new SharedPtr(aOther.token);  // 08
      return;
    }
    this.path = new ResourcePath(aPath === undefined ? 0n : aPath); // 00
    this.token = new SharedPtr();                                   // 08
    if (aPath !== undefined) this.LoadAsync();
  }
  clone() { return new ResourceReference(this); }

  /** ResourceReference(ResourceReference&& aOther) noexcept : path(aOther.path), token(std::move(aOther.token)) { aOther.path = ""; } */
  static movedFrom(aOther) {
    const self = new ResourceReference();
    self.path = new ResourcePath(aOther.path);
    self.token = SharedPtr.movedFrom(aOther.token);
    aOther.path.assign('');
    return self;
  }

  /** ~ResourceReference() noexcept = default; */
  destroy() { this.token.destroy(); }

  /** ResourceReference& operator=(const ResourceReference& aRhs) noexcept */
  assign(aRhs) {
    this.path.assign(aRhs.path);
    this.token.assign(aRhs.token);
    return this;
  }

  /** ResourceReference& operator=(ResourceReference&& aRhs) noexcept */
  moveAssign(aRhs) {
    this.path.assign(aRhs.path); // path = std::move(aRhs.path);
    this.token.moveAssign(aRhs.token);
    return this;
  }

  /** bool Load() */
  Load() {
    if (!this.token.toBool()) this.token.moveAssign(ResourceLoader.Get().LoadAsync(this.path));

    this.token.ptr().Fetch();

    return this.token.ptr().IsLoaded();
  }

  /** bool LoadAsync() */
  LoadAsync() {
    if (!this.token.toBool()) this.token.moveAssign(ResourceLoader.Get().LoadAsync(this.path));

    return !this.token.ptr().IsFailed();
  }

  /** [[nodiscard]] Handle<T>& Fetch() */
  Fetch() {
    if (!this.token.toBool()) this.token.moveAssign(ResourceLoader.Get().LoadAsync(this.path));

    return this.token.ptr().Fetch();
  }

  /** [[nodiscard]] Handle<T>& Get() const noexcept */
  Get() { return this.token.ptr().Get(); }

  /** void Reset() */
  Reset() {
    this.path.assign('');
    this.token.Reset();
  }

  /** [[nodiscard]] inline bool IsLoaded() const noexcept */
  IsLoaded() { return this.token.toBool() && this.token.ptr().IsLoaded(); }

  /** [[nodiscard]] inline bool IsFailed() const noexcept */
  IsFailed() { return this.token.toBool() && this.token.ptr().IsFailed(); }
}
L.struct(ResourceReference, 'ResourceReference', {template: ['T'], templateDefaults: {T: 'CResource'}, fields: {
  path: ['ResourcePath', 0x00],
  token: ['SharedPtr<ResourceToken<T>>', 0x08],
}});
L.RED4EXT_ASSERT_SIZE('ResourceReference<>', 0x18);
L.RED4EXT_ASSERT_OFFSET('ResourceReference<>', 'path', 0x0);
L.RED4EXT_ASSERT_OFFSET('ResourceReference<>', 'token', 0x8);

/** template<typename T = CResource> struct ResourceAsyncReference */
class ResourceAsyncReference {
  /**
   * ResourceAsyncReference() = default;
   * ResourceAsyncReference(ResourcePath aPath) noexcept : path(aPath)
   * ResourceAsyncReference(const ResourceAsyncReference& aOther) noexcept : path(aOther.path)
   */
  constructor(aPath = 0n) {
    this.path = new ResourcePath(aPath instanceof ResourceAsyncReference ? aPath.path : aPath); // 00
  }
  clone() { return new ResourceAsyncReference(this); }

  /** ResourceAsyncReference(ResourceAsyncReference&& aOther) noexcept : path(aOther.path) { aOther.path = ResourcePath(); } */
  static movedFrom(aOther) {
    const self = new ResourceAsyncReference(aOther.path);
    aOther.path = new ResourcePath();
    return self;
  }

  /** ResourceAsyncReference& operator=(const ResourceAsyncReference& aRhs) noexcept */
  assign(aRhs) {
    this.path.assign(aRhs.path);
    return this;
  }

  /** ResourceAsyncReference& operator=(ResourceAsyncReference&& aRhs) noexcept */
  moveAssign(aRhs) {
    this.path.assign(aRhs.path); // path = std::move(aRhs.path);
    return this;
  }

  /** bool operator==(const ResourceAsyncReference& aRhs) const noexcept */
  eq(aRhs) { return this.path.eq(aRhs.path); }

  /** bool operator!=(const ResourceAsyncReference& aRhs) const noexcept */
  ne(aRhs) { return !this.eq(aRhs); }

  /** [[nodiscard]] ResourceReference<T> Resolve() const noexcept */
  Resolve() { return new ResourceReference(this.path); }
}
L.struct(ResourceAsyncReference, 'ResourceAsyncReference', {template: ['T'], templateDefaults: {T: 'CResource'}, fields: {
  path: ['ResourcePath', 0x00],
}});
L.RED4EXT_ASSERT_SIZE('ResourceAsyncReference<>', 0x8);
L.RED4EXT_ASSERT_OFFSET('ResourceAsyncReference<>', 'path', 0x0);

// template<typename T = CResource> using Ref = ResourceReference<T>;
L.alias('Ref', 'ResourceReference<T>', '', ['T'], {T: 'CResource'});
// template<typename T = CResource> using RaRef = ResourceAsyncReference<T>;
L.alias('RaRef', 'ResourceAsyncReference<T>', '', ['T'], {T: 'CResource'});

module.exports = {ResourceReference, ResourceAsyncReference, Ref: ResourceReference, RaRef: ResourceAsyncReference};

// included by the header for declarations only (loaded after the exports so that include cycles resolve)
const {ResourceLoader} = require('./ResourceLoader.js');
const Generated = require('./Scripting/Natives/Generated/index.js');
for (const header of ['CResource']) Generated.header(header); // #include <RED4ext/Scripting/Natives/Generated/...>
