'use strict';
// Overload sets that span several headers.
//
// C++ lets two headers add overloads of one function name (std::to_wstring for v1::FileVer in FileVer.hpp and
// for v1::SemVer in SemVer.hpp). In JS a name is one function, so such a function is created here once and each
// module adds the overload for its own parameter type:
//   const to_wstring = overloadSet('std::to_wstring');
//   to_wstring.add(FileVer, aVersion => ...);
// Calling it picks the overload by the class of the first argument (the most derived one that was added); a
// value of any other type is a TypeError, where the C++ call would not compile.
const sets = new Map();

function overloadSet(name) {
  if (sets.has(name)) return sets.get(name);
  const overloads = new Map(); // class -> implementation
  const fn = {[name](first, ...rest) {
    if (first !== null && first !== undefined) {
      for (let proto = Object.getPrototypeOf(first); proto; proto = Object.getPrototypeOf(proto)) {
        const impl = overloads.get(proto.constructor);
        if (impl) return impl(first, ...rest);
      }
    }
    const known = [...overloads.keys()].map(c => c.name).join(', ');
    throw new TypeError('No overload of ' + name + ' takes ' + (first === null || first === undefined ? String(first) : first.constructor ? first.constructor.name : typeof first) +
      ' (overloads are loaded for: ' + (known || 'none') + ')');
  }}[name];
  /** Adds (or keeps) the overload whose first parameter is an instance of `cls`. */
  fn.add = (cls, impl) => {
    if (typeof cls !== 'function' || typeof impl !== 'function') throw new TypeError('overload.add(class, function)');
    if (overloads.has(cls) && overloads.get(cls) !== impl) throw new Error(name + ' already has an overload for ' + cls.name);
    overloads.set(cls, impl);
    return fn;
  };
  /** The classes that have an overload. */
  fn.overloads = () => [...overloads.keys()];
  sets.set(name, fn);
  return fn;
}

module.exports = {overloadSet};
