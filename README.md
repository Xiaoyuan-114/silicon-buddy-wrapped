<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/media/hero-parade-dark.webp" />
  <source media="(prefers-color-scheme: light)" srcset="./docs/media/hero-parade-light.webp" />
  <img src="./docs/media/hero-parade-light.webp" alt="Silicon Buddy Mascot Stickers" width="840" />
</picture>

<br />

<img src="./assets/logo.png" alt="Silicon Buddy Wrapped Logo" width="76" />

# Silicon Buddy Wrapped · 硅基搭子

<p>
  <strong>🇺🇸 English</strong> &nbsp;|&nbsp;
  <a href="./README.zh.md">🇨🇳 简体中文</a>
</p>

<p>
  <img src="https://img.shields.io/badge/Agents-Cross--client-C23B22?style=for-the-badge" alt="Cross-client reports" />
  <img src="https://img.shields.io/badge/Analysis-Local-2D6A4F?style=for-the-badge" alt="Local analysis" />
  <img src="https://img.shields.io/badge/Node.js-%3E%3D18.18-18181B?style=for-the-badge&logo=node.js&logoColor=white" alt="Node.js >= 18.18" />
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue?style=for-the-badge" alt="MIT License" /></a>
</p>

<p>
  <a href="https://skills.sh/lonelymoon87/silicon-buddy-wrapped"><img src="https://skills.sh/b/lonelymoon87/silicon-buddy-wrapped" alt="skills.sh" /></a>
  <a href="https://github.com/lonelymoon87/silicon-buddy-wrapped/stargazers"><img src="https://img.shields.io/github/stars/lonelymoon87/silicon-buddy-wrapped?style=flat-square&logo=github" alt="GitHub Stars" /></a>
  <img src="https://img.shields.io/badge/Zero_Dependencies-Pure_Node_ESM-flat?style=flat-square" alt="Zero Dependencies" />
</p>

**Turn your year with AI coding agents into shareable cards and videos.**

**[Try the interactive demo](https://lonelymoon87.github.io/silicon-buddy-wrapped/?lang=en)** · The data and story are fictional. The demo never scans your device.

Silicon Buddy analyzes saved activity on your device and builds an offline HTML report. See which project you kept coming back to and when you did your best work. Pick a theme and export your favorites. For a personal letter, choose which experiences to share with your chosen model.

<br />

**[Read Gemini Neon’s letter to a fictional mapmaker](https://lonelymoon87.github.io/silicon-buddy-wrapped/?lang=en&card=letter)** · Read at your own pace in English or Chinese.

<img src="./docs/media/hero-showcase-en.gif" alt="Silicon Buddy Wrapped Live Showcase" width="840" />

</div>

---

## <img src="./docs/media/m-qfda.png" width="34" align="absmiddle" /> Ask your agent to get started

How to start: paste this **one sentence** into the agent you already use (Claude Code, Codex, Antigravity, Cursor, WorkBuddy, DSH, etc.):

> Check out `https://github.com/lonelymoon87/silicon-buddy-wrapped` — install it as a local skill and generate my Agent Wrapped for this year.

<p align="center">
  <img src="./docs/media/chat-demo-en.webp" alt="Fictional example of local analysis, letter approval and export" width="820" />
</p>

Once installed, talk naturally — your agent handles the rest:

| What you want | Just say to your agent |
| :--- | :--- |
| **Annual or custom Wrapped** | `"Generate my Agent Wrapped for this year"` / `"Last 30 days"` / `"From June to November"` |
| **Change the cover voice** | “Make the cover funnier. Keep the same stats and the approved letter.” |
| **Merge multiple computers** | On laptop B: `"Export a redacted Silicon Buddy packet labeled work-mac"` → On main PC: `"Generate my Wrapped and merge this .sbw.json"` |
| **Agent Checkup** | “Show me correction keywords, short sessions and tool chain lengths.” |

### Or Install via Plugin Marketplace / CLI

```bash
# Universal Agent Skill (works across Claude Code, Codex, Cursor, Antigravity, etc.)
npx skills add lonelymoon87/silicon-buddy-wrapped
```

<details>
<summary><b>📦 More install options (Claude Code Plugin · Codex Plugin · DSH · Local Source CLI)</b></summary>

- **Claude Code (CLI / IDE)**:
  ```text
  /plugin marketplace add lonelymoon87/silicon-buddy-wrapped
  /plugin install silicon-buddy-wrapped@silicon-buddy-wrapped
  ```
- **OpenAI Codex (CLI / Desktop App)**:
  ```bash
  codex plugin marketplace add lonelymoon87/silicon-buddy-wrapped
  codex plugin add silicon-buddy-wrapped@silicon-buddy-wrapped
  ```
- **DeepSeek Harness (DSH Web / Desktop)** (offline install from local source; once published on npm, you can also run `dsh plugin --profile web add dsh-plugin-silicon-buddy-wrapped`):
  ```bash
  git clone https://github.com/lonelymoon87/silicon-buddy-wrapped.git
  dsh plugin --profile web add ./silicon-buddy-wrapped/packages/dsh
  ```
- **Run Directly from Source (Node.js ≥ 18.18, zero `npm install` required)**:
  ```bash
  git clone https://github.com/lonelymoon87/silicon-buddy-wrapped.git
  cd silicon-buddy-wrapped
  node bin/cli.mjs --demo      # Launch local preview page with synthetic demo data
  node bin/cli.mjs --dry-run   # Detect installed harnesses & log size (zero content read)
  ```
  <sub>Note: zero npm dependencies; SQLite-backed harnesses (OpenCode / WorkBuddy / Cursor / Hermes, etc.) prefer built-in <code>node:sqlite</code> on Node ≥ 22.13 and automatically fall back to system <code>python3</code> or <code>sqlite3</code> on Node 18–20.</sub>

</details>

---

## <img src="./docs/media/m-lwda.png" width="34" align="absmiddle" /> Report cards and a letter

Eight cards show your activity. A local summary closes the report unless you approve a personal letter. Long letters span multiple pages. Switching the cover voice keeps the approved letter and signature intact.

| # | Card | What's Shown | Data & Metric |
| :---: | :--- | :--- | :--- |
| **01** | **Archetype** (`cover`) | Cover persona title, year keyword seal, SBTI ticket band, 3 headline totals & agent observation | Aggregates active days, active local agents, and estimated hours; written by your agent from the redacted summary. |
| **02** | **As Seen by Your AI** (`sbti`) | 4-letter SBTI verdict, hand-illustrated pocket-terminal sticker, 4 bipolar gauges & hidden egg tray | Computed locally across 4 axes — depth, focus, rhythm, and autonomy — with special patterns unlocking hidden blind-box types. |
| **03** | **Compute Bill** (`receipt`) | Thermal-style token receipt, billable new tokens, *LOTR* trilogy equivalent, core counts & API-rate estimate | Counts new tokens only (`input + cacheWrite + output`, excluding cache reads), estimates equivalent cost from public API list prices, and toggles to S+/S/A/B tiers. |
| **04** | **Agent Stack** (`arena`) | Share by client and the top seven | Ranks clients by user turns plus sessions and shows active days, turns and share. |
| **05** | **Model Pantheon** (`models`) | `#1 Model` spotlight, Top 5 + Other ranking & color-synced monthly stacked bar chart | Aggregates usage across all local agents by model, unifies Top 5 + Other across themes, and plots monthly (or weekly) stacked token totals strictly from dated logs. |
| **06** | **Project Roll Call** (`projects`) | Repos touched, `#1` project depth, 1-turn chats & Top 10 deepest projects | Clusters workspaces and ranks projects by turns with active days and lead agent; toggle live between real name, alias, and mosaic. |
| **07** | **Tools & Skills** (`toolkit`) | MCP services and explicit Skill calls | Includes identified services and recorded invocations. Reading instructions and managing skills do not count. |
| **08** | **Notable Days** (`milestones`) | Hourly activity and milestones | See peak hours in your time zone, the busiest day, the longest streak, peak token usage and active weekends. |
| **09+** | **Closing Dispatch** (`letter`) | A statistical closing note or your approved personal letter | Automatic pagination preserves the approved text and signature. Hide all pages under Privacy. |

---

## <img src="./docs/media/m-qwdc.png" width="34" align="absmiddle" /> SBTI — 4 Behavioral Axes & the 16+4 Sticker Codex

**SBTI** stands for **Silicon Buddy Type Indicator**. It's meant to be fun, not a pure cyber-horoscope — computed locally across **4 independent orthogonal axes** forming **16 core types** that reflect how you collaborate with your agents, plus **4 hidden blind-box personas** triggered by special patterns.

| Axis | Left Pole | Right Pole | Metric & Threshold |
| :--- | :--- | :--- | :--- |
| **Depth** | `Q` Quick | `L` Long | Single-turn session share — pivot **42%** (`> 42%` → `Q`) |
| **Focus** | `F` Focus | `W` Wide | Effective project count `N_eff = 1 / Σ s_i²` — pivot **2.6** (`> 2.6` → `W`) |
| **Rhythm** | `D` Daytime | `N` Night | Evening & late-night (20:00–04:59) activity share — pivot **30%** (`≥ 30%` → `N`) |
| **Autonomy** | `C` Co-pilot | `A` Autopilot | Average tool calls per user turn — pivot **3.5 tools/turn** (`≥ 3.5` → `A`) |

> As for the **4 hidden blind-box personas** and the **low-sample Easter egg** — we'll keep their trigger rules a surprise until you run your own.

<p align="center">
  <img src="./docs/media/sbti-family-en.webp" alt="SBTI 16+4 Silicon Buddy Sticker Specimen Wall" width="880" />
</p>

---

## <img src="./docs/media/m-lfnc.png" width="34" align="absmiddle" /> Agent Checkup (Beta)

<p align="center">
  <img src="./docs/media/checkup-en.webp" alt="Agent Checkup Lite Panel Preview" width="840" />
</p>

**Agent Checkup** reviews your local agent history across 4 core dimensions:

- **Execution & Delivery**: Correction keyword matches, P90 consecutive tool chain, and mid-run stall nudge rate;
- **Context & Efficiency**: Prompt cache read ratio, 1-turn short-session share, and tool calls per user turn;
- **Config & Tool Assets**: Global rule file hygiene and usage of installed Skills / MCP tools;
- **Collaboration Rhythm**: Late-night correction drift, late-night active days, and lead harness share.

---

## Letter privacy and data coverage

In **Privacy**, turn on **Hide year-end letter** to exclude every letter page from the preview, image exports and videos. Turning it off restores the letter. The original HTML still contains the text. Distribute only the checked exports.

For a personal letter, share an experience you want the writer to know about. Review your selected experiences alongside activity dates and counts of sessions, prompts and active days by client. Once you approve, a fresh writer with automatic memory disabled receives the agreed material and an open-ended question. You can decline the figures. If experiences are missing or isolation cannot be verified, you can supply more context, import your own manuscript or skip the letter.

The first draft goes through local redaction and a fact check with you. An existing letter goes directly to review. Only requested edits are made. Approve the exact body, signature and optional date before locking. An omitted date stays blank. Statistics-only reports end with a labeled local summary. See [the workflow](./SKILL.md#step-3b--independent-letter-and-user-approval).

The report ranks identified MCP services and explicit skill requests. It cannot verify success or recover old mixed rankings. Supported formats include Gemini CLI JSONL journals, OpenCode v2 session tables and compatible DSH JSONL generations. When overlapping summaries cannot be separated, ambiguous totals are excluded and the report labels partial results. Long letters paginate across cards. Video reading time is estimated from text length.

## Local analysis and optional AI writing

<p align="center">
  <img src="./docs/media/privacy-flow-en.webp" alt="Local analysis, approved writing material and reviewed exports" width="860" />
</p>

- Scanning, analysis and rendering run locally. The writer gets only material you approve for the letter. How it is processed depends on the model and host you choose. With an online model, the provider may receive that material. Check facts, the signature and personal details before sharing.
- **One-click visual masking**: Switch project names live in the sidebar between **Real Short Name**, **Alias (`Project #A`)**, and **Pixel Mosaic**, and hide cost estimates or source labels before sharing.
- **Multi-machine `.sbw.json` merge**: Export redacted summary packets from a work laptop or cloud VM and merge them on your primary machine in one command.

---

## Reference

<details>
<summary><b>🧩 29 local clients and 2 optional cloud assistants (Beta)</b></summary>

<br />

| Parser Family | Supported Clients |
| :--- | :--- |
| **Claude JSONL Family (4)** | **Claude Code** · **Qoder** · **Qoder CN** · **Qwen Work** |
| **OpenCode SQLite Family (4)** | **OpenCode** · **ZCode** · **MiMo Code** · **Kilo Code** |
| **Tencent Buddy Family (2)** | **WorkBuddy** · **CodeBuddy** |
| **Pi Runtime Family (2)** | **Pi** · **MiniMax Code** |
| **Core Standalone Adapters (8)** | **Codex** · **Orca** · **DSH** · **Hermes Agent** · **Gemini CLI** · **OpenClaw** · **Cursor** · **Antigravity** |
| **Extended Local CLIs / IDEs (9)** | **Factory Droid** · **Kimi Code** · **Qwen Code** · **Grok Build** · **Goose** · **Amp** · **Kiro** · **Copilot CLI** · **Zed** |

**Grok Bot** and **Meta Muse** are the two optional cloud PA adapters. Only locally retained records count. There is no remote history fetch. The demo switch uses fictional records. Coverage varies by client version and retention. Not every client has been manually verified.

**Orca (macOS)** includes tagged Codex and Claude sessions plus private Antigravity profiles. Discovery counts shared storage once without opening transcripts. Scanning assigns untagged records to their native tools. Token coverage depends on the runtime.

> Runtime note: zero `npm install` required (runs directly on Node.js ≥ 18.18). SQLite-backed harnesses (OpenCode / WorkBuddy / Cursor / Hermes, etc.) prefer built-in `node:sqlite` on Node ≥ 22.13 and automatically fall back to system `python3` or `sqlite3` on Node 18–20.

</details>

<details>
<summary><b>🤖 For AI Agents — Automated Install & Execution Protocol</b></summary>

<br />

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
   - **Step 3** Read only `narrative-input.json` for the cover and preserve `runId`. For a personal letter use the separate, memory-off writer and approval flow in Step 3b of `SKILL.md`.
   - **Step 4 (`--html`)**: Build & auto-open `$HOME/.silicon-buddy-wrapped/agent-wrapped.html` via `node "<SKILL_DIR>/bin/cli.mjs" --html --summary "$HOME/.silicon-buddy-wrapped/summary.json" --narrative "$HOME/.silicon-buddy-wrapped/narrative.json" --out "$HOME/.silicon-buddy-wrapped/agent-wrapped.html"` (do NOT pass `--no-open`; in IDE chats, do not tell the user to click `.html` links directly—let the CLI open the real browser or offer Finder/Explorer / `--serve` fallback if blocked).

</details>

<details>
<summary><b>🛠️ Local Development & Self-Tests</b></summary>

```bash
npm test                  # Full unit tests + static zero-network audit
npm run demo              # Launch local preview page with synthetic demo data
npm run dry-run           # Detect local harnesses & log sizes (zero content read)
```

</details>

---

## How to read the numbers

- Coverage depends on retained local logs. Agent share uses sessions plus user turns. Model share uses recorded new tokens, or reply counts if tokens are unavailable. Percentages are rounded to whole points. Imported projects with the same folder name may be grouped together.
- New tokens include uncached input, cache writes and output. Cost estimates include cache reads too. The offline rates use standard short-context text and the shortest cache write tier where available, DeepSeek peak rates and a fixed 7.25 CNY per USD. Family estimates are flagged. Unpriced models contribute tokens only. Subscription fees, discounts, tools and long-context premiums can change the actual bill. Rate references checked on 2026-12-24 include [OpenAI](https://developers.openai.com/api/docs/pricing/), [GPT-5.4 mini](https://developers.openai.com/api/docs/models/gpt-5.4-mini), [Anthropic](https://platform.claude.com/docs/en/about-claude/pricing), [Google](https://ai.google.dev/gemini-api/docs/pricing), [DeepSeek](https://api-docs.deepseek.com/quick_start/pricing).
- Active time counts two minutes per burst plus adjacent gaps up to 15 minutes across clients, including assistant activity. Keyword hits indicate possible corrections. They cannot establish work hours, completed tasks or rework costs.
- Partial results exclude ambiguous overlapping totals. Without per-session timestamps, a narrower date window may lose undated tool and model counts. Check warnings before sharing.

## 💬 Share Your Persona & Contribute

- **Share your report & SBTI**: Drop your 4-letter SBTI persona or top model breakdown in [Discussions](https://github.com/lonelymoon87/silicon-buddy-wrapped/discussions) (use the sidebar toggle to mask private project names before sharing).
- **Missing a harness or broken parser?**: Local agent log formats evolve fast — open an issue or PR if a client is missing or needs a parser update.
- **About Agent Checkup (Beta)**: We're actively building a deeper, dedicated local Agent diagnostics & remediation platform — star the repo to stay tuned.

---

<div align="center">

<img src="./docs/media/m-404.png" alt="404 Silicon Buddy" width="52" />

<br />

<sub>Made with thermal paper by <a href="https://github.com/lonelymoon87">@lonelymoon87</a> · <a href="./LICENSE">MIT License</a></sub>

</div>
