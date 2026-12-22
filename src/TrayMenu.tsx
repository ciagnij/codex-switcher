import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  ExternalLink,
  Power,
  RefreshCw,
  Share2,
  Sparkles,
  Zap,
} from "lucide-react";
import type {
  AccountInfo,
  AccountUsageStats,
  CodexProcessInfo,
  DockDisplayMode,
  UsageInfo,
} from "./types";
import { invokeBackend, isTauriRuntime } from "./lib/platform";
import {
  AUTO_WARMUP_ALL_CHANGED_EVENT,
  readAutoWarmupAllEnabled,
  writeAutoWarmupAllEnabled,
} from "./lib/autoWarmup";

const TRAY_REFRESH_EVENT = "tray-refresh";
const ACCOUNTS_CHANGED_EVENT = "accounts-changed";
const SWITCH_ACCOUNT_BLOCKED_EVENT = "switch-account-blocked";
const CODEX_RUNNING_PREFIX = "Cannot switch accounts while";

function formatError(err: unknown): string {
  if (!err) return "Unknown error";
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === "string") return err;
  try {
    return JSON.stringify(err);
  } catch {
    return "Unknown error";
  }
}

function formatPlan(plan: string | null): string | null {
  const trimmed = plan?.trim();
  if (!trimmed) return null;
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

function formatResetAt(resetAt: number | null | undefined): string | null {
  if (!resetAt) return null;
  const diff = resetAt - Math.floor(Date.now() / 1000);
  if (diff <= 0) return "now";
  if (diff < 60) return `${diff}s`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m`;
  if (diff < 86_400) {
    return `${Math.floor(diff / 3600)}h ${Math.floor((diff % 3600) / 60)}m`;
  }
  return `${Math.floor(diff / 86_400)}d ${Math.floor((diff % 86_400) / 3600)}h`;
}

function formatTokens(tokens: number | null | undefined): string {
  if (tokens === null || tokens === undefined || !Number.isFinite(tokens)) return "--";
  const abs = Math.abs(tokens);
  if (abs >= 1_000_000_000) return `${(tokens / 1_000_000_000).toFixed(1)}B`;
  if (abs >= 1_000_000) return `${(tokens / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${(tokens / 1_000).toFixed(1)}K`;
  return `${tokens}`;
}

function dayKey(offset: number): string {
  const date = new Date();
  date.setDate(date.getDate() - offset);
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function sumDailyTokens(stats: AccountUsageStats, days: number): number {
  const keys = new Set(Array.from({ length: days }, (_, index) => dayKey(index)));
  return stats.daily.reduce((total, day) => (keys.has(day.date) ? total + day.tokens : total), 0);
}

function retainUsageForAccounts(
  usageById: Record<string, UsageInfo>,
  accounts: AccountInfo[]
): Record<string, UsageInfo> {
  return Object.fromEntries(
    accounts.flatMap((account) =>
      usageById[account.id] ? [[account.id, usageById[account.id]]] : []
    )
  );
}

function scoreAccount(usage: UsageInfo | undefined): number {
  if (!usage || usage.error) return -1;
  const primary =
    usage.primary_used_percent != null ? Math.max(0, 100 - usage.primary_used_percent) : 50;
  const secondary =
    usage.secondary_used_percent != null ? Math.max(0, 100 - usage.secondary_used_percent) : 50;
  return primary * 1000 + secondary;
}

function windowColor(label: "5h" | "Weekly", remaining: number): { bar: string; text: string } {
  if (remaining <= 10) return { bar: "#dc2626", text: "#b91c1c" };
  if (remaining <= 30) return { bar: "#d97706", text: "#b45309" };
  return label === "5h"
    ? { bar: "#d85680", text: "#351e2b" }
    : { bar: "#9976c7", text: "#351e2b" };
}

function TrayMenu() {
  const [accounts, setAccounts] = useState<AccountInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [switchingId, setSwitchingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [usageById, setUsageById] = useState<Record<string, UsageInfo>>({});
  const [statsById, setStatsById] = useState<Record<string, AccountUsageStats>>({});
  const [refreshing, setRefreshing] = useState(false);
  const [codexRunning, setCodexRunning] = useState(false);
  const [autoWarmupAllEnabled, setAutoWarmupAllEnabled] = useState(readAutoWarmupAllEnabled);
  const [dockDisplayMode, setDockDisplayMode] = useState<DockDisplayMode | null>(null);

  const loadUsage = useCallback(async (list: AccountInfo[]) => {
    await Promise.all(
      list.map(async (account) => {
        try {
          const usage = await invokeBackend<UsageInfo>("get_usage", {
            accountId: account.id,
          });
          setUsageById((prev) => ({ ...prev, [account.id]: usage }));
        } catch (err) {
          setUsageById((prev) => ({
            ...prev,
            [account.id]: {
              account_id: account.id,
              plan_type: account.plan_type,
              primary_used_percent: null,
              primary_window_minutes: null,
              primary_resets_at: null,
              secondary_used_percent: null,
              secondary_window_minutes: null,
              secondary_resets_at: null,
              has_credits: null,
              unlimited_credits: null,
              credits_balance: null,
              error: formatError(err),
            },
          }));
        }
      })
    );
  }, []);

  const loadActiveStats = useCallback(async (list: AccountInfo[]) => {
    const active = list.find((account) => account.is_active);
    if (!active) return;

    try {
      const stats = await invokeBackend<AccountUsageStats>("get_account_usage_stats", {
        accountId: active.id,
      });
      setStatsById((prev) => ({ ...prev, [active.id]: stats }));
    } catch {
      // Keep tray responsive even if stats fail.
    }
  }, []);

  const loadProcesses = useCallback(async () => {
    try {
      const info = await invokeBackend<CodexProcessInfo>("check_codex_processes");
      setCodexRunning(info.count > 0);
    } catch {
      setCodexRunning(false);
    }
  }, []);

  const loadDockDisplayMode = useCallback(async () => {
    try {
      const mode = await invokeBackend<DockDisplayMode | null>("get_dock_display_mode");
      setDockDisplayMode(mode);
    } catch {
      setDockDisplayMode(null);
    }
  }, []);

  const load = useCallback(async () => {
    try {
      void loadDockDisplayMode();
      void loadProcesses();
      const list = await invokeBackend<AccountInfo[]>("list_accounts");
      setAccounts(list);
      setUsageById((prev) => retainUsageForAccounts(prev, list));
      setError(null);
      void loadUsage(list);
      void loadActiveStats(list);
    } catch (err) {
      setError(formatError(err));
    } finally {
      setLoading(false);
    }
  }, [loadActiveStats, loadDockDisplayMode, loadProcesses, loadUsage]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      void loadProcesses();
      const list = await invokeBackend<AccountInfo[]>("list_accounts");
      setAccounts(list);
      setUsageById((prev) => retainUsageForAccounts(prev, list));
      setError(null);
      await Promise.all([loadUsage(list), loadActiveStats(list)]);
    } catch (err) {
      setError(formatError(err));
    } finally {
      setRefreshing(false);
    }
  }, [loadActiveStats, loadProcesses, loadUsage]);

  const handleAutoWarmupToggle = useCallback(async () => {
    const next = !autoWarmupAllEnabled;
    setAutoWarmupAllEnabled(next);
    try {
      if (isTauriRuntime()) {
        await invokeBackend("set_auto_warmup_config", { enabledAll: next });
      }
      writeAutoWarmupAllEnabled(next);
      if (isTauriRuntime()) {
        const { emit } = await import("@tauri-apps/api/event");
        await emit(AUTO_WARMUP_ALL_CHANGED_EVENT, next);
      }
    } catch (err) {
      setAutoWarmupAllEnabled(!next);
      setError(formatError(err));
    }
  }, [autoWarmupAllEnabled]);

  const handleDockDisplayMode = useCallback(
    async (mode: DockDisplayMode) => {
      const previous = dockDisplayMode;
      setDockDisplayMode(mode);
      try {
        const next = await invokeBackend<DockDisplayMode | null>("set_dock_display_mode", {
          mode,
        });
        setDockDisplayMode(next);
      } catch (err) {
        setDockDisplayMode(previous);
        setError(formatError(err));
      }
    },
    [dockDisplayMode]
  );

  // Load immediately on mount so the popup never opens blank or stuck on "No accounts configured".
  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let unlistenRefresh: (() => void) | undefined;
    let unlistenChanged: (() => void) | undefined;
    let unlistenAutoWarmup: (() => void) | undefined;

    void (async () => {
      const { listen } = await import("@tauri-apps/api/event");
      unlistenRefresh = await listen(TRAY_REFRESH_EVENT, () => {
        setAutoWarmupAllEnabled(readAutoWarmupAllEnabled());
        void load();
      });
      unlistenChanged = await listen(ACCOUNTS_CHANGED_EVENT, () => void load());
      unlistenAutoWarmup = await listen<boolean>(
        AUTO_WARMUP_ALL_CHANGED_EVENT,
        ({ payload }) => {
          if (typeof payload === "boolean") {
            setAutoWarmupAllEnabled(payload);
          }
        }
      );
    })();

    return () => {
      unlistenRefresh?.();
      unlistenChanged?.();
      unlistenAutoWarmup?.();
    };
  }, [load]);

  const handleSwitch = useCallback(async (account: AccountInfo) => {
    if (account.is_active) {
      void invokeBackend("hide_tray_window");
      return;
    }
    try {
      setSwitchingId(account.id);
      setError(null);
      await invokeBackend("switch_account", { accountId: account.id });
      const { emit } = await import("@tauri-apps/api/event");
      await emit(ACCOUNTS_CHANGED_EVENT);
      void invokeBackend("hide_tray_window");
    } catch (err) {
      const message = formatError(err);
      if (message.startsWith(CODEX_RUNNING_PREFIX)) {
        const { emit } = await import("@tauri-apps/api/event");
        await emit(SWITCH_ACCOUNT_BLOCKED_EVENT, {
          accountId: account.id,
          error: message,
        });
        void invokeBackend("open_main_window");
        return;
      }
      setError(message);
    } finally {
      setSwitchingId(null);
    }
  }, []);

  const handleCopyShareToken = useCallback(
    async (e: React.MouseEvent, account: AccountInfo) => {
      e.stopPropagation();
      try {
        const token = await invokeBackend<string>("export_account_share_token", {
          accountId: account.id,
        });
        await navigator.clipboard.writeText(token);
        setCopiedId(account.id);
        setError(null);
        window.setTimeout(() => {
          setCopiedId((current) => (current === account.id ? null : current));
        }, 1600);
      } catch (err) {
        setError(formatError(err));
      }
    },
    []
  );

  const activeAccount = useMemo(
    () => accounts.find((a) => a.is_active) ?? null,
    [accounts]
  );

  const otherAccounts = useMemo(
    () =>
      accounts
        .filter((a) => !a.is_active)
        .sort((a, b) => scoreAccount(usageById[b.id]) - scoreAccount(usageById[a.id])),
    [accounts, usageById]
  );

  const bestCandidate = useMemo(() => {
    const candidate = otherAccounts[0];
    if (!candidate) return null;
    const score = scoreAccount(usageById[candidate.id]);
    if (score < 0) return null;
    return candidate;
  }, [otherAccounts, usageById]);

  const renderBars = (account: AccountInfo, compact: boolean) => {
    const usage = usageById[account.id];
    if (!usage) {
      return account.email ? (
        <span className="block truncate text-[11px] text-[#715769]">{account.email}</span>
      ) : null;
    }
    if (usage.error) {
      return (
        <span className="block truncate text-[11px] font-medium text-[#a63652]">
          Usage unavailable
        </span>
      );
    }

    const windows = (
      [
        {
          label: "5h" as const,
          used: usage.primary_used_percent,
          resetAt: usage.primary_resets_at,
        },
        {
          label: "Weekly" as const,
          used: usage.secondary_used_percent,
          resetAt: usage.secondary_resets_at,
        },
      ] as const
    ).filter((w) => w.used != null);

    if (windows.length === 0) return null;

    return (
      <span className={compact ? "mt-1.5 block space-y-1.5" : "mt-2 block space-y-2"}>
        {windows.map((w) => {
          const remaining = Math.max(0, 100 - (w.used ?? 0));
          const tone = windowColor(w.label, remaining);
          const reset = formatResetAt(w.resetAt);
          return (
            <span key={w.label} className="block">
              <span className="flex items-center justify-between text-[10px] leading-tight">
                <span className="flex items-center gap-1.5 text-[#715769]">
                  <span className="font-semibold text-[#351e2b]">{w.label}</span>
                  {reset && (
                    <span>{reset === "now" ? "resets now" : `in ${reset}`}</span>
                  )}
                </span>
                <span className="font-bold" style={{ color: tone.text }}>
                  {remaining.toFixed(0)}%
                </span>
              </span>
              <span className="mt-0.5 block h-1.5 w-full overflow-hidden rounded-full bg-[#f1dee5]">
                <span
                  className="block h-full rounded-full transition-all"
                  style={{
                    width: `${Math.min(remaining, 100)}%`,
                    background: tone.bar,
                  }}
                />
              </span>
            </span>
          );
        })}
      </span>
    );
  };

  return (
    <div
      className="flex h-screen w-screen flex-col overflow-hidden rounded-2xl border border-[#ecd4dc] bg-[#ffeaef] text-[#351e2b] shadow-2xl"
      style={{ fontFamily: '"Manrope Variable", "Segoe UI", sans-serif' }}
    >
      {/* Header */}
      <div className="flex items-center gap-2 border-b border-[#eecdd6] bg-[#fffbfc]/80 px-3 py-2.5 backdrop-blur">
        <img
          src="/kitten.png"
          alt="Codex Switcher"
          className="h-6 w-6 shrink-0 rounded-lg object-cover"
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-[13px] font-extrabold tracking-tight text-[#351e2b]">
              Codex Switcher
            </span>
            <span className="rounded-md bg-[#f7d8e2] px-1.5 py-0.5 text-[10px] font-bold text-[#87435e]">
              {accounts.length}
            </span>
          </div>
          <div className="flex items-center gap-1 text-[10px] font-semibold text-[#715769]">
            <span
              className="inline-block h-1.5 w-1.5 rounded-full"
              style={{ background: codexRunning ? "#31c694" : "#b89ca8" }}
            />
            <span>{codexRunning ? "Codex running" : "Codex idle"}</span>
          </div>
        </div>
        <button
          onClick={() => void handleAutoWarmupToggle()}
          disabled={accounts.length === 0}
          title={
            autoWarmupAllEnabled
              ? "Disable auto warm-up for all accounts"
              : "Enable auto warm-up for all accounts"
          }
          className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-bold transition-colors disabled:opacity-50 ${
            autoWarmupAllEnabled
              ? "bg-[#e3f7ef] text-[#076444] hover:bg-[#d1f0e3]"
              : "bg-[#f7eaf0] text-[#715769] hover:bg-[#f0dbe4]"
          }`}
        >
          <Zap size={11} />
          <span>{autoWarmupAllEnabled ? "Auto on" : "Auto off"}</span>
        </button>
        <button
          onClick={() => void handleRefresh()}
          disabled={refreshing}
          title="Refresh usage"
          className="flex h-7 w-7 items-center justify-center rounded-lg text-[#715769] transition-colors hover:bg-[#f9d5e0] hover:text-[#351e2b] disabled:opacity-50"
        >
          <RefreshCw size={13} className={refreshing ? "animate-spin" : ""} />
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 space-y-2 overflow-y-auto p-2.5">
        {loading ? (
          <div className="flex h-full items-center justify-center text-xs font-semibold text-[#715769]">
            Loading accounts...
          </div>
        ) : accounts.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[#e5c4cf] bg-[#fffbfc]/70 px-4 py-8 text-center">
            <span className="text-xs font-semibold text-[#715769]">
              No accounts yet
            </span>
            <button
              onClick={() => void invokeBackend("open_main_window")}
              className="rounded-lg bg-[#a32b59] px-3 py-1.5 text-[11px] font-bold text-white transition-opacity hover:opacity-90"
            >
              Add an account
            </button>
          </div>
        ) : (
          <>
            {/* Active Account */}
            {activeAccount && (
              <div
                onClick={() => void handleSwitch(activeAccount)}
                className="cursor-pointer rounded-xl border border-[#ecd4dc] bg-[#fffbfc] p-3 shadow-[0_4px_14px_#9f33540a] transition-colors hover:border-[#dfb5c4]"
              >
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-[10px] font-bold text-[#076444]">
                      <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#31c694]" />
                      <span>Active account</span>
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5">
                      <span className="truncate text-[13px] font-extrabold text-[#351e2b]">
                        {activeAccount.name}
                      </span>
                      {formatPlan(activeAccount.plan_type) && (
                        <span className="shrink-0 rounded-md bg-[#e6f7f0] px-1.5 py-0.5 text-[9px] font-bold text-[#076444]">
                          {formatPlan(activeAccount.plan_type)}
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    onClick={(e) => void handleCopyShareToken(e, activeAccount)}
                    title="Copy share token"
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#f7eaf0] text-[#715769] transition-colors hover:bg-[#f0d6e1] hover:text-[#a32b59]"
                  >
                    {copiedId === activeAccount.id ? (
                      <Check size={12} className="text-[#076444]" />
                    ) : (
                      <Share2 size={12} />
                    )}
                  </button>
                </div>

                {renderBars(activeAccount, false)}

                {statsById[activeAccount.id]?.available && (
                  <div className="mt-2.5 grid grid-cols-2 gap-1.5">
                    <div className="rounded-lg bg-[#fff2f6] px-2 py-1 text-[10px]">
                      <span className="block font-extrabold text-[#351e2b]">
                        {formatTokens(sumDailyTokens(statsById[activeAccount.id], 1))}
                      </span>
                      <span className="text-[#715769]">today</span>
                    </div>
                    <div className="rounded-lg bg-[#fff2f6] px-2 py-1 text-[10px]">
                      <span className="block font-extrabold text-[#351e2b]">
                        {formatTokens(sumDailyTokens(statsById[activeAccount.id], 7))}
                      </span>
                      <span className="text-[#715769]">last 7 days</span>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Quick switch to best */}
            {bestCandidate && (
              <button
                onClick={() => void handleSwitch(bestCandidate)}
                disabled={switchingId !== null}
                className="flex w-full items-center justify-between rounded-xl bg-[#a32b59] px-3 py-2 text-left text-xs font-bold text-white shadow-sm transition-opacity hover:opacity-90 disabled:opacity-60"
              >
                <span className="flex items-center gap-1.5 truncate">
                  <Sparkles size={13} className="shrink-0" />
                  <span className="truncate">Switch to best: {bestCandidate.name}</span>
                </span>
                {usageById[bestCandidate.id]?.primary_used_percent != null && (
                  <span className="ml-2 shrink-0 rounded-md bg-white/20 px-1.5 py-0.5 text-[10px]">
                    {Math.max(0, 100 - (usageById[bestCandidate.id].primary_used_percent ?? 0)).toFixed(0)}%
                  </span>
                )}
              </button>
            )}

            {/* Other accounts */}
            {otherAccounts.length > 0 && (
              <div className="space-y-1.5 pt-0.5">
                <div className="px-1 text-[10px] font-bold uppercase tracking-wider text-[#87435e]">
                  Switch account ({otherAccounts.length})
                </div>
                {otherAccounts.map((account) => {
                  const plan = formatPlan(account.plan_type);
                  return (
                    <div
                      key={account.id}
                      onClick={() => {
                        if (switchingId === null) void handleSwitch(account);
                      }}
                      className={`group cursor-pointer rounded-xl border border-[#ecd4dc] bg-[#fffbfc]/90 px-2.5 py-2 transition-all hover:border-[#dfb5c4] hover:bg-[#fffbfc] ${
                        switchingId !== null ? "opacity-60" : ""
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <span className="min-w-0 flex-1 truncate text-xs font-bold text-[#351e2b]">
                          {account.name}
                        </span>
                        {plan && (
                          <span className="shrink-0 rounded-md bg-[#f7d8e2] px-1.5 py-0.5 text-[9px] font-bold text-[#87435e]">
                            {plan}
                          </span>
                        )}
                        <button
                          onClick={(e) => void handleCopyShareToken(e, account)}
                          title="Copy share token"
                          className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[#8b6d7b] transition-colors hover:bg-[#f7eaf0] hover:text-[#a32b59]"
                        >
                          {copiedId === account.id ? (
                            <Check size={11} className="text-[#076444]" />
                          ) : (
                            <Share2 size={11} />
                          )}
                        </button>
                      </div>
                      {renderBars(account, true)}
                      {switchingId === account.id && (
                        <span className="mt-1 block text-[10px] font-semibold text-[#a32b59]">
                          Switching...
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      {error && (
        <div className="border-t border-[#eecdd6] bg-[#fff0f3] px-3 py-1.5 text-[11px] font-medium text-[#a63652]">
          {error}
        </div>
      )}

      {dockDisplayMode && (
        <div className="flex items-center gap-1 border-t border-[#eecdd6] bg-[#fffbfc]/60 px-2.5 py-1.5">
          <span className="mr-auto text-[10px] font-bold text-[#715769]">Dock</span>
          <button
            onClick={() => void handleDockDisplayMode("show_in_dock")}
            className={`rounded-md px-2 py-0.5 text-[10px] font-bold transition-colors ${
              dockDisplayMode === "show_in_dock"
                ? "bg-[#a32b59] text-white"
                : "bg-[#f7eaf0] text-[#715769] hover:bg-[#ecd4dc]"
            }`}
          >
            Show
          </button>
          <button
            onClick={() => void handleDockDisplayMode("menu_bar_only")}
            className={`rounded-md px-2 py-0.5 text-[10px] font-bold transition-colors ${
              dockDisplayMode === "menu_bar_only"
                ? "bg-[#a32b59] text-white"
                : "bg-[#f7eaf0] text-[#715769] hover:bg-[#ecd4dc]"
            }`}
          >
            Tray only
          </button>
        </div>
      )}

      {/* Footer */}
      <div className="flex items-center gap-1.5 border-t border-[#eecdd6] bg-[#fffbfc]/80 p-2">
        <button
          onClick={() => void invokeBackend("open_main_window")}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#f7d8e2] px-3 py-1.5 text-xs font-bold text-[#87435e] transition-colors hover:bg-[#f2c6d4]"
        >
          <ExternalLink size={12} />
          <span>Open app</span>
        </button>
        <button
          onClick={() => void invokeBackend("quit_app")}
          title="Quit Codex Switcher"
          className="flex items-center gap-1 rounded-xl bg-[#f7eaf0] px-2.5 py-1.5 text-xs font-bold text-[#715769] transition-colors hover:bg-[#fde2e8] hover:text-[#a63652]"
        >
          <Power size={12} />
          <span>Quit</span>
        </button>
      </div>
    </div>
  );
}

export default TrayMenu;
