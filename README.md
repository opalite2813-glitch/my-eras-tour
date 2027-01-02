# 🎤 ERAS MONOPOLY · Taylor Swift 主题联机大富翁

一个 Taylor Swift "Eras" 主题的**联机大富翁**网页游戏。Node.js + Express + Socket.IO，房间数据全部放内存，前端单页、移动端优先，可直接一键部署到 Railway。

- 2–4 人同房间联机对战，房间码加入，房主开局 / 重置
- **棋盘随人数自适应（v17）**：4 人 40 格（9×9）/ 3 人 36 格（8×8）/ 2 人 32 格（7×7），台阶内凹结构不变；房产按人数均匀抽稀（最多 23 首，最少 15 首）+ **6 类功能地块（不可购买，踩到直接触发）** + 6 张 Era 卡格 + 4 个角落
- 6 类功能地块：随机传送站 / 灵感抽取点 / 休息驿站 / 保护结界 / 房产交易站 / 周边商店（商店可买控步 🎯、拆迁 🔨、掠夺 🪝）
- **轮次通胀**：每走完一整轮 +2%（上限 ×2.4），所有租金 / 交易价格同步放大
- 地块**单一纯色铺满**（禁渐变、相邻贴合无缝），归属用**正中央深色徽章 + 玩家配色描边 + 编号**标出
- **四档复古等级图标**：♪ 音符（已购）→ 磁带 → CD → 黑胶唱片（满级 3 级），只在「踩到自己地产」时升级
- 完整规则：买地 / 升级 / 收租 / Era 事件卡 / 下台停一回合 / 抵押赎回 / 玩家交易 / 破产出局 / 房主重置
- **3D 立体骰子**：真立方体（`preserve-3d` 六面 + 逐帧空间旋转 + 缓动落地），不是平面翻转
- **掷骰时序**：骰子落定 → 屏幕中央涂鸦黑白点数 → 棋子移动 → 停稳后再弹窗
- **统一底图**：大厅与对局界面共用 `background.jpg`（无紫色滤镜），弹窗全部屏幕正中
- **隐身 UI**：资金 / 掷骰 / 资产 / 交易 / 记录默认视觉隐藏（点棋盘中心即可掷骰），只留道具条
- 移动端优先，320px 小屏无横向滚动，所有按钮 ≥ 44px，支持触摸操作

---

## 1. 项目结构

```
taylor-eras-monopoly/
├── package.json          # 依赖 + npm start（Railway 直接识别）
├── server.js             # 后端：房间、回合、全部游戏规则（内存存储）
├── railway.json          # Railway 部署配置（可选）
├── README.md
└── public/
    ├── index.html        # 全部前端（HTML + CSS + JS，无打包工具）
    ├── opalite.mp3       # 背景音乐（需你自己放入）
    └── background.jpg    # 页面背景图（需你自己放入）
```

> `public/opalite.mp3` 和 `public/background.jpg` 需要你手动放进 `public/` 目录。**位置就在 `index.html` 旁边**，不是项目根目录 —— 放错位置是最常见的"文件明明有却没声"原因。

### 素材自检（放完文件先看这一节）

代码里做了三层兜底，放好文件就能用，不需要改代码：

1. **自动探测文件名**：音乐依次尝试 `opalite.mp3 / .m4a / .ogg / .wav / music.mp3 / bgm.mp3`；背景依次尝试 `background.jpg / .jpeg / .png / .webp / bg.jpg`。扩展名写错或用了 png 也能自动命中。
2. **服务端兜底路由**：即使误把两个文件放在**项目根目录**（与 `server.js` 同级），`/opalite.mp3`、`/background.jpg` 也能被访问到。
3. **明确报错**：音乐找不到时，点按钮会弹「没找到音乐文件：请把 opalite.mp3 放进 public/（与 index.html 同级，文件名小写）」；解码失败则提示换标准 MP3。

自查口诀：**public/ 里能看到 index.html，就说明位置对了**。若浏览器直接打开 `index.html`（地址栏是 `file:///...`），音乐和背景一定加载不出来——必须 `npm start` 后访问 `http://localhost:3000`，页面会主动弹提示。

---

## 2. 本地测试流程

```bash
# 1. 安装依赖（Node 18+）
npm install

# 2. 放入素材
cp /你的路径/opalite.mp3  public/opalite.mp3
cp /你的路径/background.jpg public/background.jpg

# 3. 启动
npm start        # 默认 http://localhost:3000
# 或指定端口： PORT=4000 npm start
```

浏览器打开 `http://localhost:3000`：

1. **两个窗口/两台设备**分别输入昵称：一个点「创建房间」，另一个输入 4 位房间号点「加入房间」
   （手机测试：确保手机和电脑在同一个 Wi-Fi，用 `http://电脑内网IP:3000` 访问）
2. 房主点「开始游戏」
3. 依次验证：掷骰子 → 棋子平滑移动 → 买地弹窗 → 集齐同专辑后「资产」里出现升级按钮 → 抵押 / 赎回 → 「交易」发起后对方弹窗确认 → 事件卡 → 后台等候（保释/免狱卡）→ 破产 → 结算面板 → 房主菜单里「重置本局」

**自检接口**：`GET /healthz` 返回 `{"ok":true,"rooms":N}`；`GET /api/board` 返回整张棋盘配置。

### 建议的手动测试清单

| 功能 | 预期 |
| --- | --- |
| 房间上限 | 第 5 人加入提示「房间已满（最多 4 人）」 |
| 非房主开局 | 提示「只有房主可以开始游戏」 |
| 非本人回合 | 掷骰子按钮禁用 |
| 集齐前升级 | 提示「需要集齐 XX 全套才能盖房」 |
| 抵押中的地产 | 棋盘上置灰，走到不收租；资产面板显示「已抵押」与赎回价 |
| 抵押地产交易 | 无法勾选（列表里已被过滤） |
| 破产 | 抵押也还不清 → 立即出局，房产归债主 |
| 断线 | 其他人日志出现「⚠️ xx 断线了」，同名重新加入可回到原座位 |

---

## 3. GitHub 上传注意事项

```bash
cd taylor-eras-monopoly
git init
git add .
git commit -m "feat: Taylor Swift Eras 主题联机大富翁"
git branch -M main
git remote add origin https://github.com/<你的用户名>/<仓库名>.git
git push -u origin main
```

需要注意：

1. **不要提交 `node_modules/`**，仓库里已带 `.gitignore`（`node_modules`、`.env`、`.DS_Store` 等）。
2. **建议提交 `package-lock.json`**，Railway 会用 `npm ci` 保证依赖版本一致。
3. **音频/图片体积**：`opalite.mp3` 如果是整首歌（3–8MB），GitHub 单文件 100MB 以内都没问题，但会让仓库变重。如果介意，可以：
   - 用 128kbps 压缩，或截取 60–90 秒循环片段；
   - 或者干脆把 mp3 放到对象存储/图床，把 `public/index.html` 里 `<audio id="bgm" src="opalite.mp3">` 换成外链。
   `background.jpg` 建议压到 300KB 以内（长边 1600px 左右即可，页面用 `background-size: cover` 自适应不会变形）。
4. **版权**：音乐、专辑视觉相关素材请自行确认使用权；代码本身不内置任何版权图片，只用 CSS 颜色和文字表现专辑配色。
5. 仓库建议设为 Public 或 Private 都可以，Railway 两种都能拉取（Private 需要授权 GitHub App）。
6. 提交前可执行 `git status` 确认没有把 `.env`、密钥、本地测试脚本一起提交。

---

## 4. Railway 部署步骤

**方式 A：网页控制台（推荐）**

1. 打开 [railway.app](https://railway.app) → 用 GitHub 登录
2. `New Project` → `Deploy from GitHub repo` → 选择这个仓库（首次需要授权 Railway 读取仓库）
3. Railway 自动识别 Node 项目，执行 `npm install` + `npm start`
4. 进入服务 → `Settings`：
   - **Build**：保持 Nixpacks 默认即可
   - **Networking** → `Generate Domain`，拿到形如 `https://xxx.up.railway.app` 的公网地址
5. 打开该地址即可游玩；`PORT` 由 Railway 自动注入（代码里 `process.env.PORT` 已适配，**不要**在环境变量里写死 PORT）

仓库内附带的 `railway.json` 已经把启动命令固定为 `npm start`，并把健康检查指向 `/healthz`，一般不需要改。

**方式 B：CLI**

```bash
npm i -g @railway/cli
railway login
railway init
railway up
railway domain      # 生成公网域名
```

**部署后自查**

- 访问 `https://你的域名/healthz` 应返回 `{"ok":true,...}`
- 访问首页能看到大厅；背景图/音乐 404 说明文件没提交或文件名不一致
- 手机 4G 访问一次，确认 WebSocket 能连通（Railway 默认支持 WS，无需额外配置）

> 免费额度/休眠策略：Railway 的试用额度用完后服务可能被暂停，重新唤起时会**丢失所有内存中的房间**（见下一节）。

---

## 5. 已知局限

1. **房间数据只在内存里**：服务器重启 / 重新部署 / 平台休眠唤醒后，所有房间和进行中的对局都会消失，客户端会提示断线。这是刻意的简化（不引入数据库）。
2. **网络同步延迟**：所有动作以服务端广播的 `state` 为准，正常 4G 下延迟 50–200ms；弱网时可能出现"点了按钮但画面滞后"，此时以服务端返回的状态为准，不要连续重复点击。棋子移动动画是前端按位置差补间的，纯视觉表现，不影响服务端判定。
3. **断线重连**：v6 起改用「浏览器持久 `clientId`」认座位 —— 掉线、切后台、换 Wi-Fi、刷新页面都会自动回到原座位（不再依赖昵称）。房主掉线仍会临时转移房主，原房主回来后不会抢回。房间在**全员离线 10 分钟**后才会被回收（`EMPTY_ROOM_TTL`），短暂断网不会把房间弄没。
4. **不支持观战/回放**：房间满 4 人后不能再进（除非有人掉线且同名重连）。
5. **规则简化**（不影响可玩性，但和"正统大富翁"有差别）：
   - 盖房不强制"均衡建造"，可以先把一栋升到 Encore；
   - 功能型地产（周边摊位 / VIP 通道 / 音乐节主舞台 / 电台点播）只能买卖、抵押、交易，**不能盖房升级**，使用费固定为售价的 50%；
   - 抵押时会按半价自动回收该地产上的房屋（不单独设"卖房"操作）；
   - 破产时房产直接转移给债主（含房屋），而不是先卖房还给银行；
   - 只有掷出对子可以再掷一次，连续三次对子直接进后台等候（标准规则）。
6. **没有后端校验防护**：所有请求都假设玩家不作弊（例如通过控制台伪造 emit）。娱乐向项目，未做反作弊。
7. **音频**：受浏览器自动播放策略限制，音乐必须由用户点击按钮才会播放；勾选状态记在 `localStorage`，下次打开会等你第一次点击页面时自动恢复播放。

---

## 6. 想改数值？都在 `server.js` 顶部

| 想改什么 | 位置 |
| --- | --- |
| 开局资金、过起点奖励、保释金、利率、升级费率、抵押比例、租金倍数 | `RULES` |
| 自动回合延迟 | `RULES.autoAdvanceMs`（或环境变量 `AUTO_ADVANCE_MS`） |
| 布局预设的名称/棋盘宽度/字号倍数 | `public/index.html` 里的 `LAYOUTS` 常量 |
| 专辑名称与配色（同一套地产同色） | `GROUPS` |
| 棋盘 36 格：格子类型、歌曲名、地价 | `BOARD_SPEC`（租金/升级费/抵押额会按 `RULES` 系数自动算） |
| 租金档次（每级的倍数） | `RULES.rentFactors` = `[0.5, 0.85, 1.25, 1.75, 2.4, 3.2]`，第一档就是售价的 50% |
| 功能地产的使用费比例、电台分红金额 | `RULES.specialRentFactor`、`RULES.radioDividend` |
| 功能地产的机制文案 | `SPECIAL_INFO` |
| Era 事件卡文案与效果 | `EVENT_CARDS` |

改完重启服务即可生效，前端通过 `/api/board` 自动拉到新配置，不用改 `index.html`。

---

## 7. v2 更新：开始流程 / 音乐按钮 / 布局重排

### 7.1 房主开局流程

- 建房后房间处于 **lobby 状态**：棋盘中央显示 `ROOM CODE` + 已加入玩家 chip + 提示语，底部只有一枚全宽【开始游戏】按钮，仅房主可见可点。
- 非房主看到的是一行提示「等待房主开始游戏…」，**看不到**开始按钮，掷骰子 / 结束回合 / 保释按钮全部隐藏，无法操作回合计。
- 人数 ≥ 2 才能开始；按钮文案随人数变化：`开始游戏 (2 人)` / `(3 人)` / `(4 人)`，不足 2 人时按钮禁用。
- 服务端 `game:start` 会校验「操作者是否为房主 + 人数是否够」，非房主或人数不足直接返回错误提示，前端隐藏只是体验层，权限仍在服务端。
- 开局成功后广播 `phase = awaitRoll`，所有客户端切到对局视图（`NOW PLAYING` + 骰子 + 操作栏）。

### 7.2 背景音乐三态

音乐按钮（右上角 `♫`）有三种状态，靠 `class` 切换，图标同步变化：

| 状态 | class | 图标 | 含义 |
| --- | --- | --- | --- |
| 关闭 | `.off` | `♪` + 红色斜杠 | 未播放，点击开始播放 |
| 播放中 | `.on` | `♫` 高亮发光 | 正在循环播放，点击暂停 |
| 等待手势 | `.pending` | `♪` 脉冲动画 | 浏览器拦截了自动播放，再点一次即可放行 |

- 页面加载**绝不自动播放**；只有用户点击音乐按钮才 `play()`，满足浏览器自动播放策略。
- `loop = true`、`volume = 0.55`，可自行在 `MOBILE_AUDIO_VOLUME` 处调整。
- 状态写入 `localStorage['eras.monopoly.music'] = 'on' | 'off'`，下次打开沿用上次选择；若上次是 `on`，页面加载后按钮直接显示"播放中"状态，但仍需一次点击才真正出声（浏览器限制）。
- `opalite.mp3` 缺失或格式不对时，`error` 事件会弹 toast：`背景音乐加载失败：请确认 public/opalite.mp3 已放入`，按钮回到 `.off`，不影响游戏。
- 音效（掷骰子 / 买地 / 抽卡 / 交易）同样只在用户手势后初始化 `AudioContext`，不自动播放。

### 7.3 布局重排（棋盘优先）

- `#app` 改为 CSS Grid，区域名 `top / stage / side`。
- **≥960px（电脑 / 横屏平板）**：两栏 `minmax(0,1fr) 340px`，左侧棋盘独占一栏（实测 1280×860 下棋盘 760×760），右侧信息与操作栏 `sticky` 跟随；不再是"棋盘居中、按钮铺满底部"的挤压布局。
- **<960px（手机 / 竖屏平板）**：单列 `top / stage / side`，棋盘宽度 `min(100%, max(276px, 100dvh - 262px))`，为顶部信息栏与底部操作栏预留高度，棋盘尽量大；320px 小屏实测无横向滚动。
- 棋盘容器 `#board-wrap` 显式 `width:100%; min-width:0`，避免 flex 内容宽度塌缩导致棋盘被压到 558px。
- 格子内边距与 gap 收紧（`padding:2px`、`gap:1.5px`），字号 `calc(var(--cell) * .2)`，同一套地产保持同色描边；按钮统一 `min-height:44px`，可点区域满足触屏要求。
- 未开局时中央面板为等待信息，开局后替换为 `NOW PLAYING` / 骰子 / 提示，不再弹出遮挡棋盘的全屏等待弹窗。

---

## 8. v3 更新：布局预设 / 归属标识 / 自动回合

### 8.1 界面布局预设（解决"格子文字太小"）

顶部 `⋯ 菜单 → 🖼 界面布局`，四种预设，切换立即生效并写入 `localStorage['eras.monopoly.layout']`，刷新不重置：

| 预设 | 棋盘最大宽 | 侧栏宽 | 格子字号倍数 | 适合 |
| --- | --- | --- | --- | --- |
| 标准均衡 | 760px | 340px | 1.0 | 默认 |
| 大棋盘 | 940px | 300px | 1.06 | 电脑 / 平板，想看大图 |
| 超大字号 | 820px | 300px | 1.3 | 名字看不清，手机最常用 |
| 紧凑视图 | 660px | 380px | 0.92 | 喜欢信息密集 |

实现要点：

- 三个 CSS 变量 `--board-max / --side-w / --fs-k` 由 `applyLayout()` 写到 `<html>`，棋盘宽度、桌面双栏比例、格子字号全部跟着变，不需要改任何布局代码。
- 格子字号 `font-size: min(calc(var(--cell)*.2*var(--fs-k)), calc(var(--cell)*.29))` —— 上限 0.29 倍格宽，放最大也不会撑破格子。
- "超大字号"额外压缩装饰：专辑色条 `.08`、价格行 `.68em`、字距 `-.03em`，把高度让给歌曲名；320px 下仍有 8.4px 字（标准布局只有 6.4px）。
- 布局值提前在 `<head>` 里读取并写到 `<html data-layout>`，避免刷新时先渲染小棋盘再跳变。

### 8.2 地产归属可视化

每块地卖出后，棋盘格会有三重标识：

1. **描边**：格子内描边 = 玩家颜色（原有）；
2. **归属点**：右下角一个玩家色圆点（`.owner-dot`）；
3. **房屋/场馆**：价格行直接变成 `🏠`×N；满 5 级显示 `🏟 Encore`；抵押显示 `🏦 抵押` 且整格半透明。

空置时价格行显示地价，有主无房时显示当前租金，方便判断踩上去要付多少。

### 8.3 租金自动结算 + 即时提示

- 落到他人地产：服务端按 `rent[houses]` 自动扣款并转给地产所有者，写进日志 `某某 落到 X，向 Y 支付租金 $N`。
- 同时下发结构化事件 `lastEvent { kind:'rent', amount, tier, fromId/toId, at }`，前端在底部弹出横幅：
  `💸 你向 Selena 支付租金 $20（空地）` / `💰 Taylor 向你支付租金 $60（2 栋房）`。
- 抵押地产不收租；自己地产不扣钱；资金不足时照旧进入债务 → 抵押/破产流程。
- 横幅只显示 2.4 秒，弹窗打开时自动隐藏，不会挡住"买下/放弃"按钮。

### 8.4 自动回合流转（去掉"结束回合"按钮）

- 前端已移除 `结束回合` 按钮，`#actions` 改成单列，只剩掷骰子 + 资产/交易/记录。
- 服务端流程：掷骰 → 移动 → 落格结算（买地/租金/事件卡）→ `awaitEnd` → **1.5 秒后自动 `advanceTurn()`** 并广播。
- 期间只要还有待处理事项（待买地 `pendingBuy`、债务 `debt`、待回应交易 `trade`）就不推进，处理完再自动排下一次。
- 掷出对子仍然可以再掷一次（不切换玩家）；被关进后台的回合自动跳过。
- 棋盘中央显示倒计时：`即将交给 Selena · 1.3s`；按钮在结算期显示"结算中…"并禁用。
- 延迟可调：`RULES.autoAdvanceMs`（默认 1500ms），也支持环境变量 `AUTO_ADVANCE_MS=0` 立刻切换，便于自测。
- `game:endTurn` 事件保留但前端不再调用，用于调试 / 兼容旧客户端。

### 8.5 音乐按钮手感

- 图标按钮从 44px 放大到 50–54px，移动端 54px，满足触屏最小热区；
- `pointerup` 立即响应（绕过移动端 300ms 点击延迟），与 `click` 用 220ms 去抖，一次点击只切换一次；
- `touch-action:manipulation` + 取消 `-webkit-tap-highlight-color`，点起来不闪不钝；
- 状态仍是三态：`♪`（关）/ `♫`（开）/ `♪` 脉冲（被浏览器拦住，再点一次放行）。

---

## 10. v4 更新：升级修复 / 归属徽章 / 租金重写 / 功能地产

### 10.1 房屋升级「点不动」的根因与修复

三个问题一起改了：

| 问题 | 原因 | 现在的做法 |
| --- | --- | --- |
| 点「升级」没反应 | 资产面板每次收到新的 `state` 都会重绘 `innerHTML`，按钮上的 `onclick` 在重绘瞬间被丢弃，点击正好落在被替换的节点上就静默失效 | 改成**事件委托**：只在弹层面板绑一次 `click`，按 `data-up / data-mg / data-redeem` 分发，重绘多少次都不会丢事件 |
| 只能去资产面板点 | 入口太深，且资料页没有操作 | **两个入口**：① 资产面板；② 直接点棋盘格子 → 地块详情里就有「升级 / 抵押 / 赎回」 |
| 不知道为什么不能升级 | 服务端只 `return` 不提示 | 现在会 toast 明确原因：`需要集齐 xxx 全套才能盖房` / `该系列有地产在抵押状态` / `功能地产不能盖房升级` / `资金不足` / `已经是 Encore 场馆，满级了`。资料页里也会直接写一行提示 |

升级规则没变：**必须集齐同一专辑系列全部地产**（抵押中的地产不计入成套），每次付 `houseCost = 地价 × 0.6`，0→1→2→3→4 栋房，第 5 次升级变成 **Encore 场馆**（满级）。

### 10.2 归属标识：正中央的编号徽章

旧的「右下角小圆点」被彻底替换：

- **整格染色**：地产被买下后，格子铺一层该玩家颜色的半透明底（不透明度 0.3），一眼扫全场就能看出势力范围；
- **正中央徽章**：一个白边圆形徽章，里面是**玩家编号 1–4**，底色就是玩家颜色；
- **底部玩家卡同步编号**：玩家卡左侧的小圆点也换成同样的编号圆徽章，所以「格子上的 ②」= 「玩家卡里的 ②」，不需要记颜色；
- 手机小格子（棋盘格 < 42px）会自动切换到紧凑排版：名字占两行、徽章下移、价格让位，避免互相压字；
- 抵押中的地产：整格变暗 + 底部显示「🏦 抵押」，徽章保留但不再收租。

房屋也改成了图形化显示：底部一排金色小方块 = 房子数量，一条金色横条 = Encore 场馆，比 `🏠🏠🏠` 在小格子上清楚得多。

### 10.3 租金规则重写

旧版本基础租金只有售价的 10%，等于地价越贵越"不划算"。现在：

```js
RULES.rentFactors = [0.5, 0.85, 1.25, 1.75, 2.4, 3.2];  // [空地, 1房, 2房, 3房, 4房, Encore]
```

- **基础租金 = 售价的 50%**（硬性下限，改系数别低于 0.5）；
- 每盖一级，租金按系数阶梯上涨，Encore 是空地的 6.4 倍；
- 所有数值按 5 取整，前端展示与实际扣款完全一致。

示例（`售价 → 六档租金`）：

| 地产 | 售价 | 空地 | 1 房 | 2 房 | 3 房 | 4 房 | Encore |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Enchanted | $100 | $50 | $85 | $125 | $175 | $240 | $320 |
| cardigan | $240 | $120 | $205 | $300 | $420 | $575 | $770 |
| Fortnight | $320 | $160 | $270 | $400 | $560 | $770 | $1025 |

收租仍然是**服务端自动结算**：落到别人地产 → 立刻扣款转给所有者 → 广播 `lastEvent{kind:'rent'}` → 页面底部横幅提示「支付租金 $X 给 Y」。资金不足时进入债务流程（抵押变现或破产）。

> ⚠️ 本节记录的是 **v4** 版本的 4 种功能地产（36 格棋盘）。**v7 已改为 28 格 + 6 类功能地产（10 块）**，规则以 §13 为准，本节仅作历史对照。

### 10.4 功能型地产（4 种特殊机制 · v4 历史版）

棋盘从 32 格扩到 **36 格（10×10 外圈，每边 9 格）**，多出来的 4 格就是功能地产。它们可以买卖、抵押、参与交易，但**不能盖房**，使用费固定为售价的 50%：

| 格子 | 名称 | 售价 | 使用费 | 特殊机制 |
| --- | --- | --- | --- | --- |
| 4 | 🛍️ 周边摊位 Merch Booth | $140 | $70 | 主人**收双份**：付给你的人交租后，你还会从银行拿到等额加码 |
| 12 | 🎫 VIP 通道 | $180 | $90 | 付款方本回合**可再掷一次骰子**（额外回合，不消耗对子次数） |
| 21 | 🎪 音乐节主舞台 | $240 | $120 | 先付使用费，付款方**再抽一张 Era 事件卡**（人多事多） |
| 30 | 📻 电台点播 Radio Request | $280 | $140 | 先付使用费，**全场每人从银行领 $30 版税分红**（含自己） |

实现要点：全在 `server.js` 的 `resolveTile()` 里按 `tile.kind` 分支；`player.bonusRolls` 记录 VIP 的额外掷骰次数，`finishMove()` 会优先消费它再判定回合结束。v7 卡池里已不再有「直接前往某格」的固定落点卡，位移类卡牌统一用 `moveBy` 走步数。

### 10.5 棋盘变大的影响

- 前端 `cellOf()` 改成按 10×10 网格算坐标（`GRID = 10`），`#board` 的 `grid-template` 同步为 `repeat(10, 1fr)`，中心面板跨 `2/10`；
- 格子字号下限加了 `clamp(7.5px, …)`，320px 屏也不会掉到看不清；
- 布局预设（标准 / 大棋盘 / 超大字号 / 紧凑）全部照旧可用，存在 `localStorage['eras.monopoly.layout']`。

---

## 11. v5 更新：升级弹窗 / 好运厄运卡 / 监狱重写 / 动态经济

本轮针对 6 条需求做的改动，全部已跑通并做过浏览器实测（390 / 1280 / 320）。

### 11.1 落到自己地产 → 弹窗问「要不要升级」

- 服务端在 `resolveTile()` 里判断：**只有踩到自己名下、且确实可以盖房的地产**才置 `pendingUpgrade`，进入 `awaitUpgrade` 状态，其他人无法掷骰、回合也不会自动流转（`canAutoAdvance()` 里加了 `!room.pendingUpgrade`）。
- 前端 `renderModals()` 新增 `upg:<格号>:<当前房数>` 这个 key → 调 `showUpgradePrompt()`，弹窗里直接写清「当前几栋房 / 租金多少 → 升级后几栋房 / 租金多少 / 升级费用 / 当前现金」。
- 玩家点「先不升级」或「升级」，前端 emit `game:upgradeDecision { accept }`，服务端执行后调用 `finishMove()` 继续正常结算（对子再掷 / 自动交给下一位）。
- 走到自己**功能地产**或**暂时不能盖**的地产（没集齐、系列有抵押、满级、现金不足）时不会弹窗，只在事件横幅里说明原因。

### 11.2 数值全量重平衡

`server.js` 顶部 `RULES`：

| 项 | 旧值 | 新值 |
| --- | --- | --- |
| 开局资金 `startMoney` | 1500 | **1800** |
| 经过起点 `passGoBonus` | 200 | **500（v20 恢复：每次经过 / 停在开场立刻发放，固定金额不随通胀）** |
| 保释金 `jailFine` | 100 | **150**（再乘经济指数） |
| 监狱上限 `maxJailTurns` | 3 | **4**（兜底强制保释） |
| 连续对子出狱 `jailDoublesNeeded` | — | **2**（新增） |
| 抵押利息 `mortgageInterest` | 0.1 | **0.12** |
| 盖房系数 `houseCostFactor` | 0.6 | **0.7** |
| 租金档位 `rentFactors` | 0.5 / 0.85 / 1.25 / 1.75 / 2.4 / 3.2 | **0.5 / 0.95 / 1.5 / 2.2 / 3.0 / 4.0** |
| 功能地产使用费 `specialRentFactor` | 0.5 | **0.6** |
| 电台分红 `radioDividend` | 30 | **40** |

即：基础租金仍是售价的 50%，但**升级收益明显变陡**（满级 4 倍），配合下面的动态经济，后期压力更大。

### 11.3 好运卡 / 厄运卡（各 16 张）

- 棋盘 4 个抽卡格区分牌堆：**7、24 = 好运卡**，**15、33 = 厄运卡**（`BOARD_SPEC` 里 `type: 'luck' / 'unluck'`，构建时统一成 `type: 'event'` + `deck`）。
- `LUCK_CARDS` / `UNLUCK_CARDS` 各 16 张，效果类型：`money` / `moveTo` / `moveBy` / `jail` / `jailCard` / `collectAll` / `payAll` / `freeUpgrade` / `extraRoll`。功能地产「音乐节主舞台」仍然随机抽（好运 / 厄运各一半，`drawCard(room, player, null)`）。
- 前端抽卡动画（`#card-stage` + `playCardAnim()`）：
  1. **洗牌**：5 张牌背叠在一起抖动 0.9s；
  2. **抽牌**：牌堆散开淡出，抽出的卡从下方滑入；
  3. **翻牌**：0.6s 3D `rotateY` 翻面，露出标题 / 文案 / 金额（好运金框、厄运紫框）；
  4. 2.6s 后自动淡出，点击任意位置可立即关闭。
- 服务端 `RULES.cardAnimMs = 2600`，抽卡这一回合的自动流转会等动画播完再切人，不会「动画还没看完就轮到下一位」。

### 11.4 弹窗统一居中

`.overlay` 从「移动端底部抽屉 + 桌面居中」统一改成**永远居中**（`align-items:center`，四周 14px 内边距），`.modal` 圆角、`pop` 入场动画、`max-height:86dvh` 内部滚动，手机竖屏也是屏幕正中弹出。

### 11.5 监狱重写

- 进「后台等候」后**当回合结束**，必须等到自己的**下一个回合**才能行动。
- 出狱条件：**连续**掷出 `jailDoublesNeeded = 2` 次对子（`player.jailDoubles` 计数，中间掷出非对子立刻归零）。
- 也可随时缴保释金 / 用免狱卡出狱（保释金金额 = `jailFine × 经济指数`）。
- 兜底：关满 `maxJailTurns = 4` 回合强制缴保释金出狱，避免无限卡住。
- 前端：掷骰按钮显示「掷骰子（连续对子 1/2）」，玩家卡标签显示「后台 1/2」。

### 11.6 动态经济（价格 / 租金 / 罚款自适应）

```
经济指数 = clamp(场上存活玩家现金总和 / (人数 × 开局资金), 0.85, 2.0)
最终金额 = max(5, round(原值 × 经济指数 / 5) × 5)
```

- 服务端：`econIndex(room)` 与 `scaled(room, v)`（`server.js` 顶部），所有地价、租金、升级费、抵押赎回、保释金、卡牌金额全部走 `scaled()`。
- 前端：`state.economy = { index, total }` 下发，`econK()` / `px(v)` 用**完全相同的公式**在本地算展示值，所以界面上的价格永远和服务端扣款一致；顶栏 `×1.08` 胶囊实时显示当前指数，鼠标悬停有说明。
- 效果：大家钱越多，地价和租金越贵，钱少时自动变便宜，避免「后期几万块却还在收几十块租金」。

### 11.7 其它

- 320px 屏新增 `#board.tiny-cell`（格子 < 32px）：隐藏价格、名字两行、徽章放大，解决极小屏文字互相压字。
- `package.json` 版本 → `1.5.0`。

---

## 12. v6 更新：网络顺畅化（弱网 / 切后台 / 掉线）

> 上一轮的问题是「网络不稳定到底是代码还是 Railway」。结论是：**主要是代码没做断线恢复**，Railway 只是把网络波动暴露得更明显。v6 不动玩法，只把「连接」这条链路补扎实。

### 12.1 服务端：让连接更省、更稳

| 改动 | 原来 | 现在 | 为什么 |
| --- | --- | --- | --- |
| 传输方式 | 默认（先轮询再升级） | `transports: ['websocket','polling']`，允许升级 | 能直连 WebSocket 时省掉握手回退，移动端首连更快 |
| 心跳 | ping 10s / timeout 20s | **ping 20s / timeout 25s** | 手机切后台时 socket 常被系统冻结，心跳太密会「假掉线」；放宽后误判大幅减少 |
| 压缩 | Socket.IO 默认 per-message deflate | `perMessageDeflate: false` + `httpCompression: false` | 状态包只有几 KB，压缩反而吃 CPU、增加延迟和手机耗电 |
| 单包上限 | 1 MB | 200 KB | 状态包远小于此，收窄可避免异常大包拖慢队列 |
| 监听地址 | 默认 | `server.listen(PORT, '0.0.0.0')` | 容器/Railway 必须显式监听全网卡，否则偶发健康检查失败 |
| 房间回收 | 全员掉线**立即删房** | 保留 **10 分钟**（`EMPTY_ROOM_TTL`）再回收 | 这是「重连永远失败」的元凶：手机切个 App 房间就没了 |

### 12.2 服务端：座位接管（核心）

- 客户端首次连接会生成一个持久 `clientId` 存在 `localStorage`，建/加房时一并上报。
- 服务端把它记在 `player.clientId` 上，新增两个函数：
  - `findSeatByClient(room, clientId)` —— 按 clientId 找人，跟昵称无关；
  - `bindSeat(socket, room, player)` —— 把玩家绑到新 socket：踢掉旧 socket（并给它发 `session:replaced`）、必要时转移房主、加入房间、写映射。
- 因此**即使旧连接还没超时**（服务端仍认为他在线），新连接也能直接接管座位，不会出现「两个连接同时操作一个玩家」。
- `disconnect` 增加守卫 `if (player.id !== socket.id) return;`：被接管的旧连接断开时，**不会**把玩家标成掉线。

### 12.3 服务端：三个新事件

| 事件 | 作用 |
| --- | --- |
| `room:resume` | 重连专用：`{code, clientId, name}` → 回原座位，返回 `playerId`；房间没了则回 `{ok:false}` |
| `room:sync` | 主动补拉全量状态，返回 `{ok, rev, playerId}`；切回前台、发现漏包时调用 |
| `session:replaced` | 同一浏览器开了第二个窗口接管座位时，通知旧窗口退回大厅，避免两个界面互相打架 |

另外 `publicState()` 新增两个字段：`rev`（每次广播自增的版本号）和 `serverTime`（服务端当前时间戳）。

### 12.4 前端：让用户「看得见」也「等得少」

1. **连接状态胶囊**（顶栏绿色小圆点 + 文字）：`在线` / `重连中` / `离线`；断线时变黄并呼吸闪烁，点它可立即手动重连。≤360px 屏只留圆点，不挤顶栏。
2. **秒回重连**：`reconnectionDelay: 600ms`、`reconnectionDelayMax: 4s`、`randomizationFactor: 0.4`（多玩家同时掉线不会一起撞服务器）、`reconnectionAttempts: Infinity`。
3. **重连两步走**：先 `room:resume`（认座位），成功后再 `room:sync`（拉全量），所以回来时界面一定是完整的最新局面，不会停在旧回合。
4. **切回前台立刻同步**：`visibilitychange` / `online` 事件触发 `room:sync`，手机锁屏回来不用等下一次广播。
5. **版本号兜底**：收到的 `rev` 比本地小（服务端重启 / 漏包）就自动补拉一次全量。
6. **动作去重**：`act()` 包住所有关键动作（掷骰、买地、升级、抵押、赎回、交易、破产、开始、保释）。动作在途时按钮置灰、重复点击直接忽略，2.5s 无回执自动解锁 —— 解决弱网下「点两下买了两块地」和「按钮像死了一样」。
7. **时钟校准**：用 `serverTime` 算出 `clockSkew`，自动回合倒计时按服务端时钟走，手机时间不准也不会显示成负数或卡在 0s。

### 12.5 顺带修掉的两个坑

- **`io server disconnect`**：服务端主动断开的连接默认**不会**自动重连，现在收到这个原因就手动 `socket.connect()`，600ms 后重试。
- **全员离线时暂停自动流转**：房间没人在线时不再空转回合计时器；有人回来时（`room:resume`）若正好卡在「该交给下一位」，会立刻补一次调度，不会永久卡住。

### 12.6 你可以调的参数

| 想调什么 | 位置 | 默认值 |
| --- | --- | --- |
| 心跳间隔 / 超时 | `server.js` 顶部 `io = new Server(...)` | `pingInterval: 20000` / `pingTimeout: 25000` |
| 房间保留时长 | `server.js` `EMPTY_ROOM_TTL` | `10 * 60 * 1000` |
| 重连速度 | `public/index.html` 的 `io({...})` | `reconnectionDelay: 600` |
| 断线提示文案 | `public/index.html` `setNet(...)` 与 `.offline` 横幅 | — |
| `package.json` 版本 | — | `1.7.0` |

### 12.7 怎么自己验证「确实变顺了」

1. 手机开一局，把浏览器切到后台 30 秒再回来 → 回合、资金、房产都应原样保留，顶栏胶囊从「重连中」回到「在线」。
2. 电脑上开房间，手机开飞行模式 5 秒再关 → 不需要重新输房间号，自动回到原座位。
3. 断网时点掷骰子 → 顶部弹「网络断开了，正在重连…」，按钮不会假死。
4. Railway 上做一次 Redeploy → 客户端会自动重连，但房间数据已清空（这是内存存储的固有限制，见 §5）。

---

## 13. v7 迭代：28 格新棋盘 + 功能地产 + 轮次通胀

> 这一版把「棋盘塞不下长曲名」这件事从根上解决了：**格子变少、格子变大**，同时用 6 类功能地产把玩法撑起来。

### 13.1 需求与实现对照

| # | 需求 | 落地方式 |
| --- | --- | --- |
| 1 | 好运 / 厄运卡各 6 张 | `LUCK_CARDS` / `UNLUCK_CARDS` 各 6 条，覆盖加钱、扣钱、给全场发钱、向全场收钱、免费升级、额外掷骰、直接入狱、强制位移、免狱卡 |
| 2 | 背景图铺满、不遮挡 | 底图挂到 `html`（`background-image: var(--bg-url)`、`size: cover`、`fixed`），遮罩改到 `body::before`；`BG_SOURCES` 兼容 `backgroud.jpg` 这类拼写 |
| 3 | 房屋升级 | 落到**自己的**地产且该专辑集齐 → `awaitUpgrade`，弹居中升级窗；房屋数 / 费用 / 租金三处联动 |
| 4 | 通胀按轮次递增 | `econIndex(room) = min(2.8, 1 + rounds × 0.06)`，`rounds` 只在「走完一圈（下一位回到首位玩家）」时 +1 |
| 5 | 6 类功能地产占 1/3 | 10 / 28 ≈ 36%：免税港 ×2、录音室 ×2、演出场馆 ×2、随机传送站 ×2、专属酒店 ×1、抽奖套房 ×1 |
| 6 | 棋盘留白、长名不断 | 8×8 外圈 + 中央面板占 `2/8 ~ 7/8`；格内字号用 `Range.getClientRects()` 量真实行数后自适应，长英文名换行不截断 |
| 7 | 品类色铺满整格 | `.tfill` 绝对定位铺满，`opacity: .3`（功能格 .26），被买下后降到 .22 让徽章与房屋更突出 |
| 8 | 占领徽章美化 | `.obadge` 圆形徽章置于格内偏中（58%~60%），`radial-gradient` 顶部高光 + 白描边 + 内阴影，内嵌玩家编号；房屋金色小方块叠在徽章正下方，Encore 变金色横条 |
| 9 | 骰子抛掷动画 | `diceTumble`（三轴旋转 + 抬升 + 缩放）、`diceSettle`（回弹落定）、`pipFlip`（点数翻转）、`.die::after` 投影随抛起变淡，JS 侧 `beginDiceRoll()` / `settleDice()` 控制时长与真值落定 |

### 13.2 新棋盘（28 格，8×8 外圈）

```
 0 起点 Eras Tour 开场       7 后台等候（监狱）     14 Soundcheck 休息室    21 被请下台
 1 All Too Well (red)        8 Style (n1989)         15 Cruel Summer (lover)  22 Anti-Hero (midnights)
 2 免税港 (dutyfree)         9 演出场馆 (venue)      16 专属酒店 (hotel)     23 免税港
 3 好运卡                    10 Look What You… (rep) 17 Lover (lover)        24 厄运卡
 4 I Knew You Were… (red)    11 厄运卡               18 好运卡               25 录音室
 5 录音室 (studio)           12 随机传送站 (portal)  19 Lavender Haze (mid)  26 演出场馆
 6 Blank Space (n1989)       13 Delicate (rep)       20 抽奖套房 (lottery)   27 随机传送站
```

- **可升级住宅 10 块**：red(1,4) / n1989(6,8) / reputation(10,13) / lover(15,17) / midnights(19,22)，每张专辑 2 块，集齐才能盖房。
- **功能地产 10 块**：不可盖房、不可升级，租金固定为一档（同样吃通胀）。

### 13.3 六类功能地产

| 类型 | 图标 / 标签 | 效果 |
| --- | --- | --- |
| 免税港 | 🛃 免单券 | 持有者停在自己的免税港、或**路过**自己的免税港，各得 1 张免单券（上限 3 张）；任意一次付费可自动抵扣整笔（租金 / 罚款 / 分成） |
| 录音室 | 🎙️ 版税 | 持有者每到自己的回合结束，按「未抵押的录音室数量 × $90 × 通胀」结算版税 |
| 演出场馆 | 🏟️ 分成 | 其他玩家停留时额外支付演出分成（比普通租金更贵） |
| 随机传送站 | 🌀 传送 | 停留后随机跳到棋盘任意一格（避开当前格与其它传送站），再结算落点 |
| 专属酒店 | 🏨 休息 | 停留者付住宿费并被标记 `skipTurns = 1`，下一回合直接跳过（不掷骰、不结算） |
| 抽奖套房 | 🎰 抽卡 | 停留后自动触发一次好运 / 厄运抽卡（与卡格同一套卡池） |

### 13.4 功能地产的费用系数（`RULES` 里可改）

| 键 | 含义 | 默认 |
| --- | --- | --- |
| `feeDutyfree` | 免税港使用费系数（× 基础租金） | 0.5 |
| `feeStudio` | 录音室使用费系数 | 0.5 |
| `feeVenue` | 演出分成系数 | 0.9 |
| `feePortal` | 传送站使用费系数 | 0.35 |
| `feeHotel` | 酒店住宿费系数 | 0.5 |
| `feeLottery` | 抽奖套房使用费系数 | 0.45 |
| `studioIncome` | 录音室每座每回合版税（基础值） | 90 |
| `taxFreeCardsMax` | 免单券持有上限 | 3 |
| `missTurnCount` | 住店跳过回合数 | 1 |

### 13.5 轮次通胀

```js
// server.js
const inflationStart = 1, inflationStep = 0.06, inflationMax = 2.8;
// 每完成一整轮（下一顺位回到第一个座位）rounds += 1
econIndex(room) = Math.min(inflationMax, inflationStart + room.rounds * inflationStep)
```

- 只有「走完一圈」才 +1 轮，单个人走一圈不算；
- 顶栏胶囊显示 `通胀 ×1.06`，长按 / 悬停标题会说明「每轮 +6%，当前第 N 轮」；
- 所有费用都过 `scaled(room, v) = Math.round(v × econIndex)`：买地价、租金、升级费、抵押赎回、交易金额、保释金、卡牌金额全部同步。

### 13.6 前端改动要点

1. **棋盘网格**：`GRID = 8`，`cellOf(i)` 依次走「底边 → 左边 → 顶边 → 右边」，中央面板 `grid-column/row: 2 / 8`。
2. **格内排版**：`.tfill`（品类色铺满）→ `.bar`（顶部细条）→ `.tname`（最多 3~4 行）→ `.tprice`（售价）→ `.fntag`（功能效果条）；功能格隐藏售价，用效果条代替。
3. **字号自适应**：`fitTileText()` 用 `Range.getClientRects()` 数真实行盒，超出可用高度就按 0.2px 递减，短中文名（≤6 字）优先压成一行，5 字名轻微收紧字距。
4. **归属层级**：`.tfill(.22)` → `.tname` → `.obadge`（居中偏下，`z-index:4`）→ `.houses`（徽章下方）。
5. **抽卡动画**：`#card-stage` 全屏遮罩 → 洗牌（`csShuffle`）→ 抽牌上浮 → 3D 翻面（`rotateY(180deg)`）→ 显示卡面 + 金额，点击任意处关闭，2.6s 自动收。
6. **首个事件不再被吞**：开局那一刻对齐 `lastFxAt` 基线，之后第一次抽卡 / 收租就能正常弹动画。

### 13.7 这一版你必须知道的两个取舍

1. **棋盘从 36 格收敛到 28 格**（11 张专辑 → 5 张）。36 格在 390px 手机上单格只有 30px 左右，长曲名必然截断；28 格后单格约 45px，`Look What You Made Me Do` 这种长名也能 4 行完整显示。想要更多格子，把 `BOARD_SPEC` 写满 36 格并把 `GRID` 改回 10 即可，但小屏字号会明显变小。
2. **轮次判定基于「下一位回到首个存活座位」**。多人局中途有人破产时，轮次可能比直觉多算 / 少算一圈（不影响通胀上限，最多让涨速略有偏差）。

### 13.8 自测清单（v7）

- [x] 落到自己的地产且集齐系列 → 弹升级窗 → 确认后 `houses + 1`、扣钱、徽章下方房屋数同步、租金按新等级计算
- [x] 落到他人地产 → 自动扣租并转给所有者、横幅提示金额与等级
- [x] 走到卡格 → 洗牌 / 抽牌 / 翻面动画，卡面显示标题、正文、金额
- [x] 六类功能地产各跑一遍：免单券、版税结算、演出分成、随机传送、跳过回合、自动抽卡
- [x] 走完一圈 `rounds + 1`、通胀按 6% 递增、租金按通胀放大
- [x] 320 / 390 / 768 / 1280 四档宽度：均无横向滚动条
- [x] 抵押后该地产不收租、不可升级、不可交易，资产面板单独分组显示

---

## 14. v8 迭代：统一底图 + 真 3D 骰子 + 纯色地块 + 弹窗等棋子停稳

本轮四条需求全部落在 `public/index.html`，`server.js` 一行未改（规则层不需要动）。

### 14.1 需求与实现对照

| # | 需求 | 实现方式 | 验收方式 |
| - | --- | --- | --- |
| 1 | 大厅与对局统一用 `background.jpg` | 底图一直挂在 `html` 上；把大厅 `#lobby` 的 `background:rgba(8,5,16,.55)` + `backdrop-filter:blur(6px)` 改成 `rgba(6,4,12,.34)` 并去掉模糊 | puppeteer 拦截 `/background.jpg` 注入测试图，大厅与牌桌都能看到同一张图 |
| 2 | 3D 立方体骰子 | `.die-slot > .die3d > .cube > 6×.face`，`transform-style:preserve-3d` + 六个面 `translateZ(var(--dh))`，点数固定 9 格布局 | 截图确认翻滚中能同时看到 2~3 个面；落定后正面点数与掷出的数字一致 |
| 3 | 地块纯色填充 | `.tfill{background:var(--tc)}` + `opacity:.62`（原为 `.3`），corner / event 格的 `linear-gradient` 换成纯色 `rgba()` | 截图逐格核对：整块底色 = 该专辑 / 功能色，无渐变 |
| 4 | 弹窗等棋子走完再弹 | 新增 `App._animCount` 走格动画计数，`renderModals()` / `showFx()` 开头 `if (App._animCount > 0) return;` | 40ms 采样脚本断言：弹窗首帧晚于棋子停稳帧 |

### 14.2 统一背景：大厅看起来"像另一个界面"的真凶

底图本来就一直生效（v7 已挂到 `html`），问题是大厅自己又盖了一层 `rgba(8,5,16,.55)` + `blur(6px)`，视觉上像换了一套背景。

```css
/* v7：大厅自带一层重遮罩 + 模糊 */
#lobby{background:rgba(8,5,16,.55);backdrop-filter:blur(6px)}
/* v8：只留一层很淡的压暗，让瓷砖图透出来 */
#lobby{background:rgba(6,4,12,.34);backdrop-filter:none}
```

`body::before` 的那层紫粉渐变遮罩保持不变，负责保证棋盘和文字对比度。

### 14.3 真 3D 骰子（整段重写，替换原平面翻转）

**结构**（由 `dieFacesHTML()` 生成）：

```html
<div class="die-slot"><div class="die3d"><div class="cube">
  <div class="face f1">…9 个 pip…</div> … <div class="face f6">…</div>
</div></div></div>
```

- `.die-slot`：定位 + 地面投影（`::after`，翻滚时变淡缩小 = 离地感）；
- `.die3d`：整体颠簸 / 落地回弹（`diceHop`、`diceHopLand`）；
- `.cube`：`transform-style:preserve-3d`，真正在空间里旋转；
- `.face`：纯色 `#fbf7ff`、`backface-visibility:hidden`、`translateZ(var(--dh))` 配合 `rotateX/Y 90°/180°` 拼成立方体。

**尺寸自适应**（跟着格子走，不写死 px）：

```css
.dice-row{--ds:clamp(26px, calc(var(--cell)*.78), 62px); --dh:calc(var(--ds)/2);
          perspective:calc(var(--cell)*7); perspective-origin:50% 42%}
```

**关键 CSS**：

```css
.cube{transform-style:preserve-3d;transition:transform .95s cubic-bezier(.17,.86,.22,1)}
.cube.spinning{transition:transform .11s linear}          /* 翻滚阶段用线性，不停顿 */
.die-slot.rolling .die3d{animation:diceHop .52s infinite}
.die-slot.land  .die3d{animation:diceHopLand .55s}
```

**关键 JS**：

- `showDieFace(el, v, spins)`：`rotateX(rot[0]+360k+DIE_TILT_X) rotateY(rot[1]+360k+DIE_TILT_Y)` —— 用 `DIE_FACE_ROT` 把目标面转到正面，`DIE_TILT_X=-14 / DIE_TILT_Y=-19` 让静止时也能看到顶面与侧面（真 3D 观感，而不是正对着一个平面）；
- `beginDiceRoll()`：加 `.rolling/.spinning`，每 110ms 随机 `rotateX(60~680)/rotateY(60~680)/rotateZ(-28~28)` 制造连续翻滚，1150ms 兜底落定；
- `settleDice()`：去掉 `.rolling` → 强制重排 → 加 `.land` 播落地回弹 → `.cube` 换成 0.95s 缓动并 `showDieFace(cube, 点数, 2)`（多转两整圈减速停到目标面），1050ms 后清 `.land`。

**踩过的坑**：`renderCenter()` 原来每次 state 渲染都会重建 `#board-center` 的 innerHTML，把正在转的 cube 状态冲掉（表现为骰子突然"跳"回正面）。v8 改成：**只有 `#board-center` 里没有 `.dice-row` 时才重建模板**，之后只更新 `.turn-name`、hint 文本和点数。

可调参数：`--ds`（骰子尺寸）、`DIE_TILT_X / DIE_TILT_Y`（俯仰角）、`beginDiceRoll` 里的 110ms 与 1150ms、`settleDice` 的 `.95s / 1050ms`。

### 14.4 地块纯色填充

```css
.tile{background:#171029}                       /* 去掉原来的 rgba + 渐变 */
.tile .tfill{background:var(--tc);opacity:.62}  /* 品类色纯色铺满（原 .3） */
.tile.special .tfill{opacity:.56}
.tile.owned  .tfill{opacity:.5}                 /* 已购稍微压暗，让徽章更跳 */
.tile.corner{background:rgba(255,214,120,.18)}  /* 角落：纯色，不用渐变 */
.tile.event {background:rgba(165,107,255,.28)}
.tile.corner .tfill,.tile.event .tfill{display:none}
```

### 14.5 弹窗必须等棋子停稳（`App._animCount` 门控）

棋子逐格移动是 `setTimeout` 串起来的，期间服务端早已广播了"该你买地"的状态，所以弹窗会抢在棋子前面出现。修法：

```js
const STEP_MS = 110;                 // 每格动画时长

// renderTokens()：开始逐格动画 → 计数 +1；走完最后一格 → 计数 -1 并补一次渲染
App._animCount++;
// …每格 setTimeout(tick, STEP_MS)，最后一格结束后：
App._animCount--;
if (App._animCount <= 0) { render(); showFx(App.room); }

// 末尾兜底重算（防止玩家中途退出导致计数卡死）
App._animCount = Object.keys(tokenEls).filter(id => tokenEls[id]._animating).length;

// renderModals() / showFx() 开头
if (App._animCount > 0) return;
```

因为 `showFx()` 里的 `return` 在读取事件之后、`fxInited` 判定之前，所以事件不会被吞掉，落地后会重放一次；`playCardAnim` 由 `showFx` 调用，抽卡动画同样被顺延。

### 14.6 自测清单（v8）

- [x] 大厅与对局界面共用同一张底图（拦 `/background.jpg` 注入测试图验证）
- [x] 骰子翻滚时可见 2~3 个面、有地面投影与落地回弹；落定点数 = 掷出点数（`renderDie(die1,3)` / `renderDie(die2,5)` 逐一核对）
- [x] 每个地块整块纯色填充，无渐变；角落与卡格同样是纯色
- [x] 买地 / 抽卡 / 收租弹窗均在棋子停稳后出现（40ms 采样断言：移动 9 帧结束于 361ms，首个弹窗帧 402ms）
- [x] 320px 与 1280px 两档宽度 `scrollWidth - clientWidth = 0`，无 `pageerror`
- [x] 音乐开关、布局切换、归属徽章、自动流转回合等既有功能回归正常

### 14.7 一条排障记录（避免下次再被自己坑）

调试时截图总在页面右侧看到一块"半透明圆角矩形残影"，一度怀疑是 `backdrop-filter` 的重绘残留。逐层排查（`#modal-root` 子节点 = 0、`elementFromPoint` 命中 `#app`、全量扫描找不到对应 DOM）后确认：**那是测试用底图 `/tmp/bgtest.png` 自己画的粉色边框和 "BACKGROUND.JPG TEST" 字样**，换成纯色渐变底图后完全消失。

顺带做的两处小加固（不影响观感）：

1. `#card-stage` 空闲时 `visibility:hidden` 且 `backdrop-filter:none`，不再让一个全屏模糊层长期挂在页面里；
2. `closeModal()` 先把 `backdrop-filter` 置 `none`，再下一帧移除节点，避免个别渲染后端在移除瞬间残留模糊层。

> 如果你在自己的 `background.jpg` 上看到类似的"框"，先看看那张图本身有没有画框 :)

---

## 15. v9 迭代：升级规则重做 / 等级图标 / 涂鸦点数 / 暖色纯色地块 / 功能地产复检

本轮改动同时落在 `server.js`（规则）与 `public/index.html`（渲染、动画、样式）。

### 15.1 需求与实现对照

| # | 需求 | 实现 | 验收 |
| - | --- | --- | --- |
| 1 | 关闭资产面板升级入口、取消「集齐同色」限制、满级 3 级 | `assetsHTML()` 删掉 `data-up` 按钮；`showTileInfo()` 只留提示文案；服务端删除 `game:upgrade` 事件；`canUpgradeTile()` 去掉 `ownsWholeGroup` 与系列抵押判断；`RULES.maxHouses = 3` | 只拥有 Red 一块地也能升级；资产面板/地块详情均无升级按钮 |
| 2 | 骰子转动更流畅 | 翻滚改成 `requestAnimationFrame` 逐帧推进角度，`.cube.spinning{transition:none}`；落定再切回 0.95s 缓动 + 多转两圈 | 四帧连拍：翻滚中同时可见 2~3 个面，落定点数与 `state.dice` 一致 |
| 3 | 通胀降速 | `inflationStep: 0.06 → 0.02`（每整轮 +2%），上限 2.8 → 2.4 | 顶栏胶囊 `通胀 ×1.00`；走完一圈只 +0.02 |
| 4 | 移除背景紫色滤镜 | 删除 `body::before` 的紫粉渐变与 `backdrop-filter`，底图原样显示 | 注入纯色渐变测试图，界面透出的就是原图颜色 |
| 5 | 点数动画 → 移动 → 弹窗 的时序 | 见 15.6 | 采样：点数 1.34s 出现 → 2.31s 开始移动 → 3.20s 弹窗 |
| 6 | 地块纯色 + 暖色系 + 等级图标 | `.tfill` 纯色 `opacity:.86`；配色整体换暖；`obadge` 圆形徽章换成 `ownmark` + 内联 SVG 图标 | 截图逐格核对：音符 / 磁带 / CD / 黑胶 四档可辨 |
| 7 | 功能地产效果重写/修复 | 逐个复检 6 类效果，修掉「抽卡动画被落格结果覆盖」的真 bug（`lastCard`） | 真实对局：收费、版税、分成、传送、休息、抽卡全部命中 |

### 15.2 升级规则（唯一入口）

```js
// server.js
maxHouses: 3,                                  // 0=音符 1=磁带 2=CD 3=黑胶唱片
const LEVEL_LABEL = ['音符', '磁带', 'CD', '黑胶唱片'];

function canUpgradeTile(room, player, tile, st) {
  if (!tile || tile.type !== 'property') return { ok: false, reason: '功能地产不能盖房' };
  if (!st || st.owner !== player.id)     return { ok: false, reason: '这不是你的地产' };
  if (st.mortgaged)                      return { ok: false, reason: '抵押中的地产不能升级' };
  if ((st.houses || 0) >= RULES.maxHouses) return { ok: false, reason: '已经是黑胶唱片（满级 3 级）' };
  const cost = scaled(room, tile.houseCost);
  if (player.money < cost) return { ok: false, reason: `资金不足（需要 $${cost}）` };
  return { ok: true, cost };
}
```

- **触发点只剩一个**：`resolveTile()` → 玩家落在自己的地产 → `pendingUpgrade` → 前端居中弹窗 → `game:upgradeDecision`。
- 服务端 `game:upgrade` 事件已整体删除，前端也没有任何按钮能绕过这条路径。
- 集齐同专辑、系列抵押这两个限制一并去掉，单块地随时可以升（只要踩到）。

### 15.3 骰子：从「每 110ms 跳一格」到逐帧连续旋转

```js
// 每帧按 60fps 归一化推进角度，两颗骰子速度不同，看起来像真的在桌上滚
const DIE_SPIN = [{ x: 7.2, y: 5.4, z: 1.6 }, { x: -6.1, y: 6.8, z: -2.1 }];
const dt = Math.min(3, Math.max(.4, (now - last) / 16.7));
rot.x += k.x * dt; rot.y += k.y * dt; rot.z += k.z * dt;
cube.style.transform = `rotateX(${rot.x}deg) rotateY(${rot.y}deg) rotateZ(${rot.z}deg)`;
```

`.cube.spinning{transition:none}` 保证逐帧赋值不打架；落定时摘掉 `.spinning`、加 `.land` 播落地回弹，再用 `.95s cubic-bezier(.17,.86,.22,1)` + `showDieFace(cube, 点数, 2)` 多转两整圈减速停到目标面。

### 15.4 通胀

```js
inflationStart: 1, inflationStep: 0.02, inflationMax: 2.4
// econIndex = min(2.4, 1 + rounds * 0.02)
```

仍按「走完一整圈（下一顺位回到首个存活座位）」计一轮，只是每轮从 +6% 降到 +2%，约 70 轮才到上限。

### 15.5 背景：原图直出

```css
/* v8 之前：紫粉渐变 + 径向高光压在 background.jpg 上 */
body::before{ /* …radial-gradient × 2 + linear-gradient… */ }
/* v9 */
body::before{content:none;display:none}
```

文字/棋盘的对比度改为由格子自身的纯色填充保证（见 15.7）。

### 15.6 事件时序：点数 → 移动 → 弹窗

服务端每次掷骰把 `room.rollSeq + 1` 放进 state，所有客户端据此对齐节奏：

```js
const ROLL_T_MS = 1150;      // 骰子翻滚
const NUM_T_MS = 1000;       // 涂鸦点数停留
const MODAL_DELAY_MS = 320;  // 棋子停稳 → 弹窗 的缓冲

// render()：rollSeq 变化就重排一次完整序列
startRollSequence(room);
//   0ms      beginDiceRoll()        翻滚
//   1150ms   settleDice()           落定回弹
//   1290ms   showRollNumber()       屏幕正中央涂鸦黑白点数（3 + 4 / 7）
//   2290ms   App._moveHold = false  棋子开始逐格移动（STEP_MS = 110/格）
//   走完     App._modalReadyAt = now + 320
//   +320ms   renderModals() / showFx() 才允许弹买地 / 升级 / 抽卡
```

门控函数（`renderModals` 与 `showFx` 共用，不满足就 140ms 后重试）：

```js
function fxGateOpen() {
  if (App._moveHold) return false;                                  // 点数还没播完
  if (App._numShowing) return false;                                // 涂鸦点数还在屏幕中央
  if (App._animCount > 0) return false;                             // 棋子还在走格
  if (App._modalReadyAt && Date.now() < App._modalReadyAt) return false; // 停稳后的缓冲
  return true;
}
```

另有两道保险：`rollSeq` 首帧只对齐基线（避免开局用初始 `[1,1]` 播一次假点数）；序列启动 4.2s 后强制解封，切后台回来也不会把棋子冻住。

### 15.7 地块：暖色纯色 + 等级图标

配色（`server.js` → `GROUPS`，整块纯色铺满，无渐变）：

| 分组 | 色值 | 分组 | 色值 |
| --- | --- | --- | --- |
| Red | `#e4572e` | 免税港 | `#14b8a6` |
| 1989 | `#f4a259` | 录音室 | `#fb8500` |
| reputation | `#b34a6b` | 演出场馆 | `#e0437c` |
| Lover | `#ff8fa3` | 随机传送站 | `#38bdf8` |
| Midnights | `#c9a227` | 专属酒店 | `#ef476f` |
| | | 抽奖套房 | `#ffd166` |

```css
.tile{background:#171029}
.tile .tfill{background:var(--tc);opacity:.86}     /* 纯色铺满，禁止渐变 */
.tile.owned .tfill{opacity:.72}
```

等级图标（`levelIconSVG(n)` 内联 SVG，`currentColor` 上色，缩放不糊）：

| 等级 | 图标 | 含义 |
| --- | --- | --- |
| 0 | ♪ 音符 | 已购买、未升级 |
| 1 | 磁带 | 1 级 |
| 2 | CD | 2 级 |
| 3 | 黑胶唱片 | 3 级（满级） |

徽章结构：`.ownmark`（深色圆角底 + 玩家色描边）内嵌 `.lvicon`（SVG）与 `.ownnum`（右上角玩家编号，颜色 = 玩家色），停在格子底部居中；`.tname` 预留 `margin-bottom: .44 cell`，保证长曲名（如 *I Knew You Were Trouble*）三级字号下 3 行仍完整显示。

### 15.8 功能地产复检（这轮的真 bug）

服务端 6 类效果本身是通的，但**「抽到会移动的卡」时动画会被吞**：`drawCard()` 先写 `lastEvent.kind='card'`，紧接着卡牌效果 `moveBy(-3)` → `resolveTile()` 把 `lastEvent` 覆盖成落格事件，前端只看到新落格结果，于是感觉"抽奖套房没反应"。

修法：抽卡单独存一份 `room.lastCard`（不参与落格），前端 `maybePlayCard(room)` 发现 `lastCard.at` 变化就播洗牌/翻牌；`scheduleAdvance()` 也改用 `lastCard` 判断是否要等 2.6s 动画。

| 地块 | 触发效果 | 实测 |
| --- | --- | --- |
| 免税港 | 持有者停留/路过 +1 免单券（上限 3）；他人停留付通行费 | B 付 $80 → A +$80；A 自踩 freePass 0→1 |
| 录音室 | 他人付通行费；持有者每回合结束领版税（随通胀） | B −$75 / A +$75；A 回合结束 +$90 |
| 演出场馆 | 他人停留付「演出分成」（全场最贵） | B −$180 / A +$180 |
| 随机传送站 | 付传送费后随机跳转，并立刻结算目的地 | B 12 → 5，落格事件同步 |
| 专属酒店 | 付住宿费，下回合休息（跳过掷骰） | B −$100、`skipTurns=1`，下一回合被跳过 |
| 抽奖套房 | 付入场费后自动抽一张好运/厄运卡 | B 抽到 *Fake Tickets*，洗牌 → 翻牌动画完整播放 |

### 15.9 数值速查

| 项 | 位置 | v9 值 |
| --- | --- | --- |
| 满级 | `RULES.maxHouses` | 3（音符 / 磁带 / CD / 黑胶） |
| 租金倍数 | `RULES.rentFactors` | `[0.5, 0.95, 1.5, 2.2]`（无房 / 1 / 2 / 3 级） |
| 升级费 | `RULES.houseCostFactor` | 地价 × 0.7（随通胀缩放） |
| 通胀 | `RULES.inflationStep` | 0.02 / 轮，上限 2.4 |
| 录音室版税 | `RULES.studioIncome` | 90 / 座 / 回合 |
| 停留数字 | `NUM_T_MS` | 1000ms |
| 停稳缓冲 | `MODAL_DELAY_MS` | 320ms |

### 15.10 自测清单（v9）

- [x] 只拥有一块 Red 地产，踩上去就能升级（不再要求集齐）
- [x] 资产面板 / 地块详情里都没有升级按钮，服务端 `game:upgrade` 已下线
- [x] 升到 3 级后再次踩到 → 不再弹升级窗，只提示「已经是黑胶唱片（满级 3 级）」
- [x] 等级图标随 `houses` 变化：音符 → 磁带 → CD → 黑胶，玩家编号与配色同步
- [x] 骰子逐帧翻滚，落定点数 = `state.dice`（连拍四帧核对）
- [x] 时序采样：点数 1.34s / 移动 2.31s / 弹窗 3.20s，且点数展示期间提示为「掷出点数，准备出发…」
- [x] 走完一圈通胀只 +0.02
- [x] 背景无紫色滤镜，原图直出
- [x] 六类功能地产逐条实测（见 15.8）
- [x] 320 / 1280 两档 `scrollWidth - clientWidth = 0`，无 `pageerror`

---

## 16. v10 迭代：32 格内凹棋盘 / 6 类不可购买功能地块 / 隐身 UI / 四档复古等级图标

本轮是一次「棋盘结构 + 功能地块 + 视觉」的整体重做，改动同时落在 `server.js`（规则与棋盘）和 `public/index.html`（布局、图标、弹窗、动画）。
核心变化一句话：**棋盘从 28 格外扩成 32 格（上下两行中间内凹），功能地块从「可购买的特殊地产」改成「踩到就触发、没有归属」的 6 类事件格，并把资金 / 掷骰 / 资产 / 交易 / 记录这一整排 UI 做成视觉隐身。**

### 16.1 需求与实现对照

| # | 需求 | 实现位置 | 验收方式 |
| - | --- | --- | --- |
| 1 | 功能地块重设计为 6 类、**不可购买**、踩到直接触发 | `server.js`：`GROUPS` 新增 `portal/carddraw/rest/shield/station/shop`；`buildBoard()` 里 `ownable:false, rent:null, upgradeable:false`；`isOwnable()` 只认 `type==='property'`；新增 `specialEffect()` | 真实对局逐格落点：传送改变落点、结界 `shield=1`、休息 `skipTurns=1`、抽卡点出卡、交易站/商店进 `awaitStation/awaitShop` |
| 2 | 移除旧功能地块（免税港 / 录音室 / 演出场馆 / 专属酒店 / 抽奖套房） | `RULES` 删掉 `studioIncome`、`taxFreeCardsMax`、`maxJailTurns`、`jailDoublesNeeded` 及 6 个 `feeFactor`；`advanceTurn()` 删掉录音室版税结算 | 全库 grep 旧字段为 0 命中；走完一圈不再出现「录音室版税 +$90」日志 |
| 3 | 下台 = 停一回合，且先播黑白涂鸦「下台」动画 | `sendToJail()`：`pos=JAIL_ID, inJail=true, skipTurns=max(skipTurns,1)`；`resolveTile()` 写 `lastEvent.kind='gotojail'`；前端 `showFx()` 命中 `gotojail` → `playDownAnim()`（Impact 大字「下台 / BACKSTAGE / 暂停一回合」，`downIn` 0.46s） | 踩到 24 格：弹「下台」→ 轮到下一位 → 再轮到自己时被跳过并写日志「在后台待了一回合，重新上台」 |
| 4 | 升级入口只有「踩到自己地产」，取消集齐同色 | v9 已删 `game:upgrade` 与资产面板按钮；v10 保留 `pendingUpgrade` 唯一入口，`canUpgradeTile()` 不看同色组 | 资产面板无升级按钮；踩自己 3 级地只提示「已经是黑胶唱片」 |
| 5 | 通胀降速 | `inflationStep: 0.02`（每整轮 +2%），`inflationMax: 2.4` | 顶栏 `通胀 ×1.00`，走完一圈才 `×1.02` |
| 6 | 去掉背景紫色滤镜 | `body::before{content:none}`，`html` 直挂 `background-image` | 注入纯色测试底图，屏幕颜色即原图颜色 |
| 7 | 时序：点数涂鸦 → 延迟 → 棋子移动 → 停稳 → 弹窗 | `startRollSequence()` → `showRollNumber()`（`NUM_T_MS=1000`）→ `_moveHold` 释放 → 逐格 `STEP_MS=110` → `MODAL_DELAY_MS=320` 后才 `renderModals()` | 采样：点数 1.34s / 移动 2.31s / 弹窗 3.20s |
| 8 | 上下两边中间内凹，用空出的空间新增地产格 | `GRID=9`，`cellOf()` 让 `3,4,5` 落在 `row=8`、`19,20,21` 落在 `row=2`；`buildBoard()` 末尾补两块 `.notch-plate`（`grid-column:4/7`）把凹处做成「嵌入式舞台条」 | 1280 下 `i2→i3` 位移 84px、`i18→i19` 位移 84px，32 格全部在位 |
| 9 | 相邻地块无缝贴合 | `#board{gap:0;padding:0}`；`.tile{border-radius:0;border:none;box-shadow:inset 0 0 0 1px rgba(10,6,18,.55)}` | 截图无白色缝隙、无圆角缺口 |
| 10 | 单一纯色、禁渐变、暖色系、铺满整块 | `.tfill{position:absolute;inset:0;background:var(--tc);opacity:1}`；`.bar{display:none}`；`GROUPS` 全部换成 `#ffbe0b / #e63946 / #fb8500 / #b5179e / #ff8fa3 / #7f5539` 与 6 个功能色 | 逐格取样：每格只有一种色值，无 `linear-gradient` |
| 11 | 四档等级图标重绘（音符 / 磁带 / CD / 黑胶） | `levelIconSVG(n)` 内联 SVG，渐变 `id` 带随机后缀（避免多格同 id 导致 paint 引用失效、CD 变黑） | 逐格放大截图：磁带双卷轴、CD 彩虹盘面、黑胶纹路 + 金色标签清晰可辨 |
| 12 | 资金 / 掷骰 / 资产 / 交易 / 记录 视觉隐藏、保留点击 | `.vanish{color:#000!important;opacity:0!important}` + `applyGhostUI(on)`（仅 `room.started` 时生效） | 开局后这些元素 `opacity:0`，但 `click` 仍能触发（点中心也能掷骰） |

### 16.2 棋盘结构：28 → 32 格

```
        17 18 [19 20 21] 22 23 24      ← 21 格上排，19/20/21 内凹（top notch）
        16                       25
        15       · 中央舞台 ·     26
        14                       27
        13                       28
  8  9 10 [11] 12 13 ...             ← 左/右两侧各 8 格
        7  6  5 [4 3] 2  1  0        ← 下排，3/4/5 内凹（bottom notch）
```

- 18 块住宅 = 6 专辑 × 3 首，仍走 `property` 全流程（买地 / 升级 / 抵押 / 收租）。
- 4 张抽卡格：`i=4, 11, 20, 28`。
- 6 类功能地块各 1 处：`portal i=3`、`shield i=10`、`shop i=14`、`station i=19`、`rest i=22`、`carddraw i=27`。
- 4 个角：`go 0` / `jail 8` / `parking 16` / `gotojail 24`。

内凹的实现（前端只此一处）：

```js
const GRID = 9;
const DIP_DOWN = [3, 4, 5];    // 下排向内凹的三格
const DIP_UP   = [19, 20, 21]; // 上排向内凹的三格

function cellOf(i) {
  if (i <= 8)  return { col: 9 - i,      row: DIP_DOWN.includes(i) ? 8 : 9 };
  if (i <= 16) return { col: 1,          row: 9 - (i - 8) };
  if (i <= 24) return { col: (i - 15),   row: DIP_UP.includes(i) ? 2 : 1 };
  return { col: 9,                       row: i - 23 };
}
```

凹进去的位置不能空着，否则中间会露一大块背景；所以铺两块 `.notch-plate`（`grid-column:4/7`，`grid-row:1/2` 与 `9/10`），深色 + 单边描边 + 外阴影，做成「舞台条」，上写 `ERAS TOUR` / `THE ERAS TOUR`。

### 16.3 6 类功能地块（不可购买，踩到即触发）

| 地块 | 颜色 | 触发效果 | 关键字段 |
| --- | --- | --- | --- |
| 随机传送站 portal | `#00b4d8` | 随机跳到任意一格并继续结算（`_tileDepth` 上限 2，防连环传送死循环） | `room._tileDepth` |
| 灵感抽取点 carddraw | `#9b5de5` | 强制触发一次好运 / 厄运抽卡 | `lastCard` |
| 休息驿站 rest | `#90be6d` | `skipTurns += 1`，下一回合直接跳过 | `player.skipTurns` |
| 保护结界 shield | `#06d6a0` | `shield += 1`（上限 2），下次被收租 / 罚款整单免除并消耗一层 | `player.shield` |
| 房产交易站 station | `#d4a373` | 弹出交易站：$350 直接买一块闲置地产 / $500 强抢他人地产（等级清零） | `pendingStation`、`phase='awaitStation'` |
| 周边商店 shop | `#ef476f` | 弹出商店，每次停留限买一件：控步 $260 / 拆迁 $300 / 掠夺 $380 | `pendingShop`、`items{step,demo,rob}` |

`buildBoard()` 里这些格子统一：

```js
{ id, type, name, group, color: GROUPS[group].color,
  ownable: false, rent: null, upgradeable: false,
  tag: '随机传送', icon: '🌀', desc: '随机传送到棋盘任意位置' }
```

`isOwnable()` 因此收敛成一行 —— **只有 `property` 能被买、被收租、被升级**：

```js
const isOwnable = (t) => !!t && t.type === 'property';
```

### 16.4 三件道具（周边商店）

| 道具 | 价格 | 效果 | 事件 |
| --- | --- | --- | --- |
| 控步 🎯 | $260 | 指定任意玩家（含自己）下一步走 1~12 格，写进 `forceSteps`，`doRoll()` 优先消费它（拆成两颗骰子的和） | `game:itemUse {item:'step', targetId, steps}` |
| 拆迁 🔨 | $300 | 踩到他人房产时先弹窗询问：使用则对方**降一级**且**本次免租** | `game:itemUse {item:'demo', use:true}` → `pendingDemo` |
| 掠夺 🪝 | $380 | 与他人同格时询问：50% 抢 $300 现金 / 50% 抢一处房产（等级清零、不继承） | `game:itemUse {item:'rob', use:true}` → `pendingRob` |

服务端两次幂等保护：`room._robAsked = playerId + ':' + rollSeq` 防止同一次停留反复弹掠夺窗；`pendingDemo/Station/Shop/Rob` 任一存在时 `canAutoAdvance()` 返回 `false`，回合不会偷偷跳走。

### 16.5 规则：下台 = 停一回合

```js
function sendToJail(room, player) {
  player.pos = JAIL_ID;
  player.inJail = true;
  player.skipTurns = Math.max(player.skipTurns || 0, RULES.jailSkipTurns); // 1
  // 不再扣保释金、不再比「连掷对子」；对子那套已整体删除
}
```

`advanceTurn()` 跳过逻辑：

```js
if (p.skipTurns > 0) {
  p.skipTurns -= 1;
  if (p.inJail) { p.inJail = false; p.jailTurns = 0; p.jailDoubles = 0; pushLog(`${p.name} 在后台待了一回合，重新上台`); }
  else pushLog(`${p.name} 在休息驿站待机，本回合跳过`);
  return advanceTurn(room); // 继续找下一位
}
```

前端的「下台」动画是纯 CSS 大字涂鸦（`Impact` + 白色填充 + 3px 黑描边 + 硬阴影 + `rotate(-7deg)` + `downIn` 弹入），1.65s 后自动收起。**注意描边不能给太粗**：`-webkit-text-stroke` 是居中描边，7px 会把汉字笔画整根盖掉、只剩空心轮廓，最终取 3px + 多层 `text-shadow` 做厚度。

### 16.6 隐身 UI（视觉隐藏但保留点击）

```css
.vanish, .vanish *{ color:#000!important; opacity:0!important; }
```

```js
function applyGhostUI(on) {
  ['players','logline','btn-roll','btn-assets','btn-trade','btn-log']
    .forEach(id => { const el = $(id); if (el) el.classList.toggle('vanish', on); });
}
// 只有在 room.started 时才隐身；大厅、结算页仍然正常显示
```

隐身后掷骰改由**点棋盘中心**触发：

```js
$('board-center').addEventListener('click', () => {
  if (!App.room || !App.room.started) return;
  if (App.room.phase !== 'awaitRoll' || App.debt) return;
  if (!isMyTurn() || App._rolling) return;
  roll();
});
```

唯一保留可见的操作区是新增的 `#item-bar`：三个道具格子（🎯 / 🔨 / 🪝 + 数量），点控步开 `showStepModal()`（选玩家 + 1~12 步滑杆），点拆迁 / 掠夺弹使用说明。这是「隐身 UI」下玩家仍需要的必要出口。

### 16.7 视觉：纯色贴合 + 四档复古图标

- **纯色**：每格只有一个 `--tc`，`.tfill` 铺满 `inset:0`，原来的顶部色条 `.bar` 直接 `display:none`；
- **无缝**：`#board{gap:0}` + `.tile{border-radius:0}`，只留 1px `inset` 描边当分界线；
- **等级图标**（`levelIconSVG(n)`，全部内联 SVG，跟着徽章缩放不掉字）：

| 等级 | 图标 | 画法 |
| - | --- | --- |
| 0 已购未升级 | 金色八分音符 | 金色三段渐变 + 深棕描边 + 高光短线 |
| 1 | 磁带 | 深棕渐变机身 + 金色边框 + 米色标签纸 + 双卷轴 + 两颗螺丝 |
| 2 | CD | 蓝→粉→金四段渐变盘面 + 白色反光环 + 金色内圈 + 中心孔 |
| 3 满级 | 黑胶唱片 | 径向渐变黑盘 + 3 圈纹路 + 金色标签 + 边缘高光弧 |

> 踩过的坑：渐变用固定 `id="gLv2"` 时，多块地格重复同名 `id`，一旦先插入的那块被 `innerHTML` 重建，后面的格子 `fill="url(#gLv2)"` 就指向不存在的元素，**CD 直接变黑**。现在每个实例的渐变 `id` 都拼了随机后缀（`gLv2 + uid`）。

徽章尺寸 `0.46 cell`、边框 `0.028 cell`、内层图标 `86%`，底色 `rgba(9,6,16,.9)`（够深，才能压住暖色地块、让黑胶和 CD 都看得清），玩家配色做描边、右上角小圆标写玩家编号。

### 16.8 数值速查（v10）

| 项 | 位置 | 值 |
| --- | --- | --- |
| 开局资金 | `RULES.startMoney` | 1800 |
| 过起点奖励 | `RULES.passGoBonus` | 500（v20 起每次经过开场立刻到账） |
| 租金倍率 | `RULES.rentFactors` | `[0.5, 0.95, 1.5, 2.2]`（基础租金 = 地价 × 0.5） |
| 升级费 | `RULES.houseCostFactor` | 地价 × 0.7 / 级 |
| 满级 | `RULES.maxHouses` | 3（黑胶唱片） |
| 抵押 / 赎回 | `mortgageFactor` / `mortgageInterest` | 0.5 / 12% |
| 通胀 | `inflationStep` / `inflationMax` | +2% / 轮，上限 2.4 |
| 下台停回合 | `jailSkipTurns` | 1 |
| 结界上限 | `shieldMax` | 2 |
| 交易站 | `stationBuyPrice` / `stationSnatchPrice` | 350 / 500 |
| 商店 | `shopStepPrice` / `shopDemoPrice` / `shopRobPrice` | 260 / 300 / 380 |
| 掠夺现金 | `robCash` | 300 |
| 控步范围 | `stepMin` / `stepMax` | 1 ~ 12 |
| 自动流转延时 | `autoAdvanceMs`（`AUTO_ADVANCE_MS` 可覆盖） | 1500ms |

### 16.9 自测清单（v10）

- [x] 棋盘 32 格全在位，`i2→i3`、`i18→i19` 各内凹 84px，`#board-center` 590×421
- [x] 传送站落点改变并继续结算（实测跳到 27 并续抽到 Fan Project）
- [x] 保护结界 `shield=1`，后续付租提示「保护结界生效，免付 $120」
- [x] 休息驿站 `skipTurns=1`，跳过一回合后归零
- [x] 灵感抽取点直接出卡（`lastCard.title` 有值）
- [x] 交易站 $350 买入归自己；他人 $500 抢夺后归抢夺者且 `houses=0`
- [x] 商店买控步 → 目标 `forceSteps=5`，下一掷固定走 5 格
- [x] 拆迁：对方 2 级房降为 1 级，自己本次不扣租金
- [x] 掠夺：同格弹窗，目标列表正确
- [x] 下台：`inJail=true, skipTurns=1`，两轮后 `inJail=false`，日志写「重新上台」
- [x] 四档图标放大可辨（音符 / 磁带 / CD / 黑胶），徽章底色压住暖色地块
- [x] 长曲名 `We Are Never Ever Getting Back Together` 完整换行不省略
- [x] 1280 与 320 两档 `scrollWidth - clientWidth = 0`，`pageerror` 为空

---

## 17. v11 迭代：60 格双环棋盘 / 两色纯色规范 / 三连对子请回台 / 随机道具 / 公屏事件播报

### 17.1 需求与实现对照

| # | 需求 | v11 实现 | 关键代码位置 |
|---|------|---------|-------------|
| 1 | 连掷三次对子 → 中央黑白涂鸦「请回台」→ 下台停一回合 | `player.doubleStreak` 累加，到 3 触发 `pushEvent(..., 'recall')` + `sendToJail(keepEvent)`；前端事件流里出现 `recall` 就播 `#recall-stage` 涂鸦动画（不依赖 `lastEvent` 时序） | `server.js` `doRoll()` / `sendToJail()`；`index.html` `playRecallAnim()` / `maybeBroadcast()` |
| 2 | 全棋盘只用浅奶黄 `#f6e8c3` + 柔炭灰 `#4a4a50`，禁渐变、禁拼色、无缝贴合 | 服务端 `PALETTE` 统一下发 `fill/color/ink`：住宅 = 炭灰底奶黄字，功能/卡格/角 = 奶黄底深字；`.tfill` 只有 `background: var(--tc)` 一个纯色，`gap:0` 且用 1px 半透明内描边划边界（不占缝隙、不引入第三种颜色） | `server.js` `PALETTE` / `buildBoard()`；`index.html` `.tile .tfill` |
| 3 | 棋盘结构重做：凹陷补齐、再向下凹一层、新增空格全填满 | 9×9 网格装 60 格：`第 1-3 行全满 + 第 7-9 行全满 + 第 4-6 行的左右各一列`，中央舞台占 `cols 2-8 / rows 4-6`；路径为双环蛇形（外圈 → 内圈），坐标硬编码在 `POS[60]`，`cellOf(i)` 直接查表 | `index.html` `const POS` / `cellOf()` |
| 4 | 周边商店改为「踩到随机免费得一件道具」 | 删除 `pendingShop` / `game:shop` / `awaitShop` 相位，命中商店时从 `step / demo / rob` 随机一件直接进背包，`lastEvent.kind='shopGet'` | `server.js` `specialEffect()` shop 分支 |
| 5 | 修复资金显示 bug | 隐身名单从 `['players','logline','btn-roll','btn-assets','btn-trade','btn-log']` 改为只隐藏其余项，`.p-money` 恒定可见；320px 下两名玩家余额完整显示 | `index.html` `applyGhostUI()` |
| 6 | 公屏事件播报（每步结算后中央逐条播报） | 服务端 `pushEvent(room, text, kind)` 写入 `room.events`（上限 60 条，带自增 `id` 与 `eventSeq`）；前端 `maybeBroadcast()` 按 `eventSeq` 增量取新事件排队，等棋子停稳且无弹窗时在屏幕正中弹出，2.6s 收起 | `server.js` `pushEvent()` / `publicState()`；`index.html` `#broadcast` / `flushBroadcast()` |

### 17.2 60 格棋盘（9×9 网格，无缝贴合）

```
行1  16 17 18 19 20 21 22 23 24
行2  15  ·  ·  ·  ·  ·  ·  · 25
行3  14  ·  ·  ·  ·  ·  ·  · 26
行4  13  ·  ┌───────────┐  · 27
行5  12  ·  │  中央舞台  │  · 28
行6  11  ·  └───────────┘  · 29
行7  10  ·  ·  ·  ·  ·  ·  · 30
行8   9  8  7  6  5  4  3  2 31
行9   0(开场) ………………………… 32
```

- 4 个角：`0` 开场（右下）、`8` 下台（左下）、`16` 休息室（左上）、`24` 被请下台（右上）
- 6 类功能格：`3` 随机传送站、`12` 保护结界、`21` 灵感抽取点、`30` 周边商店、`42` 休息驿站、`52` 房产交易站
- 6 个抽卡格：`5 / 27 / 47` 好运卡，`18 / 36 / 56` 厄运卡
- 其余 44 格为可购买住宅，6 个专辑系列（Fearless 8 / Red 8 / 1989 7 / reputation 7 / Lover 7 / Midnights 7），售价 100 → 440

### 17.3 三连对子「请回台」

1. 每次掷出对子 `player.doubleStreak += 1`，非对子清零；
2. 达到 3 时：`pushLog` + `pushEvent(..., 'recall')` + `room.lastEvent = { kind:'recall' }`，随后 `sendToJail(room, player, { keepEvent:true })`；
3. 前端收到 `recall` 事件 → 中央弹出黑白涂鸦「请回台 / THREE DOUBLES」，`rotate(-8deg)` + 硬阴影 + 1.9s 后自动收起；
4. 惩罚：`inJail=true`、`skipTurns=1`（跳过下一回合），与「被请下台」格子的效果一致。

### 17.4 公屏事件播报

- 服务端 14 类动作会写事件：升级、结界免单、付租、买地、放弃、交易站买入/抢夺、拆迁、掠夺现金/房产、控步、抽卡、破产、交易完成、下台/请回台；
- 前端按 `eventSeq` 增量取，**排队**而不是丢帧：棋子还在走、或弹窗没关时会挂起，闸门打开后 0.5s 内补播，最多同时显示 5 条；
- 危险类事件（`recall / bankrupt / rent`）用高亮样式区分。

### 17.5 数值速查（v11 新增/变更）

| 项 | 值 |
|---|---|
| 地块总数 | 60（44 住宅 + 6 功能 + 6 抽卡 + 4 角） |
| 住宅售价 | 100 → 440（按 10 取整） |
| 基础租金 | 售价 × 0.5 起，随等级倍率上涨（满级约 3.5×） |
| 升级费 | 地价 × 0.7 / 级，满级 3 级 |
| 商店 | 免费随机 1 件道具（控步 / 拆迁 / 掠夺） |
| 三连对子 | 请回台，停 1 回合 |
| 播报停留 | 2.6s，最多 5 条 |

### 17.6 自测清单（v11）

- [x] 棋盘 60 格、`grid` 9×9、相邻缝隙 0px，仅两种填色 `#f6e8c3 / #4a4a50`
- [x] 三连对子 → `skipTurns=1`、`pos=8`、事件流含 `recall`、日志含「请回台」
- [x] 商店踩中 → 随机道具进背包、不扣钱、播报出现「免费获得」
- [x] 买地 → 归属正确 + 播报「买下《…》」
- [x] 收租 → 出租方余额增加、事件流含 `rent`
- [x] 升级 → 踩自己地产弹居中窗口、`houses=1`、扣费、事件流含 `upgrade`
- [x] 交易站 / 结界 / 休息驿站 / 传送站 各自生效
- [x] 徽章：玩家色圆形 + 顶部高光 + 等级图标（音符/磁带/CD/黑胶）+ 编号角标，名字在顶部、租金在底部，互不遮挡
- [x] 播报在棋子停稳且无弹窗时出现（`#broadcast.show`）
- [x] 1440 与 320 两档 `scrollWidth - clientWidth = 0`，`pageerror` 为空

---

## 18. v12：参考图还原 —— 红色手绘涂鸦层

### 18.1 需求与实现

| 需求 | 实现 |
|---|---|
| 保留参考图的方块排布结构 | 沿用 v11 的 60 格双环布局（9×9 网格，上 3 行 + 下 3 行 + 第 4~6 行左右各一列），未改动任何坐标 |
| 中央留出大片对局区 | `#board-center` 占 `cols 2-8 / rows 4-6`，骰子、玩家名、等待提示都在这里 |
| 地块紧贴无间隙 | `#board{gap:0}`，格子用 1px 半透明内描边分界，不占缝隙 |
| 只用两种纯色 | 功能/卡格/角 = 浅奶黄 `#f6e8c3`，房产 = 柔炭灰 `#4a4a50`，`.tfill` 只有 `background: var(--tc)`，无渐变 |
| 每格内有歌名 / 价格 / 标识 | 房产 = 歌名 + 价格 + 功能标签；功能格 = 图标 + 名称 + 效果标签；角格 = 图标 + 名称 |
| 红色圈画 / 画笔标记保留且与文字共存 | 新增 `#board-doodle` SVG 层（`z-index:6`，压在文字上、棋子下，`pointer-events:none`），按参考图位置复原 8 条笔迹 |

### 18.2 涂鸦层实现要点

- SVG `viewBox="0 0 1000 1000"` + `preserveAspectRatio="none"`，随棋盘等比缩放，任何屏幕尺寸下笔迹都跟着格子走；
- 每条笔迹画两遍：粗笔 `stroke-width:20 / opacity:.88` 打底，细笔 `stroke-width:8 / opacity:.42` 错位叠一层，做出马克笔来回涂的粗糙感；
- 8 条笔迹对应参考图：顶部椭圆圈选、顶部两条竖划、右上小竖 + 长竖划、左中下竖笔、底部小竖 + 大圈涂鸦；
- 涂鸦层不吃点击事件，买地 / 升级 / 看地块详情全部正常。

### 18.3 自测

- [x] `#board-doodle svg` 存在，8 条 path，位置与参考图一致
- [x] 涂鸦压在文字之上、棋子之下，文字仍可辨识（半透明 + 细笔描边）
- [x] 320px 无横向滚动（`scrollWidth = 320`），`pageerror` 为空
- [x] 双色、无缝、中央舞台、价格显示均未回退

## 19. v13：台阶棋盘（顶/底横排对称内缩两格）

### 19.1 需求拆解

| # | 用户要求 | 具体做法 |
|---|---|---|
| 1 | 顶/底横排完全对称：第 1、2 格外侧基准线，从第 3 格起向棋盘中心缩进**两格宽度**，直到倒数第 3 格，最后 2 格回到外线 | 9×9 网格里把上下横排拆成「外线 2 格（row 1 / row 9）→ 台阶侧边 1 格（row 2 / row 8）→ 内缩段 7 格（row 3 / row 7）」 |
| 2 | 缩进形成的台阶侧边用地块补齐衔接、所有地块紧贴不留缝 | 台阶侧边落在 `(2,2)/(2,8)` 与 `(8,2)/(8,8)`，与上下邻格边对边相接；`#board{gap:0}` |
| 3 | 内缩这一整段都是有效游戏地块 | row 3 的 7 格 = 索引 11–17，row 7 的 7 格 = 索引 31–37，全部可买 / 可触发 |
| 4 | 左右竖列保持笔直 | col 1 = 索引 20–28（自上而下），col 9 = 索引 8–0（自下而上），各 9 格，一条直线 |
| 5 | 中央留出大片对局区；保留参考图的红色涂鸦标记；两色纯色；格内有歌名/价格/标识 | 中央舞台用 `clip-path` 十字形贴合凹陷轮廓；涂鸦层保留并重定位到格子上；`PALETTE` 两色不变 |

### 19.2 棋盘几何（9×9 网格 / 40 格）

路径从右下角「开场」出发，顺时针一圈：

```
行\列   1     2     3     4     5     6     7     8     9
 1    20 P   19     ·     ·     ·     ·     ·     9     8  ← 外线只到第 2 格
 2    21     18     ·     ·     ·     ·     ·    10     7  ← 台阶侧边（1 格）
 3    22     17    16    15    14    13    12    11     6  ← 内缩段 7 格
 4    23     ┌─────────── 中央对局区 ───────────┐      5
 5    24     │                                  │      4
 6    25     └──────────────────────────────────┘      3
 7    26     31    32    33    34    35    36    37     2  ← 内缩段 7 格（镜像）
 8    27     30     ·     ·     ·     ·     ·    38     1  ← 台阶侧边（镜像）
 9    28 Q   29     ·     ·     ·     ·     ·    39     0  ← 外线只到第 2 格
```

- 索引 → 坐标：`POS[40]`（前端 `cellOf(i)` 查表，`row/col` 1 起）；
- 角位：`0` 开场（9,9）、`8` 下台（1,9）、`20` 休息室（1,1）、`28` 后台（9,1）；
- 起点在右下，沿右列上行 → 顶部内缩段向左 → 左列下行 → 底部内缩段向右，闭合回起点；
- 缩进量：外线 `row 1` → 内缩段 `row 3`，正好 2 格；台阶侧边用 1 格（`row 2`）把两级接起来，形成 45° 台阶而非悬空。

### 19.3 中央对局区：一个 `clip-path` 十字

`#board-center` 不再只占 `2/9 × 4/7`，而是铺满整块棋盘（`grid-area: 1/1/10/10`），再用 12 点多边形把「十字」裁出来：

```css
clip-path: polygon(
  22.22% 0, 77.78% 0,          /* 上口：第 3~7 列 */
  77.78% 33.33%, 88.89% 33.33%,/* 右肩：第 3 行 → 第 8 列 */
  88.89% 66.67%, 77.78% 66.67%,/* 右腰：第 7 行回到第 7 列 */
  77.78% 100%, 22.22% 100%,    /* 下口：第 3~7 列 */
  22.22% 66.67%, 11.11% 66.67%,
  11.11% 33.33%, 22.22% 33.33%
);
```

- 百分比来自 9 等分：1 格 = 11.11%，2 格 = 22.22%，3 格 = 33.33%，7 格 = 77.78%，8 格 = 88.89%；
- 因为地块本来就是 `repeat(9,1fr)`，格子边界与百分比严格重合，舞台轮廓和凹凸边缘**像素级贴合**，不会出现半格错位或空洞；
- 舞台底色 `#35244f` + 顶部径向高光，深紫暗调不变；`filter: drop-shadow(0 0 1px …)` 勾一圈极淡的轮廓线（`clip-path` 不吃 `border`）。

### 19.4 服务端 `BOARD_SPEC` 重排（60 → 40）

- 24 块普通住宅（Album × Fearless / Red / 1989 / reputation / Lover / Midnights），售价 100 → 330；
- 6 类功能地块：`station`(3) 房产交易站、`portal`(11) 随机传送站、`rest`(15) 休息驿站、`shield`(22) 保护结界、`shop`(31) 周边商店、`carddraw`(36) 灵感抽取点；
- 6 张抽卡格：`luck` 好运卡 3 张（索引 5 / 14 / 34）、`unluck` 厄运卡 3 张（索引 9 / 18 / 25），与好运/厄运各 6 张的牌堆规则配合；
- 4 个角：`go` / `gotojail` / `parking` / `jail`；
- 全部走原有 `buildBoard()` 派生 `fill / color / ink`，两色规则不变：功能 / 卡格 / 角 = 浅奶黄 `#f6e8c3`，房产 = 柔炭灰 `#4a4a50`。

> 说明：60 → 40 是几何变化的直接结果（外圈 32 格 + 上下内缩各 7 格 − 相减后为 40），所有旧机制（租金、通胀、抽卡、监狱、道具、交易站、播报、请回台）都按索引工作，无需改逻辑。

### 19.5 已购地块排版重做（不许压住歌名）

原先把归属徽章放在格子正中央（`.46 cell`），在 84px 的格子里会把 3 行歌名挡掉一半。v13 改为三层分区：

- 歌名：`top:.02 cell`，`height:62%`，最多 5 行，字号 `.135 cell`；
- 徽章：左下角 `left:.04 cell; bottom:.03 cell`，尺寸缩到 `.32 cell`（右上角小圆点仍是玩家编号）；
- 价格：右下角 `right:.05 cell; bottom:.045 cell`，字号 `.1 cell`。

`fitTileText()` 末尾补了一段兜底：`while (name.scrollHeight > name.clientHeight + 1) fs -= 0.2`，保证「We Are Never Ever Getting Back Together」「Look What You Made Me Do」这类长歌名在 34px 的小格子里也不会压到价格。

### 19.6 涂鸦层重定位（8 条笔迹仍保留）

棋盘结构变了，涂鸦不能还留在原位（原来圈的地方现在可能是空格）。按新格子重排：

| 笔迹 | 现在压在 |
|---|---|
| 顶部椭圆圈选 | row 3 内缩段的 `Blank Space / 休息站 / 好运卡` |
| 顶部两条短竖 | `(1,2) Shake It Off` / `(2,2) 厄运卡` |
| 右上小竖 + 长竖 | `(1,8)`、`(2,8)`、`(3,8) 传送站` |
| 左中下竖笔 | `(7,3) Cruel Summer` 左侧 |
| 底部小竖 + 大圈 | `(7,4) Lover`、`(7,5) 好运卡` |

同时把马克笔调细、调透：粗笔 `stroke-width:11 / opacity:.5`，细笔 `stroke-width:5 / opacity:.28`，笔迹压在文字上但仍能读清歌名。

### 19.7 自测结果（`node` + socket.io-client + puppeteer）

```
✅ 棋盘 40 格
✅ 功能地块 6 类  [station, portal, rest, shield, shop, carddraw]
✅ 住宅 24 / 抽卡 6 / 角 4
✅ 仅两种纯色  [#f6e8c3, #4a4a50]
✅ 掷骰推进 / 购买生效 / 踩自有地产弹升级 / 租金结算 / 功能地块触发 / 抽卡触发
✅ 棋子坐标始终 0..39，归属数组 40 项
✅ 事件播报有内容，资金数值正常显示
✅ 320px 无横向滚动（scrollWidth = 320），pageerror 为空
```

- 弹窗时序实测：掷骰 → 骰子翻滚 → 中央涂鸦数字（`#roll-num`）→ 棋子走格 → `_animCount` 归零 + `_modalReadyAt` 缓冲 → 才弹购买/升级窗（`fxGateOpen()` 门控），约 2.5s 后出现；
- 空房间点「开始」无效（需 ≥2 人），单人无法开局是既有规则，不是回归。

### 19.8 已知取舍

- 40 格比 60 格少了 20 块地，单局节奏更快；如想更长对局，可把内缩段从 7 格加长到 9 格（需要同时改 `POS`、`BOARD_SPEC`、`BOARD_MAX`）；
- 顶部 / 底部中央的凹陷区域现在是「舞台」的一部分（紫色），不是地块；红色涂鸦会在这一带留白处出现，属预期；
- 棋盘仍是正方形 `aspect-ratio:1/1`，凹陷只改变地块分布，不改变外框尺寸。

## 20. v13.1：清除红色涂鸦 + 棋盘结构校正

### 20.1 需求拆解

| # | 要求 | 处理 |
|---|---|---|
| 1 | 删除地图方块上所有红色标记 / 圈画 / 手写线条 / 遮挡痕迹 | 整层删除：`#board-doodle` 的 DOM 注入、`DOODLE_SVG` 常量、`.dk / .dk2` 描边样式全部移除（`grep doodle` 为 0 命中） |
| 2 | 只清理红色标记，不动地块的位置 / 大小 / 顺序 / 类型 / 文字 / 价格 / 标识 | 未改 `BOARD_SPEC`、`POS`、价格、文案；40 格坐标与歌名逐条比对无变化 |
| 3 | 中心保留大矩形对局区 | `#board-center` 回到矩形：`grid-column:2/9; grid-row:4/7`（7 格宽 × 3 格高的大矩形），不再用十字 `clip-path` |
| 4 | 左右两条竖列笔直 | col 1 = 索引 20–28、col 9 = 索引 8–0，各 9 格同一列，逐格贴合 |
| 5 | 顶/底横排完全对称，第 1、2 格外线，第 3 格起内缩两格，倒数第 2、1 格回外线 | row1 / row9 = `{1,2,8,9}`，row2 / row8 = `{2,8}`（台阶侧边），row3 / row7 = `{1..9}`（内缩段 7 格） |
| 6 | 内凹段是有效地块；台阶边缘用地块补齐；无间隙、无重叠、无悬浮 | 40 格全部唯一占用，逐格相邻（相邻索引坐标差恒为 1），统一 84×84，`gap:0` |
| 7 | 功能地块浅奶黄纯色、房产柔炭灰纯色、无渐变 | `.tfill{background:var(--tc)}`，实测 `background-image` 全为 `none`，颜色仅 `rgb(246,232,195)` / `rgb(74,74,80)` |
| 8 | 顺时针连续排布 | 0 号在右下「开场」，沿右列上行 → 顶部内缩段左行 → 左列下行 → 底部内缩段右行回起点 |

### 20.2 台阶结构（自动核验输出）

```
行占用：row1 {1,2,8,9}   row2 {1,2,8,9}   row3 {1..9}
        row4 {1,9}       row5 {1,9}       row6 {1,9}
        row7 {1..9}      row8 {1,2,8,9}   row9 {1,2,8,9}
唯一占用 40/40 · 相邻校验 0 处断裂 · 尺寸集合 {84x84} · 渐变 0 处
```

- **外线 2 格**：`(1,9) 下台`、`(1,8) 厄运卡`（左侧镜像 `(1,2) Shake It Off`、`(1,1) 休息室`）；
- **台阶侧边**：`(2,8) I Knew You Were Trouble` / `(2,2) 厄运卡`，把外线 1 层与内缩段 3 层上下接起来，形成 45° 台阶，不留空隙；
- **内缩段**：`(3,8)→(3,2)` 共 7 格（传送站 / All Too Well / We Are Never… / 好运卡 / 休息站 / Blank Space / Style），全部是可买可触发的有效格；
- 下半部分为镜像：`(7,2)→(7,8)` 7 格内缩段 + `(8,2)/(8,8)` 台阶 + `(9,2)/(9,1)`、`(9,8)/(9,9)` 外线。

### 20.3 凹槽的处理

台阶缩进后，`rows 1-2 × cols 3-7` 与 `rows 8-9 × cols 3-7` 两块区域必然空出来（这是「凹」本身，不是插空）。v13.1 用 `#notch-top` / `#notch-bot` 给它们铺一层**深紫凹面**（`linear-gradient(#1b1030 → #33224e)` + 内阴影 + 1px 内描边），读作「下沉的阶梯台面」，而不是黑色空洞；它们不参与游戏、不接点击。

### 20.4 自测

```
✅ 红色像素检查：#board 内 stroke / background / color 命中 #e01d2a 的元素 = 0
✅ 40 格唯一占用，索引 0→39 顺时针相邻无断裂
✅ 所有地块 84×84，gap 0，无重叠无悬浮
✅ 两色纯色，background-image 全 none（无渐变）
✅ 320px：棋盘 308px、scrollWidth = 320、无横向滚动
```

---

## 21. v13.2：棋盘结构校正版（台阶踏面 + 格位对照表）

### 21.1 本轮结论（几何未变，外观定稿）

v13 定下的 40 格坐标表已满足「顶/底横排第 1、2 格在外侧基准线，第 3 列起向内缩进，接近右侧竖列前用地块台阶接回」的要求，**本轮没有再动坐标**，只做两件事：

1. 把上下凹槽从「圆角卡片」改成**直角踏面**（`border-radius:0` + 四周内阴影 + 与内缩段相接处一条 1px 踏面棱线），避免被误读成浮起的卡片；
2. 凹槽改深紫实心（`#0f0819 → #170e26 → #211536`），与页面底图同族，读作「棋盘边缘下沉、露出桌面」，不再有留白感。

### 21.2 格位对照表（顺时针，顶部起点）

| 行 | 占用列 | 格数 | 说明 |
|---|---|---|---|
| 第 1 行（最外线） | 1、2、8、9 | 4 | 左端 2 格 = 第 1、2 格，**必须在外线，禁止提前凹陷** |
| 第 2 行 | 1、2、8、9 | 4 | 左右各 2 格，即「用地块台阶接回」的立面砖 |
| 第 3 行（内缩两格） | 1–9 | 9 | 内凹段的平段，两侧列 1/9 仍属左右竖列 |
| 第 4–6 行 | 1、9 | 6 | 左右竖列笔直贯穿，中间全部留给中央对局区 |
| 第 7 行（内缩两格） | 1–9 | 9 | 底横排平段，与第 3 行严格镜像 |
| 第 8 行 | 1、2、8、9 | 4 | 底横排立面砖，与第 2 行镜像 |
| 第 9 行（最外线） | 1、2、8、9 | 4 | 与第 1 行镜像 |

合计 **4+4+9+6+9+4+4 = 40 格**，`scrollWidth` 无溢出。

### 21.3 为什么第 3 格只能下沉一格（必须说清的一处）

方形网格上，从第 1 行走到第 3 行必须跨过第 2 行。所以「第 3 列即整体下沉两格」在单层网格里会产生断格（第 2 行悬空），这与「所有地块紧贴、顺时针连续」直接冲突。

本版的取舍是：**轮廓层面**第 3–7 列为下沉两格的凹槽（视觉上就是两格深）；**足迹层面**由第 2 行、第 2 列 / 第 8 列的 4 块「台阶砖」把两个高度接起来，它们同时是有效地块（厄运卡、I Knew You Were Trouble、Bad Blood 等），所以既满足「第 3 列起内凹两格」的轮廓要求，又不出现任何断格或空白。

### 21.4 自动核验输出（本轮实跑）

```
n=40  uniq=40  adjBad=[]
填充色 = rgb(246,232,195) 浅奶黄 / rgb(74,74,80) 柔炭灰（仅 2 种）
gradient 命中 = 0
cell = 84px（9×9，gap 0，全部 84x84）
行占用 = 1:{1,2,8,9} 2:{1,2,8,9} 3:{1..9} 4:{1,9} 5:{1,9} 6:{1,9}
         7:{1..9} 8:{1,2,8,9} 9:{1,2,8,9}   ← 1↔9、2↔8、3↔7 完全镜像
doodle 命中 = false ，红色像素命中 = 0
320px：棋盘 308px，cell=34px，scrollWidth=320（无横向滚动）
```

---

## 22. v13.3：凹位铺满踏面砖（消灭黑洞）+ 8 条验收逐条对照

### 22.1 本轮改了什么

只改「凹槽里的观感」，不动任何一块可走地块的坐标：

1. 上下凹槽里各铺 **10 块踏面砖**（5 列 × 2 行，`.stepcell`），紧贴无缝，柔炭灰加深一档（`#494950` 叠 `rgba(10,6,20,.18)`），接缝 1px 亮线；
2. 凹槽外框保留一圈亮边 + 朝内 16px 暗影，让「缩进去」这件事仍然看得见；
3. 可走地块仍是原来 40 块，名字、价格、图标、地块类型一个没动，没增没删。

### 22.2 八条要求逐条对照

| # | 要求 | 实现 | 证据 |
|---|---|---|---|
| 1 | 左右竖排笔直不凹 | 第 1 列、第 9 列各 9 块直线到底 | 占用表 `4:{1,9} 5:{1,9} 6:{1,9}` |
| 2 | 上排第 1、2 格在外线，不提前凹 | `(1,1)` 休息室、`(2,1)` Shake It Off 顶边都在第 1 行 | 行 1 占用 `{1,2,8,9}` |
| 2 | 第 3 格起向内缩进 2 格，到倒数第 3 格 | 内凹带在第 3 行（cols 3–7），比外线低 2 行 | 行 3 占用 `{1..9}` |
| 2 | 倒数第 2、1 格回外线 | `(8,1)` 厄运卡、`(9,1)` 下台 在第 1 行 | 同上 |
| 3 | 下排与上排完全对称 | 行 7 ↔ 行 3、行 8 ↔ 行 2、行 9 ↔ 行 1 | `adjBad=[]`，镜像行占用完全一致 |
| 4 | 凹位不能空黑、要铺满格子、路线连续 | 20 块踏面砖铺满凹槽；40 块可走地块顺时针零断裂 | `uniq=40`、`adjBad=[]`、截图无黑洞 |
| 5 | 功能=浅奶黄、房产=柔炭灰、纯色无渐变 | 只有两种填充色 | `rgb(246,232,195)` / `rgb(74,74,80)`，gradient 命中 0 |
| 6 | 歌名、价钱、图标保留 | 未触碰 `BOARD_SPEC` 与 `.tname/.tprice/.fntag` | 40 格文字齐全 |
| 7 | 不增不删地块 | 全盘 40 块，与 v13 完全一致 | `n=40 uniq=40` |
| 8 | 第 2 格不能凹、不能出现连续两竖列 | 第 2 格顶边 = 外线；左上角只有「第 2 格 + 一块转角砖」把高度接起来，不是两列并列的对称双列 | 见 22.3 |

### 22.3 唯一一处必须说清的几何事实（第 3 格 = 转角砖）

方形网格里，从第 1 行下到第 3 行必须经过第 2 行。所以「第 3 格就整整低两格」和「地块紧贴、路线不断」不能同时成立。本版的做法：

- 第 1 格 `(1,1)`、第 2 格 `(2,1)` —— 都在最外线，**没有提前凹**；
- 第 3 格 `(2,2)` 厄运卡 —— **转角砖**，它只低 1 格，负责把上排和外线接起来；
- 第 4 格 `(2,3)` Style 起，真正的两格深内凹带开始，一直排到 `(7,3)` All Too Well；
- 右侧对称：`(8,3)` 传送站 → `(8,2)` 转角砖 I Knew You Were Trouble → `(8,1)` 厄运卡、`(9,1)` 下台 回到外线。

如果一定要「第 3 格就低两格」，只有两种代价，可任选其一（说一声就改）：
- **A. 加 10 块踏面变成真地块**：凹位 10 格全部变成可走地块，总格数 40 → 50；
- **B. 接受断格**：第 2 格与第 3 格只对角相接，中间留 1 格空档（视觉上会有小缺口）。

### 22.4 本轮核验

```
n=40  uniq=40  adjBad=[]            相邻零断裂
colors = rgb(246,232,195) / rgb(74,74,80)   仅两色
gradient = 0                         无渐变
cell = 84px  sizes = 84x84  gap = 0  全部紧贴
occ = 1:{1,2,8,9} 2:{1,2,8,9} 3:{1..9} 4:{1,9} 5:{1,9} 6:{1,9}
      7:{1..9} 8:{1,2,8,9} 9:{1,2,8,9}
doodle = false   red = 0              红色涂鸦仍为 0
320px: 棋盘 308 / scrollWidth 320     无横向滚动
```

---

## 23. v14：台阶右移到第 3 列（按指定地块逐个搬位）

### 23.1 这次的 5 个动作

| 地块 | 原位置 | 新位置 |
|---|---|---|
| Blank Space | (3,3) | **(1,3) 第一行第三格** |
| 厄运卡（Shake It Off 下方那块） | (2,2) | **(2,3)** 右移一格 |
| Style | (3,2) | **(3,3)** 右移一格 |
| All Too Well | (3,7) | **(1,7) 第一行倒数第三格** |
| I Knew You Were Trouble | (2,8) | **(2,7)** 左移一格 |
| 传送站 | (3,8) | **(3,7)** 左移一格 |

下排按水平轴镜像（行 1↔9、行 2↔8、行 3↔7，列不变）：
`(2,8)→(2,2)` 原理对称，实际落点：I Did Something Bad `(8,2)→(9,3)`、商店 `(7,2)→(8,3)`、You Need to Calm Down `(7,8)→(8,7)`、Karma `(8,8)→(9,7)`。

### 23.2 为什么动了 BOARD_SPEC 的顺序

地块位置一变，顺时针行走的先后顺序也跟着变（例如走到 Blank Space 之后下一格应该是 Style 而不是原来的顺序）。所以把 `BOARD_SPEC` 的 10/11/12 与 16/17/18 两段按新环形顺序重排：

```
10 All Too Well     11 I Knew You Were Trouble   12 随机传送站
16 Style            17 厄运卡                     18 Blank Space
```

名字、价格、分组、类型全部没动，只是数组顺序跟着棋盘顺序走，保证「走一格就是相邻一格」。

### 23.3 新的 9×9 占用图

```
行1  [休息室][Shake It Off][Blank Space] · · · [All Too Well][厄运卡][下台]
行2  [Bad Blood]   ·        [厄运卡]      · · ·   [I Knew]     ·    [22]
行3  [结界]        ·        [Style][休息站][好运卡][We Are Never][传送站] · [White Horse]
行4  [Wildest Dreams]                                    [好运卡]
行5  [Delicate]                                          [Fifteen]
行6  [厄运卡]                                            [交易站]
行7  [Look What]  ·  [商店][Cruel Summer][Lover][好运卡][The Archer][抽卡点] · [You Belong]
行8  [Getaway Car] · [I Did Something Bad] · · ·  [You Need] · [Love Story]
行9  [后台][End Game][Karma] · · · [Anti-Hero][开场]
```

（`·` = 自动铺的踏面砖。上排 3 格在外线 → 第 4、5 格逐级下沉两层 → 内缩带 → 右侧对称台阶回外线；下排严格镜像。）

### 23.4 踏面砖改成「按空位自动铺」

v13.3 是两个固定矩形；这版凹位是不规则形状（3×2 中央凹槽 + 第 2 列 / 第 8 列各一条 2 格竖槽），所以改成渲染时自动遍历 9×9：**既不是地块、又不属于中央舞台（4~6 行 × 2~8 列）的空位，全部铺一块 `.stepcell`**。以后任何搬位都不需要再改凹槽，凹到哪填到哪。

### 23.5 核验

```
n=40  uniq=40  adjBad=[]          顺时针零断裂
行占用 1:{1,2,3,7,8,9} 2:{1,3,7,9} 3:{1,3,4,5,6,7,9}
       7:{1,3,4,5,6,7,9} 8:{1,3,7,9} 9:{1,2,3,7,8,9}   上下严格镜像
踏面砖 20 块：1,4 1,5 1,6 2,2 2,4 2,5 2,6 2,8 3,2 3,8
                7,2 7,8 8,2 8,4 8,5 8,6 8,8 9,4 9,5 9,6
colors = rgb(246,232,195) / rgb(74,74,80)   gradient = 0
cell = 84px  sizes = 84x84  gap = 0
320px: 棋盘 308 / scrollWidth 320  无横向滚动
```

---

## 24. v14.1：删掉空的灰色踏面块

§23.4 那套「凹位自动铺踏面砖」已经废弃：那些只有颜色、没有歌名 / 价格 / 标识的灰块被视为无用装饰，本轮全部删除。

- 删掉 `.stepcell` 的 DOM 注入逻辑与全部样式（`grep stepcell` = 0）
- 凹位现在直接留空，透出棋盘底色 `rgba(12,8,22,.72)`（半透明暗罩，不是压死的纯黑），因此空位会随背景图微微透色，不会变成死黑块
- 40 块地块、位置、歌名、价格、颜色、行走顺序一律未动

核验：

```
steps = []               踏面砖已清空
n = 40 uniq = 40 adjBad = []        顺时针零断裂
occ 1:{1,2,3,7,8,9} 2:{1,3,7,9} 3:{1,3,4,5,6,7,9}
    7:{1,3,4,5,6,7,9} 8:{1,3,7,9} 9:{1,2,3,7,8,9}    上下镜像
colors 仍只有 rgb(246,232,195) / rgb(74,74,80)   gradient = 0
320px: 棋盘 308 / scrollWidth 320  无横向滚动
```

---

## 25. v15（2.5.0）：首次定向 / 透明画面 / 中央等级图标 / 入狱改造 / 私有卡面

### 25.1 首次掷骰决定方向，之后固定
- 每位玩家第一次掷骰后，按**两骰点数之和的奇偶**定方向：奇数 = **逆时针**（棋盘索引 +1：开场 → 右列向上 → 顶排向左 → 左列向下 → 底排向右）；偶数 = **顺时针**（索引 −1，全程镜像）。
- 方向写进玩家状态 `dir`（`+1` / `-1` / `0` 未定），随 `state` 广播，所有人看到同一方向；`walk()` 统一按 `dir` 换算步数，卡牌「后退 3 格」也跟随本局方向。
- 棋子右下角加**小箭头**：`↺` 逆时针、`↻` 顺时针；首次掷骰前不显示。
- 行走动画同样按方向推进：逆时针索引 +1、顺时针索引 −1，**一格一格走**，内凹段的每一格都会经过（不跳格、不瞬移）；顺时针经过开场同样**不再**发 $250 过路费（v18 起）。

### 25.2 画面透明 + 面板纯黑
- `#board` 底板、`#board-center` 中央舞台全部 `background: transparent`（删掉原来那层紫色 `radial-gradient + #35244f`），骰子周围不再有紫色底；不属于地块的空白区域现在直接透出页面背景图。
- 玩家卡（资产面板）、地产条目、道具 chip、弹窗、按钮统一改成**不透明纯黑 `#000`**，按钮去掉渐变（主行动按钮保留纯色粉 / 金 / 红区分语义）。

### 25.3 等级图标居中放大
- 归属徽章从「左下角缩小」改成**正中央、0.4 倍格宽**（原来约 0.198 倍），`translate(-50%,-50%)` 居中，图标 SVG 放大到 80%。
- 已购地块的排版随之调整：歌名压到顶部 34%（最多 3 行）、徽章占中心、租金落在底部居中，三层不重叠。
- 买下地块后，整块地皮底色 = **该玩家专属纯色**（`--tc` 直接换成玩家色，纯色无渐变），文字自动转深色 `#171022` 保证对比。

### 25.4 后台（监狱）触发条件收窄
- 只有两种进后台：①**连续三次对子**（第三次判定完直接传送，棋子不再移动）；②**抽到指定卡牌**（厄运卡「Security Escort」）。
- 进后台统一：**罚款 $200** + **暂停一回合**（`skipTurns=1`，下一回合自动跳过并在后台待完一回合后放出）。
- 普通停在「下台」格 **不再入狱**，只播一条提示；「后台」格路过也只是探班。

### 25.5 抽卡动画只给本人看
- 服务端不再广播 `room.lastCard`，改为向抽卡者的 socket **单独 emit `card:mine`**（含卡面、金额、效果）；其他人永远拿不到卡面数据。
- 其他人只收到一条全局事件横幅：`🎴 XX 抽到好运卡「卡名」：获得 $240`，金额按通胀实时缩放，卡面正文也带同样金额（如「（扣除 $320）」）。
- 顺手修掉两个吞事件的旧 bug：开局「对齐基线」会把第一张卡吞掉；`scheduleFxRetry` 只重试一次，闸门没开就永久丢失。现在改为**事件入队（按 `at` 去重）+ 闸门轮询重试**，任何事件都不会丢。

### 25.6 自测结论
```
奇偶定向   3+1=4 → dir=-1（顺时针），0 → 36 逐格后退 ✓
           1+4=5 → dir=+1（逆时针），0 → 5 ✓
三连对子   连续 3 次对子 → 不移动直接进后台，钱 2370 → 2170（-200），skipTurns=1 ✓
下台格     停在 index 8「下台」→ 不入狱、不扣钱 ✓
卡面私密   Alice 抽卡时只有 Alice 的 socket 收到 card:mine；另一端 card-stage 无动画，
           只出横幅「🎴 Alice 抽到好运卡「Fan Project」：每位对手各付你 $90」 ✓
已购地块   --tc = 玩家色（rgb(76,201,240)），徽章 0.40 格宽、水平居中 ✓
透明       #board / #board-center 计算样式 rgba(0,0,0,0) ✓
320px      scrollWidth 320 = 视口，按钮 44px ✓
```

---

## 26. v16（2.6.0）：事件等落地 / 单箭头朝向 / 播报补全 / 下台回监狱 / 两处商店

### 26.1 所有事件必须等棋子停稳
- 新增 `tokensSettled()`：检查每个棋子的 `_pos` 是否等于服务端 `pos`、且不在逐格动画中。
- 它是**唯一的展示闸门**：`fxGateOpen()` 里第一句就判断它，横幅（`pushFx`）和抽卡翻牌（`maybePlayCard`）都排在它后面。
- 事件不再"及时播"而是"落地播"：踩到好运卡 → 棋子一格一格走完 → 停在卡格 → 才播翻牌动画；租金、买地、功能地块全部同一规则。
- 附带看门狗：棋子动画超过 9 秒（后台标签页定时器被节流）就强制归位，避免闸门永久卡住。
- 事件本身在 `state` 到达时就按 `at` 入队（`App._fxQ`），所以"晚播"不会丢事件，也不会播两次。

### 26.2 一个箭头表示朝向
- 去掉 `↺ / ↻` 两个符号，改成**单个三角箭头 `▲`**，靠旋转表示前进方向。
- 角度算法：取「当前格 → 下一格」的网格位移 `(dr, dc)`，`angle = atan2(dc, -dr)`；箭头默认朝上，顺时针 90° 对应向右、180° 对应向下、−90° 对应向左。
- 走上排向左时箭头朝左、走右列向上时箭头朝上、走底排向右时箭头朝右——玩家看箭头就知道下一步往哪走，不需要理解"顺/逆时针"。
- 首次掷骰前不显示箭头。

### 26.3 播报写全「谁 + 结果」
统一格式：**主体（玩家名）+ 动作 + 数值/结果**。举例：
```
Alice 停在《Blank Space》（$180 待售），可以买下它
Alice 停在《Style》，向 Bob 支付租金 $150
Alice 在周边商店免费获得「拆迁道具」，现有 2 个
Alice 踩到保护结界：获得 1 次免单护盾（现有 1 次）
Bob 踩到随机传送站，被传送到《Karma》并结算该格
Alice 走进下台格，被送进后台：罚款 $200，暂停一回合
```
前端还加了兜底分支：任何带 `text` 的事件都必须出横幅，不允许静默。

### 26.4 下台格恢复「正常入狱」
- 走到「下台」（index 8）→ 直接送进后台：**罚款 $200 + 暂停一回合**，和「三连对子 / 指定卡牌」同一套逻辑。
- 后台格（index 28）仍然只是路过探班，不入狱。

### 26.5 两处道具商店
- 底排左右各一处：index 31 `(8,3)` 与 index 37 `(8,7)`，都是「周边商店」，踩到随机免费拿 1 件道具（控步 / 拆迁 / 掠夺）。
- 代价说明：index 37 原本是房产《You Need to Calm Down》($310)，为了让商店凑成对称两处，这块地改成了商店，全盘房产从 24 块变为 23 块，其余地块位置、名称、价格、颜色全部未动。

### 26.6 自测结论
```
地块总数      40（23 房产 + 2 商店 + 15 功能/角）
两处商店      (8,3) 与 (8,7)，对称于底排中线
下台入狱      Alice 5 → 8 落格：pos=28、money 1920→1720（-200）、skipTurns=1 ✓
箭头角度      右列上行 0°（朝上）、上排左行 -90°（朝左）、底排右行 90°（朝右）✓
事件闸门      棋子在走时 fxGateOpen()=false，落地后横幅才出 ✓
播报文案      每条都含玩家名 + 具体金额/结果 ✓
透明          #board / #board-center 均为 rgba(0,0,0,0) ✓
320px         scrollWidth = 320，无横向滚动 ✓
```

---

## 26A. v17（v2.7.0）本轮改造：抽卡时序 / 入狱原因 / 控步修复 / 棋盘随人数自适应

### 26A.1 抽卡播报必须等「落定 + 翻牌结束」
- 服务端：`room.lastEvent`（kind=card）新增 `holdMs = RULES.cardPublicDelayMs（2600ms）` 与 `fromId`；由卡牌造成的入狱事件同样带 `holdMs`。
- 前端 `showFx()`：
  - **抽卡者本人**：卡面动画已经单独播过（`card:mine` 私有事件），不再重复弹全局横幅；
  - **其他玩家**：先等这枚棋子走完落定（`tokensSettled()`），再等 `holdMs + 250ms`，才弹「XX 抽到好运卡／厄运卡，发生了 XX」。
- 顺手修掉一个真 bug：`card:mine` 私有事件比 `state` 先到，旧代码会在棋子还没起步时就翻牌。现在 `maybePlayCard()` 会先确认「本次抽卡对应的棋局状态已到本地」（`room.lastEvent.at >= card.at - 30`）才播动画。
- 实测（两个独立浏览器上下文，同一房间两位真人）：
  ```
  抽卡者卡面动画出现  掷骰后 +3.06s（骰子动画 + 走格 7 格全部结束之后）
  其他玩家收到播报    掷骰后 +5.59s（比卡面晚 2.54s ≈ 翻牌动画时长）
  抽卡者自己的横幅    空（不重复播报）
  ```

### 26A.2 入狱播报写明原因
`sendToJail(room, player, { reason })` 统一出文案，三种原因分别对应：

| reason | 触发点 | 播报示例 |
| --- | --- | --- |
| `triple` | 连续三次对子（判定完直接进后台，棋子不再移动） | 👮 P1 连续三次掷出对子，进入后台：罚款 $200，暂停一回合 |
| `card` | 厄运卡「Security Escort」等强制入狱 | 👮 P1 抽到厄运卡「Security Escort」，进入后台：罚款 $200，暂停一回合 |
| `tile` | 走到「下台」地块 | 👮 P1 踩到下台地块，进入后台：罚款 $200，暂停一回合 |

实测三条都由服务端事件流验证通过（`pos` 变成后台格、`inJail=true`、`skipTurns=1`）。

### 26A.3 控步道具「选择角色」点了没反应 —— 已修
- 根因：选中态用的类名是 `.hl`，但 CSS 里只写了 `.pick.hl`，`.shop-row.hl` 根本没有样式 → 点上去毫无反馈，看起来像按钮坏了。
- 修法：补 `.shop-row{cursor:pointer}` + `.shop-row.hl{粉色描边 + 高亮底}`；选项从 `<label>` 改成 `<button type="button">`，点击后右侧标签在「选择 / 已选择」之间切换，并 toast 提示「已选择目标：XXX」；没有道具或不是自己回合时给出明确提示，而不是静默 return。
- 实测：点第 2 行 → 高亮切到 BBB、标签变「已选择」；点「使用控步」后服务端播出「🎯 AAA 使用控步道具：BBB 下一步固定 5 格」，B 的玩家卡片显示「被控步 5」。

### 26A.4 棋盘随本局人数自适应
- 规则：网格边长 `G = 人数 + 5`（4 人 9×9、3 人 8×8、2 人 7×7），总格数 `4G + 4`：

| 人数 | 网格 | 总格数 | 房产 | 功能/角/卡牌 |
| --- | --- | --- | --- | --- |
| 4 | 9×9 | 40 | 23 | 17 |
| 3 | 8×8 | 36 | 19 | 17 |
| 2 | 7×7 | 32 | 15 | 17 |

- 服务端：开局时 `boardForPlayers(n)` 生成本局棋盘 —— 17 个功能格（开场 / 下台 / 后台 / 休息室 / 2 商店 / 3 好运 / 3 厄运 / 传送站 / 休息站 / 结界 / 抽卡点 / 交易站）全部保留，房产从 23 首里**均匀抽稀**，保持原有先后顺序。所有取格子的地方改为走 `T(room, id)` / `boardLen(room)` / `jailIdOf(room)`，`state` 里直接下发 `board` 与 `size`。
- 前端：`buildPositions(G)` 按网格边长生成台阶环坐标（右列笔直上行 → 上排外基准 2 格 → 下沉两级 → 内缩带 → 对称上行 → 左列 → 下排镜像），`buildBoard()` 发现棋盘内容变了就整块重建，网格列数、`--cell`、中央舞台区域（`grid-column/grid-row`）同步跟着 G 变。
- 台阶结构完全保留：第 1、2 格在外基准线，第 3 格起向内缩进两格，倒数第 2、1 格回到外侧基准；内凹段全部是有效地块、首尾相接无跳格。
- 小网格适配：`G < 9` 时中央舞台变矮，自动隐藏 `NOW PLAYING / 等待 Px` 之类次要文字、骰子按 `--cell` 略缩，避免被裁切。

### 26A.5 自测结论（v17）
```
2 人局   board=32 格、G=7、DOM 地块 32、无 JS 报错
3 人局   board=36 格、G=8、DOM 地块 36
4 人局   board=40 格、G=9、DOM 地块 40（与 v16 完全一致）
买地     P1 买下《Lover》-$290，归属色生效，P2 踩到付租金 $145 ✓
入狱文案 三连对子 / 厄运卡 / 下台格 三条均已实测 ✓
抽卡时序 本人 +3.06s 见卡面，他人 +5.59s 见播报 ✓
320px    board 308×308、scrollWidth=320，无横向滚动，文字无溢出 ✓
```

---

## 26B. v18（v2.8.0）：禁用「无理由自动加资金」+ 通胀只作用于支出侧

### 26B.1 走路不再发钱
之前「经过 / 停留开场」会自动发 `RULES.passGoBonus`（$250），这是玩家看到资金凭空上涨的主因。现在全部取消：

| 位置 | 旧行为 | 新行为 |
| --- | --- | --- |
| `moveBy()` 越过起点（顺/逆时针都算） | +$250 | 不加钱、不写日志 |
| `moveTo()` 卡牌/传送导致的跨起点 | +$250 | 不加钱 |
| 停在地块 `go`（Eras Tour 开场） | +$250 | 只播报，不加钱 |
| `RULES.passGoBonus` | 250 | **0**（保留字段仅为兼容，代码里已无任何加钱调用） |

现在资金只会因这些**真实事件**变化：收租 / 付租、卡牌效果、罚款、买地、升级、抵押与赎回、交易、掠夺。单纯掷骰子、走格子、经过或停留在开场都不会加钱。

### 26B.2 通胀只作用于支出侧
`scaled()`（= 基准值 × 通胀系数）现在只作用于「买地价、升级费、租金、罚款、交易站抢地价、掠夺金额」；玩家**拿到手的现金**是固定面额，不随通胀上涨：

| 项目 | 是否随通胀 | 实测（通胀 ×1.20 ~ 1.25） |
| --- | --- | --- |
| 房产标价 / 升级费 | 是 | Love Story $100 → $120 |
| 租金 | 是 | — |
| 卡牌扣款（`payAll` / 负 `money`） | 是（罚款力度） | Vocal Rest −$280 → −$340；Fake Tickets −$200 → −$250 |
| 卡牌收入（正 `money` / `collectAll`） | **否** | Sold Out +$240 仍为 $240；Fan Project 每位对手 $90 仍为 $90 |
| 入狱罚款（`jailFine`） | 是（罚款力度） | 基准 $200，随通胀上调 |
| 玩家已有现金 | **否**，任何情况下都不会自动变多 | — |

### 26B.3 自测结论（v18）
```
22 次掷骰 + 绕圈：出现 +$250 的次数 = 0
「每步 8 格」定向测试：P1 依次 8 → 16 → 24 → 0（开场），全程资金恒定 $1,800 ✓
停在开场：事件文案为「P1 停在开场（Eras Tour 开场不发资金）」，无金额变化 ✓
通胀 ×1.2：地价 100 → 120（涨）、卡牌收入 240 → 240（不变）、卡牌罚款 280 → 340（涨）✓
浏览器实跑 4 回合：双方资金始终 $1,800，无 JS 报错 ✓
```

---

## 26C. v19（v2.9.0）：按钮全部恢复 / 箭头直指下一步 / 下台播报写明原因

### 26C.1 本轮三条需求与改法

| # | 需求 | 改法（`public/index.html` / `server.js`） |
| --- | --- | --- |
| 1 | 所有被隐藏的按钮全部恢复显示，实色、完全不透明的黑色按键 | 删掉 `.vanish{opacity:0}` 隐身规则；`applyGhostUI()` 由「加 `.vanish`」改成「移除 `.vanish` + 清 `opacity`」的空操作；`#btn-roll / #btn-assets / #btn-trade / #btn-log` 统一 `background:#000;color:#fff;opacity:1;border:1px solid rgba(255,255,255,.32)`，掷骰按钮不再用粉色 `.primary` 底；`#logline` 也恢复常显 |
| 2 | 棋子旁箭头直接指明下一步方向（上/下/左/右） | 新增 `tokenArrow(p)`：把 `tokenHeading(p)` 的方位角映射成字形 `↑ → ↓ ←`（不再旋转 ▲）；箭头改成黑底白箭头小圆标（`.token .dir` 1.5em 圆、1.5px 白描边），首掷前 `dir=0` 时不显示 |
| 3 | 踩到下台地块入狱，播报写明「踩到下台地块，进入后台」 | `sendToJail` 文案改为 `👮 {玩家} {原因}，进入后台（罚款 $N，暂停一回合）`，`reason='tile'` 时原因为「踩到下台地块」；前端 `showFx` 的 `gotojail` 分支直接用 `e.text`，不再自己再拼一个 👮（旧版会变成「👮 👮 …」） |

### 26C.2 实测数据（Chromium 1280×960 / 390px / 320px，两/三人局）

```
按钮：btn-roll / btn-assets / btn-trade / btn-log → opacity:1  background:rgb(0,0,0)  高 44px
      390px 宽：378/122/122/122 px；320px 宽：308/99/99/99 px；scrollWidth = clientWidth（无横向滚动）
箭头：A dir=-1 走到第 2 格 → 显示「←」；B dir=+1 走到第 30 格 → 显示「↓」；未掷骰的玩家无箭头
下台：A 踩到「被请下台」→ lastEvent.kind=gotojail，reason=tile
      播报「👮 A 踩到下台地块，进入后台（罚款 $200，暂停一回合）」
      A: money 1800 → 1600，inJail=true，pos=22（后台格）
JS 报错：0
```

---

## 26D. v20（v2.10.0）：经过开场发 $500 + 抽卡界面「停稳即弹」时序修复

### 26D.1 需求与改法

| # | 需求 | 改法 |
| --- | --- | --- |
| 1 | 每经过一次开场，立刻发放 500 元 | `RULES.passGoBonus = 500`；`moveBy()` 改为**逐格推进**，每步都判断是否踏入 0 号开场格，踏入即 `grantPassGo()` 立刻加钱（写日志 + 公屏事件）；正好停在开场也只发一次；卡牌「直接前进到某格」且声明 `collectGo` 时同样算一次经过。播报写明金额：`💰 A 经过开场，获得 $500`，落格横幅追加「（本步经过开场，+$500）」，停在开场则是「A 停在开场，获得 $500（经过开场奖励）」。金额固定 500，不随通胀浮动 |
| 2 | 抽卡界面在棋子停稳后**立刻**弹出，不等别人掷骰 / 操作结束 | 两个根因：①`maybePlayCard()` 用 `room.lastEvent.at >= c.at - 30` 判断「这次抽卡的状态包已到本地」，但服务端在下一回合开始时会清空 `lastEvent`，条件永不成立 → 翻牌只能等别的玩家产生新事件才被误触发；②它复用了公屏播报的 `scheduleFxRetry`，只要队首还有一条带 `notBefore` 的播报在排队，重试就被一起推迟 1~3 秒。改法：记录 `App._maxEventAt`（每个 state 到达时取最大值，清空也不丢）；抽卡改用独立的 `scheduleCardRetry()`（110ms 轮询，不受播报队列影响）；`fxGateOpen(true)` 跳过停稳后 320ms 的弹窗缓冲；另加 12s 过期丢弃，避免陈旧卡面事后乱弹 |

### 26D.2 自测结论（v20）

```
经过开场：A 置于 2 号格，掷 2+4 → 2→1→0（经过）→31→30→29→28
  资金 1800 → 2300（+500，立刻到账）
  日志「💰 A 经过开场，获得 $500」，公屏事件 kind=go 同文案
  落格横幅「A 停在《The Archer》（$300 待售），可以买下它（本步经过开场，+$500）」
正好停在开场：A 置于 6 号格，掷 2+4 → 落到 0
  资金 1800 → 2300（只发一次）
  lastEvent「A 停在开场，获得 $500（经过开场奖励）」kind=go amount=500
抽卡时序（正式包随机实跑，AUTO_ADVANCE_MS=1500）：
  棋子步进结束 → 卡面出现 = 0ms（25ms 采样窗口内）；修前实测为 1144ms
  卡面「🎴 BAD LUCK · 厄运卡 Fake Tickets 黄牛票风波…（扣除 $210）」
  卡面弹出时仍是该玩家自己的回合，没有等对手掷骰 / 操作
  观察者只看得到公屏播报「🎴 A 抽到好运卡「Album of the Year」：获得 $320」，看不到卡面
顺路验证：A 正好停在开场 → 资金 1600 → 2100（+500），横幅「A 停在开场，获得 $500（经过开场奖励）」
浏览器 JS 报错 0
```

---

## 26E. v21（v2.11.0）：下台两段式 + 骰子点数与走格数严格对齐 + 中央「到你了」

### 26E.1 需求与改法

| # | 需求 | 改法（`server.js` / `public/index.html`） |
| --- | --- | --- |
| 1 | 踩到下台地块：棋子先走到并停稳 → 先弹【走到下台】提示 → 之后才进后台（扣钱、暂停一回合、移到后台格） | 服务端 `resolveTile()` 的 `gotojail` 分支不再直接 `sendToJail()`，改为挂 `room.pendingJail`、`room.phase='awaitJail'`，只发一条 `kind='tileJail'` 的「走到下台」事件；`finishMove()` 见到 `pendingJail` 立刻 `return`（不再 `endTurnAuto`，回合不会提前交出去）。棋子停稳后前端调 `game:jailEnter`，服务端 `executeJailEnter()` 才真正 `sendToJail({reason:'tile'})`（扣罚款 → `skipTurns=1` → 移到后台格 → 交下一位）。掉线 / 关页面没人确认时由 `scheduleJailEnter()` 看门狗兜底，`RULES.jailEnterDelayMs=6500` 后自动执行。前线提示文案：`🚧 A 走到下台地块（被请下台），停在这里，随后进入后台`；随后 `👮 A 踩到下台地块，进入后台（罚款 $200，暂停一回合）`；中央状态文字同步显示「A 走到下台地块，停稳后进入后台…」 |
| 2 | 骰子点数必须等于棋子实际经过的格子数，不能多走少走 | 根因在**前端动画**：旧逻辑只按「起点→终点」用方向公式反推步数（`((to-from)*dir) mod len`），一旦同一回合有两段位移（例如掷 6 格后踩传送站、或抽到「Rain Delay 后退 3 格」）就会被算成一段，甚至净位移为 0 时**整段动画消失**；算出的步数 >12 还会直接瞬移。改法：服务端新增 `recordMove()`，每次真实位移（`walk` / `jump`）都写入 `room.moves` 并随 `state` 下发（`from / to / sign / steps`）；前端新增 `planPath()` 把这些轨迹串成「先走 N 格 → 再后退 M 格 → 传送」的多段计划，再用 `runSegs()` 逐段逐格播放，播完记 `_playedSig` 防止重播。骰子段因此严格 1:1，卡牌/传送单独成段，净位移为 0 也会完整播完去与回 |
| 3 | 轮到本人掷骰时在页面正中央弹「到你了」 | 新增 `#turn-toast`（黑白涂鸦大字 + 「点骰子开始」胶囊，`position:fixed; inset:0` 居中，`pointer-events:none`），`maybeTurnToast()` 在 `phase==='awaitRoll' && 当前玩家是自己` 时触发，`key = turn + rollSeq + rounds` 保证每次轮到自己只弹一次，1.5s 后自动收起；弹出期间给 `#board-center` 加 `.tt-on` 把常驻的中央名字淡出（避免两层文字压在一起）。常驻文字从「轮到你」改成「A（你）」，不再和提示重复 |

### 26E.2 实测数据（Chromium 1440×900 / 390px / 320px，两人局，固定骰子脚本 + 正式包随机实跑）

```
① 下台两段式（A 从 3 号格掷 1+2=3 → 落在 6 号「被请下台」）
  落格瞬间：phase=awaitJail  A.pos=6  money=1800（未扣钱）  pendingJail=A
            lastEvent=tileJail「A 走到下台地块（被请下台），停在这里，随后进入后台」
  等 1s  ：phase=awaitJail  pos=6  money=1800  turn=0（没有提前交回合）
  时间线（毫秒，页面内采样）：棋子走完 2579ms → 「走到下台」横幅 2961ms
            → 棋子跳到后台格 4203ms → 「进入后台」横幅 4669ms
  确认后  ：A.pos=22（后台）  money=1600  skipTurns=1  inJail=true
            播报「👮 A 踩到下台地块，进入后台（罚款 $200，暂停一回合）」→ turn=1
  看门狗  ：客户端不确认时，+6.5s 自动进后台（pos=22, money=1600, skip=1），不会卡局
② 骰子点数 ↔ 走动格数（前端实测离散帧数，每帧 = 一格）
  定点：3 点 → 3 格；7 点 → 7 格；抽「Rain Delay 后退 3 格」→ 先走 3 格再退回 3 格（6 帧，落点回到起点，修前这一整段不播）
  正式包随机 5 局：8→8 / 9→9 / 11→11 / 8→8 / 8→8，5/5 完全一致
  混合局 8 局服务端轨迹核对：骰子段 8/8 与点数和一致；
    出现 +1 帧的是「掷 6 格 + 传送站瞬移」，出现 +3 帧的是「掷 7 格 + 厄运卡后退 3 格」，均为独立第二段位移
③ 「到你了」提示
  第 1 手：A 页 show=true（文字「到你了 点骰子开始」，卡片中心 (720,450) = 1440×900 视口正中）｜ B 页 show=false
  第 2 手（B）：B 页弹 1 次｜第 3 手（A）：A 页再弹 1 次（两轮统计 A=2、B=1）
  提示期间中央名字 opacity 0 → 1.5s 后恢复 1
移动端：390px / 320px 均 scrollWidth = viewWidth（无横向滚动），按钮高 44px
浏览器 JS 报错：0（仅 background.jpg / opalite.mp3 的 404，为用户自备素材）
```

---

## 9. 技术要点速览

- **服务端权威**：所有金钱、位置、房产、抵押、交易状态都只在服务端内存里，每次变更广播完整 `state`，前端零状态、纯渲染。
- **网络层（v6）**：`clientId` 持久标识 + `bindSeat` 座位接管 + `room:resume` / `room:sync` 两步重连 + `rev` 版本号 + `serverTime` 时钟校准 + `act()` 动作去重。
- **回合状态机**：`awaitRoll → (移动/结算) → awaitEnd → 下一位`，买地时进入 `awaitBuy`，落到自己地产时进入 `awaitUpgrade`（等升级决定），欠钱时进入债务锁定（只能抵押或宣告破产）。
- **移动端适配**：棋盘用 `grid-template-columns: repeat(9, 1fr)` + `aspect-ratio: 1/1`（v13：9×9 装 40 格台阶布局），格子字号跟随 `--cell`（JS 在 resize 时写入），320px 下无横向滚动；弹窗（v5 起）统一在屏幕正中弹出，点击遮罩关闭。
- **背景（v7 修正）**：底图挂在 `html` 上（`background-size: cover; background-attachment: fixed`），`body` 透明，`body::before` 只做半透明渐变遮罩。之前挂在 `body::before` 且 `z-index:-2`，会被 body 不透明底色盖住 —— 这就是「图明明放好了却看不到」的真凶。
- **响应式布局**：桌面双栏（棋盘 | 操作侧栏），手机单列；桌面棋盘宽度取 `min(100%, 760px, 100dvh - 92px)`，手机取 `min(100%, max(276px, 100dvh - 262px))`，两端都不会出现横向滚动。

祝玩得开心 —— *It's me, hi, I'm the problem, it's me.* 🎸
