'use strict';
exports.name = 'a';
const b = require('./cycle-b.js');
exports.report = () => ({a: exports.name, b: b.name, whatBSawOfA: b.sawOfA});
