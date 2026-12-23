window.__ModuleLoader__.load({
  id: "dsh-plugin-silicon-buddy-wrapped",
  factory: (require) => {
    const module = { exports: {} };
    const exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

    const React = require("react");
    const h = React.createElement;
    const { useCallback, useEffect, useRef, useState } = React;

    const PANEL_ID = "silicon-buddy-wrapped";
    const LOCALE_NS = "silicon-buddy-wrapped";
    const RPC_CHANNEL = "/api";
    const RPC_ENDPOINT_PREFIX = "silicon-buddy-wrapped";

    const DICTIONARIES = {
      zh: {
        panel: "硅基搭子总结",
        title: "硅基搭子总结",
        scanBtn: "扫描本机",
        refreshBtn: "重新扫描",
        scanning: "正在扫描 29 端…",
        draftBtn: "让 DSH 搭子执笔",
        exportBtn: "导出离线 HTML",
        copyPathBtn: "复制文件路径",
        demoBtn: "模拟数据体验",
        exitDemoBtn: "返回本机数据",
        remoteWarn: "提示：当前连接的 DSH Host 并非本机回环地址，扫描读取的是远端宿主机的本地日志，而非当前浏览器电脑。",
        pendingDraft: "当前为确定性统计预览，插件 Host 绝不代替你调模型。点击上方「让 DSH 搭子执笔」即可在对话中写出 3 档文风专属文案。",
        privacyTitle: "只读白名单 · 零出网 · 零凭据接触",
        privacyBody: "点击扫描前不会读取任何对话或数据库内容。扫描在独立子进程中执行，仅落盘 ~18 KB 脱敏统计摘要，并在无同源权限的沙箱中预览。",
        detectedSummary: "已探测到 {found}/{total} 款本地 Agent Harness",
        noHarnesses: "当前宿主机未探测到已知 Agent 日志目录，你仍可先体验模拟数据。",
        exportedToast: "已导出离线单文件 HTML（{kb} KB）：{path}",
        copiedPath: "已复制路径",
        copiedPrompt: "已复制执笔指令，请粘贴到 DSH 对话框发送",
        promptWrapped: "用 silicon-buddy-wrapped 跳过扫描，基于已有统计写报告文案。请保留已确认的回信，还没有的话先问我是否需要独立执笔。写好后提醒我刷新「硅基搭子总结」面板，带信的离线版另存。",
        loading: "正在连接硅基搭子本地服务…",
        retry: "重试",
      },
      en: {
        panel: "Silicon Buddy",
        title: "Silicon Buddy Wrapped",
        scanBtn: "Scan Local Harnesses",
        refreshBtn: "Re-scan",
        scanning: "Scanning 29 harnesses…",
        draftBtn: "Draft with DSH Agent",
        exportBtn: "Export Offline HTML",
        copyPathBtn: "Copy File Path",
        demoBtn: "Try Demo Data",
        exitDemoBtn: "Back to Local Data",
        remoteWarn: "Notice: This DSH Host allows remote authorities. Scanning reads local logs on the Host machine, not your browser device.",
        pendingDraft: "Showing deterministic metrics only — the plugin host never calls an LLM. Click \"Draft with DSH Agent\" above to craft your 3-voice narrative in chat.",
        privacyTitle: "Read-Only Whitelist · Zero Outbound Network · Zero Credentials",
        privacyBody: "No logs or databases are read until you explicitly start a scan. Scanning runs in an isolated child process, writes only a ~18 KB redacted metrics summary locally, and previews inside a non-same-origin sandboxed iframe.",
        detectedSummary: "Detected {found}/{total} local Agent Harnesses",
        noHarnesses: "No known local Agent Harness directories were detected on this host. You can still explore with Demo Data.",
        exportedToast: "Exported offline HTML ({kb} KB): {path}",
        copiedPath: "Path copied",
        copiedPrompt: "Prompt copied — paste it into a DSH chat to draft",
        promptWrapped: "Use silicon-buddy-wrapped to write report copy from the existing scan. Preserve an approved letter or offer an independent writer first. Tell me when to refresh Silicon Buddy and save any signed edition separately.",
        loading: "Connecting to local Silicon Buddy service…",
        retry: "Retry",
      },
    };

    function formatMsg(template, vars) {
      if (!vars) return template;
      return String(template).replace(/\{(\w+)\}/g, (_, k) => (k in vars ? String(vars[k]) : ""));
    }

    function BuddyDeskIcon({ size }) {
      const s = size || 16;
      return h(
        "svg",
        {
          width: s,
          height: s,
          viewBox: "0 0 24 24",
          fill: "none",
          stroke: "currentColor",
          strokeWidth: 1.8,
          strokeLinecap: "round",
          strokeLinejoin: "round",
          "aria-hidden": "true",
        },
        h("rect", { x: 3, y: 5, width: 18, height: 12, rx: 3 }),
        h("circle", { cx: 9, cy: 11, r: 1.2, fill: "currentColor", stroke: "none" }),
        h("circle", { cx: 15, cy: 11, r: 1.2, fill: "currentColor", stroke: "none" }),
        h("path", { d: "M9 19h6" }),
        h("path", { d: "M9 5L7.5 3M15 5l1.5-2" })
      );
    }

    function triggerBlobDownload(filename, content) {
      try {
        const blob = new Blob([content], { type: "text/html;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = filename || "agent-wrapped.html";
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
      } catch {
        // Ignore download failures in restricted shells; path copy remains available
      }
    }

    async function copyText(text) {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
      return false;
    }

    function createBuddyDeskPage(ctx, t) {
      return function BuddyDeskPage() {
        const [demoMode, setDemoMode] = useState(false);
        const [status, setStatus] = useState(null);
        const [report, setReport] = useState(null);
        const [loading, setLoading] = useState(true);
        const [scanning, setScanning] = useState(false);
        const [exporting, setExporting] = useState(false);
        const [error, setError] = useState(null);
        const [notice, setNotice] = useState(null);
        const [lastExportPath, setLastExportPath] = useState(null);

        const mountedRef = useRef(true);
        const loadSeqRef = useRef(0);
        const activeAbortRef = useRef(null);

        useEffect(() => {
          mountedRef.current = true;
          return () => {
            mountedRef.current = false;
            loadSeqRef.current += 1;
            if (activeAbortRef.current) {
              activeAbortRef.current.abort();
              activeAbortRef.current = null;
            }
          };
        }, []);

        const isCurrentSeq = useCallback((seq) => mountedRef.current && loadSeqRef.current === seq, []);

        const rpcCall = useCallback(async (endpoint, payload, signal) => {
          const fullEndpoint = `${RPC_ENDPOINT_PREFIX}/${endpoint}`;
          const res = await ctx.connection.rpc.call(RPC_CHANNEL, fullEndpoint, payload || {}, signal);
          if (!res || !res.ok) {
            throw new Error(res?.error?.message || `RPC failed: ${endpoint}`);
          }
          return res.value;
        }, []);

        const loadStatusAndMaybeReport = useCallback(
          async (nextDemo) => {
            if (activeAbortRef.current) {
              activeAbortRef.current.abort();
            }
            const ac = typeof AbortController !== "undefined" ? new AbortController() : null;
            activeAbortRef.current = ac;
            const seq = ++loadSeqRef.current;

            setLoading(true);
            setError(null);
            try {
              const st = await rpcCall("status", {}, ac?.signal);
              if (!isCurrentSeq(seq)) return;
              setStatus(st);

              if (nextDemo || st.hasSummary) {
                const data = await rpcCall("report", { view: "wrapped", demo: nextDemo }, ac?.signal);
                if (!isCurrentSeq(seq)) return;
                setReport(data);
              } else {
                setReport(null);
              }
            } catch (err) {
              if (!isCurrentSeq(seq)) return;
              if (err && err.name === "AbortError") return;
              setError(err instanceof Error ? err.message : String(err));
            } finally {
              if (isCurrentSeq(seq)) {
                setLoading(false);
              }
            }
          },
          [rpcCall, isCurrentSeq]
        );

        useEffect(() => {
          loadStatusAndMaybeReport(demoMode);
        }, [demoMode, loadStatusAndMaybeReport]);

        const onScan = useCallback(async () => {
          const seq = ++loadSeqRef.current;
          if (activeAbortRef.current) {
            activeAbortRef.current.abort();
            activeAbortRef.current = null;
          }
          setScanning(true);
          setError(null);
          setNotice(null);
          try {
            const res = await rpcCall("scan", { mode: "wrapped" });
            if (!mountedRef.current) return;
            if (res?.busy) {
              setNotice(res.message || t("scanning"));
              return;
            }
            if (res?.status) setStatus(res.status);
            setDemoMode(false);
            if (!isCurrentSeq(seq)) return;
            const data = await rpcCall("report", { view: "wrapped", demo: false });
            if (!isCurrentSeq(seq)) return;
            setReport(data);
          } catch (err) {
            if (!mountedRef.current) return;
            setError(err instanceof Error ? err.message : String(err));
          } finally {
            if (mountedRef.current) {
              setScanning(false);
            }
          }
        }, [rpcCall, isCurrentSeq, t]);

        const onDraftInChat = useCallback(async () => {
          const prompt = t("promptWrapped");
          const uiWorkspace = typeof ctx.get === "function" ? ctx.get("uiWorkspace") : ctx.uiWorkspace;
          if (uiWorkspace && typeof uiWorkspace.startSession === "function") {
            uiWorkspace.startSession(void 0, {
              prompt,
              whenDraftExists: "append",
            });
            return;
          }
          const ok = await copyText(prompt);
          if (mountedRef.current) {
            setNotice(ok ? t("copiedPrompt") : prompt);
          }
        }, [t]);

        const onExport = useCallback(async () => {
          const seq = loadSeqRef.current;
          setExporting(true);
          setError(null);
          try {
            const res = await rpcCall("export-html", {
              noLabels: true,
              view: "wrapped",
              demo: demoMode,
            });
            if (!isCurrentSeq(seq)) return;
            setLastExportPath(res.outPath);
            if (res.html) {
              triggerBlobDownload(res.filename || "agent-wrapped.html", res.html);
            }
            setNotice(
              formatMsg(t("exportedToast"), {
                kb: Math.max(1, Math.round((res.bytes || 0) / 1024)),
                path: res.outPath,
              })
            );
          } catch (err) {
            if (!isCurrentSeq(seq)) return;
            setError(err instanceof Error ? err.message : String(err));
          } finally {
            if (mountedRef.current) {
              setExporting(false);
            }
          }
        }, [rpcCall, isCurrentSeq, demoMode, t]);

        const onCopyExportPath = useCallback(async () => {
          if (!lastExportPath) return;
          if ((await copyText(lastExportPath)) && mountedRef.current) {
            setNotice(`${t("copiedPath")}: ${lastExportPath}`);
          }
        }, [lastExportPath, t]);

        const isRemote = Boolean(status?.isRemoteHost || ctx.connection?.isLoopback === false);
        const hasData = Boolean(report?.ready && report?.html);

        const btnBase = {
          display: "inline-flex",
          alignItems: "center",
          gap: "6px",
          padding: "6px 12px",
          borderRadius: "8px",
          fontSize: "13px",
          fontWeight: 500,
          cursor: "pointer",
          border: "1px solid var(--dsw-border-default, rgba(128,128,128,0.28))",
          background: "var(--dsw-bg-secondary, rgba(128,128,128,0.08))",
          color: "var(--dsw-text-primary, inherit)",
        };

        const btnPrimary = {
          ...btnBase,
          background: "var(--dsw-accent, #2563eb)",
          borderColor: "transparent",
          color: "#ffffff",
        };

        return h(
          "div",
          {
            style: {
              display: "flex",
              flexDirection: "column",
              height: "100%",
              width: "100%",
              minHeight: 0,
              boxSizing: "border-box",
              paddingTop: "var(--dsh-frame-top-clearance, 0px)",
              background: "var(--dsw-bg-primary, transparent)",
              color: "var(--dsw-text-primary, inherit)",
            },
          },
          h(
            "header",
            {
              style: {
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "10px",
                padding: "12px 16px",
                paddingLeft: "max(16px, var(--dsh-frame-leading-clearance, 16px))",
                borderBottom: "1px solid var(--dsw-border-default, rgba(128,128,128,0.2))",
              },
            },
            h(
              "div",
              { style: { display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" } },
              h("strong", { style: { fontSize: "15px" } }, t("title"))
            ),
            h(
              "div",
              { style: { display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" } },
              h(
                "button",
                {
                  type: "button",
                  disabled: scanning,
                  onClick: onScan,
                  style: hasData ? btnBase : btnPrimary,
                },
                scanning ? t("scanning") : hasData && !demoMode ? t("refreshBtn") : t("scanBtn")
              ),
              hasData &&
                !demoMode &&
                h(
                  "button",
                  {
                    type: "button",
                    onClick: onDraftInChat,
                    style: btnPrimary,
                  },
                  t("draftBtn")
                ),
              hasData &&
                h(
                  "button",
                  {
                    type: "button",
                    disabled: exporting,
                    onClick: onExport,
                    style: btnBase,
                  },
                  t("exportBtn")
                ),
              lastExportPath &&
                h(
                  "button",
                  {
                    type: "button",
                    onClick: onCopyExportPath,
                    style: btnBase,
                  },
                  t("copyPathBtn")
                ),
              demoMode &&
                h(
                  "button",
                  {
                    type: "button",
                    onClick: () => setDemoMode(false),
                    style: btnBase,
                  },
                  t("exitDemoBtn")
                )
            )
          ),

          isRemote &&
            h(
              "div",
              {
                role: "alert",
                style: {
                  padding: "8px 16px",
                  fontSize: "12.5px",
                  background: "rgba(245, 158, 11, 0.14)",
                  borderBottom: "1px solid rgba(245, 158, 11, 0.35)",
                },
              },
              t("remoteWarn")
            ),

          hasData &&
            !report.isDemo &&
            !report.hasNarrative &&
            h(
              "div",
              {
                style: {
                  padding: "8px 16px",
                  fontSize: "12.5px",
                  background: "rgba(37, 99, 235, 0.1)",
                  borderBottom: "1px solid rgba(37, 99, 235, 0.25)",
                },
              },
              t("pendingDraft")
            ),

          (notice || error) &&
            h(
              "div",
              {
                style: {
                  padding: "8px 16px",
                  fontSize: "12.5px",
                  background: error ? "rgba(239, 68, 68, 0.12)" : "rgba(16, 185, 129, 0.12)",
                  borderBottom: "1px solid rgba(128, 128, 128, 0.2)",
                  wordBreak: "break-all",
                },
              },
              error || notice
            ),

          loading && !hasData
            ? h(
                "div",
                { style: { padding: "32px 24px", fontSize: "14px", opacity: 0.75 } },
                t("loading")
              )
            : hasData
              ? h("iframe", {
                  key: `${report.view}-${report.isDemo ? "demo" : "live"}-${report.hasNarrative ? "n" : "p"}`,
                  title: t("title"),
                  srcDoc: report.html,
                  sandbox: "allow-scripts allow-downloads",
                  style: {
                    flex: "1 1 auto",
                    width: "100%",
                    height: "100%",
                    border: "none",
                    background: "#ffffff",
                  },
                })
              : h(
                  "div",
                  {
                    style: {
                      flex: "1 1 auto",
                      overflow: "auto",
                      padding: "32px 24px",
                      maxWidth: "760px",
                    },
                  },
                  h("h2", { style: { margin: "0 0 8px", fontSize: "18px" } }, t("privacyTitle")),
                  h(
                    "p",
                    { style: { margin: "0 0 18px", fontSize: "13.5px", lineHeight: 1.6, opacity: 0.85 } },
                    t("privacyBody")
                  ),
                  status &&
                    h(
                      "div",
                      {
                        style: {
                          padding: "14px 16px",
                          borderRadius: "10px",
                          marginBottom: "18px",
                          border: "1px solid var(--dsw-border-default, rgba(128,128,128,0.22))",
                          background: "var(--dsw-bg-secondary, rgba(128,128,128,0.05))",
                        },
                      },
                      h(
                        "div",
                        { style: { fontWeight: 600, marginBottom: "10px", fontSize: "13.5px" } },
                        status.detectedCount > 0
                          ? formatMsg(t("detectedSummary"), {
                              found: status.detectedCount,
                              total: status.totalHarnesses,
                            })
                          : t("noHarnesses")
                      ),
                      status.detectedHarnesses?.length > 0 &&
                        h(
                          "div",
                          { style: { display: "flex", flexWrap: "wrap", gap: "8px" } },
                          status.detectedHarnesses.map((item) =>
                            h(
                              "span",
                              {
                                key: item.id,
                                style: {
                                  fontSize: "12px",
                                  padding: "3px 9px",
                                  borderRadius: "999px",
                                  border: "1px solid var(--dsw-border-default, rgba(128,128,128,0.28))",
                                },
                              },
                              `${item.name} (${item.fileCount})`
                            )
                          )
                        )
                    ),
                  h(
                    "div",
                    { style: { display: "flex", gap: "10px", flexWrap: "wrap" } },
                    h(
                      "button",
                      { type: "button", disabled: scanning, onClick: onScan, style: btnPrimary },
                      scanning ? t("scanning") : t("scanBtn")
                    ),
                    h(
                      "button",
                      { type: "button", onClick: () => setDemoMode(true), style: btnBase },
                      t("demoBtn")
                    ),
                    error &&
                      h(
                        "button",
                        {
                          type: "button",
                          onClick: () => loadStatusAndMaybeReport(demoMode),
                          style: btnBase,
                        },
                        t("retry")
                      )
                  )
                )
        );
      };
    }

    const inject = ["slots", "locale", "connection"];

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(LOCALE_NS, DICTIONARIES), "silicon-buddy-wrapped: locale");
      const t = ctx.locale.bind(LOCALE_NS);
      const Page = createBuddyDeskPage(ctx, t);

      ctx.effect(
        () =>
          ctx.slots.inject("main", () =>
            ctx.slots.register(
              {
                name: "main",
                key: PANEL_ID,
                locale: LOCALE_NS,
              },
              Page
            )
          ),
        "silicon-buddy-wrapped: main panel"
      );

      ctx.effect(
        () =>
          ctx.slots.inject("sidebar.panellist", () =>
            ctx.slots.register(
              {
                name: "sidebar.panellist",
                id: PANEL_ID,
                order: 35,
                locale: LOCALE_NS,
                label: () => t("panel"),
              },
              BuddyDeskIcon
            )
          ),
        "silicon-buddy-wrapped: sidebar entry"
      );
    }

    exports.apply = apply;
    exports.inject = inject;
    exports.__test = { createBuddyDeskPage, DICTIONARIES, RPC_CHANNEL, RPC_ENDPOINT_PREFIX };
    return module.exports;
  },
});
