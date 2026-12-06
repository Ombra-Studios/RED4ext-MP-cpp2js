'use strict';
// Hand-written C++ lexer for the subset used by RED4ext plugins. Pure text processing: it never evaluates input.
// Every loop advances at least one character and the only regular expressions are anchored, sticky and linear.
const LIMITS = Object.freeze({fileBytes: 2 * 1024 * 1024, tokens: 1000000});

const PUNCT = ['>>=', '<<=', '->*', '...', '<=>', '::', '->', '++', '--', '<<', '>>', '<=', '>=', '==', '!=', '&&', '||',
  '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '##', '.*'];
const SINGLE = '{}[]()<>;:,.?+-*/%^&|~!=#\\@$';
// Non-ASCII identifier characters are limited to Unicode ID_Start / ID_Continue, which JS accepts in identifiers too.
// Line terminators (U+2028 / U+2029), spaces (U+00A0, U+3000) and U+FEFF are never part of an identifier: they are
// reported as unexpected characters, so they cannot split a name in the generated JS.
const IDENT_START = /[A-Za-z_\p{ID_Start}]/u;
const IDENT_REST = /[A-Za-z0-9_\p{ID_Continue}]*/uy;
const NUMBER = /(?:0[xX][0-9A-Fa-f']*(?:\.[0-9A-Fa-f']*)?(?:[pP][+-]?[0-9]+)?|0[bB][01']+|[0-9][0-9']*(?:\.[0-9']*)?(?:[eE][+-]?[0-9]+)?|\.[0-9][0-9']*(?:[eE][+-]?[0-9]+)?)[A-Za-z_0-9]*/y;
const STRING_PREFIX = /^(?:u8|u|U|L)?R?$/;

class LexError extends Error {}

function decodeEscapes(body, file, line) {
  let out = '';
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (c !== '\\') { out += c; continue; }
    const n = body[++i];
    switch (n) {
      case 'n': out += '\n'; break; case 't': out += '\t'; break; case 'r': out += '\r'; break;
      case '0': case '1': case '2': case '3': case '4': case '5': case '6': case '7': {
        let j = i, v = '';
        while (j < body.length && v.length < 3 && /[0-7]/.test(body[j])) v += body[j++];
        out += String.fromCharCode(parseInt(v, 8)); i = j - 1; break;
      }
      case 'x': {
        let j = i + 1, v = '';
        while (j < body.length && v.length < 8 && /[0-9A-Fa-f]/.test(body[j])) v += body[j++];
        out += String.fromCodePoint(parseInt(v || '0', 16) & 0x10ffff); i = j - 1; break;
      }
      case 'u': case 'U': {
        const len = n === 'u' ? 4 : 8, v = body.slice(i + 1, i + 1 + len);
        if (!/^[0-9A-Fa-f]+$/.test(v) || v.length !== len) throw new LexError(file + ':' + line + ': invalid universal character');
        out += String.fromCodePoint(Math.min(parseInt(v, 16), 0x10ffff)); i += len; break;
      }
      case 'a': out += '\x07'; break; case 'b': out += '\b'; break; case 'f': out += '\f'; break; case 'v': out += '\v'; break;
      case undefined: break;
      default: out += n;
    }
  }
  return out;
}

// Returns {tokens, text}. Token: {t, v, s?, pre?, line, col, file, sp, ep, nl?}. t: id | num | str | chr | op | pp | eof.
// pp tokens carry the whole directive (continuations joined, comments removed) in v.
function lex(text, file = '<input>', limits = LIMITS) {
  if (typeof text !== 'string') throw new LexError('Expected source text');
  if (text.length > limits.fileBytes) throw new LexError(file + ': file too large for cpp2js');
  if (text.charCodeAt(0) === 0xfeff) text = ' ' + text.slice(1);
  const tokens = [];
  let i = 0, line = 1, lineStart = 0, atLineStart = true;
  const n = text.length;
  const push = tok => { if (tokens.length >= limits.tokens) throw new LexError(file + ': token limit exceeded'); tokens.push(tok); };
  const newline = at => { line++; lineStart = at + 1; atLineStart = true; };
  // Skips whitespace and comments; returns true when a newline was crossed.
  function skipSpace(stopAtNewline) {
    while (i < n) {
      const c = text[i];
      if (c === '\n') { if (stopAtNewline) return; newline(i); i++; continue; }
      if (c === ' ' || c === '\t' || c === '\r' || c === '\f' || c === '\v') { i++; continue; }
      if (c === '\\' && (text[i + 1] === '\n' || (text[i + 1] === '\r' && text[i + 2] === '\n'))) {
        i += text[i + 1] === '\r' ? 2 : 1; newline(i); i++; continue;
      }
      if (c === '/' && text[i + 1] === '/') {
        while (i < n && text[i] !== '\n') {
          if (text[i] === '\\' && text[i + 1] === '\n') { i++; newline(i); }
          i++;
        }
        continue;
      }
      if (c === '/' && text[i + 1] === '*') {
        const end = text.indexOf('*/', i + 2);
        // An unclosed comment would swallow the rest of the file: the file is reported as a parse error instead.
        if (end < 0) throw new LexError(file + ':' + line + ': unterminated comment');
        const stop = end + 2;
        for (let j = i; j < stop; j++) if (text[j] === '\n') newline(j);
        i = stop; continue;
      }
      return;
    }
  }
  function readQuoted(quote, startLine) {
    let j = i + 1, from = j, body = '';
    while (j < n && text[j] !== quote) {
      if (text[j] === '\\') {
        // Backslash-newline is a line splice (translation phase 2), also inside a literal: it is removed.
        const nl = text[j + 1] === '\n' ? 1 : text[j + 1] === '\r' && text[j + 2] === '\n' ? 2 : 0;
        if (nl) { body += text.slice(from, j); j += nl; newline(j); atLineStart = false; j++; from = j; continue; }
        j++;
      }
      if (text[j] === '\n') break;
      j++;
    }
    if (text[j] !== quote) throw new LexError(file + ':' + startLine + ': unterminated literal');
    body += text.slice(from, j);
    i = j + 1;
    return body;
  }
  while (true) {
    const wasLineStart = atLineStart;
    skipSpace(false);
    if (i >= n) break;
    const c = text[i], startLine = line, col = i - lineStart + 1, sp = i;
    const nlBefore = atLineStart;
    atLineStart = false;
    if (c === '#' && (nlBefore || wasLineStart)) {
      // Preprocessor directive: up to the end of the logical line.
      let body = '';
      i++;
      while (i < n && text[i] !== '\n') {
        const d = text[i];
        if (d === '\\' && (text[i + 1] === '\n' || (text[i + 1] === '\r' && text[i + 2] === '\n'))) {
          i += text[i + 1] === '\r' ? 2 : 1; newline(i); atLineStart = false; i++; body += ' '; continue;
        }
        if (d === '/' && text[i + 1] === '/') { while (i < n && text[i] !== '\n') i++; break; }
        if (d === '/' && text[i + 1] === '*') {
          const end = text.indexOf('*/', i + 2);
          if (end < 0) throw new LexError(file + ':' + line + ': unterminated comment');
          const stop = end + 2;
          for (let j = i; j < stop; j++) if (text[j] === '\n') { newline(j); atLineStart = false; }
          i = stop; body += ' '; continue;
        }
        if (d === '"' || d === "'") {
          let j = i + 1;
          while (j < n && text[j] !== d && text[j] !== '\n') {
            if (text[j] === '\\') { j++; if (text[j] === '\n') { newline(j); atLineStart = false; } }
            j++;
          }
          body += text.slice(i, Math.min(j + 1, n)); i = Math.min(j + 1, n); continue;
        }
        body += d; i++;
      }
      push({t: 'pp', v: body.trim(), line: startLine, col, file, sp, ep: i, nl: true});
      continue;
    }
    if (IDENT_START.test(c)) {
      IDENT_REST.lastIndex = i + 1;
      IDENT_REST.exec(text);
      let end = IDENT_REST.lastIndex;
      const word = text.slice(i, end);
      // String/char literal with encoding prefix: L"..", u8"..", R"(..)", LR"x(..)x".
      if ((text[end] === '"' || text[end] === "'") && STRING_PREFIX.test(word)) {
        const raw = word.endsWith('R');
        const pre = raw ? word.slice(0, -1) : word;
        if (raw && text[end] === '"') {
          const open = text.indexOf('(', end + 1);
          const delim = open < 0 ? null : text.slice(end + 1, open);
          if (delim === null || delim.length > 16 || /[\s()\\]/.test(delim)) throw new LexError(file + ':' + startLine + ': invalid raw string');
          const close = text.indexOf(')' + delim + '"', open + 1);
          if (close < 0) throw new LexError(file + ':' + startLine + ': unterminated raw string');
          const value = text.slice(open + 1, close);
          for (let j = i; j < close; j++) if (text[j] === '\n') { newline(j); atLineStart = false; }
          i = close + delim.length + 2;
          push({t: 'str', v: text.slice(sp, i), s: value, pre, raw: true, line: startLine, col, file, sp, ep: i, nl: nlBefore});
          continue;
        }
        i = end;
        const quote = text[i];
        const body = readQuoted(quote, startLine);
        push({t: quote === '"' ? 'str' : 'chr', v: text.slice(sp, i), s: decodeEscapes(body, file, startLine), pre, line: startLine, col, file, sp, ep: i, nl: nlBefore});
        continue;
      }
      i = end;
      push({t: 'id', v: word, line: startLine, col, file, sp, ep: i, nl: nlBefore});
      continue;
    }
    if ((c >= '0' && c <= '9') || (c === '.' && text[i + 1] >= '0' && text[i + 1] <= '9')) {
      NUMBER.lastIndex = i;
      const m = NUMBER.exec(text);
      const end = m ? NUMBER.lastIndex : i + 1;
      i = end;
      push({t: 'num', v: text.slice(sp, end), line: startLine, col, file, sp, ep: end, nl: nlBefore});
      continue;
    }
    if (c === '"' || c === "'") {
      const body = readQuoted(c, startLine);
      push({t: c === '"' ? 'str' : 'chr', v: text.slice(sp, i), s: decodeEscapes(body, file, startLine), pre: '', line: startLine, col, file, sp, ep: i, nl: nlBefore});
      continue;
    }
    let op = null;
    for (const p of PUNCT) if (text.startsWith(p, i)) { op = p; break; }
    if (!op) {
      if (!SINGLE.includes(c)) throw new LexError(file + ':' + startLine + ': unexpected character ' + JSON.stringify(c));
      op = c;
    }
    i += op.length;
    push({t: 'op', v: op, line: startLine, col, file, sp, ep: i, nl: nlBefore});
  }
  push({t: 'eof', v: '', line, col: 1, file, sp: n, ep: n});
  return {tokens, text};
}

module.exports = {lex, LexError, LIMITS, decodeEscapes};
