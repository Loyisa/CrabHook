# CrabHook - 钓蟹达人 ImGui 修改器

适用于单机网页小游戏 [钓蟹达人](https://cubk.cn/rust/) 的 Dear ImGui Default Dark 风格修改器，支持桌面端与手机横屏自适应，提供 **F12 压缩版**、**油猴脚本版**、**浏览器书签版** 三种使用方式。

![CrabHook Preview](./assets/preview.jpg)

## 目录结构

```
src/
  main.js       # 入口、热替换补丁、配置持久化、ImGui UI
  bridge.js     # 注入游戏模块内部的瞄准/ESP/刷怪桥接逻辑
  style.css     # Dear ImGui 样式与移动端紧凑变量
build.mjs       # 单源构建脚本（基于 esbuild）
test-trainer.mjs# 针对全部 4 份产物的端到端自动化测试
dist/
  CrabHook.js              # 可读单文件版
  CrabHook.min.js          # 压缩单行版（F12 极速粘贴）
  CrabHook.user.js         # 油猴脚本版（Tampermonkey / Violentmonkey / Via 等）
  CrabHook.bookmarklet.txt # 浏览器书签版（gzip+Base64 自解压，约 13 KB，手机/桌面免插件一键注入）
```

## 使用方式

最新构建产物可在 [Releases](https://github.com/Loyisa/CrabHook/releases/latest) 直接获取：

### 方式一：油猴脚本（推荐，自动加载与更新）
1. 安装 Tampermonkey / Violentmonkey / ScriptCat（手机端支持 Via / Safari Userscripts / Kiwi）。
2. 直接点击安装直链：[CrabHook.user.js](https://github.com/Loyisa/CrabHook/releases/latest/download/CrabHook.user.js)（或本地运行 `npm run build` 后粘贴 `dist/CrabHook.user.js`）。
3. 打开 `https://cubk.cn/rust/` 自动生效（所有开关及菜单展开/隐藏状态会自动记忆）。

### 方式二：浏览器书签（免插件，适合手机）
1. 下载或打开 [CrabHook.bookmarklet.txt](https://github.com/Loyisa/CrabHook/releases/latest/download/CrabHook.bookmarklet.txt) 复制全部内容（以 `javascript:` 开头）。
2. 在浏览器新建任意书签，名称填 `CrabHook`，网址栏粘贴上述内容并保存。
3. 打开 `https://cubk.cn/rust/`，从收藏夹点击 `CrabHook` 书签即可注入。

### 方式三：F12 控制台粘贴
1. 打开 `https://cubk.cn/rust/`，按 `F12` 切到 **Console**（首次粘贴按提示输入 `allow pasting` 回车）。
2. 复制 [CrabHook.min.js](https://github.com/Loyisa/CrabHook/releases/latest/download/CrabHook.min.js)（或可读版 [CrabHook.js](https://github.com/Loyisa/CrabHook/releases/latest/download/CrabHook.js)）全部内容粘贴回车。

## 显隐与配置持久化

- **桌面端**：Windows / Linux 按 `Insert`（`INS`）键显隐菜单；**macOS** 按 **`Right Shift`** 显隐菜单（外接键盘的 `Insert` / `Help` 键也同样兼容）。点击标题栏左上角三角可折叠，标题栏可拖拽。
- **手机端**：自动检测横屏触屏环境，隐藏标题 `[INS]`，采用紧凑尺寸布局，并在游戏右上角原生 `图鉴` 左侧增加同风格 `Menu` 按钮用于随时切换菜单显隐。
- **配置持久化**：所有功能开关、滑块数值、当前标签页、菜单展开/隐藏与折叠状态均自动保存至本地 `localStorage`（`crabhook-cfg-v1`），刷新页面自动恢复，与游戏存档（`fishing-crab-master-v1`）互不干扰。

## 功能分类

### Aimbot
- **Aim**
  - **Ragebot**：自动锁定全屏优先级最高的目标（Boss > 高倍稀有蟹，支持边缘蟹秒锁与 3 步提前量预判），开启后展开子项：
    - **Auto Fire**：全自动挂机开火（关闭时只锁目标，手动点击或按住左键精准打向锁定目标且不空枪）
    - **Silent Aim**：鱼竿保持指向鼠标不甩动，钩子从竿尖暗中拐弯直飞锁定目标
  - **Ignore Corro**（默认开启）：钩子与自瞄自动忽略海胆（`corro`），不触发扎手扣钱
- **Weapon**
  - **OneShot**（默认开启）：跳过捕获概率判定，命中即 100% 捕获
  - **Rapid Fire**：解除 4 钩并发上限与 0.2s 冷却
  - **Infinite Ammo**：免费出钩不扣金币
  - **Hitbox Scale**：`1.0x ~ 5.0x` 吸附碰撞倍率
  - **Hook Speed**：`1.0x ~ 5.0x` 出钩/收钩速度（带 28px 子步防高速穿透）

### Visuals
- **ESP**：`Box ESP`（按稀有度着色方框）、`Name ESP`（英文 ID 与倍率）、`Snaplines`（Boss 与稀有蟹追踪射线）
- **Removals & HUD**：`No Visual FX`（零延迟彻底屏蔽黑屏闪光、色相闪烁滤镜、震屏、白屏翻页转场、Boss 红黑频闪横幅、GPU 红条与满屏红字报错）、`Clean HUD`（一键隐藏抠图大师水印、Rewrite it in Rust!! 广告、在线客服猫与点击遮挡、Default Text、unused variable 警告、顶部假公告、杂散白块、已钓 `of 0` 及假鼠标指针）、`Watermark`（右上角常驻状态条）
- **World**：`Change Skybox`（切换内置场景背景）

### Exploits
- **Spawner**：`Spawn Rate`（`0x` 暂停 ~ `10x` 极速刷怪并同步放宽同屏上限至 80）、`Force Boss`、`Boss Wave x5`、`Spawn Tier3 Pack`、52 种指定蟹 `x1` / `x5`
- **Entities**：`Freeze Entities`（全场定身）、`Kill All`（一键全屏清场）

### Misc
- **Economy**：自定义设定金币、`+10K` / `+1M` / `99.9M` / `Welfare`、`High Stakes (50K)`、`Multiplier`（`1x` / `5x` / `10x` / `100x`）
- **Profile**：`VIP Spoofer`（自定义替换左上角写死的 `VIP0` 徽章，支持一键 `VIP999` 或输入任意文案）、`Unlock All`（解锁全图鉴）、`Reset Profile`（二次点击重置游戏存档）

## 本地构建与测试

```bash
npm install
npm run build   # 从 src/ 构建 dist/ 下全部 4 个产物
npm test        # 对 4 份产物执行真实游戏脚本端到端测试
```
