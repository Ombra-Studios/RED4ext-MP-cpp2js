'use strict';
// Bounded preprocessor: plugin #defines are expanded, #include is recorded (never resolved from disk), conditionals
// are evaluated with a tri-state evaluator. Unknown conditions take the first branch and are reported.
const {lex} = require('./lexer.cjs');

// output: tokens one file's macro expansions may produce in total (each expansion is charged for the tokens it
// emits), at least outputMin and at most outputFactor times the file's own token count, never above outputMax.
const LIMITS = Object.freeze({depth: 32, expansions: 200000, macroArgs: 64, conditionalDepth: 64, outputMin: 200000, outputFactor: 4, outputMax: 1000000, macroName: 256});
// Platform assumptions for an MSVC x64 release build of a RED4ext plugin.
const ASSUMED_DEFINED = new Set(['_WIN32', '_WIN64', '_MSC_VER', '_M_X64', '_M_AMD64', 'NDEBUG', '__cplusplus', 'WIN32', '_WINDOWS', 'UNICODE', '_UNICODE']);
const ASSUMED_VALUES = {_MSC_VER: 1930, __cplusplus: 202002, _WIN32: 1, _WIN64: 1, _M_X64: 100, _M_AMD64: 100, NDEBUG: 1};

class Preprocessor {
  constructor(options = {}) {
    this.macros = new Map();
    this.includes = [];
    this.issues = [];
    this.expansions = 0;
    this.limits = {...LIMITS, ...(options.limits || {})};
    this.allDefined = options.allDefined || new Set();
  }
  issue(tok, kind, message) {
    if (this.issues.length < 5000) this.issues.push({file: tok.file, line: tok.line, kind, message});
    else this.issuesOmitted = (this.issuesOmitted || 0) + 1;
  }
  // Processes one lexed file. Returns the token list without directives and with macros expanded.
  run(tokens) {
    this.emitted = 0;
    this.outputCap = Math.min(this.limits.outputMax, Math.max(this.limits.outputMin, this.limits.outputFactor * tokens.length));
    const out = [];
    const stack = []; // {active, taken, parentActive}
    const active = () => stack.every(s => s.active);
    for (let k = 0; k < tokens.length; k++) {
      const tok = tokens[k];
      if (tok.t === 'eof') { out.push(tok); break; }
      if (tok.t === 'pp') {
        const m = /^([A-Za-z_]+)\s*([\s\S]*)$/.exec(tok.v.length > 65536 ? '' : tok.v);
        const dir = m ? m[1] : '', rest = m ? m[2].trim() : '';
        if (dir === 'if' || dir === 'ifdef' || dir === 'ifndef') {
          if (stack.length >= this.limits.conditionalDepth) throw Error(tok.file + ':' + tok.line + ': conditional nesting too deep');
          if (!active()) { stack.push({active: false, taken: true, dead: true}); continue; }
          const value = dir === 'if' ? this.evalCondition(rest, tok) : this.definedValue(rest.split(/\s+/)[0], tok, dir === 'ifndef');
          const taken = value === true || value === null;
          if (value === null) this.issue(tok, 'preprocessor', 'condition "' + clip(rest) + '" depends on unknown macros; first branch translated');
          stack.push({active: taken, taken});
          continue;
        }
        if (dir === 'elif' || dir === 'else') {
          const top = stack[stack.length - 1];
          if (!top) { this.issue(tok, 'preprocessor', '#' + dir + ' without #if'); continue; }
          if (top.dead) continue;
          if (top.taken) { top.active = false; continue; }
          const value = dir === 'else' ? true : this.evalCondition(rest, tok);
          if (value === null) this.issue(tok, 'preprocessor', 'condition "' + clip(rest) + '" depends on unknown macros; branch translated');
          top.active = value !== false; top.taken = top.active;
          continue;
        }
        if (dir === 'endif') { if (!stack.pop()) this.issue(tok, 'preprocessor', '#endif without #if'); continue; }
        if (!active()) continue;
        if (dir === 'define') this.define(rest, tok);
        else if (dir === 'undef') this.macros.delete(rest.split(/\s+/)[0]);
        else if (dir === 'include') {
          const im = /^(?:"([^"]{1,512})"|<([^>]{1,512})>)/.exec(rest);
          if (im) this.includes.push({file: tok.file, line: tok.line, path: im[1] || im[2], system: !im[1]});
          else this.issue(tok, 'preprocessor', 'computed #include not resolved: ' + clip(rest));
        } else if (dir === 'pragma' || dir === 'line' || dir === 'warning' || dir === 'ident' || dir === 'import') {
          if (/^pack\b/.test(rest)) this.issue(tok, 'preprocessor', '#pragma pack ignored: memory layout has no JS equivalent');
        } else if (dir === 'error') this.issue(tok, 'preprocessor', '#error in an active branch: ' + clip(rest));
        else if (dir) this.issue(tok, 'preprocessor', 'unknown directive #' + dir);
        continue;
      }
      if (!active()) continue;
      out.push(tok);
    }
    if (stack.length) this.issue(tokens[tokens.length - 1], 'preprocessor', 'unterminated #if');
    return this.expand(out);
  }
  define(rest, tok) {
    const m = /^([A-Za-z_][A-Za-z0-9_]*)(\(([^)]*)\))?\s*([\s\S]*)$/.exec(rest);
    if (!m) { this.issue(tok, 'preprocessor', 'malformed #define'); return; }
    const name = m[1];
    let params = null, variadic = false;
    if (m[2] !== undefined) {
      params = m[3].split(',').map(s => s.trim()).filter(Boolean);
      if (params.length && params[params.length - 1] === '...') { variadic = true; params[params.length - 1] = '__VA_ARGS__'; }
      if (params.length > this.limits.macroArgs) { this.issue(tok, 'preprocessor', 'macro has too many parameters: ' + name); return; }
    }
    let body;
    try { body = lex(m[4], tok.file).tokens.filter(t => t.t !== 'eof'); }
    catch (e) { this.issue(tok, 'preprocessor', 'macro body not lexable: ' + name); return; }
    this.macros.set(name, {name, params, variadic, body, file: tok.file, line: tok.line});
  }
  definedValue(name, tok, negate) {
    let v;
    // A name this long is no include guard or configuration macro; it is never matched against a pattern.
    if (typeof name !== 'string' || name.length > this.limits.macroName) { this.issue(tok, 'preprocessor', 'macro name longer than ' + this.limits.macroName + ' characters; assumed undefined'); return !!negate; }
    if (this.macros.has(name) || ASSUMED_DEFINED.has(name)) v = true;
    else if (this.allDefined.has(name)) v = false; // defined somewhere in the plugin, just not yet
    else if (/^_DEBUG$|^DEBUG$/.test(name)) v = false;
    else v = /^[A-Z0-9_]+_H(?:PP)?_?$|_INCLUDED$|^_[A-Z0-9_]+_$/.test(name) ? false : null;
    if (v === null) { this.issue(tok, 'preprocessor', 'macro ' + name + ' is not defined by the plugin sources; assumed undefined'); v = false; }
    return negate ? !v : v;
  }
  // Tri-state: true, false or null (unknown).
  evalCondition(text, tok) {
    let toks;
    try { toks = lex(text, tok.file).tokens.filter(t => t.t !== 'eof'); } catch (_) { return null; }
    let unknown = false;
    // Replace defined(X) and identifiers by numbers.
    const vals = [];
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i];
      if (t.t === 'id' && t.v === 'defined') {
        let name;
        if (toks[i + 1] && toks[i + 1].v === '(') { name = toks[i + 2] && toks[i + 2].v; i += 3; }
        else { name = toks[i + 1] && toks[i + 1].v; i += 1; }
        const known = this.macros.has(name) || ASSUMED_DEFINED.has(name);
        if (!known && !this.allDefined.has(name) && !/^_?DEBUG$/.test(name)) unknown = true;
        vals.push({t: 'num', v: known ? 1 : 0});
      } else if (t.t === 'id') {
        const m = this.macros.get(t.v);
        if (m && !m.params && m.body.length === 1 && m.body[0].t === 'num') vals.push({t: 'num', v: parseCInt(m.body[0].v)});
        else if (Object.prototype.hasOwnProperty.call(ASSUMED_VALUES, t.v)) vals.push({t: 'num', v: ASSUMED_VALUES[t.v]});
        else if (t.v === 'true') vals.push({t: 'num', v: 1});
        else if (t.v === 'false') vals.push({t: 'num', v: 0});
        else { unknown = true; vals.push({t: 'num', v: 0}); }
      } else if (t.t === 'num') vals.push({t: 'num', v: parseCInt(t.v)});
      else vals.push({t: 'op', v: t.v});
    }
    let result;
    try { result = new CondEval(vals).run(); } catch (_) { return null; }
    if (unknown) return null;
    return result !== 0;
  }
  // Expands macros (function-like and object-like) with a hide set per expansion, bounded in depth and count.
  expand(tokens, depth = 0, hidden = new Set()) {
    if (depth > this.limits.depth) throw Error('macro expansion too deep');
    const out = [];
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      const m = tok.t === 'id' ? this.macros.get(tok.v) : null;
      if (!m || hidden.has(tok.v)) { out.push(tok); continue; }
      let args = null, end = i;
      if (m.params) {
        if (!tokens[i + 1] || tokens[i + 1].v !== '(' ) { out.push(tok); continue; }
        args = []; let cur = [], level = 0, j = i + 2;
        for (; j < tokens.length; j++) {
          const t = tokens[j];
          if (t.t === 'eof') break;
          if (t.v === '(' && t.t === 'op') level++;
          else if (t.v === ')' && t.t === 'op') { if (level === 0) break; level--; }
          else if (t.v === ',' && t.t === 'op' && level === 0 && !(m.variadic && args.length === m.params.length - 1)) { args.push(cur); cur = []; continue; }
          cur.push(t);
          if (cur.length > 100000) throw Error('macro argument too long');
        }
        if (!tokens[j] || tokens[j].v !== ')') { out.push(tok); continue; }
        args.push(cur);
        if (args.length === 1 && args[0].length === 0 && m.params.length === 0) args = [];
        end = j;
      }
      if (++this.expansions > this.limits.expansions) throw Error('macro expansion limit exceeded');
      // Bounded output: an expansion is charged for its body and arguments, so a large macro used many times fails
      // here (a reported parse error) instead of exhausting memory.
      this.emitted += m.body.length + (args ? args.reduce((n, a) => n + a.length, 0) : 0);
      if (this.emitted > (this.outputCap || this.limits.outputMax)) throw Error('macro expansion output too large (more than ' + (this.outputCap || this.limits.outputMax) + ' tokens)');
      const last = tokens[end];
      const site = t => ({...t, line: tok.line, col: tok.col, file: tok.file, sp: tok.sp, ep: last.ep, nl: tok.nl, macro: m.name});
      let body = [];
      for (let b = 0; b < m.body.length; b++) {
        const bt = m.body[b];
        const pi = m.params ? m.params.indexOf(bt.v) : -1;
        if (bt.t === 'op' && bt.v === '#' && m.params && m.body[b + 1] && m.params.includes(m.body[b + 1].v)) {
          const arg = args[m.params.indexOf(m.body[b + 1].v)] || [];
          const s = arg.map(t => t.v).join(' ');
          body.push(site({t: 'str', v: JSON.stringify(s), s, pre: ''}));
          b++; continue;
        }
        if (bt.t === 'id' && pi >= 0) {
          const arg = args[pi] || [];
          const pasting = (m.body[b + 1] && m.body[b + 1].v === '##') || (m.body[b - 1] && m.body[b - 1].v === '##');
          const expanded = pasting ? arg : this.expand(arg, depth + 1, hidden);
          for (const t of expanded) body.push(t);
          continue;
        }
        body.push(site(bt));
      }
      // Token pasting (##): concatenate neighbours into one identifier/number token.
      for (let p = 0; p < body.length; p++) {
        if (body[p].t === 'op' && body[p].v === '##' && p > 0 && p + 1 < body.length) {
          const joined = body[p - 1].v + body[p + 1].v;
          let lexed;
          try { lexed = lex(joined, tok.file).tokens.filter(t => t.t !== 'eof'); } catch (_) { lexed = []; }
          body.splice(p - 1, 3, ...lexed.map(site));
          p -= 2;
        }
      }
      const inner = new Set(hidden); inner.add(m.name);
      for (const t of this.expand(body, depth + 1, inner)) out.push(t);
      i = end;
    }
    return out;
  }
}

function parseCInt(text) {
  const s = String(text).replace(/'/g, '').replace(/[uUlL]+$/, '');
  if (/^0[xX][0-9a-fA-F]+$/.test(s)) return parseInt(s.slice(2), 16);
  if (/^0[bB][01]+$/.test(s)) return parseInt(s.slice(2), 2);
  if (/^0[0-7]+$/.test(s)) return parseInt(s, 8);
  const v = Number(s);
  if (!Number.isFinite(v)) throw Error('bad number');
  return v;
}

// Small precedence-climbing evaluator for #if expressions over numbers.
class CondEval {
  constructor(toks) { this.toks = toks; this.i = 0; this.depth = 0; }
  peek() { return this.toks[this.i]; }
  run() { const v = this.cond(); if (this.i !== this.toks.length) throw Error('trailing'); return v; }
  cond() {
    if (++this.depth > 64) throw Error('deep');
    const c = this.bin(0);
    if (this.peek() && this.peek().v === '?') { this.i++; const a = this.cond(); if (!this.peek() || this.peek().v !== ':') throw Error(':'); this.i++; const b = this.cond(); this.depth--; return c ? a : b; }
    this.depth--; return c;
  }
  bin(level) {
    const ops = [['||'], ['&&'], ['|'], ['^'], ['&'], ['==', '!='], ['<', '>', '<=', '>='], ['<<', '>>'], ['+', '-'], ['*', '/', '%']];
    if (level >= ops.length) return this.unary();
    let l = this.bin(level + 1);
    while (this.peek() && this.peek().t === 'op' && ops[level].includes(this.peek().v)) {
      const op = this.toks[this.i++].v, r = this.bin(level + 1);
      switch (op) {
        case '||': l = l || r ? 1 : 0; break; case '&&': l = l && r ? 1 : 0; break; case '|': l |= r; break; case '^': l ^= r; break;
        case '&': l &= r; break; case '==': l = l === r ? 1 : 0; break; case '!=': l = l !== r ? 1 : 0; break;
        case '<': l = l < r ? 1 : 0; break; case '>': l = l > r ? 1 : 0; break; case '<=': l = l <= r ? 1 : 0; break; case '>=': l = l >= r ? 1 : 0; break;
        case '<<': l = l << r; break; case '>>': l = l >> r; break; case '+': l += r; break; case '-': l -= r; break;
        case '*': l *= r; break; case '/': l = r ? Math.trunc(l / r) : 0; break; case '%': l = r ? l % r : 0; break;
      }
    }
    return l;
  }
  unary() {
    const t = this.toks[this.i++];
    if (!t) throw Error('eof');
    if (t.t === 'num') return t.v;
    if (t.v === '(') { const v = this.cond(); if (!this.peek() || this.peek().v !== ')') throw Error(')'); this.i++; return v; }
    if (t.v === '!') return this.unary() ? 0 : 1;
    if (t.v === '-') return -this.unary();
    if (t.v === '+') return this.unary();
    if (t.v === '~') return ~this.unary();
    throw Error('bad token');
  }
}

const clip = s => (s.length > 80 ? s.slice(0, 77) + '...' : s);
module.exports = {Preprocessor, parseCInt, LIMITS};
