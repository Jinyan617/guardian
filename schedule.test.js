// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: 2026 Jinyan617
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { computeNextInterval, anyAxisOver, shouldSkipTick, INTERVALS, HARD_MAX_MINUTES } = require('./schedule');

const day = { isNight: false };
const night = { isNight: true };
const urgent = { urgency: 'urgent', shouldAct: true };
const calm = { urgency: 'normal', shouldAct: false };
const aisayHit = { ok: true, integrated: true, hasMention: true };
const aisayNone = { ok: true, integrated: true, hasMention: false };

// ─────────────────────────── anyAxisOver ───────────────────────────
test('anyAxisOver：missing 到阈值(0.6) → true', () => {
  assert.equal(anyAxisOver({ missing: 0.6 }), true);
});
test('anyAxisOver：全在阈值下 → false', () => {
  assert.equal(anyAxisOver({ missing: 0.59, curiosity: 0.5, build: 0.7 }), false);
});
test('anyAxisOver：build 过线(0.8) → true', () => {
  assert.equal(anyAxisOver({ build: 0.85 }), true);
});
test('anyAxisOver：无 desire → false', () => {
  assert.equal(anyAxisOver(null), false);
});

// ─────────────────────── computeNextInterval ───────────────────────
test('a. 紧急（服务挂）→ 5，压倒一切', () => {
  assert.equal(computeNextInterval({ decision: urgent, time: day }), INTERVALS.URGENT);
});

test('a. 紧急即使在深夜、即使有 @ 仍是 5', () => {
  assert.equal(
    computeNextInterval({ decision: urgent, time: night, aisay: aisayHit, desire: { missing: 0.9 } }),
    INTERVALS.URGENT
  );
});

test('d. 深夜非紧急 → 120，压过有@/六轴过线', () => {
  assert.equal(
    computeNextInterval({ decision: calm, time: night, aisay: aisayHit, desire: { missing: 0.9 } }),
    INTERVALS.NIGHT
  );
});

test('b. 有 @ 未处理（非深夜）→ 15', () => {
  assert.equal(computeNextInterval({ decision: calm, time: day, aisay: aisayHit }), INTERVALS.ACTIVE);
});

test('c. 六轴任意过线（非深夜、无@）→ 15', () => {
  assert.equal(
    computeNextInterval({ decision: calm, time: day, aisay: aisayNone, desire: { missing: 0.7 } }),
    INTERVALS.ACTIVE
  );
});

test('aisay 接口挂了(ok:false)不算有@ → 不缩短到 15', () => {
  const out = computeNextInterval({ decision: calm, time: day, aisay: { ok: false, integrated: true, hasMention: false } });
  assert.equal(out, INTERVALS.NORMAL);
});

test('e. 正常无事 → 60', () => {
  assert.equal(computeNextInterval({ decision: calm, time: day, aisay: aisayNone, consecutiveSilent: 1 }), INTERVALS.NORMAL);
});

test('f. 连续静默逐步拉长：3→70, 4→80, 5→90, 10→90(封顶)', () => {
  const mk = (cs) => computeNextInterval({ decision: calm, time: day, aisay: aisayNone, consecutiveSilent: cs });
  assert.equal(mk(3), 70);
  assert.equal(mk(4), 80);
  assert.equal(mk(5), 90);
  assert.equal(mk(10), INTERVALS.IDLE_MAX); // 封顶 90
});

test('f. 连续静默但不足 3 次 → 仍是 60（不触发拉长）', () => {
  assert.equal(computeNextInterval({ decision: calm, time: day, aisay: aisayNone, consecutiveSilent: 2 }), INTERVALS.NORMAL);
});

test('f. 有@优先于静默拉长：静默很多次但有@ → 15', () => {
  assert.equal(computeNextInterval({ decision: calm, time: day, aisay: aisayHit, consecutiveSilent: 9 }), INTERVALS.ACTIVE);
});

// 边界：紧急恢复后回落
test('边界：服务恢复（urgent→normal）后间隔从 5 回落到 60', () => {
  assert.equal(computeNextInterval({ decision: urgent, time: day }), INTERVALS.URGENT);
  assert.equal(computeNextInterval({ decision: calm, time: day, aisay: aisayNone, consecutiveSilent: 0 }), INTERVALS.NORMAL);
});

// 边界：深夜切回白天
test('边界：深夜(120)切回白天正常态 → 60', () => {
  assert.equal(computeNextInterval({ decision: calm, time: night, aisay: aisayNone }), INTERVALS.NIGHT);
  assert.equal(computeNextInterval({ decision: calm, time: day, aisay: aisayNone }), INTERVALS.NORMAL);
});

// ─────────────────────────── shouldSkipTick ───────────────────────────
const T0 = Date.parse('2026-09-24T12:00:00Z');
const at = (mins) => T0 + mins * 60000;

test('gate：没算过 nextWakeupMinutes → 跑（false）', () => {
  assert.equal(shouldSkipTick({ lastWakeUp: new Date(T0).toISOString() }, at(1)), false);
});

test('gate：距上次 10min < 计划 60min → 跳过（true）', () => {
  const st = { lastWakeUp: new Date(T0).toISOString(), nextWakeupMinutes: 60 };
  assert.equal(shouldSkipTick(st, at(10)), true);
});

test('gate：距上次 70min ≥ 计划 60min → 跑（false）', () => {
  const st = { lastWakeUp: new Date(T0).toISOString(), nextWakeupMinutes: 60 };
  assert.equal(shouldSkipTick(st, at(70)), false);
});

test('gate：恰好到点（60==60）→ 跑（minutesSince<next 为假）', () => {
  const st = { lastWakeUp: new Date(T0).toISOString(), nextWakeupMinutes: 60 };
  assert.equal(shouldSkipTick(st, at(60)), false);
});

test('gate：ignore=true 强制跑', () => {
  const st = { lastWakeUp: new Date(T0).toISOString(), nextWakeupMinutes: 60 };
  assert.equal(shouldSkipTick(st, at(1), { ignore: true }), false);
});

test('gate 安全阀：超硬上限(130min)无条件跑，哪怕计划值被写坏成超大', () => {
  const st = { lastWakeUp: new Date(T0).toISOString(), nextWakeupMinutes: 99999 };
  assert.equal(shouldSkipTick(st, at(HARD_MAX_MINUTES + 1)), false);
});

test('gate 安全阀：坏 nextWakeupMinutes（NaN/0/负）→ 跑', () => {
  const base = { lastWakeUp: new Date(T0).toISOString() };
  assert.equal(shouldSkipTick({ ...base, nextWakeupMinutes: NaN }, at(1)), false);
  assert.equal(shouldSkipTick({ ...base, nextWakeupMinutes: 0 }, at(1)), false);
  assert.equal(shouldSkipTick({ ...base, nextWakeupMinutes: -5 }, at(1)), false);
});

test('gate 安全阀：没有 lastWakeUp → 跑', () => {
  assert.equal(shouldSkipTick({ nextWakeupMinutes: 60 }, at(1)), false);
});

test('gate 安全阀：时钟回拨（minutesSince<0）→ 跑', () => {
  const st = { lastWakeUp: new Date(at(100)).toISOString(), nextWakeupMinutes: 60 };
  assert.equal(shouldSkipTick(st, T0), false); // now 早于 lastWakeUp
});

test('gate 安全阀：state 为 null / 异常 → 跑，不抛', () => {
  assert.equal(shouldSkipTick(null, at(1)), false);
  assert.equal(shouldSkipTick(undefined, at(1)), false);
});
