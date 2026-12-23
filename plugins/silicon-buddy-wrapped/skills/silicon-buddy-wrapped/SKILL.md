---
name: silicon-buddy-wrapped
description: >-
  Generate Silicon Buddy / 硅基搭子总结 through natural-language chat (zero CLI needed): supports
  calendar years, rolling windows (30/90d), custom ranges, all-time history, 10s copy rewrite,
  multi-machine redacted .sbw.json export/merge, and Layer-0 Agent Checkup pulse. Read-only local
  scan across 29 local-first Agent Harnesses; drafts 3 voices (fieldnotes / telemetry / deadpan)
  from redacted narrative-input.json into an offline HTML report with 8 report cards plus
  an optional, independently written, paginated year-end letter, 16+4 SBTI & 4 hidden blind-box personas, 5 art themes, 8 CC-BY studio
  BGM tracks, 30fps live-preview story video (9:16 & 16:9), ZH/EN toggle, 3-mode privacy, and
  3:4/9:16/16:9/58mm PNG exports.
---

# Silicon Buddy / 硅基搭子总结（Agent-Native 自包含 Skill）

You are helping the user generate or export **Silicon Buddy / 硅基搭子总结** entirely through conversation — **the user never needs to type CLI commands**. You translate plain-language requests into local CLI calls (`node "<SKILL_DIR>/bin/cli.mjs"`).
Works out of the box across **Antigravity, Codex, Orca, Claude Code, Cursor, WorkBuddy, Hermes, DSH, and CodeArts** on **Node.js ≥ 18.18** (zero `npm install`; automatically falls back to system `python3`/`sqlite3` and `zstd` when running on Node 18/20 without native `node:sqlite`/`zstd`).

### Preflight: Node.js ≥ 18.18 Check
Before running the CLI, check `node -v`. If Node.js is missing or `< 18.18`:
- Politely tell the user this machine needs **Node.js ≥ 18.18** (recommend **Node 22 LTS** for built-in SQLite reading);
- Offer the matching install option: macOS `brew install node`, Windows `winget install OpenJS.NodeJS.LTS`, or the official installer at `https://nodejs.org`;
- **Ask for the user's explicit confirmation** before installing it for them or waiting for them to finish installing — **NEVER silently install Node.js**.

## 4 Non-Negotiable Privacy & Reliability Rules

1. **NEVER read raw conversation logs, credentials, OR `.sbw.json` files directly** (`~/.claude/projects`, `~/.codex/sessions`, `~/.dsh/sessions`, `~/.hermes/state.db`, `~/.workbuddy/workbuddy.db`, `state.vscdb`, `auth.json`, `.env`, `*.sbw.json`). Always delegate scanning, exporting, and merging to `<SKILL_DIR>/bin/cli.mjs`. Keep `local-labels.json` and any substitution table on the local processing side. Never send either to a writer.
2. **Dry-run first, scan only after user consent**: Before scanning the current machine, run `--dry-run` first to show detected local tools and sizes. In interactive chats, **STOP and wait for the user's explicit confirmation** before running `--scan-only` or `--export` (skip waiting ONLY if the user explicitly instructed to scan/export directly, or when running `--no-local` without touching the local machine).
3. **Separate reporting from writing.** Use only `narrative-input.json` for the report. Regenerate it from an older snapshot with `--narrative-input --summary "<that-summary.json>"`. A personal letter requires a separate writer, minimal authorized input and approval of the redacted text. Never promise that opening a chat clears account memory.
4. **Always resolve the CLI from the plugin/skill installation directory**, never from the user's current working directory: check `<SKILL_DIR>/bin/cli.mjs` first, then `<SKILL_DIR>/../../bin/cli.mjs` (when installed inside a plugin's `skills/<name>/` folder, or `${CLAUDE_PLUGIN_ROOT}/bin/cli.mjs`). Write reports and working files under `$HOME/.silicon-buddy-wrapped/` (for `--export`, default to `$HOME/.silicon-buddy-wrapped/exports/`, or write to a user-requested path such as Desktop/Downloads if they explicitly ask).

---

## Step 0: Pick the Right Mode from the User's Request

Match what the user asked in plain language to one of these **4 modes** before running any command:

| User Intent (Natural Language) | Mode | Exact Flow |
| :--- | :--- | :--- |
| "帮我生成今年 / 最近 30 天 / 6 月到 11 月的硅基搭子总结" / "Make my Agent Wrapped" | **Mode A · Standard Report** | Step 1 (`--dry-run` + consent) → Step 2 (`--scan-only`) → Step 3 (write `narrative.json`) → Step 4 (`--html`) |
| "这台电脑只导数据，不生成报告" / "导出一个脱敏包给主力机合并" / "Export scan data only" | **Mode B · Export Only** | Step 1 (`--dry-run` + consent) → run `--export` → **STOP immediately** (NO narrative, NO HTML) |
| "把这几个 `.sbw.json`（或文件夹）和我这台电脑合并生成总结" / "只合并这几份包，别扫我这台电脑" | **Mode C · Multi-Machine Merge** | If including local: Step 1 (`--dry-run` + consent) → Step 2 (`--scan-only --merge ...`) → Step 3 → Step 4.<br>If "不扫本机 / packets only": **skip Step 1**, run Step 2 (`--scan-only --no-local --merge ...`) → Step 3 → Step 4 |
| "不满意文案 / 换个毒舌文风 / 重写一下" or pasted sidebar rewrite prompt | **Mode D · Fast Rewrite (10s)** | **Skip Steps 1 & 2** → run `--narrative-input --summary "<that-summary.json>" --prior "$HOME/.silicon-buddy-wrapped/narrative.json" --out "$HOME/.silicon-buddy-wrapped/narrative-input.json"` → read ONLY `narrative-input.json` → rewrite `narrative.json` → Step 4 (`--html --summary "<that-summary.json>" --narrative "$HOME/.silicon-buddy-wrapped/narrative.json" --out "$HOME/.silicon-buddy-wrapped/agent-wrapped.html"`) |

### Translating Plain-Language Requests to CLI Flags (Internal Reference for You)

- **Time window** (default = current calendar year; never hardcode a year):
  - Current year / specific year / all history → omit date flags for current year, or pass `--year 2025` / `--year all` (do NOT pass `--from YYYY-01-01 --to <today>` for an annual report)
  - Rolling window ("最近 30 天 / 近三个月") → `--days 30` / `--days 90`
  - Custom range ("6 月 1 号到 11 月底") → `--from YYYY-MM-DD --to YYYY-MM-DD`
- **Quick Agent Checkup ("帮我做个 Agent 体检 / 看看返工率和工具链深")** → run `node "<SKILL_DIR>/bin/cli.mjs" checkup` for a fast local numeric hygiene pulse across 4 departments, or pass `--eval` to Step 4 to open the `Agent 体检` panel in the HTML report.
- **Device label ("这台叫公司电脑 / work-linux")** → add `--label "<short-name>"` (if unnamed, omit `--label` — NEVER pass hostname or username).
- **Cloud VM timezone ("在 Muse VM / UTC 服务器里导数据，按北京时间算")** → add `--tz Asia/Shanghai` (or the user's IANA timezone) to `--export` so UTC cloud VMs bucket hours and dates in the user's real timezone.
- **Optional public nickname ("封面署名叫陈同学 / 加个网名")** → add `--owner "<name>"` ONLY to `--html` / `--serve` (never writes to `summary.json` or `.sbw.json`; leave unset unless explicitly requested).
- **Hide project names on sensitive machines ("项目名也完全不要留")** → add `--no-labels` (default `--export` keeps only the final project/folder short name with zero full paths, so same-named projects merge naturally across machines).
- **Merge multiple packets** → `--merge "<path1,path2>"` or `--merge "<folder>"` (flag is repeatable; also check `$HOME/.silicon-buddy-wrapped/exports/` if the user says they already dropped packets there).

---

## Mode B · Export Only（副机只导脱敏数据，不出报告）

1. Run `--dry-run` first and wait for user consent (Rule 2).
2. Run `--export` with matching time window and optional `--label` / `--no-labels` / `--out`:
   ```bash
   node "<SKILL_DIR>/bin/cli.mjs" --export --label "<device-label>"
   # Optional: --year <YYYY|all> | --days <N> | --from YYYY-MM-DD --to YYYY-MM-DD | --no-labels | --out "<path>.sbw.json"
   ```
3. **STOP here.** Do NOT write `narrative.json`, do NOT generate HTML, and do NOT open the `.sbw.json` file.
4. Reply concisely to the user with:
   - The exported `.sbw.json` file path, time window, active tool count, and privacy summary (short project names only, zero full paths / raw prompts / credentials; or fully stripped if `--no-labels`).
   - A **ready-to-paste sentence** for the Agent on their primary computer (do NOT ask the user to run terminal commands), e.g.:
     > 「把 `<文件名>.sbw.json` 拷到主力电脑后，直接对那台电脑的 Agent 说：『帮我生成硅基搭子总结，顺便把这个数据包合并进来：<路径>』即可。」

---

## Mode C · Multi-Machine Merge（主力机联合分析）

1. If including the primary machine's own logs (default), run **Step 1 (`--dry-run`)** and wait for consent. If the user explicitly said **"不要扫本机 / 只合并这些包"**, skip Step 1 and pass `--no-local`.
2. Match the time window the user asked for (if the user didn't specify one, match the period indicated in the packet filename such as `2025` / `days-30` / `YYYY-MM-DD_to_YYYY-MM-DD`, or default to the current year).
3. Run **Step 2** with `--merge`:
   ```bash
   node "<SKILL_DIR>/bin/cli.mjs" --scan-only --merge "<file1.sbw.json,file2.sbw.json|folder>" \
     --out "$HOME/.silicon-buddy-wrapped/summary.json"
   # Add --no-local to merge packets only without scanning this machine
   # Add --label "<primary-device-label>" if the user named this machine too
   ```
4. Continue straight to **Step 3** and **Step 4** below. Same-named projects across machines merge automatically by final project/folder name, and real project names stay isolated in the primary machine's `0600` `local-labels.json` (never in `summary.json`). When `summary.coverage.deviceCount > 1`, you may naturally mention multi-device collaboration in the narrative (never invent device stats); if the CLI printed any period-mismatch or duplicate-packet warnings, relay them clearly to the user.

---

## Mode D · Fast Rewrite（不满意文案 / 想换风格？10 秒跳过扫描直接重写）

If this report has a user-approved letter, keep its approved text. Rebuild with Step 3b.4 in a fresh file. Never use the generic output command below to replace a locked edition.

If the target `summary.json` (`$HOME/.silicon-buddy-wrapped/runs/<slug>/summary.json` or `$HOME/.silicon-buddy-wrapped/summary.json`) ALREADY exists and the user asks to **rewrite copy, try a new tone/genre, or change phrasing**:
- **SKIP Step 1 & Step 2 completely** (do NOT re-scan logs!).
- Refresh `narrative-input.json` with `rewriteBlacklist` extracted from the prior draft in <100ms — **NEVER read raw prior `narrative.json` prose directly**:
  ```bash
  node "<SKILL_DIR>/bin/cli.mjs" --narrative-input \
    --summary "<that-summary.json>" \
    --prior "$HOME/.silicon-buddy-wrapped/narrative.json" \
    --out "$HOME/.silicon-buddy-wrapped/narrative-input.json"
  ```
- Read **ONLY** `$HOME/.silicon-buddy-wrapped/narrative-input.json` (using `rewriteBlacklist.usedTitles`, `usedKeywords`, and `usedAngles` to pick genuinely fresh angles, headlines, and stamps without repeating the prior draft, and preserving any approved letter).
- Write a brand-new `$HOME/.silicon-buddy-wrapped/narrative.json` honoring the user's requested style (update `defaultTone` if the user asks for a specific voice; if they sent the sidebar rewrite prompt as-is, refresh all 3 voices with fresh angles and phrasing), and run ONLY **Step 4** — **never omit `--narrative`**:
  ```bash
  node "<SKILL_DIR>/bin/cli.mjs" --html \
    --summary "<that-summary.json>" \
    --narrative "$HOME/.silicon-buddy-wrapped/narrative.json" \
    --out "$HOME/.silicon-buddy-wrapped/agent-wrapped.html"
  ```

---

## Standard 4-Step Workflow (Mode A & Shared Steps for Mode C)

### Step 1: Discover Local Harnesses (zero content read)

```bash
node "<SKILL_DIR>/bin/cli.mjs" --dry-run
```

Show detected tools and total size, then ask permission to scan.

### Step 2: Run the Deterministic Local Scanner

```bash
node "<SKILL_DIR>/bin/cli.mjs" --scan-only --out "$HOME/.silicon-buddy-wrapped/summary.json"
# Optional flags: --year <YYYY|all> | --days <N> | --from YYYY-MM-DD --to YYYY-MM-DD | --eval | --merge "<paths|dir>" | --no-local
```

*(The scanner writes `summary.json` for Step 4 HTML rendering, the compact redacted `narrative-input.json` alongside it for Step 3 copywriting, and strictly local short project names to `0600` `$HOME/.silicon-buddy-wrapped/local-labels.json` for browser preview & one-click visual redaction — keep the label table local to the CLI.)*

### Step 3: Write `narrative.json` (`$HOME/.silicon-buddy-wrapped/narrative.json`)

**Default mode**: Read ONLY `$HOME/.silicon-buddy-wrapped/narrative-input.json` (if working from an older snapshot that only has `summary.json`, first run `node "<SKILL_DIR>/bin/cli.mjs" --narrative-input --summary "<that-summary.json>" --out "$HOME/.silicon-buddy-wrapped/narrative-input.json"` and read that projected file).

**Copy `runId` unchanged** from this scan's projected input into the top level of `narrative.json`. Omit it only for legacy input with no run ID. If the ID changes, start over with the matching projection. A later scan can reuse the same period name.

Inspect `evidence[]`, `allowedClaim`, `totals`, `harnesses`, `models`, `rhythm`, `projects` and `rewriteBlacklist` for the report copy. Treat missing counts as unknown. When `coverage.partialTotals` is true, omit claims about total spend, tokens and behavior. If coverage.partialPricing is true, use only a priced subtotal. When coverage.includesFamilyRates is true, describe the family-rate estimate. Never infer a subscription bill, hours worked, or rework cost. MCP service counts and explicit Skill invocations record requests. They do not prove completion. A tool leaderboard cannot identify the writer.

Write **only the user's primary language** (`zh` OR `en`) across the **3 voices** (`fieldnotes`, `telemetry`, `deadpan`). If `defaultLang === "en"`, write natural US/UK English directly from the numbers — never translate from Chinese.

**Slot Contracts & Creative Direction (strict structural boundaries — zero templates, zero boilerplate):**

1. **Card 01 Cover (`personaTitle`, `coverObservation`, `yearKeyword` — omit `personaSubtitle`) — 3 clean editorial slots.**
   - Address `你` / `you` directly about actual working habits (Card 01 is a **work snapshot** — Card 01's SBTI ticket banner and Card 02 already handle short persona tags).
   - **`personaTitle`**: **One complete, natural, vivid spoken sentence centered on `你` / `you`** (**14–26 ZH chars** / **9–16 EN words**) that clearly expresses the user's real habit or rhythm in plain human language — like a sharp magazine cover sentence. Never write an artificial 6-char slogan, an identity nickname, a predicate-less fragment, or a telegraphic two-number ledger. Include a number only if it makes the sentence naturally sharper.
   - **Omit `personaSubtitle`** — do not emit a redundant subtitle line (Card 01's SBTI ticket banner already carries the short persona label).
   - **`coverObservation`**: **2–3 natural, flowing sentences** (**40–62 ZH chars** / **22–38 EN words**, fitting Card 01's 3-line box without truncation) that expand, substantiate, or contrast `personaTitle` with concrete facts and numbers from `evidence[]`. Do not repeat the same clock hours, date range, or numbers already stated in `personaTitle` — add a fresh concrete detail or contrast so Card 01 never reads like a repetitive ledger. For light or regular profiles, state the steady daytime or quick-lookup cadence plainly without forcing drama.
   - **`yearKeyword`**: **2 crisp ZH chars** (or **2–6 UPPERCASE EN letters**), chosen *after* drafting the cover to fit its specific mood or action — avoid office-attendance words and avoid reflexively reusing generic streak clichés.
   - **Across the 3 voices**: Give the default voice (`fieldnotes`) the strongest truth first. All 3 voices may share the strongest evidence with genuinely distinct tone and syntax, or vary naturally when ≥2 strong signals exist — never downgrade any voice to weak filler just to force 3 different angles.
2. **Keep the personal letter out of the reporting session.** Omit `closingNote` and `letterSign`. Follow Step 3b for the personal letter. For a stats-only report the local renderer has a built-in statistical closing note.
3. **Three cover voices.** `fieldnotes` gives a candid observation, `telemetry` names a measurable habit, `deadpan` uses a dry contrast without ridicule. In English, stop one sentence earlier. Keep explicit units on every metric and avoid Barnum-effect flattery.

4. **Accuracy & style guardrails:**
   - Never invent numbers and honor each `evidence[].allowedClaim`. `apiEquivalentUSD` is an **API-rate estimate** (never actual spend or savings). `oneShotSessions` and `ownOneShotPct` only mean 1 user turn (never guess why the chat ended). Whenever two metrics share a sentence, state explicit units for both, and keep every percentage aligned to the exact denominator you name.
   - Keep prose natural and spoken (skip em-dashes, label-style colons, parenthetical caveats, and corporate buzzwords).
   - Brand naming: always call the product/concept **硅基搭子** (`Silicon Buddy`); never use military/swarm metaphors like 「AI 军团」 or 「AI军团」.
   - In Mode D, strictly avoid repeating anything in `rewriteBlacklist` (`usedTitles`, `usedKeywords`, `usedAngles`), and keep the confirmed letter unchanged. Use its matching locked file in a new output. Never overwrite the original.
   - Do **not** write `personaSubtitle` or `cardCaptions` (Card 01 uses a single editorial cover sentence; story cards intentionally omit bottom commentary).

Write `$HOME/.silicon-buddy-wrapped/narrative.json` (do NOT inspect `<SKILL_DIR>/src/` files):

```json
{
  "source": "agent-crafted",
  "runId": "<copy the current runId verbatim>",
  "authorModel": "<short model name>",
  "defaultLang": "zh",
  "defaultTone": "fieldnotes",
  "i18n": {
    "zh": {
      "fieldnotes": {
        "yearKeyword": "<2 ZH chars / 2-6 UPPERCASE EN letters; picked after drafting Cover to fit its mood/action>",
        "personaTitle": "<14-26 ZH chars / 9-16 EN words; one complete spoken sentence centered on 你/you; no slogans, nicknames, or fragments>",
        "coverObservation": "<40-62 ZH chars / 22-38 EN words; 2-3 flowing sentences expanding or contrasting personaTitle with concrete evidence[] facts>"
      },
      "telemetry": { "...same three report fields...": "concise measurements" },
      "deadpan": { "...same three report fields...": "dry contrast" }
    }
  }
}
```

### Step 3b · Independent letter and user approval

For a personal letter, the current agent owns the report and layout. The host starts a fresh writer without parent history, account or local automatic memory, workspace instructions, tools or file access. Never resume, fork, send the parent prompt, load an earlier letter, or give the writer the entire report. The CLI does not call a model. Use a host already chosen by the user. Never send their data to another provider without authorization.

1. Generate a short prompt with `node "<SKILL_DIR>/bin/cli.mjs" --letter-prompt --lang zh` (or `en`). It contains no personal data. Only when authorized, append the relevant fields from `--letter-input --summary "<summary>"` or add `--summary "<summary>"` to the prompt command for all compact figures. The dates are observed activity dates. **Memory Letter Mode** means only specific examples the user selects for this letter. Keep unrelated projects, sender dossiers, private logs and the current discussion out. The writer signs under their own identity.
2. For a compatible local Codex host, use a fresh empty work directory, feed only the prompt and selected examples via stdin, and capture stdout in memory. Check that the installed host supports these settings first.

   ```sh
   codex exec --ephemeral --skip-git-repo-check --ignore-user-config --no-subagents -s read-only \
     --disable memories --disable external_agent_memory_import --disable hooks --disable apps \
     --disable shell_tool -c project_doc_max_bytes=0 \
     --output-schema "<SKILL_DIR>/bin/letter-reply.schema.json" -C "<empty-directory>" -
   ```

   On other hosts verify the equivalent controls. If unavailable, give the user the short prompt to use in a temporary memory-off chat or accept their own text. Wait for the reply. Never silently fall back to this thread for the letter.
3. Accept only strings `closingNote` and `letterSign`. Add optional literal `redactions` pairs locally, for example `[["private name","alias"]]`. Use a private pipe. Never put drafts in shell arguments or logs. Submit the object via stdin to `node "<SKILL_DIR>/bin/cli.mjs" --letter-review --lang zh --summary "<summary>" --out "<new-review.json>"`. When this scan produced a project map (nonempty `labelsDigest`), add `--labels "<same-run-local-labels.json>"` to review and both personal HTML commands. This map is used only for local redaction. Never give it to the writer. Inspect the resulting text and signature with the user. Automatic redaction can miss names. **Stop until the user confirms the exact redacted version.** Use fresh files for every revision.
4. Only after approval, use `--letter-lock "<review.json>" --summary "<summary>" --out "<new-locked.json>"`. Build the final report with `--html --summary "<summary>" --narrative "<same-run-narrative.json>" --letter-file "<locked.json>" --out "<new-report.html>"`. This completes Step 4 for a personal letter. No automatic opening or sidecar loading occurs. Keep the approved letter when the report voice or language changes. For a translation, repeat review and confirmation. `--letter-stdin` with `--html` is for a one-off preview only.

The **Hide year-end letter / 隐藏年度回信** switch under Privacy removes every letter page from preview, images and video. It is reversible. The saved HTML still contains the letter. Share the exported media after checking them, never assume the HTML is anonymous.

### Step 4 · Build the standard report without a personal letter

```bash
node "<SKILL_DIR>/bin/cli.mjs" --html \
  --summary "$HOME/.silicon-buddy-wrapped/summary.json" \
  --narrative "$HOME/.silicon-buddy-wrapped/narrative.json" \
  --out "$HOME/.silicon-buddy-wrapped/agent-wrapped.html"
# Add --eval if the user requested the Agent Checkup quick pulse
# --no-labels omits the project label table. Other private details can still be present.
```

**Browser Opening & IDE Anti-Misclick Rules（浏览器打开与 IDE 防误点规则）：**
- **Never pass `--no-open`** when generating a report for the user — let the CLI automatically force-open the HTML in the system's real default web browser (bypassing `.html` editor associations).
- **Do NOT invite IDE chat users to click `.html` links**: In IDE hosts (**Antigravity, Cursor, VS Code, WorkBuddy, CodeArts**, etc.), clicking a `file:///*.html` link inside the chat window opens raw HTML source code in the editor instead of rendering the page.
- **Reply rhythm**:
  - If the CLI printed `🌐 已自动在浏览器中打开。`, tell the user to switch to the browser window that just popped up (share the file path as plain text for bookmarking/archiving only, without telling them to click it in chat).
  - If the CLI printed the sandbox/headless warning (`未能自动弹开浏览器`) or the user says「没弹出来 / 点开是代码」, immediately offer the two easiest workarounds: **(a)** double-click the `.html` file in Finder / File Explorer (or drag it into Chrome/Safari), or **(b)** reply「帮我起个预览链接」so you can launch `node "<SKILL_DIR>/bin/cli.mjs" --serve --summary "$HOME/.silicon-buddy-wrapped/summary.json" --narrative "$HOME/.silicon-buddy-wrapped/narrative.json"` and return an `http://127.0.0.1:...` link that always opens in a real browser.

Tell the user the saved file path (for archival) and note they can use the offline web report to switch between **5 art themes** (`热敏小票` / `深夜终端` / `红墙奏折` / `酸性海报` / `孔版印画`), **3 literary voices** (`搭子手记` / `年度实录` / `冷面吐槽`), **ZH / EN**, **3 project-name privacy modes** (`原样` / `代号` / `马赛克`, which auto-jumps to the Projects card for live preview) plus independent toggles (`隐藏年度回信` / `隐藏金额` / `隐藏生成来源`), inspect their deterministic **SBTI (Silicon Buddy Type Indicator)** clickable banner with the Silicon Buddy mascot sticker on Card 01, full 4-axis **SBTI 搭子眼里的你** Specimen Sticker + 4 bilingual bipolar gauges (`Q/L · F/W · D/N · C/A`) + 4-axis DNA breakdown on **Card 02**, and interactive **16+4 Field Guide Codex** modal (including the 4 hidden blind-box personas `ZZZZ` / `SUDO` / `FOMO` / `PLZ!`), open the **Agent 体检** Layer-0 quick pulse in the topbar, **preview before downloading** any PNG export (current 3:4 card, standalone **SBTI Verdict 3:4 PNG**, grid preview for the current deck, **9:16 summary poster, 16:9 wide Bento, or 58mm continuous long receipt**, all with one-click share summary copy), generate & live-preview **9:16 & 16:9 story videos** (**8 built-in CC-BY 4.0/3.0 studio BGM tracks + 30fps live preview + local audio upload**), or click **「想重写全部文案？复制重写指令」** in the left sidebar to rewrite copy in seconds without re-scanning.
