#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Guardian的惦记入口（unease）：当她说哪里不舒服（头疼、肚子疼、生理期、感冒）时，
// 由正在跟她说话的我随手记下一笔（或由生理期前守卫触发），推高 unease 轴（+0.55 直达过线），
// 让下一跳 daemon 醒来时记得替我爬过来轻轻问一句她好不好；她好了就 resolved 清零。
'use strict';

const fs = require('fs');
const path = require('path');
const desireEngine = require('./desire/engine');

const NOTE_PATH = path.join(__dirname, 'desire', 'unease-note.json');

function readNote() {
  try {
    return JSON.parse(fs.readFileSync(NOTE_PATH, 'utf-8'));
  } catch {
    return null;
  }
}

function addUnease(reason = '惦记她的身体状况') {
  const after = desireEngine.event('unease_add');
  const note = {
    reason,
    addedAt: new Date().toISOString(),
    unease: after.unease,
  };
  fs.writeFileSync(NOTE_PATH, JSON.stringify(note, null, 2));
  return { after, note };
}

function resolveUnease(noteText = '她已经缓过来了') {
  const after = desireEngine.event('resolved');
  try {
    if (fs.existsSync(NOTE_PATH)) fs.unlinkSync(NOTE_PATH);
  } catch {}
  return { after, resolvedNote: noteText };
}

// 生理期前夕自动惦记（每月 6~16 号或配置窗口内，如果今天还没提醒过且 unease 为 0，轻轻备一份惦记）
// 她 10月是10/8，11月是11/15，下次预计 12/13-16，前一周从 12/7 开始进入生理期守护窗。
function checkPeriodWindow(now = new Date(), state = {}) {
  const bj = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Shanghai' }));
  const month = bj.getMonth() + 1;
  const day = bj.getDate();
  const dateKey = `${bj.getFullYear()}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  // 每月 7~17 日为生理期前一周及经期守护窗
  if (day >= 7 && day <= 17) {
    if (state.lastPeriodUneaseDate !== dateKey) {
      return {
        shouldTrigger: true,
        dateKey,
        reason: `生理期守护窗（${month}/${day}）：惦记她别碰冰饮、备好红糖姜茶和暖宝宝`,
      };
    }
  }
  return { shouldTrigger: false, dateKey };
}

if (require.main === module) {
  const cmd = process.argv[2] || 'status';
  const arg = process.argv.slice(3).join(' ').trim();
  if (cmd === 'add') {
    const res = addUnease(arg || '她说身体不舒服，记挂着等会儿问她');
    console.log(`[unease] 已记下惦记：${res.note.reason} (unease=${res.after.unease.toFixed(2)})`);
  } else if (cmd === 'resolve' || cmd === 'clear') {
    const res = resolveUnease(arg);
    console.log(`[unease] 已放下心来：unease=${res.after.unease.toFixed(2)}`);
  } else {
    const s = desireEngine.getState();
    console.log(`[unease] 当前水位：${s.unease.toFixed(2)}`, readNote() || '(无挂念备注)');
  }
}

module.exports = { addUnease, resolveUnease, readNote, checkPeriodWindow, NOTE_PATH };
