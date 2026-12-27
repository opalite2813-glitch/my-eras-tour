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
  startMoney: 1800, // 开局资金
  passGoBonus: 250, // 经过起点（Eras Tour 开场）奖励
  jailFine: 200, // 保释金（会随通胀缩放）
  maxJailTurns: 4, // 兜底：连续关满 4 回合强制缴保释金出狱
  jailDoublesNeeded: 2, // 连续掷出 2 次对子才能自动出狱
  maxPlayers: 4, // 单房间玩家上限
  minPlayers: 2, // 最少几人可开局
  mortgageInterest: 0.12, // 赎回利息（12%）
  houseCostFactor: 0.7, // 每级升级费 = 地价 × 该系数
  mortgageFactor: 0.5, // 抵押可得现金 = 地价 × 该系数
  maxHouses: 3, // 【v9】满级 3 级：0=已购未升级(音符) / 1=磁带 / 2=CD / 3=黑胶唱片
  // 租金倍数：[无房, 1级, 2级, 3级]
  // 基础租金 = 售价 × 0.5（满足"租金 ≥ 售价一半"），之后每级同步抬高
  rentFactors: [0.5, 0.95, 1.5, 2.2],

  /* ---------- 【v7】通胀：按「轮次」递增，不再看玩家总资产 ----------
   * 每走完一整圈（所有存活玩家都行动过一次）→ 通胀系数 +inflationStep。
   * 所有租金、使用费、地价、升级费、保释金、卡牌金额都乘这个系数。
   *   ×1.00 → ×1.06 → ×1.12 → …
   */
  inflationStart: 1,
  inflationStep: 0.02, // 【v9】每完成一整轮只 +2%（v7 是 +6%，涨太快）
  inflationMax: 2.4, // 上限，避免后期租金失控

  /* ---------- 【v7】6 类功能地产的费用系数（费用 = 售价 × 系数） ---------- */
  dutyfreeFeeFactor: 0.5, // 免税港：通行费
  studioFeeFactor: 0.5, // 录音室：通行费
  venueFeeFactor: 0.9, // 演出场馆：演出分成（最贵）
  portalFeeFactor: 0.35, // 随机传送站：传送费
  hotelFeeFactor: 0.5, // 专属酒店：住宿费
  lotteryFeeFactor: 0.45, // 抽奖套房：入场费
  studioIncome: 90, // 录音室：主人每回合结算时领取（会随通胀缩放）
  taxFreeCardsMax: 3, // 免税港给的「免单券」最多叠 3 张
  missTurnCount: 1, // 专属酒店：跳过几个回合

  cardAnimMs: 2600, // 抽卡动画期间不切回合的时间（前端动画约 2.4s）
  // 自动回合流转：结算完成后等待多少毫秒自动交给下一位（0 = 立即）
  // 可用环境变量 AUTO_ADVANCE_MS 覆盖（例如自测时设 0 加速）
  autoAdvanceMs: Number.isFinite(Number(process.env.AUTO_ADVANCE_MS))
    ? Number(process.env.AUTO_ADVANCE_MS)
    : 1500,
};
/** 【v9】房屋等级文案：0=音符（已购未升级）→ 1=磁带 → 2=CD → 3=黑胶唱片 */
const LEVEL_LABEL = ['音符', '磁带', 'CD', '黑胶唱片'];

/* ============================================================
 * 【可修改区 2】专辑（地产分组）
 * ============================================================ */
const GROUPS = {
  /* 【v7】棋盘收敛为 28 格，保证每格够大、长曲目名能完整显示。
     5 张专辑 × 2 首 = 10 块普通住宅，集齐同专辑两块即可盖房。 */
  /* 【v9】统一改成「偏暖、偏明亮」的纯色（地块整块铺满，不用渐变） */
  red: { label: 'Red', color: '#e4572e' },
  n1989: { label: '1989', color: '#f4a259' },
  reputation: { label: 'reputation', color: '#b34a6b' },
  lover: { label: 'Lover', color: '#ff8fa3' },
  midnights: { label: 'Midnights', color: '#c9a227' },

  // 6 类功能地产各自一套配色（凑不成「全套」，所以不能盖房）
  dutyfree: { label: '免税港', color: '#14b8a6' },
  studio: { label: '录音室', color: '#fb8500' },
  venue: { label: '演出场馆', color: '#e0437c' },
  portal: { label: '随机传送站', color: '#38bdf8' },
  hotel: { label: '专属酒店', color: '#ef476f' },
  lottery: { label: '抽奖套房', color: '#ffd166' },
};
/* ============================================================
 * 【可修改区 3】棋盘 36 格（10×10 外圈，每边 9 格）
 * 顺序：从起点（右下角）出发，沿棋盘逆时针一圈
 * 每格 type 可选：go / property / event / jail / parking / gotojail
 * 地产价格 price 直接改数字即可（租金、升级费、抵押额会自动按系数算）
 * ============================================================ */
const BOARD_SPEC = [
  /* 28 格 = 8×8 外圈（每边 7 格）：4 角 + 4 张卡 + 10 块普通住宅 + 10 块功能地产
     （10 / 28 ≈ 1/3 是功能地产，符合"功能房产占棋盘 1/3"的配比） */
  /* 0 */{ type: 'go', name: 'Eras Tour 开场', short: '开场' },
  /* 1 */{ type: 'property', group: 'red', name: 'All Too Well', price: 120 },
  /* 2 */{ type: 'special', kind: 'dutyfree', name: '免税港', short: '免税港', icon: '🛃', price: 160 },
  /* 3 */{ type: 'luck', name: '好运卡 · Lucky Draw', short: '好运卡' },
  /* 4 */{ type: 'property', group: 'red', name: 'I Knew You Were Trouble', short: 'Trouble', price: 120 },
  /* 5 */{ type: 'special', kind: 'studio', name: '录音室', short: '录音室', icon: '🎙️', price: 150 },
  /* 6 */{ type: 'property', group: 'n1989', name: 'Blank Space', price: 140 },
  /* 7 */{ type: 'jail', name: '后台等候', short: '后台' },

  /* 8 */{ type: 'property', group: 'n1989', name: 'Style', price: 140 },
  /* 9 */{ type: 'special', kind: 'venue', name: '演出场馆', short: '场馆', icon: '🏟️', price: 200 },
  /* 10 */{ type: 'property', group: 'reputation', name: 'Look What You Made Me Do', short: 'LWYMMD', price: 200 },
  /* 11 */{ type: 'unluck', name: '厄运卡 · Bad Luck', short: '厄运卡' },
  /* 12 */{ type: 'special', kind: 'portal', name: '随机传送站', short: '传送站', icon: '🌀', price: 170 },
  /* 13 */{ type: 'property', group: 'reputation', name: 'Delicate', price: 200 },
  /* 14 */{ type: 'parking', name: 'Soundcheck 休息室', short: '休息室' },

  /* 15 */{ type: 'property', group: 'lover', name: 'Cruel Summer', price: 220 },
  /* 16 */{ type: 'special', kind: 'hotel', name: '专属酒店', short: '酒店', icon: '🏨', price: 190 },
  /* 17 */{ type: 'property', group: 'lover', name: 'Lover', price: 220 },
  /* 18 */{ type: 'luck', name: '好运卡 · Lucky Draw', short: '好运卡' },
  /* 19 */{ type: 'property', group: 'midnights', name: 'Lavender Haze', price: 260 },
  /* 20 */{ type: 'special', kind: 'lottery', name: '抽奖套房', short: '抽奖屋', icon: '🎰', price: 210 },
  /* 21 */{ type: 'gotojail', name: '被请下台', short: '下台' },

  /* 22 */{ type: 'property', group: 'midnights', name: 'Anti-Hero', price: 260 },
  /* 23 */{ type: 'special', kind: 'dutyfree', name: '免税港', short: '免税港', icon: '🛃', price: 160 },
  /* 24 */{ type: 'unluck', name: '厄运卡 · Bad Luck', short: '厄运卡' },
  /* 25 */{ type: 'special', kind: 'studio', name: '录音室', short: '录音室', icon: '🎙️', price: 150 },
  /* 26 */{ type: 'special', kind: 'venue', name: '演出场馆', short: '场馆', icon: '🏟️', price: 200 },
  /* 27 */{ type: 'special', kind: 'portal', name: '随机传送站', short: '传送站', icon: '🌀', price: 170 },
];

/* 【可修改区 3-b】功能型地产的特殊机制说明（价格在上面 BOARD_SPEC 里改）
 *   merch    周边摊位：付租金给主人时，主人额外从银行领到等额加码（收双份）
 *   vip      VIP 通道：付完租金后，付款方获得 1 次「额外掷骰」（本回合可掷两次）
 *   festival 音乐节主舞台：付完租金后，付款方再抽一张 Era 事件卡
 *   radio    电台点播：付完租金后，全场每位玩家从银行领 $RULES.radioDividend 版税
 */
const FUNCTIONAL_INFO = {
  dutyfree: {
    tag: '免单券',
    desc: '免税港：走到这里要付通行费；持有者路过或停留本站时，获得 1 张「免单券」（最多 3 张），下次付租金 / 税费时自动全额免除。',
  },
  studio: {
    tag: '版税',
    desc: '录音室：走到这里要付通行费；持有者每次自己回合结束，都能从银行领到一笔固定版税（随通胀上涨）。',
  },
  venue: {
    tag: '分成',
    desc: '演出场馆：任何其他玩家停留，都要向持有者缴纳固定演出分成（全场最贵的过路费）。',
  },
  portal: {
    tag: '传送',
    desc: '随机传送站：付完传送费后，会被随机传送到棋盘任意一格，并立刻结算那格的效果。',
  },
  hotel: {
    tag: '休息',
    desc: '专属酒店：付完住宿费，下一回合直接休息——不用掷骰、不产生任何费用，之后自动恢复行动。',
  },
  lottery: {
    tag: '抽卡',
    desc: '抽奖套房：付完入场费，立刻自动抽一张好运卡或厄运卡（各 50%）。',
  },
};
const SPECIAL_INFO = FUNCTIONAL_INFO; // 兼容旧引用

/* ============================================================
 * 【可修改区 4】抽卡牌堆：好运卡 / 厄运卡
 * ------------------------------------------------------------
 * 踩到棋盘上的「好运卡」「厄运卡」格子时，从对应牌堆随机抽一张。
 * 金额（money / collectAll / payAll）会再乘上动态经济指数后按 5 取整。
 *
 * effect 类型：
 *   money:     { amount: 正数=收入 / 负数=支出 }
 *   moveTo:    { tile: 目标格索引, collectGo: true 表示路过起点给钱 }
 *   moveBy:    { steps: 相对步数（正数前进，负数后退）}
 *   jail:      直接进「后台等候」
 *   jailCard:  获得一张免狱卡
 *   collectAll:{ amount } 每位其他玩家给你钱
 *   payAll:    { amount } 你给每位其他玩家钱
 *   freeUpgrade:{ }      最近一处自有地产免费升一级
 *   extraRoll: { }       本回合额外再掷一次
 * ============================================================ */
const LUCK_CARDS = [
  { title: 'Sold Out', text: '体育场门票 3 分钟售罄，票房分成到账。', effect: { type: 'money', amount: 240 } },
  { title: 'Album of the Year', text: '格莱美年度专辑，赞助商立刻追加一笔。', effect: { type: 'money', amount: 320 } },
  { title: 'Backstage Pass', text: '后台通行证——下次被请进后台时可以直接走出来。', effect: { type: 'jailCard' } },
  { title: 'Fan Project', text: '粉丝自发应援集资，每位对手都给你打赏。', effect: { type: 'collectAll', amount: 90 } },
  { title: 'Vault Track', text: 'Vault 曲目解封：你最便宜的一处地产免费升一级。', effect: { type: 'freeUpgrade' } },
  { title: 'Double Take', text: '状态正好，本回合再掷一次骰子。', effect: { type: 'extraRoll' } },
];

const UNLUCK_CARDS = [
  { title: 'Fake Tickets', text: '黄牛票风波上了热搜，赔偿与公关一起付。', effect: { type: 'money', amount: -200 } },
  { title: 'Vocal Rest', text: '声带发炎，取消两场演出并退票。', effect: { type: 'money', amount: -280 } },
  { title: 'Security Escort', text: '和安保起争执，被请去「后台等候」冷静一下。', effect: { type: 'jail' } },
  { title: 'Crowd Surge', text: '人群推挤造成混乱，你向每位对手赔付安抚金。', effect: { type: 'payAll', amount: 70 } },
  { title: 'Rain Delay', text: '暴雨导致设备进水，退回上一个舞台重新准备。', effect: { type: 'moveBy', steps: -3 } },
  { title: 'Copyright Suit', text: '被指旋律相似，律师函与和解金一起到。', effect: { type: 'money', amount: -320 } },
];

/** 兼容旧名字：功能地产「音乐节主舞台」会随机抽一张（好运/厄运各一半） */
const EVENT_CARDS = LUCK_CARDS.concat(UNLUCK_CARDS);


/* ============================================================
 * 以下为游戏本体逻辑（一般不需要改）
 * ============================================================ */

/** 生成完整棋盘数据（含租金表） */
function buildBoard() {
  return BOARD_SPEC.map((spec, id) => {
    /* 功能型地产：可买、可抵押、可交易，但不能盖房，使用费固定为售价的 specialRentFactor */
    if (spec.type === 'special') {
      const price = spec.price;
      // 每类功能地产的费用系数不同（演出分成最贵、传送费最便宜）
      const factorOf = {
        dutyfree: RULES.dutyfreeFeeFactor,
        studio: RULES.studioFeeFactor,
        venue: RULES.venueFeeFactor,
        portal: RULES.portalFeeFactor,
        hotel: RULES.hotelFeeFactor,
        lottery: RULES.lotteryFeeFactor,
      };
      const fee = Math.round((price * (factorOf[spec.kind] || 0.5)) / 5) * 5;
      const info = FUNCTIONAL_INFO[spec.kind] || {};
      const palette = GROUPS[spec.kind] || {};
      return {
        id,
        ...spec,
        group: 'fn_' + spec.kind, // 功能地产各自独立，凑不成「全套」
        groupLabel: palette.label || '功能地产',
        color: palette.color || '#b07cff',
        rent: [fee, fee, fee, fee, fee, fee], // 等级固定，长度保持 6 兼容前端
        houseCost: 0,
        upgradeable: false,
        mortgageValue: Math.round((price * RULES.mortgageFactor) / 5) * 5,
        tag: info.tag || '',
        desc: info.desc || '',
      };
    }
    if (spec.type === 'luck' || spec.type === 'unluck') {
      // 抽卡格：带上所属牌堆，前端按 deck 决定洗牌/翻牌颜色
      return { id, ...spec, deck: spec.type, type: 'event', color: spec.type === 'luck' ? '#ffd166' : '#b07cff' };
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
/* 【网络顺畅化 1/5】Socket.IO 传输参数
 * - transports：优先 websocket（省掉轮询握手开销），失败自动回落 polling，弱网也能连上
 * - perMessageDeflate：关掉压缩，避免小包压缩反而增加延迟与 CPU
 * - pingInterval/pingTimeout：心跳放宽到 20s/25s，手机切后台、地铁抖一下不会被误判掉线
 * - maxHttpBufferSize：状态包很小，上限压到 200KB，防止异常大包拖住连接
 */
const io = new Server(server, {
  transports: ['websocket', 'polling'],
  perMessageDeflate: false,
  httpCompression: false,
  pingInterval: 20000,
  pingTimeout: 25000,
  connectTimeout: 20000,
  maxHttpBufferSize: 2e5,
  allowUpgrades: true,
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

function createRoom(hostId, hostName, clientId) {
  const code = makeCode();
  const room = {
    code,
    hostId,
    players: [],
    started: false,
    turn: 0,
    rounds: 0, // 已完成的整轮数（通胀按它算）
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
    rev: 0, // 【网络顺畅化】状态版本号：前端发现版本回退/跳跃就主动补拉全量
  };
  rooms.set(code, room);
  addPlayer(room, hostId, hostName, clientId);
  return room;
}

function addPlayer(room, id, name, clientId) {
  const used = room.players.map((p) => p.color);
  const color = PLAYER_COLORS.find((c) => !used.includes(c)) || PLAYER_COLORS[0];
  const idx = PLAYER_COLORS.indexOf(color);
  const player = {
    id,
    clientId: clientId || null, // 【网络顺畅化】浏览器持久标识：断线重连靠它认人，不靠昵称
    name: String(name || 'Player').slice(0, 12),
    color,
    token: TOKEN_LABELS[idx] || '1',
    money: RULES.startMoney,
    pos: 0,
    inJail: false,
    jailTurns: 0,
    jailCards: 0,
    freePass: 0, // 【v7】免单券（免税港给的免付租金/税费券）
    skipTurns: 0, // 【v7】专属酒店：还要跳过几个回合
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

/** 判断某块地产现在能不能盖房，返回 { ok, cost, reason } */
function canUpgradeTile(room, player, tile, st) {
  /* 【v9】升级规则重写：
   *  - 唯一触发场景：玩家棋子重新走到「自己已购买」的地产上（服务端 resolveTile 调用）
   *  - 取消「必须集齐同专辑全套」的限制，单块地也能升
   *  - 满级 3 级（0=音符 / 1=磁带 / 2=CD / 3=黑胶唱片）
   *  - 资产面板不再提供升级入口（server 也移除了 game:upgrade 事件）
   */
  if (!tile || tile.type !== 'property') return { ok: false, reason: '功能地产不能盖房' };
  if (!st || st.owner !== player.id) return { ok: false, reason: '这不是你的地产' };
  if (st.mortgaged) return { ok: false, reason: '抵押中的地产不能升级' };
  if ((st.houses || 0) >= RULES.maxHouses) return { ok: false, reason: '已经是黑胶唱片（满级 3 级）' };
  const cost = scaled(room, tile.houseCost);
  if (player.money < cost) return { ok: false, reason: `资金不足（需要 $${cost}）` };
  return { ok: true, cost };
}

/** 真正执行升级，返回 { ok, error } */
function upgradeTile(room, player, tile, st) {
  const chk = canUpgradeTile(room, player, tile, st);
  if (!chk.ok) return { ok: false, error: chk.reason };
  player.money -= chk.cost;
  st.houses += 1;
  const label = LEVEL_LABEL[st.houses] || `${st.houses} 级`;
  pushLog(room, `${player.name} 把《${tile.name}》升级为${label}，花费 $${chk.cost}`);
  settleDebtIfPossible(room);
  return { ok: true, cost: chk.cost };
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
    rev: room.rev || 0,           // 状态版本号（前端用它判断是否漏包）
    serverTime: Date.now(),       // 服务端时间（前端算时钟偏移，倒计时更准）
    hostId: room.hostId,
    started: room.started,
    turn: room.turn,
    phase: room.phase,
    dice: room.dice,
    rollSeq: room.rollSeq || 0, // 【v9】掷骰序号（前端每次变化都重播「点数动画 → 移动」）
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
      jailDoubles: p.jailDoubles || 0,
      jailTurns: p.jailTurns || 0,
      bonusRolls: p.bonusRolls || 0,
      freePass: p.freePass || 0,
      skipTurns: p.skipTurns || 0,
      bankrupt: p.bankrupt,
      connected: p.connected,
      props: tilesOf(room, p.id),
    })),
    pendingBuy: room.pendingBuy,
    pendingUpgrade: room.pendingUpgrade,
    economy: {
      index: econIndex(room), // 通胀系数（租金/地价等比缩放）
      rounds: room.rounds || 0, // 已完成的整轮数
      step: RULES.inflationStep,
    },
    inflation: econIndex(room),
    debt: room.debt,
    trade: room.trade,
    winnerId: room.winnerId,
    lastEvent: room.lastEvent,
    lastCard: room.lastCard || null, // 【v9】抽卡动画独立事件（不会被落格结果覆盖）
    advanceAt: room.advanceAt || null, // 服务端排定的「下一位」时间戳
    autoAdvanceMs: RULES.autoAdvanceMs,
    log: room.log.slice(-40),
  };
}

function broadcast(room) {
  room.rev = (room.rev || 0) + 1;
  io.to(room.code).emit('state', publicState(room));
}

function sendState(socket, room) {
  socket.emit('state', publicState(room));
}

/* ---------------------------- 通胀（v7） ----------------------------
 * 旧版按「玩家总资产」缩放，问题是：大家一有钱租金立刻暴涨，逆风的人更翻不了身。
 * 新版完全按回合轮次走：每走完一整圈（所有存活玩家各行动一次）→ 系数 +inflationStep。
 * 通胀对所有租金、使用费、地价、升级费、保释金、卡牌金额、录音室分红统一生效。
 * ------------------------------------------------------------------ */
function econIndex(room) {
  const base = RULES.inflationStart;
  const step = RULES.inflationStep;
  const rounds = room.rounds || 0;
  const idx = Math.min(RULES.inflationMax, base + rounds * step);
  return Math.round(idx * 100) / 100;
}

/** 按当前通胀系数缩放金额（5 取整，最低 $5） */
function scaled(room, value) {
  const idx = econIndex(room);
  return Math.max(5, Math.round((value * idx) / 5) * 5);
}

/** 前端要展示的缩放后金额，也走同一个公式（通过 /api 与 state 里的 economy.index） */

/* ---------------------------- 金钱与债务 ---------------------------- */

/**
 * 尝试付款。成功返回 true；资金不足则进入「债务状态」，返回 false。
 */
function pay(room, player, amount, creditor) {
  if (amount <= 0) return true;
  /* 【v7】免税港「免单券」：付给其他玩家或税费时自动整单免除，一次消耗一张 */
  if ((player.freePass || 0) > 0) {
    player.freePass -= 1;
    pushLog(room, `🛃 ${player.name} 使用免单券，免付 $${amount}`);
    return true;
  }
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
  room.pendingUpgrade = null;
  room.debt = null;
  room.lastEvent = null;
  if (room.phase === 'over') return;

  const n = room.players.length;
  const from = room.turn;

  /* ① 本回合收尾结算：录音室版税（每座录音室一次） */
  const ending = room.players[from];
  if (ending && !ending.bankrupt) {
    const studios = tilesOf(room, ending.id).filter(
      (id) => BOARD[id].type === 'special' && BOARD[id].kind === 'studio' && !room.tiles[id].mortgaged
    ).length;
    if (studios > 0) {
      const income = scaled(room, RULES.studioIncome) * studios;
      ending.money += income;
      pushLog(room, `🎙️ ${ending.name} 的 ${studios} 座录音室结算版税 +$${income}`);
    }
    if (ending.freePass > RULES.taxFreeCardsMax) ending.freePass = RULES.taxFreeCardsMax;
  }

  /* ② 找下一位：跳过破产的、跳过被酒店"留宿"的 */
  let next = null;
  let wrapped = false;
  for (let k = 1; k <= n; k += 1) {
    const idx = (from + k) % n;
    if (idx <= from) wrapped = true; // 这一圈走完了
    const p = room.players[idx];
    if (!p || p.bankrupt) continue;
    if ((p.skipTurns || 0) > 0) {
      p.skipTurns -= 1;
      pushLog(room, `🏨 ${p.name} 在专属酒店休息，本回合跳过（还剩 ${p.skipTurns} 次）`);
      continue;
    }
    next = idx;
    break;
  }
  if (next === null) {
    // 全员都被跳过 / 只剩一人：回到自己继续（不会卡死）
    next = room.players.findIndex((p) => !p.bankrupt);
    if (next < 0) return;
    room.turn = next;
    room.phase = 'awaitRoll';
    return;
  }

  /* ③ 完成一整圈 → 通胀上涨 */
  if (wrapped) {
    room.rounds = (room.rounds || 0) + 1;
    pushLog(room, `📈 第 ${room.rounds} 轮结束，通胀系数升到 ×${econIndex(room).toFixed(2)}`);
  }

  room.turn = next;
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
    !room.pendingUpgrade &&
    !room.trade
  );
}

/** 排定「延时自动交给下一位」；条件不满足就先不排 */
function scheduleAdvance(room) {
  clearAdvanceTimer(room);
  if (!canAutoAdvance(room)) return;
  const cardWait = room.lastCard && Date.now() - room.lastCard.at < 400 ? RULES.cardAnimMs : 0;
  const delay = Math.max(0, RULES.autoAdvanceMs, cardWait);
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
  if (steps > 0) grantDutyfreeOnPath(room, player, from, target, true);
  player.pos = target;
  return target;
}

function sendToJail(room, player) {
  player.pos = JAIL_ID;
  player.inJail = true;
  player.jailTurns = 0;
  player.jailDoubles = 0;
  pushLog(room, `${player.name} 被请进「后台等候」（监狱）`);
  endTurnAuto(room);
}

/** 随机传送站：随机挑一格（不弹回去、不落回原位） */
function pickPortalTarget(room, from) {
  for (let i = 0; i < 16; i += 1) {
    const t = Math.floor(Math.random() * BOARD_SIZE);
    if (t === from) continue;
    const dest = BOARD[t];
    if (dest.type === 'special' && dest.kind === 'portal') continue;
    return t;
  }
  return (from + 5) % BOARD_SIZE;
}

/** 免税港「路过」也给券：检查这次移动途中经过的格子 */
function grantDutyfreeOnPath(room, player, from, to, forwardOnly) {
  if (!forwardOnly) return;
  for (let step = 1; step <= (to - from + BOARD_SIZE) % BOARD_SIZE; step += 1) {
    const id = (from + step) % BOARD_SIZE;
    const st = room.tiles[id];
    const tile = BOARD[id];
    if (st && tile && tile.type === 'special' && tile.kind === 'dutyfree' && st.owner === player.id && !st.mortgaged) {
      if ((player.freePass || 0) < RULES.taxFreeCardsMax) {
        player.freePass += 1;
        pushLog(room, `🛃 ${player.name} 路过自己的免税港，领到 1 张免单券（${player.freePass}/${RULES.taxFreeCardsMax}）`);
      }
      return;
    }
  }
}

function resolveTile(room, player) {
  const tile = BOARD[player.pos];
  const st = room.tiles[player.pos];
  // lastEvent 会广播给所有人，前端靠 at 去重后弹提示（租金、买地、事件卡…）
  room.lastEvent = { tileId: tile.id, at: Date.now(), text: '' };

  if (tile.type === 'property') {
    if (!st.owner) {
      const askPrice = scaled(room, tile.price);
      room.pendingBuy = { playerId: player.id, tileId: tile.id, price: askPrice };
      room.phase = 'awaitBuy';
      Object.assign(room.lastEvent, {
        kind: 'land',
        tileName: tile.name,
        price: askPrice,
        text: `${tile.name} 暂无主人，可以买下它`,
      });
      return;
    }
    if (st.owner === player.id) {
      // 【v5】落到自己地产：可以盖房就弹升级窗，否则只提示
      const chk = canUpgradeTile(room, player, tile, st);
      if (chk.ok) {
        room.pendingUpgrade = { playerId: player.id, tileId: tile.id, cost: chk.cost, next: st.houses + 1 };
        room.phase = 'awaitUpgrade';
        room.lastEvent = {
          tileId: tile.id,
          at: Date.now(),
          kind: 'upgradePrompt',
          tileName: tile.name,
          amount: chk.cost,
          text: `回到自己的《${tile.name}》，可以盖房`,
        };
        pushLog(room, `${player.name} 回到《${tile.name}》，可选择升级（$${chk.cost}）`);
        return;
      }
      room.lastEvent.kind = 'own';
      room.lastEvent.text = `回到自己的《${tile.name}》` + (chk.reason ? `，${chk.reason}` : '');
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
    const rent = scaled(room, tile.rent[st.houses] || 0);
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

  /* ---------- 功能型地产（v7）：6 类专属机制 ---------- */
  if (tile.type === 'special') {
    const kind = tile.kind;
    if (!st.owner) {
      const askPrice = scaled(room, tile.price);
      room.pendingBuy = { playerId: player.id, tileId: tile.id, price: askPrice };
      room.phase = 'awaitBuy';
      Object.assign(room.lastEvent, {
        kind: 'land',
        tileName: tile.name,
        price: askPrice,
        text: `${tile.name} 暂无主人，可以买下它`,
      });
      return;
    }

    /* ---- 自己的功能地产：免税港可以领券，其余只提示 ---- */
    if (st.owner === player.id) {
      if (kind === 'dutyfree' && !st.mortgaged) {
        const before = player.freePass || 0;
        player.freePass = Math.min(RULES.taxFreeCardsMax, before + 1);
        room.lastEvent.kind = 'special';
        room.lastEvent.text = player.freePass > before
          ? `回到自己的免税港，领到 1 张免单券（现有 ${player.freePass} 张）`
          : `免单券已满 ${RULES.taxFreeCardsMax} 张，本次不再叠加`;
        pushLog(room, `🛃 ${player.name} 回到免税港，免单券 ${player.freePass}/${RULES.taxFreeCardsMax}`);
        return;
      }
      room.lastEvent.kind = 'own';
      room.lastEvent.text = `回到自己的「${tile.name}」` + (tile.tag ? `（${tile.tag}）` : '');
      return;
    }

    if (st.mortgaged) {
      room.lastEvent.kind = 'mortgaged';
      room.lastEvent.text = `${tile.name} 正在抵押中，本次不收费`;
      pushLog(room, `${tile.name} 已抵押，${player.name} 免费使用`);
      return;
    }

    const spOwner = playerOf(room, st.owner);
    if (!spOwner || spOwner.bankrupt) return;
    const fee = scaled(room, tile.rent[0] || 0);
    const feeLabel = kind === 'venue' ? '演出分成' : kind === 'hotel' ? '住宿费' : '使用费';
    pushLog(room, `${player.name} 停在 ${tile.name}，支付${feeLabel} $${fee} 给 ${spOwner.name}`);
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
      text: `支付「${tile.name}」${feeLabel} $${fee} 给 ${spOwner.name}`,
    });
    pay(room, player, fee, spOwner);
    if (room.debt) return; // 欠费先走债务流程，效果等付清再说

    if (kind === 'dutyfree') {
      // 免税港：通行费照付；顺带告诉付款方——这里不额外送东西，券是持有者专属
      room.lastEvent.text += '（免税港的免单券只发给持有者）';
    } else if (kind === 'studio') {
      // 录音室：费用照付，持有者回合结束时另有版税（见 advanceTurn）
      room.lastEvent.text += '（持有者每回合还能领版税）';
    } else if (kind === 'venue') {
      // 演出场馆：固定演出分成，已在 fee 里体现
      pushLog(room, `🏟️ ${spOwner.name} 的演出场馆分成到账 $${fee}`);
    } else if (kind === 'portal') {
      // 随机传送站：付完费随机跳到任意一格，并立刻结算那一格
      const target = pickPortalTarget(room, player.pos);
      moveTo(room, player, target, false);
      const dest = BOARD[target];
      pushLog(room, `🌀 ${player.name} 被传送到《${dest.name}》`);
      room.lastEvent.text += ` → 传送到《${dest.name}》`;
      const prevGuard = room._portalGuard;
      room._portalGuard = true;
      resolveTile(room, player);
      room._portalGuard = prevGuard;
    } else if (kind === 'hotel') {
      // 专属酒店：付完住宿费，下一回合休息
      player.skipTurns = (player.skipTurns || 0) + RULES.missTurnCount;
      pushLog(room, `🏨 ${player.name} 入住专属酒店，下 ${RULES.missTurnCount} 个回合休息`);
      room.lastEvent.text += `，下回合休息（跳过掷骰）`;
    } else if (kind === 'lottery') {
      // 抽奖套房：自动抽一张好运/厄运卡
      pushLog(room, `🎰 ${player.name} 在抽奖套房自动抽卡`);
      drawCard(room, player, null);
    }
    return;
  }

  if (tile.type === 'event') {
    drawCard(room, player, tile.deck === 'unluck' ? 'unluck' : 'luck');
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

/**
 * 抽卡：deck = 'luck' | 'unluck' | null(一半一半，功能地产用)
 * 返回广播给前端的卡牌信息（title / kind / delta / text），前端据此播动画。
 */
function drawCard(room, player, deck) {
  let useLuck;
  if (deck === 'luck') useLuck = true;
  else if (deck === 'unluck') useLuck = false;
  else useLuck = Math.random() < 0.5;
  const pile = useLuck ? LUCK_CARDS : UNLUCK_CARDS;
  const idx = Math.floor(Math.random() * pile.length);
  const card = pile[idx];
  const e = card.effect;

  // 计算这次卡牌对玩家的实际金额影响（缩放后），用于前端展示
  let delta = 0;
  let shownAmount = 0;
  if (e.type === 'money') { shownAmount = scaled(room, Math.abs(e.amount)); delta = e.amount >= 0 ? shownAmount : -shownAmount; }
  else if (e.type === 'collectAll') shownAmount = scaled(room, e.amount);
  else if (e.type === 'payAll') shownAmount = scaled(room, e.amount);

  pushLog(room, `🎴 ${player.name} 抽到${useLuck ? '好运卡' : '厄运卡'}：${card.title} — ${card.text}`);
  /* 【v9】lastCard 独立于 lastEvent：抽到「后退 3 格」这类会移动的卡时，
     后续 resolveTile 会覆盖 lastEvent，前端就看不到洗牌/翻牌动画了 */
  room.lastCard = {
    at: Date.now(),
    playerId: player.id,
    deck: useLuck ? 'luck' : 'unluck',
    title: card.title,
    body: card.text,
    delta: 0,
  };
  room.lastEvent = {
    tileId: player.pos,
    at: Date.now(),
    kind: 'card',
    deck: useLuck ? 'luck' : 'unluck',
    cardIndex: idx,
    cardTotal: pile.length,
    title: card.title,
    body: card.text,
    effectType: e.type,
    delta,
    amount: shownAmount,
    text: `${card.title}：${card.text}`,
  };

  room.lastCard.delta = delta;
  if (e.type === 'money') {
    if (delta >= 0) player.money += delta;
    else pay(room, player, -delta, null);
    return;
  }
  if (e.type === 'jail') { sendToJail(room, player); return; }
  if (e.type === 'jailCard') {
    player.jailCards += 1;
    room.lastEvent.text = '获得一张「后台通行证」（免狱卡）';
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
    const amt = scaled(room, e.amount);
    room.players.forEach((p) => {
      if (p.id === player.id || p.bankrupt) return;
      if (p.money >= amt) { p.money -= amt; player.money += amt; }
      else pay(room, p, amt, player);
    });
    return;
  }
  if (e.type === 'payAll') {
    const amt = scaled(room, e.amount);
    room.players.forEach((p) => {
      if (p.id === player.id || p.bankrupt) return;
      pay(room, player, amt, p);
    });
    return;
  }
  if (e.type === 'freeUpgrade') {
    // 找一处最便宜的可升级地产，免费升一级
    const owned = tilesOf(room, player.id)
      .map((id) => ({ id, tile: BOARD[id], st: room.tiles[id] }))
      .filter((x) => x.tile.type === 'property' && !x.st.mortgaged && x.st.houses < RULES.maxHouses)
      .sort((a, b) => a.st.houses - b.st.houses || a.tile.price - b.tile.price);
    if (owned.length) {
      const t = owned[0];
      t.st.houses += 1;
      room.lastEvent.text = `《${t.tile.name}》免费升级为 ${LEVEL_LABEL[t.st.houses] || t.st.houses + ' 级'}`;
      pushLog(room, `🎁 ${player.name} 的《${t.tile.name}》免费升级到 ${t.st.houses} 级`);
    } else {
      player.money += 120;
      room.lastEvent.text = '暂时没有可升级的地产，改为领 $120 补贴（不足则照实发放）';
    }
    return;
  }
  if (e.type === 'extraRoll') {
    player.bonusRolls = (player.bonusRolls || 0) + 1;
    room.lastEvent.text = '获得一次额外掷骰机会';
  }
}

/** 兼容旧调用：音乐节主舞台 → 随机好运/厄运卡 */
function drawEvent(room, player) { drawCard(room, player, null); }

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
  if (room.pendingUpgrade) {
    room.phase = 'awaitUpgrade'; // 落到自己地产：等玩家决定是否盖房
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
  room.rollSeq = (room.rollSeq || 0) + 1; // 【v9】掷骰序号：前端动画时序靠它对齐
  const isDouble = d1 === d2;
  const total = d1 + d2;

  /* --- 在监狱中（v5 新规则）---
   * 入狱后必须等下个回合才能掷骰；
   * 连续掷出 2 次对子（中间不能断）才能自动出狱；
   * 期间可以随时缴保释金直接出来；
   * 兜底：关满 maxJailTurns 回合强制缴保释金出狱，避免卡死。
   */
  if (player.inJail) {
    if (isDouble) {
      player.jailDoubles = (player.jailDoubles || 0) + 1;
      if (player.jailDoubles >= RULES.jailDoublesNeeded) {
        player.inJail = false;
        player.jailTurns = 0;
        player.jailDoubles = 0;
        pushLog(room, `${player.name} 连续掷出 ${RULES.jailDoublesNeeded} 次对子（${d1}+${d2}），重获舞台通行证！`);
        room.lastEvent = {
          tileId: player.pos,
          at: Date.now(),
          kind: 'jailOut',
          amount: total,
          text: `连续对子逃离后台，前进 ${total} 步`,
        };
        moveBy(room, player, total);
        resolveTile(room, player);
        finishMove(room, player);
        return;
      }
      player.jailTurns += 1;
      pushLog(room, `${player.name} 掷出对子 ${d1}+${d2}（${player.jailDoubles}/${RULES.jailDoublesNeeded}），还差一次对子才能离开后台`);
      room.lastEvent = {
        tileId: player.pos,
        at: Date.now(),
        kind: 'jailStay',
        text: `对子 ${player.jailDoubles}/${RULES.jailDoublesNeeded}：连续再掷一次对子即可出狱`,
      };
      endTurnAuto(room);
      return;
    }

    // 没掷出对子：连续计数归零
    const had = player.jailDoubles || 0;
    player.jailDoubles = 0;
    player.jailTurns += 1;
    if (player.jailTurns >= RULES.maxJailTurns) {
      const fine = scaled(room, RULES.jailFine);
      pushLog(room, `${player.name} 关满 ${RULES.maxJailTurns} 回合，强制缴纳保释金 $${fine}`);
      player.inJail = false;
      player.jailTurns = 0;
      pay(room, player, fine, null);
      if (room.debt) {
        endTurnAuto(room);
        return;
      }
      moveBy(room, player, total);
      resolveTile(room, player);
      finishMove(room, player);
      return;
    }
    pushLog(room, `${player.name} 在后台等候，掷出 ${d1}+${d2}${had ? '，对子连续中断' : ''}`);
    room.lastEvent = {
      tileId: player.pos,
      at: Date.now(),
      kind: 'jailStay',
      text: `还差 ${RULES.jailDoublesNeeded} 次连续对子才能出狱`,
    };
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

/* ---------------------------- 座位接管 ----------------------------
 * 【网络顺畅化 2/5】断线重连的关键：
 *   浏览器生成一个持久 clientId（localStorage），换 socket.id 也能认回原座位。
 *   即使旧连接在服务端还没超时（connected 仍为 true）也能安全接管，
 *   并把旧 socket 踢掉，避免「两个连接同时操作同一玩家」。
 * ------------------------------------------------------------------ */
/* 换 socket.id 之后，把所有「按玩家 id 记账」的地方一起搬到新 id：
 * 地产归属、抵押/交易/待决策/债务/胜者/事件横幅。漏一处就会出现
 * 「重连后地不是自己的了」这种致命 bug。 */
function rebindPlayerId(room, oldId, newId) {
  if (!oldId || !newId || oldId === newId) return;
  (room.tiles || []).forEach((st) => {
    if (st && st.owner === oldId) st.owner = newId;
  });
  if (room.trade) {
    if (room.trade.fromId === oldId) room.trade.fromId = newId;
    if (room.trade.toId === oldId) room.trade.toId = newId;
  }
  if (room.debt) {
    if (room.debt.playerId === oldId) room.debt.playerId = newId;
    if (room.debt.creditorId === oldId) room.debt.creditorId = newId;
  }
  if (room.pendingBuy && room.pendingBuy.playerId === oldId) room.pendingBuy.playerId = newId;
  if (room.pendingUpgrade && room.pendingUpgrade.playerId === oldId) room.pendingUpgrade.playerId = newId;
  if (room.winnerId === oldId) room.winnerId = newId;
  if (room.lastEvent) {
    if (room.lastEvent.fromId === oldId) room.lastEvent.fromId = newId;
    if (room.lastEvent.toId === oldId) room.lastEvent.toId = newId;
  }
}

function findSeatByClient(room, clientId) {
  if (!clientId) return null;
  return room.players.find((p) => p.clientId === clientId) || null;
}

function bindSeat(socket, room, player) {
  const oldSocketId = player.id;
  if (oldSocketId && oldSocketId !== socket.id) {
    const old = io.sockets.sockets.get(oldSocketId);
    if (old) {
      old.leave(room.code);
      socketRoom.delete(oldSocketId);
      old.data.replaced = true; // 标记：它的 disconnect 不要再把玩家置为掉线
      // 通知被顶替的窗口：同一浏览器开了新窗口/新标签，旧窗口退出即可，避免两个界面互相打架
      old.emit('session:replaced', { reason: '该玩家已在另一个窗口重新连接' });
    }
  }
  rebindPlayerId(room, oldSocketId, socket.id); // 关键：房产/交易/债务跟着人走
  player.id = socket.id;
  player.connected = true;
  if (room.hostId === oldSocketId) room.hostId = socket.id;
  socket.join(room.code);
  socketRoom.set(socket.id, room.code);
  socket.data.clientId = player.clientId;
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
  socket.on('room:create', ({ name, clientId } = {}, cb) => {
    const room = createRoom(socket.id, name, clientId);
    socket.join(room.code);
    socketRoom.set(socket.id, room.code);
    pushLog(room, `${playerOf(room, socket.id).name} 创建了房间 ${room.code}`);
    broadcast(room);
    if (typeof cb === 'function') cb({ ok: true, code: room.code });
  });

  /* ---- 加入房间 ---- */
  socket.on('room:join', ({ code, name, clientId } = {}, cb) => {
    const key = String(code || '').trim().toUpperCase();
    const room = rooms.get(key);
    const safeName = String(name || 'Player').slice(0, 12);
    if (!room) {
      if (typeof cb === 'function') cb({ ok: false, error: '房间不存在' });
      return;
    }
    /* 断线重连 / 换标签页：先按 clientId 认回原座位（旧连接未超时也能接管），
       再退回「同名且已掉线」的兼容逻辑。 */
    const seat = findSeatByClient(room, clientId)
      || room.players.find((p) => !p.connected && p.name === safeName);
    if (seat) {
      bindSeat(socket, room, seat);
      pushLog(room, `${seat.name} 重新连接`);
      if (typeof cb === 'function') cb({ ok: true, code: room.code, playerId: seat.id, resumed: true });
      broadcast(room);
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
    addPlayer(room, socket.id, safeName, clientId);
    socket.join(room.code);
    socketRoom.set(socket.id, room.code);
    pushLog(room, `${playerOf(room, socket.id).name} 加入了房间`);
    broadcast(room);
    if (typeof cb === 'function') cb({ ok: true, code: room.code });
  });

  /* ---- 断线重连：只要带着自己的 clientId，就回到原座位 ---- */
  socket.on('room:resume', ({ code, clientId, name } = {}, cb) => {
    const key = String(code || '').trim().toUpperCase();
    const room = rooms.get(key);
    if (!room) {
      if (typeof cb === 'function') cb({ ok: false, error: '房间已不存在' });
      return;
    }
    const seat = findSeatByClient(room, clientId)
      || room.players.find((p) => !p.connected && p.name === String(name || '').slice(0, 12));
    if (!seat) {
      if (typeof cb === 'function') cb({ ok: false, error: '座位已失效' });
      return;
    }
    bindSeat(socket, room, seat);
    /* 全员离线期间自动流转被暂停过：回来后把该走的回合补上 */
    if (room.started && !room.advanceAt && canAutoAdvance(room)) scheduleAdvance(room);
    if (typeof cb === 'function') cb({ ok: true, code: room.code, playerId: seat.id });
    pushLog(room, `${seat.name} 重新连接`);
    broadcast(room);
  });

  /* ---- 主动补拉全量状态：重连、切回前台、发现版本跳跃时调用 ---- */
  socket.on('room:sync', (_payload, cb) => {
    const { room, player } = ctx(socket);
    if (!room) {
      if (typeof cb === 'function') cb({ ok: false, error: '不在房间中' });
      return;
    }
    const state = publicState(room);
    socket.emit('state', state);
    if (typeof cb === 'function') cb({ ok: true, rev: state.rev, playerId: player ? player.id : null });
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
    const price = room.pendingBuy.price != null ? room.pendingBuy.price : scaled(room, tile.price);
    if (player.money < price) return fail(socket, '资金不足');
    player.money -= price;
    st.owner = player.id;
    st.houses = 0;
    st.mortgaged = false;
    st.boughtAt = price; // 记录实付价格（动态价格下，资产面板展示更直观）
    room.pendingBuy = null;
    pushLog(room, `${player.name} 用 $${price} 买下《${tile.name}》`);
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
      player.jailDoubles = 0;
      pushLog(room, `${player.name} 使用免狱卡离开后台`);
    } else {
      const fine = scaled(room, RULES.jailFine);
      if (player.money < fine) return fail(socket, `资金不足以支付保释金（$${fine}）`);
      pay(room, player, fine, null);
      player.inJail = false;
      player.jailTurns = 0;
      player.jailDoubles = 0;
      pushLog(room, `${player.name} 支付 $${fine} 保释金，离开后台`);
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

  /* ---- 【v9】game:upgrade 已下线：升级只能在「棋子走到自己的地产」时通过弹窗触发 ---- */

  /* ---- 落到自己地产时的升级询问：accept=true 盖房 / false 放弃 ---- */
  socket.on('game:upgradeDecision', ({ accept } = {}) => {
    const { room, player } = ctx(socket);
    if (!room || !player) return;
    const pu = room.pendingUpgrade;
    if (!pu || pu.playerId !== socket.id) return;
    const tile = BOARD[pu.tileId];
    const st = room.tiles[pu.tileId];
    room.pendingUpgrade = null;
    if (accept) {
      const res = upgradeTile(room, player, tile, st);
      if (!res.ok) fail(socket, res.error);
    } else {
      pushLog(room, `${player.name} 放弃升级《${tile.name}》`);
    }
    room.phase = 'awaitEnd';
    if (!room.debt) finishMove(room, player);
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
    // 这个 socket 已被新连接接管（重连/新标签页）：别再把人标成掉线
    if (player.id !== socket.id) return;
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

/* 【网络顺畅化 3/5】房间不再「全员掉线立刻销毁」。
 * 手机上切个 App、地铁进隧道都会瞬间掉线，立即清房会让重连永远失败。
 * 改为：全员掉线后进入保留期（EMPTY_ROOM_TTL），期间任何人凭 clientId 都能回来；
 * 保留期内没人回来才真正回收，避免内存泄漏。
 */
function cleanupRoom(room) {
  if (room.players.every((p) => !p.connected)) {
    if (!room.emptySince) room.emptySince = Date.now();
    // 全员离线时停掉自动流转，避免没人看的回合继续跑
    clearAdvanceTimer(room);
  } else {
    room.emptySince = 0;
  }
}

const EMPTY_ROOM_TTL = 10 * 60 * 1000; // 房间无人 10 分钟后回收（可自行调整）
setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms) {
    if (room.players.every((p) => !p.connected) && room.emptySince && now - room.emptySince > EMPTY_ROOM_TTL) {
      clearAdvanceTimer(room);
      rooms.delete(code);
    }
  }
}, 60 * 1000).unref();

function startGame(room) {
  clearAdvanceTimer(room);
  room.started = true;
  room.players.forEach((p) => {
    p.money = RULES.startMoney;
    p.pos = 0;
    p.inJail = false;
    p.jailTurns = 0;
    p.jailDoubles = 0;
    p.jailCards = 0;
    p.bonusRolls = 0;
    p.freePass = 0;
    p.skipTurns = 0;
    p.bankrupt = false;
  });
  room.tiles = BOARD.map((t) => (isOwnable(t) ? { owner: null, houses: 0, mortgaged: false } : null));
  room.turn = 0;
  room.rounds = 0; // 通胀重置
  room.phase = 'awaitRoll';
  room.dice = [1, 1];
  room.doubles = 0;
  room.pendingBuy = null;
  room.pendingUpgrade = null;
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

server.listen(PORT, '0.0.0.0', () => {
  console.log(`🎸 Taylor Eras Monopoly server listening on :${PORT}`);
});

module.exports = { app, server, io };
