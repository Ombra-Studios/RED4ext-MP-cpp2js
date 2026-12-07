'use strict';
// Translated from RED4ext.SDK include/RED4ext/Scripting/ScriptReport.hpp + ScriptReport-inl.hpp
// (src/Scripting/ScriptReport.cpp). MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
//   AddValidationError(const char* aFormat, ...) -> AddValidationError(aFormat, ...aArgs)   (printf-style, see
//       sdk/runtime/printf.js);  Format(aFormat, std::va_list aArgs) takes the arguments as an array.
//   ScriptReport() / ScriptReport(DynArray<CString>& aErrors, uint32_t aMaxErrors = 0) are told apart by the argument.
const L = require('../../runtime/layout.js');
const {u32} = require('../../runtime/ints.js');
const {textZ} = require('../../runtime/cstr.js');
const {vsnprintf} = require('../../runtime/printf.js');
const {CString} = require('../CString.js');
const {DynArray} = require('../Containers/DynArray.js');

class ScriptReport {
  /**
   * ScriptReport() noexcept;                                                       : errors(&unk10), maxErrors(0), fillErrors(true)
   * ScriptReport(DynArray<CString>& aErrors, uint32_t aMaxErrors = 0) noexcept;    : errors(&aErrors), maxErrors(aMaxErrors), fillErrors(true)
   */
  constructor(aErrors, aMaxErrors = 0) {
    this.fillErrors = true;                              // 08 - Usually equals to CBaseEngine::scriptsSilentValidation
    this.unk10 = new (DynArray.of('CString'))();         // 10 - Seems to be unused by the game
    this.errors = aErrors === undefined ? this.unk10 : aErrors; // 20 - Usually points to CBaseEngine::scriptsValidationErrors
    this.maxErrors = u32(aMaxErrors);                    // 28
  }

  /** virtual ~ScriptReport() = default; */
  destroy() { this.unk10.destroy(); }

  /** virtual void AddValidationError(const char* aFormat, ...); */
  AddValidationError(aFormat, ...aArgs) {
    if (this.errors && this.fillErrors) {
      this.errors.PushBack(ScriptReport.Format(aFormat, aArgs));
    }
  }

  /** virtual void AddBindingError(const char* aFormat, ...); */
  AddBindingError(aFormat, ...aArgs) {
    if (this.errors && this.fillErrors) {
      this.errors.PushBack(ScriptReport.Format(aFormat, aArgs));
    }
  }

  /** [[nodiscard]] bool HasErrors() const noexcept; */
  HasErrors() { return !!this.errors && !this.errors.IsEmpty(); }

  /** [[nodiscard]] CString ToString() const noexcept; */
  ToString() {
    if (!this.errors || this.errors.IsEmpty()) return new CString();

    let str = '';
    let eol = false;
    for (const error of this.errors) {
      if (eol) str += '\n';

      str += error.c_str();
      eol = true;
    }

    return new CString(str);
  }

  /** static CString Format(const char* aFormat, std::va_list aArgs); */
  static Format(aFormat, aArgs = []) {
    const buffer = new Int8Array(4096); // char buffer[4096];
    vsnprintf(buffer, buffer.length, aFormat, aArgs);
    return new CString(textZ(buffer));
  }
}
L.struct(ScriptReport, 'ScriptReport', {
  vtable: {'~ScriptReport': null, AddValidationError: null, AddBindingError: null},
  fields: {
    fillErrors: ['bool', 0x08],
    unk10: ['DynArray<CString>', 0x10],
    errors: ['DynArray<CString>*', 0x20],
    maxErrors: ['uint32_t', 0x28],
  },
});
L.RED4EXT_ASSERT_SIZE(ScriptReport, 0x30);
L.RED4EXT_ASSERT_OFFSET(ScriptReport, 'fillErrors', 0x08);
L.RED4EXT_ASSERT_OFFSET(ScriptReport, 'errors', 0x20);
L.RED4EXT_ASSERT_OFFSET(ScriptReport, 'maxErrors', 0x28);

module.exports = {ScriptReport};

// included by the -inl.hpp (after the declarations above)
require('../RTTITypes.js');
