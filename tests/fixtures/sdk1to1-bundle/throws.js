'use strict';
const counter = require('./present.js');
counter.attempts = (counter.attempts || 0) + 1;
throw new Error('attempt ' + counter.attempts);
