'use strict';

/**
 * ============================================================
 *  Taylor Swift Eras 大富翁 · 后端服务
 *  Node.js + Express + Socket.IO
 *  房间数据全部保存在内存里：服务器重启 → 房间清空（这是有意为之的简化）
 * ============================================================
 */

const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');

const PORT = process.env.PORT || 3000;

/* ============================================================
 * 【可修改区 1】全局规则数值
 * 想调难度、经济节奏，只改这里就够了
 * ============================================================ */
const RULES = {
  startMoney: 1500, // 开局资金
  passGoBonus: 200, // 经过起点（Eras Tour 开场）奖励
  jailFine: 100, // 保释金
  maxJailTurns: 3, // 最多被困几回合后强制保释
  maxPlayers: 4, // 单房间玩家上限
  minPlayers: 2, // 最少几人可开局
  mortgageInterest: 0.1, // 赎回利息（10%）
  houseCostFactor: 0.6, // 每级升级费 = 地价 × 该系数
  mortgageFactor: 0.5, // 抵押可得现金 = 地价 × 该系数
  maxHouses: 5, // 0~4 栋房子，5 = Encore 场馆
  // 租金倍数：[无房, 1房, 2房, 3房, 4房, Encore]
  // 规则要求：基础租金 ≥ 售价的 50%，之后每升一级同步抬高档次
  //   售价 100 → 50 / 85 / 125 / 175 / 240 / 320
  //   售价 320 → 160 / 270 / 400 / 560 / 770 / 1020（按 5 取整）
  rentFactors: [0.5, 0.85, 1.25, 1.75, 2.4, 3.2],
  // 功能型地产的「使用费」= 售价 × 该系数（不可升级，等级固定）
  specialRentFactor: 0.5,
  // 功能地产「电台点播」的版税分红：落到该格时全场每人从银行领到的钱
  radioDividend: 30,
  // 自动回合流转：结算完成后等待多少毫秒自动交给下一位（0 = 立即）
  // 可用环境变量 AUTO_ADVANCE_MS 覆盖（例如自测时设 0 加速）
  autoAdvanceMs: Number.isFinite(Number(process.env.AUTO_ADVANCE_MS))
    ? Number(process.env.AUTO_ADVANCE_MS)
    : 1500,
};

/* ============================================================
 * 【可修改区 2】专辑（地产分组）—— 同一组集齐才能盖房
 * ============================================================ */
const GROUPS = {
  speaknow: { label: 'Speak Now', color: '#8e5cd9' },
  red: { label: 'Red', color: '#c0392b' },
  n1989: { label: '1989', color: '#4aa3df' },
  debut: { label: 'Taylor Swift', color: '#6fc7a8' },
  fearless: { label: 'Fearless', color: '#e0b53c' },
  reputation: { label: 'reputation', color: '#33333d' },
  lover: { label: 'Lover', color: '#ff8fc7' },
  folklore: { label: 'folklore', color: '#94a396' },
  evermore: { label: 'evermore', color: '#b07d4b' },
  midnights: { label: 'Midnights', color: '#3c4f8f' },
  ttpd: { label: 'TTPD', color: '#d8cfc0' },
  // 功能型地产统一用这一套配色（各自独立，凑不成「全套」）
  special: { label: '功能地产', color: '#b07cff' },
};

/* ============================================================
 * 【可修改区 3】棋盘 36 格（10×10 外圈，每边 9 格）
 * 顺序：从起点（右下角）出发，沿棋盘逆时针一圈
 * 每格 type 可选：go / property / event / jail / parking / gotojail
 * 地产价格 price 直接改数字即可（租金、升级费、抵押额会自动按系数算）
 * ============================================================ */
const BOARD_SPEC = [
  /* 0 */{ type: 'go', name: 'Eras Tour 开场', short: '开场' },
  /* 1 */{ type: 'property', group: 'speaknow', name: 'Enchanted', short: 'Ench.', price: 100 },
  /* 2 */{ type: 'property', group: 'speaknow', name: 'Long Live', short: 'Long Live', price: 100 },
  /* 3 */{ type: 'property', group: 'red', name: 'All Too Well', price: 120 },
  /* 4 */{ type: 'special', kind: 'merch', name: '周边摊位 Merch Booth', short: '周边', icon: '🛍️', price: 140 },
  /* 5 */{ type: 'property', group: 'red', name: 'I Knew You Were Trouble', short: 'Trouble', price: 120 },
  /* 6 */{ type: 'property', group: 'n1989', name: 'Blank Space', short: 'Blank Sp.', price: 140 },
  /* 7 */{ type: 'event', name: 'Era 事件卡', short: 'Era 事件' },
  /* 8 */{ type: 'property', group: 'n1989', name: 'Style', price: 140 },
  /* 9 */{ type: 'jail', name: '后台等候', short: '后台' },
  /* 10 */{ type: 'property', group: 'debut', name: 'Tim McGraw', short: 'Tim McG.', price: 160 },
  /* 11 */{ type: 'property', group: 'debut', name: 'Our Song', price: 160 },
  /* 12 */{ type: 'special', kind: 'vip', name: 'VIP 通道', short: 'VIP', icon: '🎫', price: 180 },
  /* 13 */{ type: 'property', group: 'fearless', name: 'Love Story', price: 180 },
  /* 14 */{ type: 'property', group: 'fearless', name: 'You Belong With Me', short: 'You Belong', price: 180 },
  /* 15 */{ type: 'event', name: 'Era 事件卡', short: 'Era 事件' },
  /* 16 */{ type: 'property', group: 'reputation', name: 'Look What You Made Me Do', short: 'LWYMMD', price: 200 },
  /* 17 */{ type: 'property', group: 'reputation', name: 'Delicate', short: 'Delic.', price: 200 },
  /* 18 */{ type: 'parking', name: 'Soundcheck 休息室', short: '休息室' },
  /* 19 */{ type: 'property', group: 'lover', name: 'Cruel Summer', short: 'Cruel Sum.', price: 220 },
  /* 20 */{ type: 'property', group: 'lover', name: 'Lover', price: 220 },
  /* 21 */{ type: 'special', kind: 'festival', name: '音乐节主舞台', short: '音乐节', icon: '🎪', price: 240 },
  /* 22 */{ type: 'property', group: 'folklore', name: 'cardigan', short: 'cardi.', price: 240 },
  /* 23 */{ type: 'property', group: 'folklore', name: 'the 1', price: 240 },
  /* 24 */{ type: 'event', name: 'Era 事件卡', short: 'Era 事件' },
  /* 25 */{ type: 'property', group: 'evermore', name: 'willow', price: 260 },
  /* 26 */{ type: 'property', group: 'evermore', name: 'champagne problems', short: 'champ.', price: 260 },
  /* 27 */{ type: 'gotojail', name: '被请下台', short: '下台' },
  /* 28 */{ type: 'property', group: 'midnights', name: 'Lavender Haze', short: 'Lav. Haze', price: 300 },
  /* 29 */{ type: 'property', group: 'midnights', name: 'Anti-Hero', price: 300 },
  /* 30 */{ type: 'special', kind: 'radio', name: '电台点播 Radio Request', short: '电台', icon: '📻', price: 280 },
  /* 31 */{ type: 'property', group: 'midnights', name: 'Karma', price: 300 },
  /* 32 */{ type: 'property', group: 'ttpd', name: 'Fortnight', short: 'Fortn.', price: 320 },
  /* 33 */{ type: 'event', name: 'Era 事件卡', short: 'Era 事件' },
  /* 34 */{ type: 'property', group: 'ttpd', name: 'So Long, London', short: 'So Long', price: 320 },
  /* 35 */{ type: 'property', group: 'ttpd', name: 'The Alchemy', short: 'Alchemy', price: 320 },
];

/* 【可修改区 3-b】功能型地产的特殊机制说明（价格在上面 BOARD_SPEC 里改）
 *   merch    周边摊位：付租金给主人时，主人额外从银行领到等额加码（收双份）
 *   vip      VIP 通道：付完租金后，付款方获得 1 次「额外掷骰」（本回合可掷两次）
 *   festival 音乐节主舞台：付完租金后，付款方再抽一张 Era 事件卡
 *   radio    电台点播：付完租金后，全场每位玩家从银行领 $RULES.radioDividend 版税
 */
const SPECIAL_INFO = {
  merch: { tag: '收租双倍', desc: '周边摊位：你走到这里要付使用费，主人还会从银行拿到等额加码。' },
  vip: { tag: '额外掷骰', desc: 'VIP 通道：付完使用费，你可以立刻再掷一次骰子。' },
  festival: { tag: '触发事件', desc: '音乐节主舞台：付完使用费，还要抽一张 Era 事件卡。' },
  radio: { tag: '全场分红', desc: '电台点播：付完使用费，全场每位玩家从银行领 $30 版税。' },
};

/* ============================================================
 * 【可修改区 4】Era 事件卡文案 & 效果
 * effect 类型：
 *   money:  { amount: 正数=收入 / 负数=支出 }
 *   moveTo: { tile: 目标格索引, collectGo: true 表示路过起点给钱 }
 *   moveBy: { steps: 相对步数（正数前进） }
 *   jail:   直接进监狱
 *   jailCard: 获得一张「免狱卡」
 *   collectAll: { amount } 每位其他玩家给你钱
 *   payAll:     { amount } 你给每位其他玩家钱
 * ============================================================ */
const EVENT_CARDS = [
  { text: '售罄的体育场！门票分红到账，收入 $200。', effect: { type: 'money', amount: 200 } },
  { text: '巡演大巴抛锚在路上，维修支出 $120。', effect: { type: 'money', amount: -120 } },
  { text: '你在后台撞见偶像，激动到忘记还钱——支出 $80。', effect: { type: 'money', amount: -80 } },
  { text: '《1989》重录版冲上榜首，版税收入 $150。', effect: { type: 'money', amount: 150 } },
  { text: '粉丝在体育场外搭帐篷排队，卖周边净赚 $90。', effect: { type: 'money', amount: 90 } },
  { text: 'Grammy 之夜拿下年度专辑，赞助商追加 $250。', effect: { type: 'money', amount: 250 } },
  { text: '造型师罢工，紧急采购演出服，支出 $100。', effect: { type: 'money', amount: -100 } },
  { text: 'Secret Song 环节太感人，全场加演，收入 $60。', effect: { type: 'money', amount: 60 } },
  { text: '直接被送回「后台等候」反省。', effect: { type: 'jail' } },
  { text: '工作人员递给你一张「免狱卡」，收好它。', effect: { type: 'jailCard' } },
  { text: '舞台升降台出故障，你滑回了 Eras Tour 开场。', effect: { type: 'moveTo', tile: 0, collectGo: true } },
  { text: '临时加场，直接前往「Lavender Haze」所在的 Midnights 舞台。', effect: { type: 'moveTo', tile: 28, collectGo: true } },
  { text: '被邀请返场 Encore，前进 3 格。', effect: { type: 'moveBy', steps: 3 } },
  { text: '走错通道，后退 3 格。', effect: { type: 'moveBy', steps: -3 } },
  { text: '全场大合唱，其他三位歌手各付你 $50 的致敬费。', effect: { type: 'collectAll', amount: 50 } },
  { text: '你请全组喝咖啡，给每位其他玩家 $50。', effect: { type: 'payAll', amount: 50 } },
  { text: '周边摊位爆单，收入 $180。', effect: { type: 'money', amount: 180 } },
  { text: '设备超时罚款，支出 $150。', effect: { type: 'money', amount: -150 } },
  { text: '被狗仔拍到素颜，公关费 $70。', effect: { type: 'money', amount: -70 } },
  { text: '流媒体播放量破纪录，分成 $220。', effect: { type: 'money', amount: 220 } },
];

/* ============================================================
 * 以下为游戏本体逻辑（一般不需要改）
 * ============================================================ */

/** 生成完整棋盘数据（含租金表） */
function buildBoard() {
  return BOARD_SPEC.map((spec, id) => {
    /* 功能型地产：可买、可抵押、可交易，但不能盖房，使用费固定为售价的 specialRentFactor */
    if (spec.type === 'special') {
      const price = spec.price;
      const fee = Math.round((price * RULES.specialRentFactor) / 5) * 5;
      return {
        id,
        ...spec,
        group: 'special',
        groupLabel: GROUPS.special.label,
        color: GROUPS.special.color,
        rent: [fee, fee, fee, fee, fee, fee], // 等级固定，长度保持 6 兼容前端
        houseCost: 0,
        upgradeable: false,
        mortgageValue: Math.round((price * RULES.mortgageFactor) / 5) * 5,
        tag: (SPECIAL_INFO[spec.kind] || {}).tag || '',
        desc: (SPECIAL_INFO[spec.kind] || {}).desc || '',
      };
    }
    if (spec.type !== 'property') {
      return { id, ...spec };
    }
    const price = spec.price;
    const rent = RULES.rentFactors.map((f) => Math.round((price * f) / 5) * 5);
    return {
      id,
      ...spec,
      groupLabel: GROUPS[spec.group].label,
      color: GROUPS[spec.group].color,
      rent,
      houseCost: Math.round((price * RULES.houseCostFactor) / 5) * 5,
      mortgageValue: Math.round((price * RULES.mortgageFactor) / 5) * 5,
      upgradeable: true,
    };
  });
}

const BOARD = buildBoard();
const BOARD_SIZE = BOARD.length;
const JAIL_ID = BOARD.findIndex((t) => t.type === 'jail'); // 后台等候（监狱）所在格
const GO_ID = BOARD.findIndex((t) => t.type === 'go');
const GROUP_TILES = BOARD.reduce((acc, t) => {
  if (t.type === 'property') {
    acc[t.group] = acc[t.group] || [];
    acc[t.group].push(t.id);
  }
  return acc;
}, {});

/** 是否可被玩家持有：普通地产 + 功能型地产（功能地产不可升级） */
const isOwnable = (t) => !!t && (t.type === 'property' || t.type === 'special');

const PLAYER_COLORS = ['#ff5d8f', '#4cc9f0', '#ffd166', '#8ef6b6'];
const TOKEN_LABELS = ['1', '2', '3', '4'];

/** 所有房间：roomCode -> room */
const rooms = new Map();
/** socket.id -> roomCode */
const socketRoom = new Map();

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  pingInterval: 10000,
  pingTimeout: 20000,
  maxHttpBufferSize: 1e6,
});

app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));

/* 素材兜底：正常应放在 public/ 下；若误放在项目根目录，这里也能命中，
   避免出现"文件明明有、页面却没声/没背景"的排查困难。 */
['opalite.mp3', 'background.jpg'].forEach((file) => {
  app.get('/' + file, (req, res, next) => {
    res.sendFile(path.join(__dirname, file), (err) => {
      if (err) next();
    });
  });
});
app.get('/healthz', (req, res) => {
  res.json({ ok: true, rooms: rooms.size, uptime: process.uptime() });
});

// 前端需要的静态棋盘配置（改名/改价只需改上面的 BOARD_SPEC 与 GROUPS）
app.get('/api/board', (req, res) => {
  res.json({ board: BOARD, groups: GROUPS, rules: RULES });
});

/* ---------------------------- 工具函数 ---------------------------- */

function makeCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code;
  do {
    code = '';
    for (let i = 0; i < 4; i += 1) code += chars[Math.floor(Math.random() * chars.length)];
  } while (rooms.has(code));
  return code;
}

function createRoom(hostId, hostName) {
  const code = makeCode();
  const room = {
    code,
    hostId,
    players: [],
    started: false,
    turn: 0,
    phase: 'lobby', // lobby | awaitRoll | awaitBuy | awaitEnd | over
    dice: [1, 1],
    doubles: 0,
    tiles: BOARD.map((t) => (isOwnable(t) ? { owner: null, houses: 0, mortgaged: false } : null)),
    log: [],
    pendingBuy: null, // { playerId, tileId }
    debt: null, // { playerId, amount, creditorId }
    trade: null, // { fromId, toId, offerMoney, offerProps, requestMoney, requestProps }
    winnerId: null,
    lastEvent: null,
  };
  rooms.set(code, room);
  addPlayer(room, hostId, hostName);
  return room;
}

function addPlayer(room, id, name) {
  const used = room.players.map((p) => p.color);
  const color = PLAYER_COLORS.find((c) => !used.includes(c)) || PLAYER_COLORS[0];
  const idx = PLAYER_COLORS.indexOf(color);
  const player = {
    id,
    name: String(name || 'Player').slice(0, 12),
    color,
    token: TOKEN_LABELS[idx] || '1',
    money: RULES.startMoney,
    pos: 0,
    inJail: false,
    jailTurns: 0,
    jailCards: 0,
    bankrupt: false,
    connected: true,
  };
  room.players.push(player);
  return player;
}

function pushLog(room, text) {
  room.log.push({ t: Date.now(), text });
  if (room.log.length > 80) room.log.shift();
}

function playerOf(room, id) {
  return room.players.find((p) => p.id === id) || null;
}

function currentPlayer(room) {
  return room.players[room.turn] || null;
}

function alivePlayers(room) {
  return room.players.filter((p) => !p.bankrupt);
}

function tilesOf(room, playerId) {
  return room.tiles.map((t, i) => (t && t.owner === playerId ? i : -1)).filter((i) => i >= 0);
}

function ownsWholeGroup(room, playerId, group) {
  return (GROUP_TILES[group] || []).every((id) => room.tiles[id].owner === playerId);
}

function groupHasMortgage(room, group) {
  return (GROUP_TILES[group] || []).some((id) => room.tiles[id].mortgaged);
}

/** 当前可抵押变现总额 */
function mortgageCapacity(room, player) {
  return tilesOf(room, player.id).reduce((sum, id) => {
    const st = room.tiles[id];
    if (st.mortgaged) return sum;
    return sum + BOARD[id].mortgageValue;
  }, 0);
}

function publicState(room) {
  return {
    code: room.code,
    hostId: room.hostId,
    started: room.started,
    turn: room.turn,
    phase: room.phase,
    dice: room.dice,
    tiles: room.tiles,
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      token: p.token,
      money: p.money,
      pos: p.pos,
      inJail: p.inJail,
      jailCards: p.jailCards,
      bonusRolls: p.bonusRolls || 0,
      bankrupt: p.bankrupt,
      connected: p.connected,
      props: tilesOf(room, p.id),
    })),
    pendingBuy: room.pendingBuy,
    debt: room.debt,
    trade: room.trade,
    winnerId: room.winnerId,
    lastEvent: room.lastEvent,
    advanceAt: room.advanceAt || null, // 服务端排定的「下一位」时间戳
    autoAdvanceMs: RULES.autoAdvanceMs,
    log: room.log.slice(-40),
  };
}

function broadcast(room) {
  io.to(room.code).emit('state', publicState(room));
}

function sendState(socket, room) {
  socket.emit('state', publicState(room));
}

/* ---------------------------- 金钱与债务 ---------------------------- */

/**
 * 尝试付款。成功返回 true；资金不足则进入「债务状态」，返回 false。
 */
function pay(room, player, amount, creditor) {
  if (amount <= 0) return true;
  if (player.money >= amount) {
    player.money -= amount;
    if (creditor && creditor.id !== player.id) creditor.money += amount;
    return true;
  }
  room.debt = {
    playerId: player.id,
    amount,
    creditorId: creditor && creditor.id !== player.id ? creditor.id : null,
  };
  pushLog(room, `${player.name} 资金不足，需抵押资产变现（欠 $${amount}）`);
  const capacity = player.money + mortgageCapacity(room, player);
  if (capacity < amount) {
    pushLog(room, `${player.name} 已无力偿还，宣告破产`);
    declareBankrupt(room, player, creditor && creditor.id !== player.id ? creditor : null);
  }
  return false;
}

function settleDebtIfPossible(room) {
  if (!room.debt) return;
  const player = playerOf(room, room.debt.playerId);
  if (!player || player.bankrupt) {
    room.debt = null;
    return;
  }
  if (player.money >= room.debt.amount) {
    const creditor = room.debt.creditorId ? playerOf(room, room.debt.creditorId) : null;
    player.money -= room.debt.amount;
    if (creditor && !creditor.bankrupt) creditor.money += room.debt.amount;
    pushLog(room, `${player.name} 付清 $${room.debt.amount}`);
    room.debt = null;
    scheduleAdvance(room); // 债务清掉后，回合尾声的自动推进重新排上
  }
}

function declareBankrupt(room, player, creditor) {
  player.bankrupt = true;
  const owned = tilesOf(room, player.id);
  owned.forEach((id) => {
    const st = room.tiles[id];
    if (creditor) {
      st.owner = creditor.id;
      st.houses = Math.max(0, st.houses - 0); // 房屋随之转移
    } else {
      st.owner = null;
      st.houses = 0;
      st.mortgaged = false;
    }
  });
  if (creditor) creditor.money += player.money;
  player.money = 0;
  player.jailCards = 0;
  room.debt = null;
  room.pendingBuy = null;
  room.trade = null;
  pushLog(room, `💀 ${player.name} 破产出局`);

  const alive = alivePlayers(room);
  if (alive.length <= 1) {
    room.phase = 'over';
    room.winnerId = alive[0] ? alive[0].id : null;
    if (alive[0]) pushLog(room, `🏆 ${alive[0].name} 成为最后的 Era 传奇！`);
  } else if (currentPlayer(room) === player) {
    advanceTurn(room);
  }
}

/* ---------------------------- 回合推进 ---------------------------- */

function advanceTurn(room) {
  clearAdvanceTimer(room);
  room.doubles = 0;
  room.pendingBuy = null;
  room.debt = null;
  room.lastEvent = null;
  if (room.phase === 'over') return;
  const n = room.players.length;
  for (let k = 1; k <= n; k += 1) {
    const idx = (room.turn + k) % n;
    if (!room.players[idx].bankrupt) {
      room.turn = idx;
      break;
    }
  }
  room.phase = 'awaitRoll';
}

/* ---------------------------- 自动回合流转 ----------------------------
 * 设计：不再有「结束回合」按钮。玩家掷骰 → 移动 → 落格结算（买地/租金/事件）
 *       → 所有待决定事项处理完 → 服务端延时 autoAdvanceMs 后自动切下一位。
 * 注意：有债务 / 待买地 / 待回应交易时不推进，等处理完再推进。
 * -------------------------------------------------------------------- */
function clearAdvanceTimer(room) {
  if (room._advanceTimer) {
    clearTimeout(room._advanceTimer);
    room._advanceTimer = null;
  }
  room.advanceAt = null;
}

function canAutoAdvance(room) {
  return (
    !!room.started &&
    room.phase === 'awaitEnd' &&
    !room.debt &&
    !room.pendingBuy &&
    !room.trade
  );
}

/** 排定「延时自动交给下一位」；条件不满足就先不排 */
function scheduleAdvance(room) {
  clearAdvanceTimer(room);
  if (!canAutoAdvance(room)) return;
  const delay = Math.max(0, RULES.autoAdvanceMs);
  room.advanceAt = Date.now() + delay;
  room._advanceTimer = setTimeout(() => {
    room._advanceTimer = null;
    room.advanceAt = null;
    if (!canAutoAdvance(room)) return; // 期间又进入买地/债务/交易，等处理完再说
    advanceTurn(room);
    broadcast(room);
  }, delay);
}

/** 本回合走到尾声：进入 awaitEnd 并自动排下一位 */
function endTurnAuto(room) {
  if (room.phase === 'over') return;
  room.phase = 'awaitEnd';
  scheduleAdvance(room);
}

/* ---------------------------- 移动与落格 ---------------------------- */

function moveTo(room, player, target, collectGo) {
  const from = player.pos;
  if (collectGo && target < from) {
    player.money += RULES.passGoBonus;
    pushLog(room, `${player.name} 经过 Eras Tour 开场，领到 $${RULES.passGoBonus}`);
  }
  player.pos = target;
  return target;
}

function moveBy(room, player, steps) {
  const from = player.pos;
  let target = (from + steps) % BOARD_SIZE;
  if (target < 0) target += BOARD_SIZE;
  if (steps > 0 && from + steps >= BOARD_SIZE) {
    player.money += RULES.passGoBonus;
    pushLog(room, `${player.name} 经过 Eras Tour 开场，领到 $${RULES.passGoBonus}`);
  }
  player.pos = target;
  return target;
}

function sendToJail(room, player) {
  player.pos = JAIL_ID;
  player.inJail = true;
  player.jailTurns = 0;
  pushLog(room, `${player.name} 被请进「后台等候」（监狱）`);
  endTurnAuto(room);
}

function resolveTile(room, player) {
  const tile = BOARD[player.pos];
  const st = room.tiles[player.pos];
  // lastEvent 会广播给所有人，前端靠 at 去重后弹提示（租金、买地、事件卡…）
  room.lastEvent = { tileId: tile.id, at: Date.now(), text: '' };

  if (tile.type === 'property') {
    if (!st.owner) {
      room.pendingBuy = { playerId: player.id, tileId: tile.id };
      room.phase = 'awaitBuy';
      Object.assign(room.lastEvent, {
        kind: 'land',
        tileName: tile.name,
        price: tile.price,
        text: `${tile.name} 暂无主人，可以买下它`,
      });
      return;
    }
    if (st.owner === player.id) {
      room.lastEvent.kind = 'own';
      room.lastEvent.text = `回到自己的《${tile.name}》舞台`;
      return;
    }
    if (st.mortgaged) {
      room.lastEvent.kind = 'mortgaged';
      room.lastEvent.text = `${tile.name} 正在抵押中，本次不收租`;
      pushLog(room, `${tile.name} 已抵押，${player.name} 无需付租`);
      return;
    }
    const owner = playerOf(room, st.owner);
    if (!owner || owner.bankrupt) return;
    const rent = tile.rent[st.houses] || 0;
    pushLog(room, `${player.name} 落到 ${tile.name}，向 ${owner.name} 支付租金 $${rent}`);
    // 租金：服务端自动扣款并转给地产所有者（资金不足会进入债务流程）
    Object.assign(room.lastEvent, {
      kind: 'rent',
      tier: st.houses,
      amount: rent,
      tileName: tile.name,
      fromId: player.id,
      fromName: player.name,
      toId: owner.id,
      toName: owner.name,
      toColor: owner.color,
      text: `支付租金 $${rent} 给 ${owner.name}`,
    });
    pay(room, player, rent, owner);
    return;
  }

  /* ---------- 功能型地产：固定使用费 + 各自的特殊机制 ---------- */
  if (tile.type === 'special') {
    if (!st.owner) {
      room.pendingBuy = { playerId: player.id, tileId: tile.id };
      room.phase = 'awaitBuy';
      Object.assign(room.lastEvent, {
        kind: 'land',
        tileName: tile.name,
        price: tile.price,
        text: `${tile.name} 暂无主人，可以买下它`,
      });
      return;
    }
    if (st.owner === player.id) {
      room.lastEvent.kind = 'own';
      room.lastEvent.text = `回到自己的「${tile.name}」，设备已在待机`;
      return;
    }
    if (st.mortgaged) {
      room.lastEvent.kind = 'mortgaged';
      room.lastEvent.text = `${tile.name} 正在抵押中，本次不收使用费`;
      pushLog(room, `${tile.name} 已抵押，${player.name} 免费使用`);
      return;
    }
    const spOwner = playerOf(room, st.owner);
    if (!spOwner || spOwner.bankrupt) return;
    const fee = tile.rent[0] || 0;
    pushLog(room, `${player.name} 使用 ${tile.name}，支付使用费 $${fee} 给 ${spOwner.name}`);
    Object.assign(room.lastEvent, {
      kind: 'rent',
      tier: 0,
      amount: fee,
      tileName: tile.name,
      fromId: player.id,
      fromName: player.name,
      toId: spOwner.id,
      toName: spOwner.name,
      toColor: spOwner.color,
      text: `支付「${tile.name}」使用费 $${fee} 给 ${spOwner.name}`,
    });
    pay(room, player, fee, spOwner);
    if (room.debt) return; // 欠费先走债务流程，效果等付清再说

    if (tile.kind === 'merch') {
      // 周边摊位：主人额外从银行拿到等额加码（收双份）
      spOwner.money += fee;
      pushLog(room, `🛍️ 周边摊位大卖，${spOwner.name} 从银行额外获得 $${fee}`);
    } else if (tile.kind === 'vip') {
      // VIP 通道：付款方本回合可再掷一次
      player.bonusRolls = (player.bonusRolls || 0) + 1;
      pushLog(room, `🎫 ${player.name} 走 VIP 通道，本回合可以再掷一次骰子`);
    } else if (tile.kind === 'radio') {
      // 电台点播：全场分红
      room.players.forEach((p) => {
        if (!p.bankrupt) p.money += RULES.radioDividend;
      });
      pushLog(room, `📻 电台点播分成，全场每人领到 $${RULES.radioDividend}`);
    } else if (tile.kind === 'festival') {
      // 音乐节主舞台：现场人多，再抽一张 Era 事件卡
      pushLog(room, `🎪 ${player.name} 在音乐节主舞台被人潮推着走，随机触发事件`);
      drawEvent(room, player);
    }
    return;
  }

  if (tile.type === 'event') {
    drawEvent(room, player);
    return;
  }

  if (tile.type === 'gotojail') {
    sendToJail(room, player);
    return;
  }

  if (tile.type === 'go') {
    player.money += RULES.passGoBonus;
    room.lastEvent.kind = 'go';
    room.lastEvent.amount = RULES.passGoBonus;
    pushLog(room, `${player.name} 停在起点，额外领到 $${RULES.passGoBonus}`);
  }
}

/* ---------------------------- 事件卡 ---------------------------- */

function drawEvent(room, player) {
  const card = EVENT_CARDS[Math.floor(Math.random() * EVENT_CARDS.length)];
  pushLog(room, `🎴 ${player.name} 抽到：${card.text}`);
  room.lastEvent = { tileId: player.pos, at: Date.now(), text: card.text, card: true, kind: 'card' };
  const e = card.effect;

  if (e.type === 'money') {
    if (e.amount >= 0) {
      player.money += e.amount;
    } else {
      pay(room, player, -e.amount, null);
    }
    return;
  }
  if (e.type === 'jail') {
    sendToJail(room, player);
    return;
  }
  if (e.type === 'jailCard') {
    player.jailCards += 1;
    return;
  }
  if (e.type === 'moveTo') {
    moveTo(room, player, e.tile, e.collectGo);
    resolveTile(room, player);
    return;
  }
  if (e.type === 'moveBy') {
    moveBy(room, player, e.steps);
    resolveTile(room, player);
    return;
  }
  if (e.type === 'collectAll') {
    room.players.forEach((p) => {
      if (p.id === player.id || p.bankrupt) return;
      if (p.money >= e.amount) {
        p.money -= e.amount;
        player.money += e.amount;
      } else {
        pay(room, p, e.amount, player);
      }
    });
    return;
  }
  if (e.type === 'payAll') {
    room.players.forEach((p) => {
      if (p.id === player.id || p.bankrupt) return;
      pay(room, player, e.amount, p);
    });
  }
}

/* ---------------------------- 掷骰与主流程 ---------------------------- */

/**
 * 落格处理完之后的收尾：决定是「再掷一次」还是「可以结束回合」
 * 注意：即使处于债务状态，也进入 awaitEnd（但前端只允许抵押/破产，不允许结束回合）
 */
function finishMove(room, player) {
  if (room.phase === 'over') return;
  if (room.pendingBuy) {
    room.phase = 'awaitBuy'; // 等玩家决定买不买
    return;
  }
  // 功能地产「VIP 通道」给的额外掷骰
  if ((player.bonusRolls || 0) > 0 && !room.debt && !player.inJail) {
    player.bonusRolls -= 1;
    room.phase = 'awaitRoll';
    pushLog(room, `${player.name} 走 VIP 通道，再掷一次`);
    return;
  }
  const isDouble = !!room._lastDouble;
  if (isDouble && !player.inJail && !room.debt) {
    room.phase = 'awaitRoll';
    pushLog(room, `${player.name} 掷出对子，可以再掷一次`);
  } else {
    endTurnAuto(room); // 结算完成 → 自动交给下一位
  }
  room._lastDouble = false;
}

function doRoll(room, player) {
  const d1 = 1 + Math.floor(Math.random() * 6);
  const d2 = 1 + Math.floor(Math.random() * 6);
  room.dice = [d1, d2];
  const isDouble = d1 === d2;
  const total = d1 + d2;

  /* --- 在监狱中 --- */
  if (player.inJail) {
    if (isDouble) {
      player.inJail = false;
      player.jailTurns = 0;
      pushLog(room, `${player.name} 掷出对子 ${d1}+${d2}，成功离开后台`);
      moveBy(room, player, total);
      resolveTile(room, player);
      finishMove(room, player);
      return;
    }
    player.jailTurns += 1;
    if (player.jailTurns >= RULES.maxJailTurns) {
      pushLog(room, `${player.name} 被关满 ${RULES.maxJailTurns} 回合，强制缴纳保释金 $${RULES.jailFine}`);
      player.inJail = false;
      player.jailTurns = 0;
      pay(room, player, RULES.jailFine, null);
      if (room.debt) {
        endTurnAuto(room); // 欠保释金：先处理债务，处理后自动推进
        return;
      }
      moveBy(room, player, total);
      resolveTile(room, player);
      finishMove(room, player);
      return;
    }
    pushLog(room, `${player.name} 在后台等候，掷出 ${d1}+${d2}，没能掷出对子`);
    endTurnAuto(room);
    return;
  }

  /* --- 连续三次对子进监狱 --- */
  if (isDouble) {
    room.doubles += 1;
    if (room.doubles >= 3) {
      pushLog(room, `${player.name} 连续三次对子，被请进后台`);
      room.doubles = 0;
      room._lastDouble = false;
      sendToJail(room, player);
      return;
    }
  } else {
    room.doubles = 0;
  }

  room._lastDouble = isDouble;
  pushLog(room, `${player.name} 掷出 ${d1} + ${d2} = ${total}`);
  moveBy(room, player, total);
  resolveTile(room, player);
  finishMove(room, player);
}

/* ---------------------------- Socket 事件 ---------------------------- */

function ctx(socket) {
  const code = socketRoom.get(socket.id);
  if (!code) return { room: null, player: null };
  const room = rooms.get(code);
  if (!room) return { room: null, player: null };
  return { room, player: playerOf(room, socket.id) };
}

function fail(socket, msg) {
  socket.emit('toast', { type: 'error', text: msg });
}

function isMyTurn(room, player) {
  const cur = currentPlayer(room);
  return cur && player && cur.id === player.id && !player.bankrupt;
}

io.on('connection', (socket) => {
  /* ---- 创建房间 ---- */
  socket.on('room:create', ({ name } = {}, cb) => {
    const room = createRoom(socket.id, name);
    socket.join(room.code);
    socketRoom.set(socket.id, room.code);
    pushLog(room, `${playerOf(room, socket.id).name} 创建了房间 ${room.code}`);
    broadcast(room);
    if (typeof cb === 'function') cb({ ok: true, code: room.code });
  });

  /* ---- 加入房间 ---- */
  socket.on('room:join', ({ code, name } = {}, cb) => {
    const key = String(code || '').trim().toUpperCase();
    const room = rooms.get(key);
    const safeName = String(name || 'Player').slice(0, 12);
    if (!room) {
      if (typeof cb === 'function') cb({ ok: false, error: '房间不存在' });
      return;
    }
    // 断线重连：同名玩家占用掉线的位置（游戏已开始也可回到原座位）
    const rejoin = room.players.find((p) => !p.connected && p.name === safeName);
    if (rejoin) {
      const oldId = rejoin.id;
      rejoin.id = socket.id;
      rejoin.connected = true;
      if (room.hostId === oldId) room.hostId = socket.id;
      socket.join(room.code);
      socketRoom.set(socket.id, room.code);
      pushLog(room, `${rejoin.name} 重新连接`);
      broadcast(room);
      if (typeof cb === 'function') cb({ ok: true, code: room.code });
      return;
    }
    if (room.started) {
      if (typeof cb === 'function') cb({ ok: false, error: '游戏已开始，无法加入' });
      return;
    }
    if (room.players.length >= RULES.maxPlayers) {
      if (typeof cb === 'function') cb({ ok: false, error: '房间已满（最多 4 人）' });
      return;
    }
    addPlayer(room, socket.id, safeName);
    socket.join(room.code);
    socketRoom.set(socket.id, room.code);
    pushLog(room, `${playerOf(room, socket.id).name} 加入了房间`);
    broadcast(room);
    if (typeof cb === 'function') cb({ ok: true, code: room.code });
  });

  /* ---- 开始游戏 ---- */
  socket.on('game:start', () => {
    const { room, player } = ctx(socket);
    if (!room || !player) return;
    if (room.hostId !== socket.id) return fail(socket, '只有房主可以开始游戏');
    if (room.players.length < RULES.minPlayers) return fail(socket, `至少 ${RULES.minPlayers} 人才能开始`);
    startGame(room);
    broadcast(room);
  });

  /* ---- 掷骰子 ---- */
  socket.on('game:roll', () => {
    const { room, player } = ctx(socket);
    if (!room || !player) return;
    if (room.phase !== 'awaitRoll') return;
    if (!isMyTurn(room, player)) return;
    if (room.debt) return fail(socket, '请先处理债务');
    doRoll(room, player);
    broadcast(room);
  });

  /* ---- 买地 ---- */
  socket.on('game:buy', () => {
    const { room, player } = ctx(socket);
    if (!room || !player) return;
    if (!room.pendingBuy || room.pendingBuy.playerId !== socket.id) return;
    const tileId = room.pendingBuy.tileId;
    const tile = BOARD[tileId];
    const st = room.tiles[tileId];
    if (st.owner) return;
    if (player.money < tile.price) return fail(socket, '资金不足');
    player.money -= tile.price;
    st.owner = player.id;
    st.houses = 0;
    st.mortgaged = false;
    room.pendingBuy = null;
    pushLog(room, `${player.name} 用 $${tile.price} 买下《${tile.name}》`);
    finishMove(room, player);
    broadcast(room);
  });

  /* ---- 放弃购买 ---- */
  socket.on('game:passBuy', () => {
    const { room, player } = ctx(socket);
    if (!room || !player) return;
    if (!room.pendingBuy || room.pendingBuy.playerId !== socket.id) return;
    const passedTile = BOARD[room.pendingBuy.tileId];
    room.pendingBuy = null;
    pushLog(room, `${player.name} 放弃了《${passedTile.name}》`);
    finishMove(room, player);
    broadcast(room);
  });

  /* ---- 缴纳保释金 / 使用免狱卡离开后台 ---- */
  socket.on('game:bail', () => {
    const { room, player } = ctx(socket);
    if (!room || !player) return;
    if (!player.inJail) return fail(socket, '你现在不在后台等候');
    if (!isMyTurn(room, player)) return fail(socket, '还没轮到你');
    if (player.jailCards > 0) {
      player.jailCards -= 1;
      player.inJail = false;
      player.jailTurns = 0;
      pushLog(room, `${player.name} 使用免狱卡离开后台`);
    } else {
      if (player.money < RULES.jailFine) return fail(socket, '资金不足以支付保释金');
      pay(room, player, RULES.jailFine, null);
      player.inJail = false;
      player.jailTurns = 0;
      pushLog(room, `${player.name} 支付 $${RULES.jailFine} 保释金，离开后台`);
    }
    if (!room.debt) room.phase = 'awaitRoll';
    broadcast(room);
  });

  /* ---- 结束回合（已废弃：现在由服务端自动流转；保留此事件仅作兼容/调试） ---- */
  socket.on('game:endTurn', () => {
    const { room, player } = ctx(socket);
    if (!room || !player) return;
    if (!isMyTurn(room, player)) return;
    if (room.phase !== 'awaitEnd') return;
    if (room.debt) return fail(socket, '债务未处理完，不能结束回合');
    advanceTurn(room);
    broadcast(room);
  });

  /* ---- 升级房产 ---- */
  socket.on('game:upgrade', ({ tileId } = {}) => {
    const { room, player } = ctx(socket);
    if (!room || !player) return;
    const tile = BOARD[tileId];
    const st = room.tiles[tileId];
    if (!tile || !st || !st.owner) return;
    if (tile.type === 'special') return fail(socket, '功能地产不能盖房升级');
    if (tile.type !== 'property') return;
    if (st.owner !== player.id) return fail(socket, '这不是你的地产');
    if (st.mortgaged) return fail(socket, '抵押中的地产不能升级');
    if (st.houses >= RULES.maxHouses) return fail(socket, '已经是 Encore 场馆，满级了');
    if (!ownsWholeGroup(room, player.id, tile.group)) return fail(socket, `需要集齐 ${tile.groupLabel} 全套才能盖房`);
    if (groupHasMortgage(room, tile.group)) return fail(socket, '该系列有地产处于抵押状态，无法升级');
    if (player.money < tile.houseCost) return fail(socket, '资金不足');
    player.money -= tile.houseCost;
    st.houses += 1;
    const label = st.houses === RULES.maxHouses ? 'Encore 场馆' : `${st.houses} 栋房`;
    pushLog(room, `${player.name} 把《${tile.name}》升级为${label}，花费 $${tile.houseCost}`);
    settleDebtIfPossible(room);
    broadcast(room);
  });

  /* ---- 抵押 ---- */
  socket.on('game:mortgage', ({ tileId } = {}) => {
    const { room, player } = ctx(socket);
    if (!room || !player) return;
    const tile = BOARD[tileId];
    const st = room.tiles[tileId];
    if (!tile || !isOwnable(tile) || st.owner !== player.id) return fail(socket, '这不是你的地产');
    if (st.mortgaged) return fail(socket, '已经抵押过了');
    let refund = 0;
    if (st.houses > 0) {
      // 抵押时自动按半价回收房屋
      refund = Math.round((st.houses * tile.houseCost * 0.5) / 5) * 5;
      st.houses = 0;
    }
    st.mortgaged = true;
    player.money += tile.mortgageValue + refund;
    pushLog(
      room,
      `${player.name} 抵押《${tile.name}》，获得 $${tile.mortgageValue}${refund ? `（房屋回收 $${refund}）` : ''}`
    );
    settleDebtIfPossible(room);
    broadcast(room);
  });

  /* ---- 赎回 ---- */
  socket.on('game:redeem', ({ tileId } = {}) => {
    const { room, player } = ctx(socket);
    if (!room || !player) return;
    const tile = BOARD[tileId];
    const st = room.tiles[tileId];
    if (!tile || !isOwnable(tile) || st.owner !== player.id) return fail(socket, '这不是你的地产');
    if (!st.mortgaged) return fail(socket, '这块地产没有抵押');
    const cost = Math.round(tile.mortgageValue * (1 + RULES.mortgageInterest));
    if (player.money < cost) return fail(socket, `赎回需要 $${cost}`);
    player.money -= cost;
    st.mortgaged = false;
    pushLog(room, `${player.name} 支付 $${cost} 赎回《${tile.name}》`);
    broadcast(room);
  });

  /* ---- 主动破产 ---- */
  socket.on('game:bankrupt', () => {
    const { room, player } = ctx(socket);
    if (!room || !player) return;
    if (!room.debt || room.debt.playerId !== player.id) return;
    const creditor = room.debt.creditorId ? playerOf(room, room.debt.creditorId) : null;
    declareBankrupt(room, player, creditor);
    broadcast(room);
  });

  /* ---- 发起交易 ---- */
  socket.on('trade:propose', (payload = {}) => {
    const { room, player } = ctx(socket);
    if (!room || !player) return;
    if (!room.started || room.phase === 'over') return;
    if (room.trade) return fail(socket, '已有交易正在进行');
    if (room.debt) return fail(socket, '债务处理中，暂时不能交易');
    const target = playerOf(room, payload.toId);
    if (!target || target.id === player.id) return fail(socket, '请选择交易对象');
    if (target.bankrupt) return fail(socket, '对方已出局');

    const clean = (ids, ownerId) =>
      (Array.isArray(ids) ? ids : []).filter((id) => {
        const st = room.tiles[id];
        const tile = BOARD[id];
        return (
          tile &&
          isOwnable(tile) &&
          st &&
          st.owner === ownerId &&
          !st.mortgaged
        );
      });

    const offerProps = clean(payload.offerProps, player.id);
    const requestProps = clean(payload.requestProps, target.id);
    const offerMoney = Math.max(0, Math.min(99999, Math.floor(Number(payload.offerMoney) || 0)));
    const requestMoney = Math.max(0, Math.min(99999, Math.floor(Number(payload.requestMoney) || 0)));

    if (offerMoney > player.money) return fail(socket, '你提供的现金不足');
    if (requestMoney > target.money) return fail(socket, '对方没有那么多现金');

    room.trade = {
      fromId: player.id,
      toId: target.id,
      offerMoney,
      offerProps,
      requestMoney,
      requestProps,
    };
    pushLog(room, `${player.name} 向 ${target.name} 发起了交易`);
    broadcast(room);
  });

  /* ---- 回应交易 ---- */
  socket.on('trade:respond', ({ accept } = {}) => {
    const { room, player } = ctx(socket);
    if (!room || !player || !room.trade) return;
    if (room.trade.toId !== player.id) return;
    const trade = room.trade;
    const from = playerOf(room, trade.fromId);
    if (!from) {
      room.trade = null;
      return broadcast(room);
    }
    if (!accept) {
      pushLog(room, `${player.name} 拒绝了交易`);
      room.trade = null;
      return broadcast(room);
    }
    // 二次校验
    if (trade.offerMoney > from.money || trade.requestMoney > player.money) {
      pushLog(room, '交易失败：现金不足');
      room.trade = null;
      return broadcast(room);
    }
    const allOk = [...trade.offerProps, ...trade.requestProps].every((id) => {
      const st = room.tiles[id];
      return st && st.owner && !st.mortgaged;
    });
    if (!allOk) {
      pushLog(room, '交易失败：地产状态已变化');
      room.trade = null;
      return broadcast(room);
    }
    trade.offerProps.forEach((id) => {
      room.tiles[id].owner = player.id;
    });
    trade.requestProps.forEach((id) => {
      room.tiles[id].owner = from.id;
    });
    from.money += trade.requestMoney - trade.offerMoney;
    player.money += trade.offerMoney - trade.requestMoney;
    pushLog(room, `🤝 ${from.name} 与 ${player.name} 完成交易`);
    room.trade = null;
    broadcast(room);
  });

  socket.on('trade:cancel', () => {
    const { room, player } = ctx(socket);
    if (!room || !player || !room.trade) return;
    if (room.trade.fromId !== player.id && room.hostId !== socket.id) return;
    pushLog(room, '交易已取消');
    room.trade = null;
    broadcast(room);
  });

  /* ---- 房主重置 ---- */
  socket.on('game:reset', () => {
    const { room } = ctx(socket);
    if (!room) return;
    if (room.hostId !== socket.id) return fail(socket, '只有房主可以重置');
    resetGame(room);
    broadcast(room);
  });

  /* ---- 聊天/表情（可选的小互动） ---- */
  socket.on('chat:send', ({ text } = {}) => {
    const { room, player } = ctx(socket);
    if (!room || !player) return;
    const msg = String(text || '').slice(0, 80).trim();
    if (!msg) return;
    pushLog(room, `💬 ${player.name}: ${msg}`);
    broadcast(room);
  });

  /* ---- 主动离开 ---- */
  socket.on('room:leave', () => {
    const { room, player } = ctx(socket);
    if (!room || !player) return;
    handleLeave(room, player, socket);
  });

  /* ---- 断线 ---- */
  socket.on('disconnect', () => {
    const { room, player } = ctx(socket);
    socketRoom.delete(socket.id);
    if (!room || !player) return;
    player.connected = false;
    pushLog(room, `⚠️ ${player.name} 断线了`);
    // 房主转移
    if (room.hostId === player.id) {
      const next = room.players.find((p) => p.connected);
      if (next) {
        room.hostId = next.id;
        pushLog(room, `${next.name} 成为新房主`);
      }
    }
    cleanupRoom(room);
    broadcast(room);
  });
});

function handleLeave(room, player, socket) {
  const idx = room.players.findIndex((p) => p.id === player.id);
  if (idx >= 0) room.players.splice(idx, 1);
  socket.leave(room.code);
  socketRoom.delete(socket.id);
  pushLog(room, `${player.name} 离开了房间`);
  if (room.players.length === 0) {
    clearAdvanceTimer(room);
    rooms.delete(room.code);
    return;
  }
  if (room.hostId === player.id) room.hostId = room.players[0].id;
  if (room.players.length < 2 && room.started) {
    room.started = false;
    room.phase = 'lobby';
  }
  if (room.trade && (room.trade.fromId === player.id || room.trade.toId === player.id)) room.trade = null;
  if (room.turn >= room.players.length) room.turn = 0;
  cleanupRoom(room);
  broadcast(room);
}

function cleanupRoom(room) {
  if (room.players.every((p) => !p.connected)) {
    clearAdvanceTimer(room); // 房间回收时清掉自动流转计时器
    rooms.delete(room.code);
  }
}

function startGame(room) {
  clearAdvanceTimer(room);
  room.started = true;
  room.players.forEach((p) => {
    p.money = RULES.startMoney;
    p.pos = 0;
    p.inJail = false;
    p.jailTurns = 0;
    p.jailCards = 0;
    p.bankrupt = false;
  });
  room.tiles = BOARD.map((t) => (isOwnable(t) ? { owner: null, houses: 0, mortgaged: false } : null));
  room.turn = 0;
  room.phase = 'awaitRoll';
  room.dice = [1, 1];
  room.doubles = 0;
  room.pendingBuy = null;
  room.debt = null;
  room.trade = null;
  room.winnerId = null;
  room.log = [];
  pushLog(room, '🎤 Eras Tour 开场！游戏开始，由第一位玩家掷骰子');
}

function resetGame(room) {
  const host = playerOf(room, room.hostId);
  startGame(room);
  if (host) pushLog(room, `🔄 房主 ${host.name} 重置了本局`);
}

/* ---- 定时清理空房间（1 小时没有任何活动） ---- */
setInterval(() => {
  const now = Date.now();
  rooms.forEach((room, code) => {
    if (room.players.every((p) => !p.connected)) rooms.delete(code);
  });
}, 10 * 60 * 1000);

server.listen(PORT, () => {
  console.log(`🎸 Taylor Eras Monopoly server listening on :${PORT}`);
});

module.exports = { app, server, io };
