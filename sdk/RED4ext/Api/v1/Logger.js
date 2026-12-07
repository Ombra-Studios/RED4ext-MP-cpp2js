'use strict';
// Translated from RED4ext.SDK include/RED4ext/Api/v1/Logger.hpp (MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt).
const L = require('../../../runtime/layout.js');
require('./PluginHandle.js');

const LEVELS = ['Trace', 'Debug', 'Info', 'Warn', 'Error', 'Critical'];
// Per level: X(handle, const char*), XF(handle, const char* format, ...), XW(handle, const wchar_t*),
// XWF(handle, const wchar_t* format, ...)
const VARIANTS = [
  ['', 'void (*)(PluginHandle aHandle, const char* aMessage)'],
  ['F', 'void (*)(PluginHandle aHandle, const char* aFormat, ...)'],
  ['W', 'void (*)(PluginHandle aHandle, const wchar_t* aMessage)'],
  ['WF', 'void (*)(PluginHandle aHandle, const wchar_t* aFormat, ...)'],
];
const fields = {};
for (const level of LEVELS) for (const [suffix, type] of VARIANTS) fields[level + suffix] = type;

class Logger {
  constructor() {
    for (const name of Object.keys(fields)) this[name] = null;
  }
}
L.struct(Logger, 'v1::Logger', {fields});

module.exports = {v1: {Logger}};
