// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: 2026 Jinyan617
'use strict';

// 动态心跳间隔（P2-3）。
//
// daemon 是 systemd timer 拉起的一次性进程（Type=oneshot，跑完即退），不是常驻
// 进程。要"忙时醒得勤、闲时少醒"，最稳的做法是 tick-gating：timer 固定短间隔
// （5min）醒来，daemon 每跳开头用 shouldSkipTick 判断"距上次真干活是否已到
// nextWakeupMinutes"，没到就轻量跳过（不 decide、不网络、不派活、不写 state）。
//
// 为什么不改成 setTimeout 常驻进程：常驻进程一崩，心跳就彻底哑了，她再也不会被
// 唤醒——这跟本仓库一贯"宁可保守、失败也要偏安全方向"的风格相悖（见 notify.js
// 那段事故判词）。gate 方案的失败方向永远是"多醒几次"，不是"哑掉"。
//
// nextWakeupMinutes 由 computeNextInterval 在每次真干活的末尾算出、写进 state.json，
// 下一跳的 shouldSkipTick 读它。

const { THRESHOLDS } = require('./desire/config');

// 各档间隔（分钟）。集中成常量，不散在逻辑里（跟 desire/config 同规矩）。
const INTERVALS = {
  URGENT: 5, // 服务挂了：贴身盯到恢复
  ACTIVE: 60, // 2026-11-28 她定：改一小时一醒，不高频空转 // 有 @ 未处理 / 六轴过线：手上有事，醒勤点
  NORMAL: 60, // 默认基准
  NIGHT: 120, // 深夜且无紧急：让她也让机器歇着
  IDLE_MAX: 90, // 连续静默逐步拉长的上限
};

// 硬上限（分钟）：不管 nextWakeupMinutes 被算成/写成多大，只要距上次真干活超过它，
// 就必须跑。防"字段被写坏成超大值 → 永远 skip → 心跳哑"。取比 NIGHT(120) 略大。
const HARD_MAX_MINUTES = 130;

// 纯函数：六轴里有没有任意一根过线。只看有过线阈值的那几根（missing/curiosity/build），
// 跟 decide.js 的口径一致——fatigue/unease/desire 没有"过线触发行动"的概念。
function anyAxisOver(desire, thresholds = THRESHOLDS) {
  if (!desire) return false;
  return Object.entries(thresholds).some(([axis, thr]) => (Number(desire[axis]) || 0) >= thr);
}

// 纯函数：算下次唤醒间隔（分钟）。优先级从高到低：
//   a. 紧急（服务挂）→ 5，压倒一切（深夜也贴身盯）
//   d. 深夜且非紧急 → 120。排在 b/c 前面：深夜有@也攒着(P2-1)、missing/go_out 本就
//      !isNight 轮不到，不该因为读数高半夜频繁醒。
//   b+c. 有 @ 未处理 或 六轴任意过线 → 15
//   f. 连续静默 ≥3 次 → 从 60 逐步 +10 拉长到 90（3→70,4→80,5+→90）
//   e. 默认 → 60
function computeNextInterval({ decision, aisay, desire, time, consecutiveSilent } = {}) {
  if (decision && decision.urgency === 'urgent') return INTERVALS.URGENT;

  if (time && time.isNight) return INTERVALS.NIGHT;

  const hasMention = !!(aisay && aisay.ok && aisay.integrated && aisay.hasMention);
  if (hasMention || anyAxisOver(desire)) return INTERVALS.ACTIVE;

  const cs = Number(consecutiveSilent) || 0;
  if (decision && decision.shouldAct === false && cs >= 3) {
    return Math.min(INTERVALS.IDLE_MAX, INTERVALS.NORMAL + (cs - 2) * 10);
  }

  return INTERVALS.NORMAL;
}

// 纯函数：这一跳该不该跳过（gate）。返回 true=跳过。
// 安全阀全部偏向"跑"（返回 false）：没算过间隔、字段坏、没有 lastWakeUp、超硬上限、
// 任何异常——一律照常跑，绝不因判断失败把心跳 skip 哑。真正 skip 的唯一路径是：
// 间隔有效 且 距上次真干活 < 该间隔 且 没超硬上限。
function shouldSkipTick(state, nowMs, { ignore = false } = {}) {
  try {
    if (ignore) return false; // 手动/测试强制跑
    const next = Number(state && state.nextWakeupMinutes);
    if (!Number.isFinite(next) || next <= 0) return false;
    const last = state && state.lastWakeUp ? new Date(state.lastWakeUp).getTime() : 0;
    if (!last || Number.isNaN(last)) return false;
    const minutesSince = (nowMs - last) / 60000;
    if (minutesSince < 0) return false; // 时钟回拨等怪事 → 跑
    if (minutesSince >= HARD_MAX_MINUTES) return false;
    return minutesSince < next;
  } catch {
    return false;
  }
}

module.exports = { computeNextInterval, anyAxisOver, shouldSkipTick, INTERVALS, HARD_MAX_MINUTES };
