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

> `public/opalite.mp3` 和 `public/background.jpg` 需要你手动放进 `public/` 目录。代码里已直接引用这两个路径，文件名必须一致（区分大小写）。
> 图片缺失时页面会退化为深紫渐变底色，音频缺失时点音乐按钮不会有声音，但游戏本身照常可玩。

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

## 7. 技术要点速览

- **服务端权威**：所有金钱、位置、房产、抵押、交易状态都只在服务端内存里，每次变更广播完整 `state`，前端零状态、纯渲染。
- **回合状态机**：`awaitRoll → (移动/结算) → awaitEnd → 下一位`，买地时进入 `awaitBuy`，欠钱时进入债务锁定（只能抵押或宣告破产）。
- **移动端适配**：棋盘用 `grid-template-columns: repeat(9, 1fr)` + `aspect-ratio: 1/1`，格子字号跟随 `--cell`（JS 在 resize 时写入），320px 下无横向滚动；弹窗为底部抽屉式，点击遮罩关闭。
- **背景**：`body::before` 用 `background-size: cover` 铺图，`body::after` 叠一层半透明渐变遮罩保证可读性。

祝玩得开心 —— *It's me, hi, I'm the problem, it's me.* 🎸
