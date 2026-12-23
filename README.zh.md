<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/media/hero-parade-dark.webp" />
  <source media="(prefers-color-scheme: light)" srcset="./docs/media/hero-parade-light.webp" />
  <img src="./docs/media/hero-parade-light.webp" alt="硅基搭子 SBTI 人格贴纸全家福" width="840" />
</picture>

<br />

<img src="./assets/logo.png" alt="Silicon Buddy Wrapped Logo" width="76" />

# Silicon Buddy Wrapped · 硅基搭子总结

<p>
  <a href="./README.md">🇺🇸 English</a> &nbsp;|&nbsp;
  <strong>🇨🇳 简体中文</strong>
</p>

<p>
  <img src="https://img.shields.io/badge/%E6%94%AF%E6%8C%81%E5%AE%A2%E6%88%B7%E7%AB%AF-29_%E6%AC%BE%E6%9C%AC%E6%9C%BA_Agent-C23B22?style=for-the-badge" alt="29 款本机 Agent" />
  <img src="https://img.shields.io/badge/%E9%9A%90%E7%A7%81%E4%BF%9D%E6%8A%A4-%E5%85%A8%E6%9C%AC%E5%9C%B0%E7%94%9F%E6%88%90%E5%A4%84%E7%90%86-2D6A4F?style=for-the-badge" alt="全本地生成处理" />
  <img src="https://img.shields.io/badge/Node.js-%3E%3D18.18-18181B?style=for-the-badge&logo=node.js&logoColor=white" alt="Node.js >= 18.18" />
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue?style=for-the-badge" alt="MIT License" /></a>
</p>

<p>
  <a href="https://skills.sh/lonelymoon87/silicon-buddy-wrapped"><img src="https://skills.sh/b/lonelymoon87/silicon-buddy-wrapped" alt="skills.sh" /></a>
  <a href="https://github.com/lonelymoon87/silicon-buddy-wrapped/stargazers"><img src="https://img.shields.io/github/stars/lonelymoon87/silicon-buddy-wrapped?style=flat-square&logo=github" alt="GitHub Stars" /></a>
  <img src="https://img.shields.io/badge/%E9%9B%B6%E5%A4%96%E9%83%A8%E4%BE%9D%E8%B5%96-Pure_Node_ESM-flat?style=flat-square" alt="零外部依赖" />
</p>

**让你的 AI Agent 们给你写一份总结汇报。**

**[✨ 点此体验在线交互 Demo（免安装 · 合成演示数据）→](https://lonelymoon87.github.io/silicon-buddy-wrapped/)**

这是一个面向本机 Agent 以及 Agent Harness 的跨平台 **Agent-Native Skill**：纯本地只读扫描历史轨迹，**只把脱敏数字摘要交给你正在聊的 Agent 执笔**，产出你本地运行的 Agents 们的全面总结——**包含 9 类不同维度的统计图表**、**5 套异构美术皮肤**、**16+4 完整 SBTI 人格**，提供各类图文及视频格式方便分享，并内置本地 **Agent 体检（Beta）** 功能。

<br />

<img src="./docs/media/hero-showcase-zh.gif" alt="硅基搭子总结动态效果预览" width="840" />

</div>

---

## <img src="./docs/media/m-qfda.png" width="34" align="absmiddle" /> 30 秒开始生成：直接对你的 Agent 说一句话

如何开始：直接把下面这句话发给你正在用的 Agent（Claude Code、Codex、Antigravity、Cursor、WorkBuddy、DSH 等）：

> 把这个项目 `https://github.com/lonelymoon87/silicon-buddy-wrapped` ，安装成我的本地 Skill，然后帮我生成今年的硅基搭子总结。

<p align="center">
  <img src="./docs/media/chat-demo-zh.webp" alt="一句话让 Agent 自动安装并生成报告" width="820" />
</p>

更多功能，后续用大白话吩咐就行：

| 你想做什么 | 直接对 Agent 说 |
| :--- | :--- |
| **生成年度 / 阶段总结** | 「帮我生成今年的硅基搭子总结」 / 「做最近 30 天的总结」 / 「统计 6 月到 11 月」 |
| **10 秒换文风重写** | 「文案再犀利搞笑一点，跳过扫描直接重写」 |
| **多终端合并年报** | 在各个终端说：「用硅基搭子总结只导出脱敏包，标签叫 xxx」；拷回主力终端说：「帮我生成总结，把这个 `.sbw.json` 合并进来」 |
| **给搭子做个体检** | 「帮我看看最近 Agent 的返工率、死循环和闲置 Skill」 |

### 还可通过插件市场 / CLI 安装

```bash
# 跨端通用 Skill（适配 Claude Code / Codex / Cursor / Antigravity 等）
npx skills add lonelymoon87/silicon-buddy-wrapped
```

<details>
<summary><b>📦 其他安装方式（Claude Code 插件 · Codex 插件 · DSH · 本地源码直跑）</b></summary>

- **Claude Code（CLI / IDE）**：
  ```text
  /plugin marketplace add lonelymoon87/silicon-buddy-wrapped
  /plugin install silicon-buddy-wrapped@silicon-buddy-wrapped
  ```
- **OpenAI Codex（CLI / Desktop App）**：
  ```bash
  codex plugin marketplace add lonelymoon87/silicon-buddy-wrapped
  codex plugin add silicon-buddy-wrapped@silicon-buddy-wrapped
  ```
- **DeepSeek Harness（DSH Web / Desktop）**（本地源码离线加载；待独立 npm 包发布后可直接 `dsh plugin --profile web add dsh-plugin-silicon-buddy-wrapped`）：
  ```bash
  git clone https://github.com/lonelymoon87/silicon-buddy-wrapped.git
  dsh plugin --profile web add ./silicon-buddy-wrapped/packages/dsh
  ```
- **本地源码直跑（Node.js ≥ 18.18，无需 `npm install`）**：
  ```bash
  git clone https://github.com/lonelymoon87/silicon-buddy-wrapped.git
  cd silicon-buddy-wrapped
  node bin/cli.mjs --demo      # 用合成数据打开本地预览页（不读本机真实日志）
  node bin/cli.mjs --dry-run   # 探测本机已安装工具与体量（不读内容）
  ```
  <sub>说明：纯 ESM 零 npm 依赖；SQLite 类客户端（OpenCode / WorkBuddy / Cursor / Hermes 等）优先使用 Node ≥ 22.13 内置 <code>node:sqlite</code>，Node 18–20 环境自动回退调用系统自带的 <code>python3</code> 或 <code>sqlite3</code>。</sub>

</details>

---

## <img src="./docs/media/m-lwda.png" width="34" align="absmiddle" /> 总结卡和回信

总结报告包含 8 张统计卡和可以隐藏的回信。

| 序号 | 卡片 | 看什么内容 | 数据与口径 |
| :---: | :--- | :--- | :--- |
| **01** | **年度人格** (`cover`) | 封面称号、年度关键词印章、SBTI 快捷票带、3 项总览指标与 Agent 观察评语 | 汇总活跃天数、在岗 Agent 数量与估算协作时长；文案由你的 Agent 基于脱敏摘要生成。 |
| **02** | **搭子眼里的你** (`sbti`) | 4 字母 SBTI 人格鉴定书、手绘小终端贴纸、4 条行为滑尺与隐藏盲盒槽位 | 从对话深浅、项目专注、作息节律、放手程度四维本地算出，特定组合可解锁隐藏盲盒。 |
| **03** | **算力小票** (`receipt`) | 便利店小票账单、新增消耗 Token、《三体》阅读量换算、核心明细与等价金额 | 统计新增消耗 Token（`input + cacheWrite + output`，不含缓存读），按公开 API 标价估算等价金额，可切为 S+/S/A/B 等级。 |
| **04** | **主力搭子榜** (`arena`) | 跨 29 款本机 Agent Harness 的彩色份额条与 Top 7 排位表 | 按对话轮次与会话数综合排序，展示各款 Agent 的活跃天数、轮次和占比。 |
| **05** | **模型封神榜** (`models`) | NO.1 本命模型聚焦卡、前 5 模型 + 其他榜单与同色月度堆叠柱状图 | 跨端汇总各模型消耗份额，榜单与底部月度/周度堆叠柱 1:1 同色联动，并展示每月与总计 Token。 |
| **06** | **核心项目榜** (`projects`) | 触及项目总数、头号项目深度、单轮会话数与 Top 10 投入项目榜 | 按工作区聚类并按对话轮次排序，标注活跃天数与主力搭子，支持一键切换原名 / 代号 / 马赛克。 |
| **07** | **工具技能榜** (`toolkit`) | MCP 服务与显式技能调用 | 只统计来源可确认的服务和有证据的调用。阅读说明、安装或管理技能不会计入。 |
| **08** | **特殊的日子** (`milestones`) | 「最晚一战」时刻、24 小时活跃天际线（双峰标注）与 2×2 纪念日卡片 | 按本地时区提取 24 小时活跃曲线、深夜最晚记录，以及火力最猛日、最长连续天数、算力巅峰和周末出勤。 |
| **09+** | **岁末回信** (`letter`) | 统计结语或经你确认的独立回信 | 自动分页，定稿保留原文和署名。可在隐私设置隐藏。 |

---

## <img src="./docs/media/m-qwdc.png" width="34" align="absmiddle" /> SBTI：四维行为轴与 16+4 人格图鉴

**SBTI** 是 **Silicon Buddy Type Indicator** 的缩写。它虽然带点娱乐成分，但不是单纯的赛博算命——而是本地从真实轨迹算出的 **4 条独立正交轴**，组合出 **16 款常规人格**，能在一定程度上反映你使用 Agent 的协作习惯；满足特定条件时，还会触发 **4 款隐藏人格盲盒**。

| 行为轴 | 左极 | 右极 | 计算口径与分界 |
| :--- | :--- | :--- | :--- |
| **对话深浅 (Depth)** | `Q` 惜字如金 | `L` 深度长聊 | 单轮对话占比，分界 **42%**（高于 42% 偏 `Q`） |
| **项目专注 (Focus)** | `F` 死磕到底 | `W` 到处撒网 | 有效项目数 `N_eff = 1 / Σ s_i²`，分界 **2.6**（高于 2.6 偏 `W`） |
| **作息节律 (Rhythm)** | `D` 白天办公 | `N` 深夜修仙 | 晚间与深夜（20:00–04:59）交互占比，分界 **30%**（达到 30% 偏 `N`） |
| **放手程度 (Autonomy)** | `C` 步步微操 | `A` 甩手掌柜 | 每轮平均工具调用数，分界 **3.5 步/轮**（达到 3.5 偏 `A`） |

> 至于 **4 款隐藏人格盲盒** 和 **样本不足彩蛋** 怎么触发，这里先留个悬念，等你跑完自己的记录再来揭晓。

<p align="center">
  <img src="./docs/media/sbti-family-zh.webp" alt="SBTI 16+4 硅基搭子贴纸图鉴" width="880" />
</p>

---

## <img src="./docs/media/m-lfnc.png" width="34" align="absmiddle" /> Agent 体检（Beta）

<p align="center">
  <img src="./docs/media/checkup-zh.webp" alt="Agent 体检（轻量版）面板示意图" width="840" />
</p>

「Agent 体检」功能会根据本地统计数据，在 4 个核心维度对你的 Agent 使用情况做一次完整梳理：

- **执行与交付可靠度**：纠偏词命中率、P90 连续工具步数、早停催促率；
- **上下文与运行效率**：缓存读占比、单轮短会话占比与每轮工具调用步数；
- **配置与工具资产**：本机全局规则文件合规性，以及 Skill、MCP 等工具的使用情况；
- **本人协作节律**：深夜纠偏漂移、深夜活跃天数与主力搭子分布。

---

## 回信与统计范围

在「隐私设置」打开「隐藏年度回信」，预览、全部图片和横竖屏视频都会跳过整封信。关闭即可恢复。原始 HTML 仍含正文，分享前请检查导出的图片或视频。

想收年终回信，可以讲一两件你在意的事。搭子会把你选定的经历和各工具的会话数、输入次数、活跃天数一起列给你核对。你同意后，执笔者在关闭自动记忆的独立会话里读这些材料，回答开放式年终提问。写什么、怎么写、写多长，都由它决定。你也可以只提供经历。如果缺少具体经历或无法确认隔离，搭子会提示补充、带稿或跳过回信。

首稿一次写完，在本地脱敏后交你核对事实。带稿和修订都只改你指定的地方。你确认正文、署名和可选日期后才锁稿排版。未写日期就留空。只看统计时，结尾显示本地统计小结。详见 [写信流程](./SKILL.md#step-3b--independent-letter-and-user-approval)。

工具榜按有来源的 MCP 服务统计，技能榜只计显式调用。调用记录无法证明执行成功，旧混合榜无法还原。支持 Gemini CLI JSONL、OpenCode 新会话表及兼容的 DSH JSONL 代际。多机合并遇到无法拆分的重叠计数时，会排除不可靠的合计并提示统计不完整。长信按内容分页，视频按字数估算阅读时间。

## 隐私边界：架构级隐私保护

<p align="center">
  <img src="./docs/media/privacy-flow-zh.webp" alt="三步纯本地隐私架构" width="860" />
</p>

- **纯本地只读 + 零出网**：扫描、计算、校验与离线 HTML 渲染 100% 本地零出网；内置凭据黑名单，绝不读取 `.env`、SSH 私钥、`auth.json` 等文件。联网 Agent 可收到脱敏数字摘要和用户为本次回信明确选定的事例。
- **晒单前一键打码**：侧栏随时切换项目名显示为**真实短名** / **匿名代号（`Project #A`）** / **马赛克**，顺手可隐藏金额等敏感信息。
- **多台电脑 `.sbw.json` 合并**：工作机、个人机或云端 VM 各自导出脱敏 `.sbw.json`，拷回主力机一条指令拼成完整报告。

---

## 更多参考

<details>
<summary><b>🧩 支持的 29 款本地 Agent Harness 全清单（恕没法一一人工验证）</b></summary>

<br />

| 解析家族 / 类型 | 支持的客户端 |
| :--- | :--- |
| **Claude JSONL 家族（4 款）** | **Claude Code** · **Qoder** · **Qoder CN** · **千问办公** |
| **OpenCode SQLite 家族（4 款）** | **OpenCode** · **ZCode** · **MiMo Code** · **Kilo Code** |
| **Tencent Buddy 家族（2 款）** | **WorkBuddy** · **CodeBuddy** |
| **Pi 运行时家族（2 款）** | **Pi** · **MiniMax Code** |
| **核心独立适配器（8 款）** | **Codex** · **Orca** · **DSH** · **Hermes Agent** · **Gemini CLI** · **OpenClaw** · **Cursor** · **Antigravity** |
| **扩展本地 CLI / IDE（9 款）** | **Factory Droid** · **Kimi Code** · **Qwen Code** · **Grok Build** · **Goose** · **Amp** · **Kiro** · **Copilot CLI** · **Zed** |

**Orca（macOS）** 按本机会话来源识别。标记为 Orca 的 Codex、Claude 记录和 Orca 独立的 Antigravity 记录归入 Orca。共享目录只计一次，预检不读取会话内容，实际归属以扫描为准。未标记的记录仍归原工具，Token 仅统计日志中可用的部分。

> 运行环境说明：本项目无需 `npm install`（Node.js ≥ 18.18 即可运行）；其中 SQLite 类客户端（OpenCode / WorkBuddy / Cursor / Hermes 等）优先使用 Node ≥ 22.13 内置 `node:sqlite`，Node 18–20 环境自动回退调用系统自带的 `python3` 或 `sqlite3`。

</details>

<details>
<summary><b>🤖 For AI Agents（给来访 Agent 的安装与执行协议）</b></summary>

<br />

> 以下英文指令供来访 AI Agent 直接读取执行，人类读者无需手动操作。

If your user shared this repository URL and asked you to install or run **Silicon Buddy Wrapped**, follow these steps (zero `npm install` required; runs directly on **Node.js ≥ 18.18**):

1. **Preflight check — Node.js ≥ 18.18**:
   - Run `node -v`. If Node.js is missing or `< 18.18`, politely inform the user that **Node.js ≥ 18.18** is required (recommend **Node 22 LTS** for native SQLite reading), share the matching install option (macOS: `brew install node`; Windows: `winget install OpenJS.NodeJS.LTS`; or official installer at `https://nodejs.org`), and **wait for the user's explicit confirmation before installing or continuing** (never install silently).

2. **Install into your Harness's Skill folder**:
   - Claude Code: `~/.claude/skills/silicon-buddy-wrapped`
   - Codex: `~/.codex/skills/silicon-buddy-wrapped`
   - Antigravity: `~/.gemini/antigravity/skills/silicon-buddy-wrapped`
   - WorkBuddy: `~/.workbuddy/skills/silicon-buddy-wrapped`
   - DSH: `~/.dsh/skills/silicon-buddy-wrapped`
   - Cursor / CodeArts / Other: `~/.cursor/skills/silicon-buddy-wrapped` (or workspace skill dir)

   ```bash
   git clone https://github.com/lonelymoon87/silicon-buddy-wrapped.git "<SKILL_DIR>"
   ```

3. **Read [`SKILL.md`](./SKILL.md) immediately and follow its 4-step workflow**:
   - **Step 1 (`--dry-run`)**: Run `node "<SKILL_DIR>/bin/cli.mjs" --dry-run` first and wait for confirmation unless the user asked to run immediately.
   - **Step 2 (`--scan-only`)**: Run `node "<SKILL_DIR>/bin/cli.mjs" --scan-only --out "$HOME/.silicon-buddy-wrapped/summary.json"`. Never read raw logs, credentials, `.sbw.json`, or `local-labels.json` directly.
   - **Step 3** 报告文案仅使用 `narrative-input.json`，原样保留 `runId`。个人回信使用 `SKILL.md` 第 3b 步的独立执笔与锁稿流程。
   - **Step 4 (`--html`)**: Build & auto-open `$HOME/.silicon-buddy-wrapped/agent-wrapped.html` via `node "<SKILL_DIR>/bin/cli.mjs" --html --summary "$HOME/.silicon-buddy-wrapped/summary.json" --narrative "$HOME/.silicon-buddy-wrapped/narrative.json" --out "$HOME/.silicon-buddy-wrapped/agent-wrapped.html"` (do NOT pass `--no-open`; in IDE chats, do not tell the user to click `.html` links directly—let the CLI open the real browser or offer Finder/Explorer / `--serve` fallback if blocked).

</details>

<details>
<summary><b>🛠️ 本地开发与自测命令</b></summary>

```bash
npm test                  # 运行完整单元测试与零出网静态审计
npm run demo              # 使用合成数据启动本地预览页（不读本机真实日志）
npm run dry-run           # 探测本机已安装工具与日志体量（不读内容）
```

</details>

---

## 数字怎么算

- 只统计本机还保留且能解析的记录。搭子榜按会话数加用户轮次计算占比，模型榜按新增 Token 计算，完全没有 Token 时才按回复次数计算。占比取整。多机合并时，同名项目目录可能归到一起。
- 新增 Token 包括未缓存输入、缓存写入与输出。金额另计缓存读取，按离线标准短上下文文本价、最短缓存写入档、DeepSeek 峰时价和每美元 7.25 元人民币估算。系列参考价会注明，缺价模型只计用量。订阅、折扣、工具和长上下文等可能使实际账单不同。2026 年 12 月 24 日核对的参考来源包括 [OpenAI](https://developers.openai.com/api/docs/pricing/)、[GPT-5.4 mini](https://developers.openai.com/api/docs/models/gpt-5.4-mini)、[Anthropic](https://platform.claude.com/docs/en/about-claude/pricing)、[Google](https://ai.google.dev/gemini-api/docs/pricing)、[DeepSeek](https://api-docs.deepseek.com/quick_start/pricing)。
- 跨端合并时间线，每段先计 2 分钟，再累加不超过 15 分钟的相邻间隔。包含助手活动，不能当作工时。纠偏词命中只能作为线索，无法证明实际返工或损失。
- 统计不完整时，会排除无法拆分的重叠合计。缩小日期范围也可能漏掉没有独立时间戳的工具与模型计数。分享前请检查报告提示。

## 💬 晒出你的搭子 & 参与共建

- **晒报告 & 认领 SBTI**：跑完报告后，欢迎来 [Discussions](https://github.com/lonelymoon87/silicon-buddy-wrapped/discussions) 晒出你的 4 字母 SBTI 人格和本命模型（记得侧栏一键把敏感项目名打码）。
- **缺你常用的 Agent？**：29 款本地客户端的日志格式更新很快，如果哪款解析有偏差或者想支持新工具，直接提 Issue 或 PR。
- **关于 Agent 体检（Beta）**：我们正在打磨更深度、更专业的本地 Agent 诊断与修复平台，欢迎关注后续更新。

---

<div align="center">

<img src="./docs/media/m-404.png" alt="404 硅基搭子" width="52" />

<br />

<sub>Made with thermal paper & midnight coffee by <a href="https://github.com/lonelymoon87">@lonelymoon87</a> · <a href="./LICENSE">MIT License</a></sub>

</div>
