# 🎤 ERAS MONOPOLY · Taylor Swift 主题联机大富翁

一个 Taylor Swift "Eras" 主题的**联机大富翁**网页游戏。Node.js + Express + Socket.IO，房间数据全部放内存，前端单页、移动端优先，可直接一键部署到 Railway。

- 2–4 人同房间联机对战
- 32 格棋盘，11 张专辑 = 11 套地产，集齐同专辑才能盖房，满房升级为 **Encore 场馆**
- 完整规则：买地 / 盖房 / 收租 / Era 事件卡 / 后台等候（监狱）/ 抵押赎回 / 玩家交易 / 破产出局 / 房主重置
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
3. **断线重连**：掉线后玩家会被标记「掉线」，房主身份会自动转移给其他在线玩家；重新打开页面用**相同昵称 + 相同房间号**加入可以回到原座位（游戏进行中也可以），但如果房间已被清理就回不去了。
4. **不支持观战/回放**：房间满 4 人后不能再进（除非有人掉线且同名重连）。
5. **规则简化**（不影响可玩性，但和"正统大富翁"有差别）：
   - 盖房不强制"均衡建造"，可以先把一栋升到 Encore；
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
| 专辑名称与配色（同一套地产同色） | `GROUPS` |
| 棋盘 32 格：格子类型、歌曲名、地价 | `BOARD_SPEC`（租金/升级费/抵押额会按 `RULES` 系数自动算） |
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

## 8. 技术要点速览

- **服务端权威**：所有金钱、位置、房产、抵押、交易状态都只在服务端内存里，每次变更广播完整 `state`，前端零状态、纯渲染。
- **回合状态机**：`awaitRoll → (移动/结算) → awaitEnd → 下一位`，买地时进入 `awaitBuy`，欠钱时进入债务锁定（只能抵押或宣告破产）。
- **移动端适配**：棋盘用 `grid-template-columns: repeat(9, 1fr)` + `aspect-ratio: 1/1`，格子字号跟随 `--cell`（JS 在 resize 时写入），320px 下无横向滚动；弹窗为底部抽屉式，点击遮罩关闭。
- **背景**：`body::before` 用 `background-size: cover` 铺图，`body::after` 叠一层半透明渐变遮罩保证可读性。
- **响应式布局**：桌面双栏（棋盘 | 操作侧栏），手机单列；桌面棋盘宽度取 `min(100%, 760px, 100dvh - 92px)`，手机取 `min(100%, max(276px, 100dvh - 262px))`，两端都不会出现横向滚动。

祝玩得开心 —— *It's me, hi, I'm the problem, it's me.* 🎸
