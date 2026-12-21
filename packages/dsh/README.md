# `dsh-plugin-silicon-buddy-wrapped`

DeepSeek Harness (DSH) bundle plugin for **[Silicon Buddy Wrapped](https://github.com/lonelymoon87/silicon-buddy-wrapped)**.

## Install

Clone the repository locally and add the DSH bundle plugin (verified offline with `dsh 0.2.2-rc.1`):

```bash
git clone https://github.com/lonelymoon87/silicon-buddy-wrapped.git
dsh plugin --profile web add ./silicon-buddy-wrapped/packages/dsh
```

Once the standalone npm packages are published, you can also install directly from npm:

```bash
dsh plugin --profile web add dsh-plugin-silicon-buddy-wrapped
```

Compatible with official `dsh web`, DSH Desktop, and community DSH Studio shells (`engines.dsh: >=0.2.2-rc.1 <0.3.0`).

## What It Adds

1. **Bundled Local Skill**: Automatically registers `silicon-buddy-wrapped` into DSH's global skill registry with exact absolute paths to the installed CLI.
2. **Silicon Buddy Sidebar Panel (`硅基搭子总结`)**:
   - Explicit-consent local read-only scanning across 29 coding agent harnesses in an isolated child process (single-flight lock + timeout).
   - Sandboxed `srcdoc` preview (`sandbox="allow-scripts allow-downloads"`, strict CSP, no `allow-same-origin`) for Agent Wrapped and built-in Agent Checkup (Beta).
   - One-click **Draft with DSH Agent** handoff that prefills a DSH chat prompt so your own agent writes `narrative.json` (zero Host LLM calls).
   - Offline single-file HTML export with path copy & browser download.
