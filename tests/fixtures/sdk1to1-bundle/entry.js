'use strict';
// Fixture of tests/sdk1to1-bundle.test.cjs: what a module may ask of the loader. The test runs this file with Node
// and, packed by tools/sdk1to1/bundle.cjs, in an empty context, and compares what the two export.
const present = require('./present');            // without the extension
const dir = require('./dir');                    // a directory: its index.js
const data = require('./data.json');
const a = require('./cycle-a.js');               // a requires b, b requires a
let missing = null;
try { require('./missing.js'); } catch (e) { missing = e.code; }
let host = null;
try { host = typeof require('fs').readFileSync; } catch (e) { host = e.code; }
const attempts = [];                             // a module that throws is run again by the next require
for (let i = 0; i < 2; i++) try { require('./throws.js'); } catch (e) { attempts.push(e.message); }
const lastSegment = p => p.split('/').pop().split(String.fromCharCode(92)).pop();
module.exports = {present, dir, data, cycle: a.report(), missing, host, attempts, thisIsExports: this === exports,
  again: require('./present.js') === present, name: lastSegment(__filename), inDirectory: lastSegment(__dirname)};
