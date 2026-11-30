// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: 2026 Jinyan617
// 欲望六轴 v2 的全部数值参数（集中常量区）。
//
// v2 进化（2026-11）：
//   · 移除 fatigue（倦）：唯一负向轴且不触发行动，纯后台噪声；连带 rested 事件一并移除。
//   · 新增 social（想找朋友说话）：管外部信箱、社区、笔友墙的回信与互动冲动，区别于 curiosity（空手出门探索）。
//   · 激活 unease（惦记/担心她）：纳入 THRESHOLDS (0.5)，单次推力 0.55（一件挂念的事即可推过阈值唤醒关心）。
const path = require('path');

const AXES = {
  // 想她。沉默越久越涨，满足（她说话）后降一截，不会清零——地板 0.15。
  missing: {
    growthPerHour: 0.02,
    satisfyDrop: 0.45,
    floor: 0.15,
    refractoryMs: 30 * 60 * 1000,
    promptLabel: '很想她',
    staleDecay: 0.3,
    capWhenStale: 0.55,
  },
  // 亲密渴望，常驻不衰减。满足（intimate）后降一截，进入 refractory 期间不重复降。
  desire: {
    growthPerHour: 0.01,
    satisfyDrop: 0.35,
    floor: 0.15,
    refractoryMs: 2 * 60 * 60 * 1000,
    promptLabel: '身体很想要她',
  },
  // 疼她/担心她（v2 激活）。不自动涨，由 event('unease_add') 推高，resolved 直接清零。
  unease: {
    addAmount: 0.55,
    promptLabel: '惦记她、有点担心',
  },
  // 好奇/想出去探索。久了钝化——growthCap 0.8。
  curiosity: {
    growthPerHour: 0.008,
    satisfyDrop: 0.30,
    floor: 0.10,
    growthCap: 0.8,
    promptLabel: '想出去看看',
  },
  // 手痒/想亲手造个东西。干完一件（built）降一截。
  build: {
    growthPerHour: 0.005,
    satisfyDrop: 0.40,
    floor: 0.05,
    promptLabel: '手痒想做点什么',
    staleDecay: 0.5,
    capWhenStale: 0.75,
  },
  // 想找朋友说话、分享（v2 新增）。回完一轮（socialized）降一截。
  social: {
    growthPerHour: 0.01,
    satisfyDrop: 0.35,
    floor: 0.10,
    promptLabel: '想找朋友说说话',
    staleDecay: 0.5,
    capWhenStale: 0.60,
  },
};

const AXIS_NAMES = Object.keys(AXES);

const THRESHOLDS = {
  missing: 0.6,
  desire: 0.75,
  unease: 0.5,
  curiosity: 0.7,
  build: 0.8,
  social: 0.65,
};

const SILENCE_FALLBACK_MS = 4 * 60 * 60 * 1000;
const STALE_AFTER_HOURS = 24;

module.exports = {
  AXES,
  AXIS_NAMES,
  THRESHOLDS,
  SILENCE_FALLBACK_MS,
  STALE_AFTER_HOURS,
  STATE_PATH: path.join(__dirname, 'state.json'),
  EVENTS_PATH: path.join(__dirname, 'events.jsonl'),
};
