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
  jailEnterDelayMs: 6500, // 【v21】走到下台地块后先停稳提示「走到下台」，最迟这么久再进后台（客户端会提前确认）
  passGoBonus: 500, // 【v20】每次经过 / 停在开场，立刻发放 $500（固定金额，不随通胀浮动）
  maxPlayers: 4, // 单房间玩家上限
  minPlayers: 2, // 最少几人可开局
  mortgageInterest: 0.12, // 赎回利息（12%）
  houseCostFactor: 0.7, // 每级升级费 = 地价 × 该系数
  mortgageFactor: 0.5, // 抵押可得现金 = 地价 × 该系数
  maxHouses: 3, // 满级 3 级：0=已购未升级(音符) / 1=磁带 / 2=CD / 3=黑胶唱片

  /* 基础租金 = 地价 × 0.5（至少半价），之后每级按倍数上涨 */
  rentFactors: [0.5, 0.95, 1.5, 2.2],

  /* 通胀：只按整轮递增，速度很慢 */
  inflationStart: 1,
  inflationStep: 0.02,
  inflationMax: 2.4,

  /* 【v10】下台 = 停止一回合（跳过下一次行动） */
  jailSkipTurns: 1,
  cardPublicDelayMs: 2600, // 【v17】抽卡动画时长：这段时间内不向其他玩家播报本次抽卡
  /* 【v15】被送进后台的罚款 */
  jailFine: 200,

  /* 【v10】保护结界：最多叠 2 次免单 */
  shieldMax: 2,

  /* 【v10】房产交易站 / 周边商店 */
  stationBuyPrice: 350, // 买一块闲置地产
  stationSnatchPrice: 500, // 抢一块他人地产（等级清零）
  shopStepPrice: 260, // 控步道具
  shopDemoPrice: 300, // 拆迁道具
  shopRobPrice: 380, // 掠夺道具
  robCash: 300, // 掠夺：直接抢到的现金
  stepMin: 1,
  stepMax: 12,

  cardAnimMs: 2600, // 抽卡动画期间不切回合的时间（前端动画约 2.4s）
  // 自动回合流转的延时（毫秒）：让前端把落格横幅播完再交给下一位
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
/* 【v11】全局只允许两种填色：浅奶黄（功能/角/抽卡）与柔炭灰（可购买住宅） */
const PALETTE = {
  cream: '#f6e8c3',      // 浅奶黄
  charcoal: '#4a4a50',   // 柔炭灰
  onCream: '#26262b',    // 奶黄底上的字色
  onCharcoal: '#f6e8c3', // 炭灰底上的字色
};

const GROUPS = {
  /* 【v11】只保留专辑名，地块颜色统一由 PALETTE 决定（全局仅两种纯色） */
  fearless: { label: 'Fearless' },
  red: { label: 'Red' },
  n1989: { label: '1989' },
  reputation: { label: 'reputation' },
  lover: { label: 'Lover' },
  midnights: { label: 'Midnights' },

  /* 6 类功能地块：不可购买、踩到直接触发 */
  portal: { label: '随机传送站' },
  carddraw: { label: '灵感抽取点' },
  rest: { label: '休息驿站' },
  shield: { label: '保护结界' },
  station: { label: '房产交易站' },
  shop: { label: '周边商店' },
};

/* ============================================================
 * 【可修改区 3】棋盘 36 格（10×10 外圈，每边 9 格）
 * 顺序：从起点（右下角）出发，沿棋盘逆时针一圈
 * 每格 type 可选：go / property / event / jail / parking / gotojail
 * 地产价格 price 直接改数字即可（租金、升级费、抵押额会自动按系数算）
 * ============================================================ */
const BOARD_SPEC = [
  /* 【v13】40 格「台阶棋盘」：左右竖列笔直，上下横排内外两层对称
     · 顶/底横排：第 1、2 格在外侧基准线 → 缩进两格（第 2 行/第 8 行的单格做台阶侧边）
       → 内缩段一直走到倒数第 3 格 → 最后 2 格回到外侧基准线
     · 台阶侧边用地块补齐，全盘无缝；中央对局区 = 第 4~6 行 × 第 2~8 列
     · 24 块普通住宅 + 6 类功能地块 + 6 张抽卡格 + 4 个角 = 40 格 */
  /*  0 */{ type: 'go', name: 'Eras Tour 开场', short: '开场' },
  /*  1 */{ type: 'property', group: 'fearless', name: 'Love Story', short: 'Love Story', price: 100 },
  /*  2 */{ type: 'property', group: 'fearless', name: 'You Belong With Me', short: 'You Belong With Me', price: 110 },
  /*  3 */{ type: 'special', kind: 'station', name: '房产交易站', short: '交易站', icon: '🏛️' },
  /*  4 */{ type: 'property', group: 'fearless', name: 'Fifteen', short: 'Fifteen', price: 120 },
  /*  5 */{ type: 'luck', name: '好运卡 · Lucky Draw', short: '好运卡' },
  /*  6 */{ type: 'property', group: 'fearless', name: 'White Horse', short: 'White Horse', price: 130 },
  /*  7 */{ type: 'property', group: 'red', name: '22', short: '22', price: 140 },
  /*  8 */{ type: 'gotojail', name: '被请下台', short: '下台' },
  /*  9 */{ type: 'unluck', name: '厄运卡 · Bad Luck', short: '厄运卡' },
  /* 【v14】上排台阶移到第 3 列：All Too Well 前移到 row1col7、I Knew/传送站 各左移一格 */
  /* 10 */{ type: 'property', group: 'red', name: 'All Too Well', short: 'All Too Well', price: 160 },
  /* 11 */{ type: 'property', group: 'red', name: 'I Knew You Were Trouble', short: 'I Knew You Were Trouble', price: 150 },
  /* 12 */{ type: 'special', kind: 'portal', name: '随机传送站', short: '传送站', icon: '🌀' },
  /* 13 */{ type: 'property', group: 'red', name: 'We Are Never Ever Getting Back Together', short: 'We Are Never Ever Getting Back Together', price: 170 },
  /* 14 */{ type: 'luck', name: '好运卡 · Lucky Draw', short: '好运卡' },
  /* 15 */{ type: 'special', kind: 'rest', name: '休息驿站', short: '休息站', icon: '🪑' },
  /* 16 */{ type: 'property', group: 'n1989', name: 'Style', short: 'Style', price: 190 },
  /* 17 */{ type: 'unluck', name: '厄运卡 · Bad Luck', short: '厄运卡' },
  /* 18 */{ type: 'property', group: 'n1989', name: 'Blank Space', short: 'Blank Space', price: 180 },
  /* 19 */{ type: 'property', group: 'n1989', name: 'Shake It Off', short: 'Shake It Off', price: 200 },
  /* 20 */{ type: 'parking', name: 'Soundcheck 休息室', short: '休息室' },
  /* 21 */{ type: 'property', group: 'n1989', name: 'Bad Blood', short: 'Bad Blood', price: 210 },
  /* 22 */{ type: 'special', kind: 'shield', name: '保护结界', short: '结界', icon: '🛡️' },
  /* 23 */{ type: 'property', group: 'n1989', name: 'Wildest Dreams', short: 'Wildest Dreams', price: 220 },
  /* 24 */{ type: 'property', group: 'reputation', name: 'Delicate', short: 'Delicate', price: 230 },
  /* 25 */{ type: 'unluck', name: '厄运卡 · Bad Luck', short: '厄运卡' },
  /* 26 */{ type: 'property', group: 'reputation', name: 'Look What You Made Me Do', short: 'Look What You Made Me Do', price: 240 },
  /* 27 */{ type: 'property', group: 'reputation', name: 'Getaway Car', short: 'Getaway Car', price: 250 },
  /* 28 */{ type: 'jail', name: '后台等候', short: '后台' },
  /* 29 */{ type: 'property', group: 'reputation', name: 'End Game', short: 'End Game', price: 260 },
  /* 30 */{ type: 'property', group: 'reputation', name: 'I Did Something Bad', short: 'I Did Something Bad', price: 270 },
  /* 31 */{ type: 'special', kind: 'shop', name: '周边商店', short: '商店', icon: '🛍️' },
  /* 32 */{ type: 'property', group: 'lover', name: 'Cruel Summer', short: 'Cruel Summer', price: 280 },
  /* 33 */{ type: 'property', group: 'lover', name: 'Lover', short: 'Lover', price: 290 },
  /* 34 */{ type: 'luck', name: '好运卡 · Lucky Draw', short: '好运卡' },
  /* 35 */{ type: 'property', group: 'lover', name: 'The Archer', short: 'The Archer', price: 300 },
  /* 36 */{ type: 'special', kind: 'carddraw', name: '灵感抽取点', short: '抽卡点', icon: '🎴' },
  /* 37 */{ type: 'special', kind: 'shop', name: '周边商店', short: '商店', icon: '🛍️' }, // 【v16】第二处道具商店（与 31 号在底排左右对称）
  /* 38 */{ type: 'property', group: 'midnights', name: 'Karma', short: 'Karma', price: 320 },
  /* 39 */{ type: 'property', group: 'midnights', name: 'Anti-Hero', short: 'Anti-Hero', price: 330 },
];

/* 【可修改区 3-b】功能型地产的特殊机制说明（价格在上面 BOARD_SPEC 里改）
 *   merch    周边摊位：付租金给主人时，主人额外从银行领到等额加码（收双份）
 *   vip      VIP 通道：付完租金后，付款方获得 1 次「额外掷骰」（本回合可掷两次）
 *   festival 音乐节主舞台：付完租金后，付款方再抽一张 Era 事件卡
 *   radio    电台点播：付完租金后，全场每位玩家从银行领 $RULES.radioDividend 版税
 */
const FUNCTIONAL_INFO = {
  portal: {
    tag: '随机传送',
    icon: '🌀',
    desc: '随机传送站：免费把棋子随机传送到棋盘任意一格，并立刻结算那一格的效果。',
  },
  carddraw: {
    tag: '强制抽卡',
    icon: '🎴',
    desc: '灵感抽取点：强制抽一张卡（好运 / 厄运各 50%），并立刻生效。',
  },
  rest: {
    tag: '休息一回合',
    icon: '🪑',
    desc: '休息驿站：本回合就此结束，下一回合直接跳过掷骰，什么都不用做。',
  },
  shield: {
    tag: '免单护盾',
    icon: '🛡️',
    desc: `保护结界：获得 1 次免单护盾（最多 ${2} 次），下次被收租金 / 罚款时直接清零。`,
  },
  station: {
    tag: '买卖地产',
    icon: '🏛️',
    desc: '房产交易站：付 $350 可以买下任意一块闲置地产；付 $500 可以强行抢走他人一块地产（等级清零）。',
  },
  shop: {
    tag: '三件道具',
    icon: '🛍️',
    desc: '周边商店：控步道具（指定任意玩家下一步步数）/ 拆迁道具（走到他人房产时降级并免租）/ 掠夺道具（与对手同格时抢 $300 或一处房产）。',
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
function buildBoard(specs) {
  return (specs || BOARD_SPEC).map((spec, id) => {
    /* 功能型地产：可买、可抵押、可交易，但不能盖房，使用费固定为售价的 specialRentFactor */
    if (spec.type === 'special') {
      /* 【v10】功能地块：不可购买、不可抵押、不可升级，踩到直接触发效果 */
      const info = FUNCTIONAL_INFO[spec.kind] || {};
      const palette = GROUPS[spec.kind] || {};
      return {
        id,
        ...spec,
        group: 'fn_' + spec.kind,
        groupLabel: palette.label || '功能地块',
        fill: 'cream',
        color: PALETTE.cream,
        ink: PALETTE.onCream,
        rent: null,
        houseCost: 0,
        upgradeable: false,
        ownable: false,
        tag: info.tag || '',
        icon: spec.icon || info.icon || '✨',
        desc: info.desc || '',
      };
    }
    if (spec.type === 'luck' || spec.type === 'unluck') {
      // 抽卡格：带上所属牌堆，前端按 deck 决定洗牌/翻牌颜色
      return { id, ...spec, deck: spec.type, type: 'event', fill: 'cream', color: PALETTE.cream, ink: PALETTE.onCream };
    }
    if (spec.type !== 'property') {
      /* 角 / 抽卡格也统一铺一块纯色（整块填充，不用渐变） */
      return { id, ...spec, fill: 'cream', color: PALETTE.cream, ink: PALETTE.onCream };
    }
    const price = spec.price;
    const rent = RULES.rentFactors.map((f) => Math.round((price * f) / 5) * 5);
    return {
      id,
      ...spec,
      groupLabel: GROUPS[spec.group].label,
      fill: 'charcoal',
      color: PALETTE.charcoal,
      ink: PALETTE.onCharcoal,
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
/* 【v17】棋盘改为按人数生成：所有取格子 / 取长度的操作都要经过房间自己的棋盘 */
const boardOf = (room) => (room && room.board && room.board.length ? room.board : BOARD);
const T = (room, id) => boardOf(room)[id];
const boardLen = (room) => boardOf(room).length;
const jailIdOf = (room) => boardOf(room).findIndex((t) => t.type === 'jail');
const goIdOf = (room) => boardOf(room).findIndex((t) => t.type === 'go');

/** 某张专辑在「本局棋盘」上的全部格子（人少时专辑可能只剩 1 张） */
function groupTilesOf(room, group) {
  if (!room._gt || room._gtKey !== (room.board ? room.board.length : 0)) {
    const m = {};
    boardOf(room).forEach((t) => {
      if (t && t.type === 'property') {
        m[t.group] = m[t.group] || [];
        m[t.group].push(t.id);
      }
    });
    room._gt = m;
    room._gtKey = room.board ? room.board.length : 0;
  }
  return room._gt[group] || [];
}

/** 人数 → 网格边长：4 人 9×9(40 格)、3 人 8×8(36 格)、2 人 7×7(32 格) */
function gridForPlayers(n) {
  return Math.max(7, Math.min(9, (Number(n) || 2) + 5));
}
/** 台阶环的总格数：2H+2W+4（H=W=G） */
function tilesForGrid(G) {
  return 4 * G + 4;
}

/** 【v17】按人数生成本局棋盘：功能格全部保留，地产按均匀间隔抽掉几首 */
function boardForPlayers(n) {
  const G = gridForPlayers(n);
  const total = tilesForGrid(G);
  const fixedSpecs = BOARD_SPEC.filter((t) => t.type !== 'property');
  const propSpecs = BOARD_SPEC.filter((t) => t.type === 'property');
  const need = Math.max(4, Math.min(propSpecs.length, total - fixedSpecs.length));
  const keep = new Set();
  if (need >= propSpecs.length) {
    propSpecs.forEach((_, i) => keep.add(i));
  } else {
    for (let i = 0; i < need; i += 1) {
      keep.add(Math.round((i * (propSpecs.length - 1)) / (need - 1)));
    }
  }
  let pi = 0;
  const specs = [];
  BOARD_SPEC.forEach((t) => {
    if (t.type !== 'property') { specs.push(t); return; }
    if (keep.has(pi)) specs.push(t);
    pi += 1;
  });
  return buildBoard(specs);
}

/** 是否可被玩家持有：普通地产 + 功能型地产（功能地产不可升级） */
const isOwnable = (t) => !!t && t.type === 'property'; /* 【v10】功能地块不再可购买 */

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
    events: [], // 【v11】公屏事件播报
    eventSeq: 0,
    pendingBuy: null, // { playerId, tileId }
    pendingStation: null, // 【v10】房产交易站：{ playerId, tileId }
    pendingDemo: null, // 【v10】拆迁道具询问
    pendingRob: null, // 【v10】掠夺道具询问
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
    dir: 0, // 【v15】行进方向：0=未定 / +1=逆时针（索引增大）/ -1=顺时针（索引减小）
    firstRoll: true, // 【v15】是否还没掷过第一次骰子
    inJail: false,
    jailTurns: 0,
    jailCards: 0,
    shield: 0, // 【v10】保护结界：免付租金/罚款的层数
    items: { step: 0, demo: 0, rob: 0 }, // 【v10】周边商店道具
    forceSteps: 0, // 【v10】被控步道具指定的下一步步数
    skipTurns: 0, // 【v10】休息驿站 / 下台：还要跳过几个回合
    doubleStreak: 0, // 【v11】连续掷出对子的次数（满 3 次请回台）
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

/* 【v11】全局事件播报：每条带自增 id，前端按 id 增量弹「公屏事件」 */
function pushEvent(room, text, kind = 'info') {
  room.eventSeq = (room.eventSeq || 0) + 1;
  room.events = room.events || [];
  room.events.push({ id: room.eventSeq, t: Date.now(), kind, text });
  if (room.events.length > 60) room.events.shift();
  return room.eventSeq;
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
  const ids = groupTilesOf(room, group);
  return ids.length > 0 && ids.every((id) => room.tiles[id] && room.tiles[id].owner === playerId);
}

function groupHasMortgage(room, group) {
  return groupTilesOf(room, group).some((id) => room.tiles[id] && room.tiles[id].mortgaged);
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
  pushEvent(room, `🏠 ${player.name} 把《${tile.name}》升级到 ${label}（-$${chk.cost}）`, 'upgrade');
  settleDebtIfPossible(room);
  return { ok: true, cost: chk.cost };
}

/** 当前可抵押变现总额 */
function mortgageCapacity(room, player) {
  return tilesOf(room, player.id).reduce((sum, id) => {
    const st = room.tiles[id];
    if (st.mortgaged) return sum;
    return sum + T(room, id).mortgageValue;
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
    board: boardOf(room),   // 【v17】本局棋盘（人数不同 → 格子数不同）
    size: boardLen(room),
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      token: p.token,
      money: p.money,
      pos: p.pos,
    dir: p.dir || 0,
    firstRoll: p.firstRoll !== false,
      inJail: p.inJail,
      jailCards: p.jailCards,
      jailDoubles: p.jailDoubles || 0,
      jailTurns: p.jailTurns || 0,
      bonusRolls: p.bonusRolls || 0,
      shield: p.shield || 0,
      items: p.items || { step: 0, demo: 0, rob: 0 },
      forceSteps: p.forceSteps || 0,
      skipTurns: p.skipTurns || 0,
      doubleStreak: p.doubleStreak || 0,
      bankrupt: p.bankrupt,
      connected: p.connected,
      props: tilesOf(room, p.id),
    })),
    pendingBuy: room.pendingBuy,
    pendingUpgrade: room.pendingUpgrade,
    pendingStation: room.pendingStation || null,
    pendingDemo: room.pendingDemo || null,
    pendingRob: room.pendingRob || null,
    economy: {
      index: econIndex(room), // 通胀系数（租金/地价等比缩放）
      rounds: room.rounds || 0, // 已完成的整轮数
      step: RULES.inflationStep,
    },
    inflation: econIndex(room),
    debt: room.debt,
    trade: room.trade,
    winnerId: room.winnerId,
    moves: (room.moves || []).slice(-12), // 【v21】移动轨迹：骰子点数 ↔ 实际走格数严格一致
    pendingJail: room.pendingJail || null, // 【v21】先提示「走到下台」，再进后台
    lastEvent: room.lastEvent,
    lastCard: room.lastCard || null, // 【v9】抽卡动画独立事件（不会被落格结果覆盖）
    advanceAt: room.advanceAt || null, // 服务端排定的「下一位」时间戳
    autoAdvanceMs: RULES.autoAdvanceMs,
    log: room.log.slice(-40),
    events: (room.events || []).slice(-14), // 【v11】公屏事件播报
    eventSeq: room.eventSeq || 0,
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
  /* 【v10】保护结界：付租金 / 罚款时自动整单免除，一次消耗一层护盾 */
  if ((player.shield || 0) > 0) {
    player.shield -= 1;
    pushLog(room, `🛡️ ${player.name} 的保护结界生效，免付 $${amount}`);
    pushEvent(room, `🛡️ ${player.name} 的保护结界生效，免付 $${amount}`, 'shield');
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
  pushEvent(room, `💀 ${player.name} 破产出局`, 'bankrupt');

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
  room.pendingStation = null;
  room.pendingDemo = null;
  room.pendingRob = null;
  room.pendingJail = null;
  room.debt = null;
  room.lastEvent = null;
  if (room.phase === 'over') return;

  const n = room.players.length;
  const from = room.turn;

  /* ① 找下一位：跳过破产的、跳过「休息 / 下台」的 */
  let next = null;
  let wrapped = false;
  for (let k = 1; k <= n; k += 1) {
    const idx = (from + k) % n;
    if (idx <= from) wrapped = true; // 这一圈走完了
    const p = room.players[idx];
    if (!p || p.bankrupt) continue;
    if ((p.skipTurns || 0) > 0) {
      p.skipTurns -= 1;
      if (p.inJail) {
        p.inJail = false;
        p.jailTurns = 0;
        p.jailDoubles = 0;
        pushLog(room, `🚪 ${p.name} 在后台待了一回合，重新上台`);
      } else {
        pushLog(room, `🪑 ${p.name} 在休息驿站歇了一场，本回合跳过${p.skipTurns ? `（还剩 ${p.skipTurns} 次）` : ''}`);
      }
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

  /* ② 完成一整圈 → 通胀上涨 */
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
    !room.pendingStation &&
    !room.pendingDemo &&
    !room.pendingRob &&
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

/** 【v21】移动轨迹：把「这一步实际走了几格、朝哪边」告诉前端，
 *  棋子动画按轨迹逐格播，保证骰子点数 = 实际经过的格子数（卡牌挪动不会被算反） */
function recordMove(room, player, from, to, kind, sign, steps) {
  room.moves = room.moves || [];
  room.moves.push({ playerId: player.id, from, to, kind, sign, steps, at: Date.now() });
  if (room.moves.length > 24) room.moves.shift();
  return to;
}

/** 【v20】把本步的过起点奖励写进落格播报，避免玩家"钱多了却不知道为什么" */
function noteGoBonusInLanding(room, player) {
  const bonus = player.goBonus || 0;
  if (!bonus) return;
  player.goBonus = 0;
  const ev = room.lastEvent;
  if (!ev || !ev.text || /经过开场/.test(ev.text)) return;
  const tail = `（本步经过开场，+$${bonus}）`;
  ev.text += tail;
  if (ev.publicText) ev.publicText += tail;
}

/** 【v20】经过开场奖励：每次踏入 0 号格（开场）立刻到账，固定 $500，不随通胀浮动 */
function grantPassGo(room, player, laps = 1) {
  const amount = RULES.passGoBonus * laps;
  if (!amount) return 0;
  player.money += amount;                       // 立刻发放，不等回合结束
  player.goLaps = (player.goLaps || 0) + laps;  // 记录本步绕了几圈，落格播报会用
  player.goBonus = (player.goBonus || 0) + amount;
  pushLog(room, `💰 ${player.name} 经过开场，获得 $${amount}`);
  pushEvent(room, `💰 ${player.name} 经过开场，获得 $${amount}`, 'go');
  return amount;
}

function moveTo(room, player, target, collectGo) {
  const from = player.pos;
  player.pos = target;
  if (from !== target) recordMove(room, player, from, target, 'jump', 0, 0);
  /* 【v20】卡牌「直接前进到某格」并声明 collectGo 时，同样算一次经过开场 */
  if (collectGo && target !== from) grantPassGo(room, player, 1);
  return target;
}

function moveBy(room, player, steps) {
  const len = boardLen(room);
  const startPos = player.pos;
  const sign = steps < 0 ? -1 : 1;
  const n = Math.abs(steps);
  let laps = 0;
  /* 【v20】逐格推进：只有真的踏入开场格才发钱，凹进去的格照常逐格经过 */
  for (let i = 0; i < n; i += 1) {
    player.pos = (((player.pos + sign) % len) + len) % len;
    if (player.pos === 0) laps += 1;
  }
  if (laps) grantPassGo(room, player, laps);
  if (n) recordMove(room, player, startPos, player.pos, 'walk', sign, n);
  return player.pos;
}

/** 【v15】按玩家本局固定方向走 steps 格：
 *  dir=+1 逆时针（索引增大：开场 → 右列向上 → 顶排向左 → 左列向下 → 底排向右）
 *  dir=-1 顺时针（索引减小，路线完全镜像）
 *  内凹段的所有索引都是有效地块，逐格经过、不跳格。
 */
function walk(room, player, steps) {
  const dir = player.dir || 1;
  return moveBy(room, player, steps * dir);
}

/* 【v21】「走到下台 → 停稳 → 进后台」两段式：
 *  服务端先挂 pendingJail，客户端在棋子停稳后回 game:jailEnter，
 *  这里再真正执行 sendToJail；客户端没回（掉线 / 关页面）时由看门狗兜底。 */
function executeJailEnter(room) {
  const pj = room.pendingJail;
  if (!pj) return;
  room.pendingJail = null;
  clearTimeout(room._jailTimer);
  room._jailTimer = null;
  const player = playerOf(room, pj.playerId);
  if (!player) { endTurnAuto(room); return; }
  sendToJail(room, player, { reason: 'tile' });
  broadcast(room);
}

function scheduleJailEnter(room) {
  clearTimeout(room._jailTimer);
  room._jailTimer = setTimeout(() => {
    if (!room.pendingJail) return;
    executeJailEnter(room);
  }, RULES.jailEnterDelayMs);
}

/* 【v17】入狱原因 → 播报文案（必须写清「谁 + 为什么 + 结果」） */
const JAIL_REASON_TEXT = {
  triple: '连续三次掷出对子',
  card: '抽到厄运卡',
  tile: '踩到下台地块',
  other: '',
};

function sendToJail(room, player, opts = {}) {
  /* 【v10】下台 = 停止一回合：进后台，下一次轮到自己时直接跳过 */
  const jailFrom = player.pos;
  player.pos = jailIdOf(room);
  if (jailFrom !== player.pos) recordMove(room, player, jailFrom, player.pos, 'jump', 0, 0);
  player.inJail = true;
  player.jailTurns = 0;
  player.jailDoubles = 0;
  player.skipTurns = Math.max(player.skipTurns || 0, RULES.jailSkipTurns);
  player.doubleStreak = 0;
  /* 【v15】进后台统一罚款；【v18】罚款属于惩罚力度，随通胀上调 */
  const fine = scaled(room, RULES.jailFine);
  /* 【v17】必须写明入狱原因：三连对子 / 抽到厄运卡 / 踩到下台地块 */
  let why = JAIL_REASON_TEXT[opts.reason] || JAIL_REASON_TEXT.other;
  if (opts.reason === 'card' && opts.cardTitle) why = `抽到厄运卡「${opts.cardTitle}」`;
  /* 【v19】入狱播报固定格式：「谁 + 为什么 + 进入后台」+ 罚款/停回合说明 */
  const msg = why
    ? `👮 ${player.name} ${why}，进入后台（罚款 $${fine}，暂停一回合）`
    : `👮 ${player.name} 进入后台（罚款 $${fine}，暂停一回合）`;
  pushLog(room, msg);
  if (!opts.keepEvent) pushEvent(room, msg, 'jail');
  if (opts.lastEvent !== false) {
    const fromCard = opts.reason === 'card';
    room.lastEvent = {
      tileId: jailIdOf(room),
      at: Date.now(),
      kind: 'gotojail',
      reason: opts.reason || 'other',
      amount: fine,
      text: msg,
      /* 【v17】由卡牌导致的入狱，同样要等抽卡动画播完再向其他玩家播报 */
      ...(fromCard ? { fromId: player.id, fromName: player.name, holdMs: RULES.cardPublicDelayMs } : {}),
    };
  }
  pay(room, player, fine, null);
  endTurnAuto(room);
}

/** 随机传送站：随机挑一格（不弹回去、不落回原位） */
function pickPortalTarget(room, from) {
  for (let i = 0; i < 16; i += 1) {
    const t = Math.floor(Math.random() * boardLen(room));
    if (t === from) continue;
    const dest = T(room, t);
    if (dest.type === 'special' && dest.kind === 'portal') continue;
    return t;
  }
  return (from + 5) % boardLen(room);
}

function resolveTile(room, player) {
  const tile = T(room, player.pos);
  // lastEvent 会广播给所有人，前端靠 at 去重后弹提示（租金、买地、事件卡…）
  room.lastEvent = { tileId: tile.id, at: Date.now(), text: '' };

  if (tile.type === 'property') {
    const st = room.tiles[tile.id];
    if (!st) return;
    if (!st.owner) {
      const askPrice = scaled(room, tile.price);
      room.pendingBuy = { playerId: player.id, tileId: tile.id, price: askPrice };
      room.phase = 'awaitBuy';
      Object.assign(room.lastEvent, {
        kind: 'land',
        tileName: tile.name,
        price: askPrice,
        text: `${player.name} 停在《${tile.name}》（${'$'}${askPrice} 待售），可以买下它`,
      });
      return;
    }
    if (st.owner === player.id) {
      // 落到自己地产：可以盖房就弹升级窗，否则只提示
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
          text: `${player.name} 回到自己的《${tile.name}》，可以盖房（升级 $${chk.cost}）`,
        };
        pushLog(room, `${player.name} 回到《${tile.name}》，可选择升级（$${chk.cost}）`);
        return;
      }
      room.lastEvent.kind = 'own';
      room.lastEvent.text = `${player.name} 回到自己的《${tile.name}》` + (chk.reason ? `：${chk.reason}` : '：本回合不升级');
      return;
    }
    if (st.mortgaged) {
      room.lastEvent.kind = 'mortgaged';
      room.lastEvent.text = `${player.name} 停在《${tile.name}》（已抵押），本次不收租`;
      pushLog(room, `${tile.name} 已抵押，${player.name} 无需付租`);
      return;
    }
    const owner = playerOf(room, st.owner);
    if (!owner || owner.bankrupt) return;
    const rent = scaled(room, tile.rent[Math.min(st.houses || 0, RULES.maxHouses)] || 0);

    /* 【v10】拆迁道具：踩到他人地产时可以先降级对方建筑、本次免租 */
    if (player.items && player.items.demo > 0) {
      room.pendingDemo = {
        playerId: player.id,
        tileId: tile.id,
        ownerId: owner.id,
        ownerName: owner.name,
        rent,
        houses: st.houses || 0,
      };
      room.phase = 'awaitDemo';
      Object.assign(room.lastEvent, {
        kind: 'demoPrompt',
        tileName: tile.name,
        amount: rent,
        text: `《${tile.name}》是 ${owner.name} 的地产，可以用拆迁道具降级并免租`,
      });
      return;
    }

    pushLog(room, `${player.name} 落到 ${tile.name}，向 ${owner.name} 支付租金 $${rent}`);
    pushEvent(room, `💰 ${player.name} 向 ${owner.name} 支付《${tile.name}》租金 $${rent}`, 'rent');
    Object.assign(room.lastEvent, {
      kind: 'rent',
      tier: st.houses || 0,
      amount: rent,
      tileName: tile.name,
      fromId: player.id,
      fromName: player.name,
      toId: owner.id,
      toName: owner.name,
      toColor: owner.color,
      text: `${player.name} 停在《${tile.name}》，向 ${owner.name} 支付租金 $${rent}`,
    });
    pay(room, player, rent, owner);
    return;
  }

  /* ---------- 功能地块（v10）：不可购买，踩到直接触发 ---------- */
  if (tile.type === 'special') {
    specialEffect(room, player, tile);
    return;
  }

  if (tile.type === 'event') {
    drawCard(room, player, tile.deck === 'unluck' ? 'unluck' : 'luck');
    return;
  }

  if (tile.type === 'gotojail') {
    /* 【v21】先走到「下台」格停稳并弹提示，随后再执行进后台 */
    room.pendingJail = {
      playerId: player.id,
      name: player.name,
      tileId: tile.id,
      tileName: tile.name,
      fine: scaled(room, RULES.jailFine),
      at: Date.now(),
    };
    room.phase = 'awaitJail';
    room.lastEvent = {
      tileId: tile.id,
      at: Date.now(),
      kind: 'tileJail',
      tileName: tile.name,
      text: `${player.name} 走到下台地块（${tile.name}），停在这里，随后进入后台`,
    };
    pushLog(room, `🚧 ${player.name} 走到下台地块（${tile.name}）`);
    pushEvent(room, `🚧 ${player.name} 走到下台地块（${tile.name}）`, 'jailTile');
    scheduleJailEnter(room);
    return;
  }

  if (tile.type === 'go') {
    /* 【v20】停在开场：经过奖励已在移动时到账，这里只把金额播报清楚 */
    const bonus = player.goBonus || 0;
    room.lastEvent.kind = 'go';
    room.lastEvent.amount = bonus;
    room.lastEvent.text = bonus
      ? `${player.name} 停在开场，获得 $${bonus}（经过开场奖励）`
      : `${player.name} 停在开场`;
    player.goBonus = 0;
    return;
  }

  if (tile.type === 'parking') {
    room.lastEvent.kind = 'parking';
    room.lastEvent.text = `${player.name} 在 Soundcheck 休息室原地休息，什么也不会发生`;
    return;
  }

  if (tile.type === 'jail') {
    room.lastEvent.kind = 'visit';
    room.lastEvent.text = `${player.name} 只是在后台探个班，没有入狱`;
  }
}

/** 【v10】六类功能地块的效果（全部免费、不可购买） */
function specialEffect(room, player, tile) {
  const k = tile.kind;
  const ev = { tileId: tile.id, at: Date.now(), kind: 'special', text: '' };

  if (k === 'portal') {
    const target = pickPortalTarget(room, player.pos);
    moveTo(room, player, target, false);
    const dest = T(room, target);
    pushLog(room, `🌀 ${player.name} 被随机传送到《${dest.name}》`);
    Object.assign(ev, { tileId: target, icon: '🌀', teleport: true, text: `${player.name} 踩到随机传送站，被传送到《${dest.name}》并结算该格` });
    room.lastEvent = ev;
    if ((room._tileDepth || 0) >= 2) return; // 防止连续传送死循环
    room._tileDepth = (room._tileDepth || 0) + 1;
    resolveTile(room, player);
    room._tileDepth -= 1;
    return;
  }

  if (k === 'carddraw') {
    pushLog(room, `🎴 ${player.name} 在灵感抽取点强制抽卡`);
    room.lastEvent = ev; // 占位，drawCard 会覆盖
    drawCard(room, player, null);
    return;
  }

  if (k === 'rest') {
    player.skipTurns = (player.skipTurns || 0) + 1;
    pushLog(room, `🪑 ${player.name} 在休息驿站歇一场，下一回合跳过掷骰`);
    room.lastEvent = Object.assign(ev, {
      icon: '🪑',
      text: `${player.name} 在休息驿站歇一场：本回合结束，下一回合跳过掷骰`,
    });
    return;
  }

  if (k === 'shield') {
    const before = player.shield || 0;
    player.shield = Math.min(RULES.shieldMax, before + 1);
    pushLog(room, `🛡️ ${player.name} 获得保护结界（${player.shield}/${RULES.shieldMax}）`);
    room.lastEvent = Object.assign(ev, {
      icon: '🛡️',
      text: player.shield > before
        ? `${player.name} 踩到保护结界：获得 1 次免单护盾（现有 ${player.shield} 次）`
        : `${player.name} 踩到保护结界，但护盾已满 ${RULES.shieldMax} 次`,
    });
    return;
  }

  if (k === 'station') {
    room.pendingStation = { playerId: player.id, tileId: tile.id };
    room.phase = 'awaitStation';
    pushLog(room, `🏛️ ${player.name} 停在房产交易站`);
    room.lastEvent = Object.assign(ev, {
      kind: 'stationPrompt',
      icon: '🏛️',
      text: `${player.name} 停在房产交易站：$${scaled(room, RULES.stationBuyPrice)} 买闲置地 / $${scaled(room, RULES.stationSnatchPrice)} 抢他人地`,
    });
    return;
  }

  if (k === 'shop') {
    /* 【v11】周边商店：不再付费挑货，踩到直接随机免费获得一件道具 */
    const pool = ['step', 'demo', 'rob'];
    const got = pool[Math.floor(Math.random() * pool.length)];
    const nameOf = { step: '控步道具', demo: '拆迁道具', rob: '掠夺道具' };
    const iconOf = { step: '🎯', demo: '🔨', rob: '🪝' };
    player.items = player.items || { step: 0, demo: 0, rob: 0 };
    player.items[got] += 1;
    pushLog(room, `🛍️ ${player.name} 在周边商店免费拿到 1 个${nameOf[got]}`);
    pushEvent(room, `🛍️ ${player.name} 免费获得「${nameOf[got]}」`, 'item');
    room.lastEvent = Object.assign(ev, {
      kind: 'shopGet',
      icon: iconOf[got],
      text: `${player.name} 在周边商店免费获得「${nameOf[got]}」，现有 ${player.items[got]} 个`,
    });
    return;
  }
}

/** 【v10】掠夺道具：和他人站在同一格时提供使用机会（每次掷骰只问一次） */
function offerRob(room, player) {
  if (!player.items || !player.items.rob) return false;
  const key = player.id + ':' + (room.rollSeq || 0);
  if (room._robAsked === key) return false;
  const others = room.players.filter((p) => p.id !== player.id && !p.bankrupt && p.pos === player.pos);
  if (!others.length) return false;
  room._robAsked = key;
  room.pendingRob = { playerId: player.id, tileId: player.pos, targetIds: others.map((p) => p.id) };
  room.phase = 'awaitRob';
  room.lastEvent = {
    tileId: player.pos,
    at: Date.now(),
    kind: 'robPrompt',
    text: `和 ${others.map((p) => p.name).join('、')} 站在同一格，可以使用掠夺道具`,
  };
  return true;
}


/* ---------------------------- 事件卡 ---------------------------- */

/**
 * 抽卡：deck = 'luck' | 'unluck' | null(一半一半，功能地产用)
 * 返回广播给前端的卡牌信息（title / kind / delta / text），前端据此播动画。
 */
/** 【v15】把卡牌效果翻译成「带具体金额」的人话，卡面与公屏共用 */
function cardEffectText(room, card) {
  const e = card.effect;
  const amtIn = (v) => `$${Math.abs(v)}`;              // 【v18】收入固定面额
  const amtOut = (v) => `$${scaled(room, v)}`;          // 【v18】罚款随通胀
  switch (e.type) {
    case 'money':
      return (e.amount >= 0 ? `获得 ${amtIn(e.amount)}` : `扣除 ${amtOut(Math.abs(e.amount))}`);
    case 'collectAll':
      return `每位对手各付你 ${amtIn(e.amount)}`;
    case 'payAll':
      return `你需付给每位对手 ${amtOut(e.amount)}`;
    case 'jail':
      return `被送进后台：罚款 $${RULES.jailFine}，暂停一回合`;
    case 'jailCard':
      return '获得一张「后台通行证」（免入狱一次）';
    case 'freeUpgrade':
      return '随机一处自有地产免费升一级';
    case 'extraRoll':
      return '额外再掷一次骰子';
    case 'moveBy':
      return e.steps < 0 ? `沿当前方向后退 ${Math.abs(e.steps)} 格` : `沿当前方向前进 ${e.steps} 格`;
    case 'moveTo':
      return '被直接移到指定地块';
    default:
      return '';
  }
}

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
  /* 【v18】通胀只作用于「支出侧」（罚款/惩罚），玩家拿到的现金是固定面额，不随通胀上涨 */
  if (e.type === 'money') {
    shownAmount = e.amount >= 0 ? Math.abs(e.amount) : scaled(room, Math.abs(e.amount));
    delta = e.amount >= 0 ? shownAmount : -shownAmount;
  } else if (e.type === 'collectAll') shownAmount = e.amount;          // 收入：固定
  else if (e.type === 'payAll') shownAmount = scaled(room, e.amount);  // 罚款：随通胀

  /* 【v15】卡面私有化：只有抽卡者本人收到 card:mine（含翻牌动画），
     其他人只收到一条带具体金额的全局事件横幅 */
  const deckName = useLuck ? '好运卡' : '厄运卡';
  const effText = cardEffectText(room, card);
  const cardBody = effText ? `${card.text}（${effText}）` : card.text;
  const publicText = `🎴 ${player.name} 抽到${deckName}「${card.title}」：${effText || card.title}`;

  pushLog(room, `🎴 ${player.name} 抽到${deckName}「${card.title}」：${effText}`);
  pushEvent(room, publicText, 'card');

  const sock = io.sockets.sockets.get(player.id);
  if (sock) {
    sock.emit('card:mine', {
      at: Date.now(),
      playerId: player.id,
      deck: useLuck ? 'luck' : 'unluck',
      title: card.title,
      body: cardBody,
      effect: effText,
      delta,
      amount: shownAmount,
    });
  }
  room.lastCard = null; // 卡面不再广播

  room.lastEvent = {
    tileId: player.pos,
    at: Date.now(),
    kind: 'card',
    deck: useLuck ? 'luck' : 'unluck',
    fromId: player.id,
    fromName: player.name,
    cardIndex: idx,
    cardTotal: pile.length,
    title: card.title,
    body: cardBody,
    publicText,
    effectType: e.type,
    delta,
    amount: shownAmount,
    text: publicText,
    holdMs: RULES.cardPublicDelayMs, // 【v17】其他玩家等抽卡动画结算完再看到播报
  };
  if (e.type === 'money') {
    if (delta >= 0) player.money += delta;
    else pay(room, player, -delta, null);
    return;
  }
  if (e.type === 'jail') { sendToJail(room, player, { reason: 'card', cardTitle: card.title }); return; }
  if (e.type === 'jailCard') {
    player.jailCards += 1;
    room.lastEvent.text = '获得一张「后台通行证」（免狱卡）';
    return;
  }
  if (e.type === 'moveTo') {
    moveTo(room, player, e.tile, e.collectGo);
    resolveTile(room, player);
    noteGoBonusInLanding(room, player);
    return;
  }
  if (e.type === 'moveBy') {
    walk(room, player, e.steps); // 【v15】相对本局固定方向
    resolveTile(room, player);
    noteGoBonusInLanding(room, player);
    return;
  }
  if (e.type === 'collectAll') {
    const amt = e.amount;   /* 【v18】收入不随通胀 */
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
      .map((id) => ({ id, tile: T(room, id), st: room.tiles[id] }))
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
  /* 【v21】走到下台地块：等「走到下台」提示播完（客户端确认）后再进后台 */
  if (room.pendingJail) { room.phase = 'awaitJail'; return; }
  if (room.pendingBuy) { room.phase = 'awaitBuy'; return; }
  if (room.pendingUpgrade) { room.phase = 'awaitUpgrade'; return; }
  if (room.pendingDemo) { room.phase = 'awaitDemo'; return; }
  if (room.pendingStation) { room.phase = 'awaitStation'; return; }
  if (room.pendingRob) { room.phase = 'awaitRob'; return; }
  /* 【v10】掠夺道具：同格有人就先问一句 */
  if (offerRob(room, player)) return;

  // 额外掷骰（卡牌给的）
  if ((player.bonusRolls || 0) > 0 && !room.debt) {
    player.bonusRolls -= 1;
    room.phase = 'awaitRoll';
    pushLog(room, `${player.name} 获得额外掷骰，再掷一次`);
    return;
  }
  const isDouble = !!room._lastDouble;
  if (isDouble && !room.debt) {
    room.phase = 'awaitRoll';
    pushLog(room, `${player.name} 掷出对子，可以再掷一次`);
  } else {
    endTurnAuto(room); // 结算完成 → 自动交给下一位
  }
  room._lastDouble = false;
}

function doRoll(room, player) {
  /* 【v10】控步道具：被指定的玩家这一步必须走固定步数 */
  let d1;
  let d2;
  let forced = false;
  if (player.forceSteps) {
    const total = Math.max(2, Math.min(12, player.forceSteps));
    player.forceSteps = 0;
    forced = true;
    d1 = Math.min(6, Math.max(1, Math.ceil(total / 2)));
    d2 = total - d1;
    if (d2 < 1) { d2 = 1; d1 = total - 1; }
    if (d2 > 6) { d2 = 6; d1 = total - 6; }
    pushLog(room, `🎯 ${player.name} 被控步道具指定，本步固定 ${total} 格（${d1}+${d2}）`);
  } else {
    d1 = 1 + Math.floor(Math.random() * 6);
    d2 = 1 + Math.floor(Math.random() * 6);
  }
  room.dice = [d1, d2];
  room.rollSeq = (room.rollSeq || 0) + 1; // 掷骰序号：前端动画时序靠它对齐
  player.goBonus = 0;                     // 【v20】本步经过开场的累计奖励，逐回合清零
  room.moves = [];                        // 【v21】本次掷骰的移动轨迹（前端据此逐格播动画）
  const isDouble = !forced && d1 === d2;
  const total = d1 + d2;

  /* 万一还在「后台等候」却没被跳过（极端情况）：直接清掉状态继续 */
  if (player.inJail) {
    player.inJail = false;
    player.jailTurns = 0;
    player.jailDoubles = 0;
  }

  /* 【v11】同一个玩家连续三次对子 → 屏幕中央「请回台」→ 下台停一回合 */
  if (isDouble) {
    player.doubleStreak = (player.doubleStreak || 0) + 1;
    if (player.doubleStreak >= 3) {
      player.doubleStreak = 0;
      room._lastDouble = false;
      room.doubles = 0;
      /* 【v17】第三次对子判定完成 → 直接进后台（棋子不再移动），播报写明原因 */
      pushLog(room, `⚠️ ${player.name} 连续三次对子，请回台`);
      sendToJail(room, player, { reason: 'triple' });
      return;
    }
    pushEvent(room, `🎲 ${player.name} 掷出对子 ${d1}+${d2}（连续 ${player.doubleStreak} 次）`, 'dice');
  } else {
    player.doubleStreak = 0;
    room.doubles = 0;
  }

  room._lastDouble = isDouble;

  /* 【v15】首次掷骰定方向：点数和为奇数 → 逆时针；偶数 → 顺时针；之后本局固定不变 */
  if (!player.dir) {
    const odd = total % 2 === 1;
    player.dir = odd ? 1 : -1;
    player.firstRoll = false;
    const dirName = odd ? '逆时针' : '顺时针';
    pushLog(room, `🧭 ${player.name} 首次掷骰 ${total}（${odd ? '奇数' : '偶数'}）→ 本局固定${dirName}行进`);
    pushEvent(room, `🧭 ${player.name} 首次掷骰 ${total}（${odd ? '奇数' : '偶数'}）→ 本局固定${dirName}行进`, 'dir');
    room.dirFlash = { playerId: player.id, name: player.name, dir: player.dir, total, at: Date.now() };
  }

  pushLog(room, `${player.name} 掷出 ${d1} + ${d2} = ${total}`);
  walk(room, player, total); // 【v15】按本局固定方向逐格前进（内凹段也会逐格经过）
  resolveTile(room, player);
  noteGoBonusInLanding(room, player);  // 【v20】经过开场的 $500 写进落格播报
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
  ['pendingStation', 'pendingDemo', 'pendingRob'].forEach((k) => {
    if (room[k] && room[k].playerId === oldId) room[k].playerId = newId;
  });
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

  /* ---- 【v21】下台地块：棋子已停稳 → 现在才真正进后台 ---- */
  socket.on('game:jailEnter', (payload) => {
    const { room, player } = ctx(socket);
    if (!room || !player) return;
    const pj = room.pendingJail;
    if (!pj) return;
    if (payload && payload.playerId && payload.playerId !== pj.playerId) return;
    executeJailEnter(room);
  });

  /* ---- 买地 ---- */
  socket.on('game:buy', () => {
    const { room, player } = ctx(socket);
    if (!room || !player) return;
    if (!room.pendingBuy || room.pendingBuy.playerId !== socket.id) return;
    const tileId = room.pendingBuy.tileId;
    const tile = T(room, tileId);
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
    pushEvent(room, `🏷️ ${player.name} 买下《${tile.name}》（-$${price}）`, 'buy');
    finishMove(room, player);
    broadcast(room);
  });

  /* ---- 放弃购买 ---- */
  socket.on('game:passBuy', () => {
    const { room, player } = ctx(socket);
    if (!room || !player) return;
    if (!room.pendingBuy || room.pendingBuy.playerId !== socket.id) return;
    const passedTile = T(room, room.pendingBuy.tileId);
    room.pendingBuy = null;
    pushLog(room, `${player.name} 放弃了《${passedTile.name}》`);
    pushEvent(room, `🙅 ${player.name} 放弃购买《${passedTile.name}》`, 'pass');
    finishMove(room, player);
    broadcast(room);
  });

  /* ---- 【v10】房产交易站：买闲置地产 / 抢他人地产 ---- */
  socket.on('game:station', ({ action, tileId } = {}) => {
    const { room, player } = ctx(socket);
    if (!room || !player || !room.pendingStation) return;
    if (room.pendingStation.playerId !== socket.id) return;
    if (action === 'cancel') {
      room.pendingStation = null;
      room.phase = 'awaitEnd';
      pushLog(room, `${player.name} 离开了房产交易站`);
      finishMove(room, player);
      return broadcast(room);
    }
    const tile = T(room, tileId);
    const st = room.tiles[tileId];
    if (!tile || tile.type !== 'property' || !st) return fail(socket, '只能选择地产格');
    if (action === 'buy') {
      if (st.owner) return fail(socket, '这块地产已经有主人了');
      const price = scaled(room, RULES.stationBuyPrice);
      if (player.money < price) return fail(socket, `现金不足（需要 $${price}）`);
      player.money -= price;
      st.owner = player.id;
      st.houses = 0;
      st.mortgaged = false;
      st.boughtAt = price;
      pushLog(room, `🏛️ ${player.name} 在交易站用 $${price} 买下《${tile.name}》`);
      pushEvent(room, `🏛️ ${player.name} 在交易站用 $${price} 买下《${tile.name}》`, 'buy');
      room.lastEvent = {
        tileId: tile.id, at: Date.now(), kind: 'stationBuy',
        text: `交易站成交：$${price} 买下《${tile.name}》`,
      };
    } else if (action === 'snatch') {
      if (!st.owner || st.owner === player.id) return fail(socket, '这里没有别人的地产可抢');
      const price = scaled(room, RULES.stationSnatchPrice);
      if (player.money < price) return fail(socket, `现金不足（需要 $${price}）`);
      const victim = playerOf(room, st.owner);
      player.money -= price;
      st.owner = player.id;
      st.houses = 0; // 抢夺后等级清零
      st.mortgaged = false;
      pushLog(room, `🏛️ ${player.name} 花 $${price} 从 ${victim ? victim.name : '对手'} 手里抢走《${tile.name}》（等级清零）`);
      pushEvent(room, `🏛️ ${player.name} 花 $${price} 从 ${victim ? victim.name : '对手'} 手中抢走《${tile.name}》`, 'snatch');
      room.lastEvent = {
        tileId: tile.id, at: Date.now(), kind: 'stationSnatch',
        text: `交易站抢地：$${price} 抢走《${tile.name}》，等级清零`,
      };
    } else {
      return fail(socket, '未知操作');
    }
    room.pendingStation = null;
    room.phase = 'awaitEnd';
    finishMove(room, player);
    broadcast(room);
  });

  /* ---- 【v10】周边商店：买道具（每次停留限买一件） ---- */
  /* ---- 【v10】道具使用：控步 / 拆迁 / 掠夺 ---- */
  socket.on('game:itemUse', ({ item, use, targetId, steps } = {}) => {
    const { room, player } = ctx(socket);
    if (!room || !player || !player.items) return;

    /* 拆迁：回应「踩到他人地产」的询问 */
    if (item === 'demo') {
      const pd = room.pendingDemo;
      if (!pd || pd.playerId !== socket.id) return;
      const tile = T(room, pd.tileId);
      const st = room.tiles[pd.tileId];
      const owner = playerOf(room, pd.ownerId);
      room.pendingDemo = null;
      if (use && player.items.demo > 0) {
        player.items.demo -= 1;
        const before = st.houses || 0;
        st.houses = Math.max(0, before - 1);
        pushLog(room, `🔨 ${player.name} 用拆迁道具把《${tile.name}》从 ${LEVEL_LABEL[before] || before + ' 级'} 拆成 ${LEVEL_LABEL[st.houses] || st.houses + ' 级'}，本次免租`);
        pushEvent(room, `🔨 ${player.name} 拆迁《${tile.name}》：降至 ${LEVEL_LABEL[st.houses] || st.houses + ' 级'}，本次免租`, 'demo');
        room.lastEvent = {
          tileId: pd.tileId, at: Date.now(), kind: 'demo',
          text: `拆迁成功：《${tile.name}》降为 ${LEVEL_LABEL[st.houses] || st.houses + ' 级'}，本次免租`,
        };
      } else {
        pushLog(room, `${player.name} 放弃拆迁，照付租金 $${pd.rent}`);
        room.lastEvent = {
          tileId: pd.tileId, at: Date.now(), kind: 'rent',
          tier: st.houses || 0, amount: pd.rent, tileName: tile.name,
          fromId: player.id, fromName: player.name,
          toId: owner ? owner.id : null,
          toName: owner ? owner.name : '对手',
          toColor: owner ? owner.color : '#fff',
          text: `支付租金 $${pd.rent} 给 ${owner ? owner.name : '对手'}`,
        };
        pay(room, player, pd.rent, owner);
      }
      room.phase = 'awaitEnd';
      finishMove(room, player);
      return broadcast(room);
    }

    /* 掠夺：回应「和他人同格」的询问 */
    if (item === 'rob') {
      const pr = room.pendingRob;
      if (!pr || pr.playerId !== socket.id) return;
      room.pendingRob = null;
      if (use && player.items.rob > 0) {
        player.items.rob -= 1;
        const targets = pr.targetIds.map((id) => playerOf(room, id)).filter((p) => p && !p.bankrupt);
        const target = targets[Math.floor(Math.random() * targets.length)];
        if (target) {
          const cab = tilesOf(room, target.id);
          if (Math.random() < 0.5 || !cab.length) {
            const amt = Math.min(scaled(room, RULES.robCash), target.money);
            target.money -= amt;
            player.money += amt;
            pushLog(room, `🪝 ${player.name} 掠夺 ${target.name} 现金 $${amt}`);
            pushEvent(room, `🪝 ${player.name} 掠夺 ${target.name} 现金 $${amt}`, 'rob');
            room.lastEvent = {
              tileId: pr.tileId, at: Date.now(), kind: 'rob',
              text: `掠夺成功：从 ${target.name} 手里抢到 $${amt}`,
            };
          } else {
            const id = cab[Math.floor(Math.random() * cab.length)];
            const tile = T(room, id);
            const before = room.tiles[id].houses || 0;
            room.tiles[id].owner = player.id;
            room.tiles[id].houses = 0;
            pushLog(room, `🪝 ${player.name} 掠夺 ${target.name} 的《${tile.name}》（等级清零）`);
            pushEvent(room, `🪝 ${player.name} 抢走 ${target.name} 的《${tile.name}》`, 'rob');
            room.lastEvent = {
              tileId: id, at: Date.now(), kind: 'rob',
              text: `掠夺成功：抢走 ${target.name} 的《${tile.name}》，等级清零${before ? '（原 ' + (LEVEL_LABEL[before] || before + ' 级') + '）' : ''}`,
            };
          }
        }
      } else {
        pushLog(room, `${player.name} 没有使用掠夺道具`);
      }
      room.phase = 'awaitEnd';
      finishMove(room, player);
      return broadcast(room);
    }

    /* 控步：指定任意玩家（含自己）下一步的步数 */
    if (item === 'step') {
      if (!player.items.step) return fail(socket, '没有控步道具');
      const target = targetId ? playerOf(room, targetId) : player;
      if (!target || target.bankrupt) return fail(socket, '目标玩家无效');
      const n = Math.max(RULES.stepMin, Math.min(RULES.stepMax, Math.floor(Number(steps) || 0)));
      player.items.step -= 1;
      target.forceSteps = n;
      pushLog(room, `🎯 ${player.name} 使用控步道具：${target.name} 下一步固定 ${n} 格`);
      pushEvent(room, `🎯 ${player.name} 使用控步：${target.name} 下一步固定 ${n} 格`, 'item');
      room.lastEvent = {
        tileId: player.pos, at: Date.now(), kind: 'step',
        text: `控步生效：${target.name} 下一步固定走 ${n} 格`,
      };
      return broadcast(room);
    }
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
    const tile = T(room, pu.tileId);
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
    const tile = T(room, tileId);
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
    const tile = T(room, tileId);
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
        const tile = T(room, id);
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
    pushEvent(room, `🤝 ${from.name} 与 ${player.name} 完成一笔交易`, 'trade');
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
  ['pendingStation', 'pendingDemo', 'pendingRob'].forEach((k) => {
    if (room[k] && room[k].playerId === player.id) room[k] = null;
  });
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
  /* 【v17】按本局实际人数生成棋盘：人少 → 格子少 */
  room.board = boardForPlayers(room.players.length);
  room._gt = null;
  room._gtKey = 0;
  room.lastEvent = null;
  room.events = [];
  room.players.forEach((p) => {
    p.money = RULES.startMoney;
    p.pos = 0;
    p.inJail = false;
    p.jailTurns = 0;
    p.jailDoubles = 0;
    p.jailCards = 0;
    p.bonusRolls = 0;
    p.shield = 0;
    p.items = { step: 0, demo: 0, rob: 0 };
    p.forceSteps = 0;
    p.skipTurns = 0;
    p.bankrupt = false;
  });
  room.tiles = boardOf(room).map((t) => (isOwnable(t) ? { owner: null, houses: 0, mortgaged: false } : null));
  room.turn = 0;
  room.rounds = 0; // 通胀重置
  room.phase = 'awaitRoll';
  room.dice = [1, 1];
  room.doubles = 0;
  room.pendingBuy = null;
  room.pendingUpgrade = null;
  room.pendingStation = null;
  room.pendingDemo = null;
  room.pendingRob = null;
  room.pendingJail = null;
  room.moves = [];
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
