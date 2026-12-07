'use strict';
// Scripting/Natives/Vector3.hpp, Vector4.hpp, Quaternion.hpp and Box.hpp: single-precision arithmetic.
// The members are `float`, so every C++ operation rounds its result to 32 bits. The expected values below are
// computed from the C++ expressions with a float32 calculator of the test (one rounding per operation, in the
// order C++ evaluates them), not with the translated classes.
const test = require('node:test');
const assert = require('node:assert/strict');

const N = p => require('../sdk/RED4ext/Scripting/Natives/' + p + '.js');
const L = require('../sdk/runtime/layout.js');
const {Vector3} = N('Vector3');
const {Vector4} = N('Vector4');
const {Quaternion} = N('Quaternion');
const {Box} = N('Box');

// float32 arithmetic: each helper is one C++ `float` operation
const F = Math.fround;
const add = (a, b) => F(a + b), sub = (a, b) => F(a - b), mul = (a, b) => F(a * b), div = (a, b) => F(a / b), sqrt = a => F(Math.sqrt(a));
const xyz = v => [v.X, v.Y, v.Z], xyzw = v => [v.X, v.Y, v.Z, v.W], ijkr = q => [q.i, q.j, q.k, q.r];
// values that are not exact in binary, so that a missing or an extra rounding shows
const A = [0.1, -2.7, 1 / 3, 16777217].map(F), B = [3.3, 0.7, -1e-3, 5.5].map(F);

test('Vector3', () => {
  assert.deepEqual([Vector3.NAME, Vector3.ALIAS, L.sizeOf(Vector3), L.alignOf(Vector3)], ['Vector3', 'Vector3', 0xC, 4]);
  assert.deepEqual(xyz(new Vector3()), [0, 0, 0]);
  const a = new Vector3(0.1, -2.7, 1 / 3), b = new Vector3(3.3, 0.7, -1e-3);
  assert.deepEqual(xyz(a), A.slice(0, 3), 'the constructor rounds to float');
  const c = a.clone(); assert.notEqual(c, a); assert.ok(c.eq(a) && !c.ne(a));
  assert.equal(c.assign(b), c); assert.deepEqual(xyz(c), xyz(b)); assert.equal(c.assign(c), c); assert.ok(c.ne(a));
  assert.deepEqual(xyz(a.add(b)), [0, 1, 2].map(n => add(A[n], B[n])));
  assert.deepEqual(xyz(a.sub(b)), [0, 1, 2].map(n => sub(A[n], B[n])));
  assert.deepEqual(xyz(a.neg()), [0, 1, 2].map(n => -A[n]));
  assert.deepEqual(xyz(a.mul(0.3)), [0, 1, 2].map(n => mul(A[n], F(0.3))), 'the scalar is a float parameter');
  assert.deepEqual(xyz(a.mul(b)), [0, 1, 2].map(n => mul(A[n], B[n])));
  assert.deepEqual(xyz(a), A.slice(0, 3), 'the operators leave their operands alone');
  // Magnitude: sqrtf(X * X + Y * Y + Z * Z)
  const magnitude = sqrt(add(add(mul(A[0], A[0]), mul(A[1], A[1])), mul(A[2], A[2])));
  assert.equal(a.Magnitude(), magnitude);
  // Normalize: multiplies by 1.f / mag
  const n = a.clone(); n.Normalize();
  const inverted = div(1, magnitude);
  assert.deepEqual(xyz(n), [0, 1, 2].map(k => mul(A[k], inverted)));
  const zero = new Vector3(); zero.Normalize(); assert.deepEqual(xyz(zero), [0, 0, 0]);
  assert.equal(a.Dot(b), add(add(mul(A[0], B[0]), mul(A[1], B[1])), mul(A[2], B[2])));
  assert.deepEqual(xyz(a.Cross(b)), [sub(mul(A[1], B[2]), mul(A[2], B[1])), sub(mul(A[2], B[0]), mul(A[0], B[2])), sub(mul(A[0], B[1]), mul(A[1], B[0]))]);
  assert.deepEqual(xyz(a.Min(b)), [A[0], A[1], B[2]]); assert.deepEqual(xyz(a.Max(b)), [B[0], B[1], A[2]]);
  // comparisons are float comparisons
  assert.ok(new Vector3(NaN, 0, 0).ne(new Vector3(NaN, 0, 0))); assert.ok(new Vector3(-0, 0, 0).eq(new Vector3(0, 0, -0)));
  assert.ok(new Vector3(16777217, 0, 0).eq(new Vector3(16777216, 0, 0)), '16777217 is not a float');
});

test('Vector4', () => {
  assert.deepEqual([Vector4.NAME, Vector4.ALIAS, L.sizeOf(Vector4), L.alignOf(Vector4)], ['Vector4', 'Vector4', 0x10, 4]);
  assert.deepEqual(xyzw(new Vector4()), [0, 0, 0, 0]);
  const a = new Vector4(0.1, -2.7, 1 / 3, 16777217), b = new Vector4(3.3, 0.7, -1e-3, 5.5);
  assert.deepEqual(xyzw(a), A);
  // Vector4(const Vector3&, float aW = 1.0)
  assert.deepEqual(xyzw(new Vector4(new Vector3(1, 2, 3))), [1, 2, 3, 1]); assert.deepEqual(xyzw(new Vector4(new Vector3(1, 2, 3), 0.1)), [1, 2, 3, F(0.1)]);
  assert.deepEqual(xyz(a.AsVector3()), A.slice(0, 3)); assert.ok(a.AsVector3() instanceof Vector3);
  const each = op => [0, 1, 2, 3].map(n => op(A[n], B[n]));
  assert.deepEqual(xyzw(a.add(b)), each(add)); assert.deepEqual(xyzw(a.sub(b)), each(sub)); assert.deepEqual(xyzw(a.mul(b)), each(mul)); assert.deepEqual(xyzw(a.div(b)), each(div));
  assert.deepEqual(xyzw(a.neg()), A.map(v => -v));
  assert.deepEqual(xyzw(a.mul(0.3)), A.map(v => mul(v, F(0.3)))); assert.deepEqual(xyzw(a.div(0.3)), A.map(v => div(v, F(0.3))));
  assert.deepEqual(xyzw(a), A);
  // the compound operators change the vector and return it
  for (const [method, op] of [['iadd', add], ['isub', sub], ['imul', mul], ['idiv', div]]) {
    const v = a.clone();
    assert.equal(v[method](b), v, method); assert.deepEqual(xyzw(v), each(op), method);
  }
  const scaled = a.clone(); assert.equal(scaled.imul(0.3), scaled); assert.deepEqual(xyzw(scaled), A.map(v => mul(v, F(0.3))));
  const divided = a.clone(); assert.equal(divided.idiv(0.3), divided); assert.deepEqual(xyzw(divided), A.map(v => div(v, F(0.3))));
  // upstream: `v += v`, `v -= v`, `v *= v` and `v /= v` do nothing (the self-assignment guard of operator=)
  for (const method of ['iadd', 'isub', 'imul', 'idiv', 'assign']) { const v = a.clone(); assert.equal(v[method](v), v); assert.deepEqual(xyzw(v), A, 'v.' + method + '(v) leaves v unchanged'); }
  assert.deepEqual(xyzw(a.add(a)), A.map(v => add(v, v)), 'while v + v is computed');
  const c = a.clone(); assert.notEqual(c, a); assert.ok(c.eq(a)); assert.ok(c.ne(b)); assert.equal(c.assign(b), c); assert.ok(c.eq(b));
  // Magnitude: std::sqrt(X * X + Y * Y + Z * Z + W * W), all in float
  const small = new Vector4(0.1, -2.7, 1 / 3, 5.5), s = [A[0], A[1], A[2], F(5.5)];
  const magnitude = sqrt(add(add(add(mul(s[0], s[0]), mul(s[1], s[1])), mul(s[2], s[2])), mul(s[3], s[3])));
  assert.equal(small.Magnitude(), magnitude);
  // Normalized() divides by the magnitude; Normalize() multiplies by its inverse: the last bit may differ
  assert.deepEqual(xyzw(small.Normalized()), s.map(v => div(v, magnitude)));
  const n = small.clone(); n.Normalize();
  assert.deepEqual(xyzw(n), s.map(v => mul(v, div(1, magnitude))));
  const zero = new Vector4(); zero.Normalize(); assert.deepEqual(xyzw(zero), [0, 0, 0, 0]);
  const normalizedZero = zero.Normalized(); assert.deepEqual(xyzw(normalizedZero), [0, 0, 0, 0]); assert.notEqual(normalizedZero, zero, 'a copy');
  assert.equal(a.Dot(b), add(add(add(mul(A[0], B[0]), mul(A[1], B[1])), mul(A[2], B[2])), mul(A[3], B[3])));
  assert.deepEqual(xyzw(a.Cross(b)), [sub(mul(A[1], B[2]), mul(A[2], B[1])), sub(mul(A[2], B[0]), mul(A[0], B[2])), sub(mul(A[0], B[1]), mul(A[1], B[0])), 0], 'W is ignored');
  assert.deepEqual(xyzw(a.Min(b)), [A[0], A[1], B[2], B[3]]); assert.deepEqual(xyzw(a.Max(b)), [B[0], B[1], A[2], A[3]]);
  assert.ok(new Vector4(NaN, 0, 0, 0).ne(new Vector4(NaN, 0, 0, 0)));
});

test('Quaternion', () => {
  assert.deepEqual([Quaternion.NAME, Quaternion.ALIAS, L.sizeOf(Quaternion), L.alignOf(Quaternion)], ['Quaternion', 'Quaternion', 0x10, 0x10]);
  assert.deepEqual(ijkr(new Quaternion()), [0, 0, 0, 1], 'the identity');
  const p = new Quaternion(0.1, -2.7, 1 / 3, 5.5), q = new Quaternion(3.3, 0.7, -1e-3, 0.25);
  const [pi, pj, pk, pr] = [A[0], A[1], A[2], F(5.5)], [qi, qj, qk, qr] = [B[0], B[1], B[2], 0.25];
  assert.deepEqual(ijkr(p), [pi, pj, pk, pr]); assert.deepEqual(ijkr(p.clone()), ijkr(p));
  // operator*(const Quaternion&): four float expressions, left to right
  assert.deepEqual(ijkr(p.mul(q)), [
    sub(add(add(mul(pr, qi), mul(pi, qr)), mul(pj, qk)), mul(pk, qj)),
    sub(add(add(mul(pr, qj), mul(pj, qr)), mul(pk, qi)), mul(pi, qk)),
    sub(add(add(mul(pr, qk), mul(pk, qr)), mul(pi, qj)), mul(pj, qi)),
    sub(sub(sub(mul(pr, qr), mul(pi, qi)), mul(pj, qj)), mul(pk, qk))]);
  assert.deepEqual(ijkr(new Quaternion().mul(q)), ijkr(q), 'identity * q');
  assert.deepEqual(ijkr(p.mul(0.3)), [pi, pj, pk, pr].map(v => mul(v, F(0.3)))); assert.deepEqual(ijkr(p.div(0.3)), [pi, pj, pk, pr].map(v => div(v, F(0.3))));
  const squared = add(add(add(mul(pi, pi), mul(pj, pj)), mul(pk, pk)), mul(pr, pr));
  assert.equal(p.MagnitudeSquared(), squared); assert.equal(p.Magnitude(), sqrt(squared));
  assert.deepEqual(ijkr(p.Conjugate()), [-pi, -pj, -pk, pr]);
  assert.deepEqual(ijkr(p.Inverse()), [-pi, -pj, -pk, pr].map(v => mul(v, div(1, squared))), 'Conjugate() * (1.0f / MagnitudeSquared())');
  // Normalized(): *this * (1.0f / mag), or a copy when the magnitude is 0
  const inverted = div(1, sqrt(squared));
  const n = p.Normalized();
  assert.deepEqual(ijkr(n), [pi, pj, pk, pr].map(v => mul(v, inverted)));
  const nothing = new Quaternion(0, 0, 0, 0); assert.deepEqual(ijkr(nothing.Normalized()), [0, 0, 0, 0]); assert.notEqual(nothing.Normalized(), nothing);
  assert.deepEqual(xyzw(p.AsVector4()), [pi, pj, pk, pr]);
  // the axes of the rotation
  const [i, j, k, r] = ijkr(n);
  assert.deepEqual(xyz(n.AxisX()), [sub(1, mul(2, add(mul(j, j), mul(k, k)))), mul(2, add(mul(i, j), mul(r, k))), mul(2, sub(mul(i, k), mul(r, j)))]);
  assert.deepEqual(xyz(n.AxisY()), [mul(2, sub(mul(i, j), mul(r, k))), sub(1, mul(2, add(mul(i, i), mul(k, k)))), mul(2, add(mul(j, k), mul(r, i)))]);
  assert.deepEqual(xyz(n.AxisZ()), [mul(2, add(mul(i, k), mul(r, j))), mul(2, sub(mul(j, k), mul(r, i))), sub(1, mul(2, add(mul(i, i), mul(j, j))))]);
  assert.deepEqual([xyz(new Quaternion().AxisX()), xyz(new Quaternion().AxisY()), xyz(new Quaternion().AxisZ())], [[1, 0, 0], [0, 1, 0], [0, 0, 1]]);

  // Transform(v): q = Normalized().AsVector4(); t = q.Cross(v) * 2.0f; return v + t * q.W + q.Cross(t);
  const v = new Vector4(1.5, -0.25, 3.3, 7);
  const [vx, vy, vz, vw] = xyzw(v);
  const cross = (ax, ay, az, bx, by, bz) => [sub(mul(ay, bz), mul(az, by)), sub(mul(az, bx), mul(ax, bz)), sub(mul(ax, by), mul(ay, bx)), 0];
  const t = cross(i, j, k, vx, vy, vz).map(c => mul(c, 2));
  const qt = cross(i, j, k, t[0], t[1], t[2]);
  const expected = [vx, vy, vz, vw].map((c, m) => add(add(c, mul(t[m], r)), qt[m]));
  assert.deepEqual(xyzw(p.Transform(v)), expected);
  assert.deepEqual(xyzw(p.mul(v)), expected, 'Quaternion * Vector4');
  assert.deepEqual(xyzw(v.mul(p)), expected, 'Vector4 * Quaternion, the free operator of the header');
  assert.deepEqual(xyzw(new Quaternion().Transform(v)), [vx, vy, vz, vw], 'the identity rotates nothing; W is carried over');
  // a quarter turn about Z takes X to Y (up to float rounding)
  const half = Math.SQRT1_2;
  const turned = new Quaternion(0, 0, half, half).Transform(new Vector4(1, 0, 0, 0));
  assert.ok(Math.abs(turned.X) < 1e-6 && Math.abs(turned.Y - 1) < 1e-6 && turned.Z === 0);
});

test('Box', () => {
  assert.deepEqual([Box.NAME, Box.ALIAS, L.sizeOf(Box), L.alignOf(Box), L.offsetOf(Box, 'Max')], ['Box', 'Box', 0x20, 0x10, 0x10]);
  const empty = new Box();
  assert.deepEqual([xyzw(empty.Min), xyzw(empty.Max)], [[0, 0, 0, 0], [0, 0, 0, 0]]); assert.ok(empty.IsZeroSize() && empty.IsValid());
  // Box(aMin, aMax) copies the corners; Box(aCenter, aHalfExtents) spreads around the centre, W untouched
  const min = new Vector4(-1, -2, -3, 0), max = new Vector4(4, 5, 6, 1);
  const box = new Box(min, max);
  assert.notEqual(box.Min, min); assert.deepEqual([xyzw(box.Min), xyzw(box.Max)], [[-1, -2, -3, 0], [4, 5, 6, 1]]);
  const around = new Box(new Vector4(0.1, 1, -1, 2), 0.3);
  const h = F(0.3);
  assert.deepEqual([xyzw(around.Min), xyzw(around.Max)], [[sub(A[0], h), sub(1, h), sub(-1, h), 2], [add(A[0], h), add(1, h), add(-1, h), 2]]);
  const copy = box.clone(); assert.notEqual(copy.Min, box.Min); assert.ok(copy.eq(box) && !copy.ne(box)); assert.ok(copy.ne(around));
  assert.equal(copy.assign(around), copy); assert.ok(copy.eq(around)); assert.notEqual(copy.Min, around.Min);

  // union
  const other = new Box(new Vector4(-5, 0, 0, 0), new Vector4(0, 9, 1, 3));
  const union = box.or(other);
  assert.deepEqual([xyzw(union.Min), xyzw(union.Max)], [[-5, -2, -3, 0], [4, 9, 6, 3]]);
  const grown = box.clone(); assert.equal(grown.ior(other), grown); assert.ok(grown.eq(union)); assert.equal(grown.ior(grown), grown); assert.ok(grown.eq(union));
  // translation and scale
  const move = new Vector4(0.1, 0.2, 0.3, 0);
  const moved = box.add(move), back = box.sub(move);
  assert.deepEqual(xyzw(moved.Min), [add(-1, F(0.1)), add(-2, F(0.2)), add(-3, F(0.3)), 0]); assert.deepEqual(xyzw(back.Max), [sub(4, F(0.1)), sub(5, F(0.2)), sub(6, F(0.3)), 1]);
  const inPlace = box.clone(); assert.equal(inPlace.iadd(move), inPlace); assert.ok(inPlace.eq(moved)); assert.equal(inPlace.isub(move), inPlace);
  assert.deepEqual(xyzw(inPlace.Min), [sub(add(-1, F(0.1)), F(0.1)), sub(add(-2, F(0.2)), F(0.2)), sub(add(-3, F(0.3)), F(0.3)), 0]);
  assert.deepEqual(xyzw(box.mul(0.5).Max), [2, 2.5, 3, 0.5]); assert.deepEqual(xyzw(box.mul(new Vector4(2, 0, -1, 1)).Min), [-2, -0, 3, 0]);
  const scaled = box.clone(); assert.equal(scaled.imul(2), scaled); assert.deepEqual(xyzw(scaled.Max), [8, 10, 12, 2]);
  assert.equal(scaled.imul(new Vector4(0.5, 0.5, 0.5, 0.5)), scaled); assert.ok(scaled.eq(box));
  // upstream: `box += box.Min` moves only Max (Vector4::operator+= ignores its own operand)
  const self = box.clone(); self.iadd(self.Min);
  assert.deepEqual([xyzw(self.Min), xyzw(self.Max)], [[-1, -2, -3, 0], [3, 3, 3, 1]]);

  // rotation: the box of the rotated corners, built from the three axes of the normalised rotation
  const rotation = new Quaternion(0.1, -2.7, 1 / 3, 5.5);
  const rn = rotation.Normalized();
  const axes = [rn.AxisX(), rn.AxisY(), rn.AxisZ()].map(xyz);
  const scale = (axis, s) => axis.map(c => mul(c, s));
  const pairs = [[box.Min.X, box.Max.X], [box.Min.Y, box.Max.Y], [box.Min.Z, box.Max.Z]].map(([lo, hi], n) => [scale(axes[n], lo), scale(axes[n], hi)]);
  const pick = fn => [0, 1, 2].map(c => add(add(fn(pairs[0][0][c], pairs[0][1][c]), fn(pairs[1][0][c], pairs[1][1][c])), fn(pairs[2][0][c], pairs[2][1][c])));
  const rotated = box.mul(rotation);
  assert.deepEqual(xyzw(rotated.Min), [...pick(Math.min), 1], 'a Vector3 becomes a Vector4 with W = 1'); assert.deepEqual(xyzw(rotated.Max), [...pick(Math.max), 1]);
  const rotatedInPlace = box.clone(); assert.equal(rotatedInPlace.imul(rotation), rotatedInPlace); assert.ok(rotatedInPlace.eq(rotated));
  const same = box.mul(new Quaternion());
  assert.deepEqual([xyz(same.Min), xyz(same.Max)], [[-1, -2, -3], [4, 5, 6]], 'the identity keeps the corners');

  // measures
  assert.deepEqual(xyzw(box.GetCenter()), [1.5, 1.5, 1.5, 0.5]); assert.deepEqual(xyzw(box.GetExtents()), [2.5, 3.5, 4.5, 0.5]); assert.deepEqual(xyzw(box.GetSize()), [5, 7, 9, 1]);
  assert.deepEqual([box.IsZeroSize(), box.IsValid()], [false, true]);
  assert.equal(new Box(new Vector4(1, 0, 0, 0), new Vector4(0, 5, 5, 0)).IsValid(), false, 'Max.X < Min.X');
  assert.equal(new Box(new Vector4(0, 0, 0, 5), new Vector4(0, 0, 0, 1)).IsValid(), true, 'W is not part of the test');
  assert.equal(new Box(max, max).IsZeroSize(), true);
});
