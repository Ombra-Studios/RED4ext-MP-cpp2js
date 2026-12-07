'use strict';
const a = require('./cycle-a.js'); // partly initialised: only `name` so far
exports.name = 'b';
exports.sawOfA = Object.keys(a).join();
