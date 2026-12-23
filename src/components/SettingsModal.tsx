import { useCallback, useEffect, useRef, useState } from "react";
import type { DesktopReopenPreference } from "../lib/desktopReopen";
import type { CodexClosePreference } from "../lib/codexClosePreference";

import { invokeBackend, isTauriRuntime } from "../lib/platform";
import type { DockDisplayMode } from "../types";
import { CHECK_FOR_UPDATES_EVENT } from "./UpdateChecker";

type TrayDisplayMode = "icon_and_session" | "active_usage_text" | "hidden";
interface DisplaySettings {
  tray_display_mode: TrayDisplayMode;
  dock_display_mode: DockDisplayMode | null;
}

interface SettingsModalProps {
  reopenPreference: DesktopReopenPreference;
  onReopenPreferenceChange: (value: DesktopReopenPreference) => void;
  closePreference: CodexClosePreference;
  onClosePreferenceChange: (value: CodexClosePreference) => void;
  autoResumeSessions: boolean;
  onAutoResumeSessionsChange: (value: boolean) => void;
  autoSwitchEnabled: boolean;
  onAutoSwitchEnabledChange: (value: boolean) => void;
  onClose: () => void;
}

export function SettingsModal({
  reopenPreference,
  onReopenPreferenceChange,
  closePreference,
  onClosePreferenceChange,
  autoResumeSessions,
  onAutoResumeSessionsChange,
  autoSwitchEnabled,
  onAutoSwitchEnabledChange,
  onClose,
}: SettingsModalProps) {
  const [displaySettings, setDisplaySettings] = useState<DisplaySettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [appVersion, setAppVersion] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);
  const desktop = isTauriRuntime();

  useEffect(() => {
    if (!desktop) return;
    let active = true;
    void import("@tauri-apps/api/app")
      .then(({ getVersion }) => getVersion())
      .then((version) => {
        if (active) setAppVersion(version);
      })
      .catch((err) => console.error("Failed to read app version:", err));
    return () => {
      active = false;
    };
  }, [desktop]);

  const loadDisplaySettings = useCallback(async () => {
    const currentRequest = ++requestId.current;
    try {
      const settings = await invokeBackend<DisplaySettings>("get_display_settings");
      if (currentRequest === requestId.current) {
        setDisplaySettings(settings);
        setError(null);
      }
    } catch (err) {
      if (currentRequest === requestId.current) setError(String(err));
    }
  }, []);

  useEffect(() => {
    if (!desktop) return;
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void import("@tauri-apps/api/event")
      .then(async ({ listen }) => {
        const stop = await listen("app-settings-changed", () => {
          void loadDisplaySettings();
        });
        if (disposed) stop();
        else {
          unlisten = stop;
          void loadDisplaySettings();
        }
      })
      .catch((err) => {
        if (!disposed) setError(String(err));
      });
    return () => {
      disposed = true;
      requestId.current += 1;
      unlisten?.();
    };
  }, [desktop, loadDisplaySettings]);

  const changeDisplaySetting = async (command: string, mode: string) => {
    setSaving(true);
    setError(null);
    try {
      await invokeBackend(command, { mode });
      // Changing tray visibility can also adjust the Dock mode, and vice versa.
      await loadDisplaySettings();
    } catch (err) {
      requestId.current += 1;
      setError(String(err));
    } finally {
      setSaving(false);
    }
  };

  const selectClassName =
    "w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 disabled:opacity-50";

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        className="bg-white border border-gray-200 rounded-2xl w-full max-w-md mx-4 shadow-xl"
      >
        <div className="p-5 border-b border-gray-100">
          <h2 id="settings-title" className="text-lg font-semibold text-gray-900">
            Settings
          </h2>
        </div>
        <div className="p-5 space-y-3 max-h-[65vh] overflow-y-auto">
          {desktop && (
            <>
              {displaySettings ? (
                <>
                  <label
                    htmlFor="tray-display-mode"
                    className="block text-sm font-medium text-gray-900"
                  >
                    Tray
                  </label>
                  <select
                    id="tray-display-mode"
                    value={displaySettings.tray_display_mode}
                    disabled={saving}
                    onChange={(event) =>
                      void changeDisplaySetting("set_tray_display_mode", event.target.value)
                    }
                    className={selectClassName}
                  >
                    <option value="icon_and_session">Icon + Session</option>
                    <option value="active_usage_text">Hourly + Weekly</option>
                    <option value="hidden">Hidden</option>
                  </select>
                  {displaySettings.dock_display_mode !== null && (
                    <>
                      <label
                        htmlFor="dock-display-mode"
                        className="block text-sm font-medium text-gray-900"
                      >
                        Dock Icon
                      </label>
                      <select
                        id="dock-display-mode"
                        value={displaySettings.dock_display_mode}
                        disabled={saving}
                        onChange={(event) =>
                          void changeDisplaySetting("set_dock_display_mode", event.target.value)
                        }
                        className={selectClassName}
                      >
                        <option value="show_in_dock">Show in Dock</option>
                        <option value="menu_bar_only">Menu Bar Only</option>
                      </select>
                      <p className="text-xs text-gray-500">
                        At least one of the Dock or tray icons stays visible so you can reopen Codex Switcher.
                      </p>
                    </>
                  )}
                </>
              ) : (
                !error && (
                  <p className="text-sm text-gray-500">Loading display settings...</p>
                )
              )}
              {error && (
                <p role="alert" className="text-sm text-red-600">
                  Could not update display settings: {error}
                </p>
              )}
              <div className="border-t border-gray-100" />
            </>
          )}
          <div className="flex items-center justify-between gap-2 rounded-lg bg-[#fff2f6] px-3 py-2">
            <p className="text-xs text-gray-600">
              Codex Switcher {appVersion ?? ""}
            </p>
            {desktop && (
              <button
                type="button"
                onClick={() => {
                  window.dispatchEvent(new CustomEvent(CHECK_FOR_UPDATES_EVENT));
                  onClose();
                }}
                className="rounded-md bg-[#a32b59] px-2.5 py-1 text-xs font-semibold text-white hover:opacity-90"
              >
                Check for updates
              </button>
            )}
          </div>
          <label
            htmlFor="codex-close-preference"
            className="block text-sm font-medium text-gray-900"
          >
            Codex close method
          </label>
          <select
            id="codex-close-preference"
            value={closePreference}
            onChange={(event) => onClosePreferenceChange(event.target.value as CodexClosePreference)}
            className={selectClassName}
          >
            <option value="ask">Ask every time</option>
            <option value="graceful">Gracefully close</option>
            <option value="force">Force close</option>
          </select>
          <p className="text-sm text-gray-500">
            Graceful close lets Codex finish cleanup. Force close stops it immediately and may lose unsaved
            work.
          </p>
          <label
            htmlFor="desktop-reopen-preference"
            className="block text-sm font-medium text-gray-900"
          >
            Reopen Codex after close
          </label>
          <select
            id="desktop-reopen-preference"
            value={reopenPreference}
            onChange={(event) => onReopenPreferenceChange(event.target.value as DesktopReopenPreference)}
            className={selectClassName}
          >
            <option value="ask">Ask every time</option>
            <option value="always">Reopen desktop app</option>
            <option value="never">Keep closed</option>
          </select>
          <p className="text-sm text-gray-500">
            Applies to detected Codex desktop apps on macOS and Windows. When switching accounts, the app
            reopens after the switch succeeds.
          </p>
          <label className="flex items-center gap-2 text-sm font-medium text-gray-900">
            <input
              type="checkbox"
              checked={autoResumeSessions}
              onChange={(event) => onAutoResumeSessionsChange(event.target.checked)}
              className="h-4 w-4 accent-orange-600"
            />
            Auto-resume interrupted conversations after switching
          </label>
          <p className="text-xs text-gray-500">
            Continues quota-stopped or interrupted desktop chats after switching.
          </p>
          <label className="flex items-start gap-2 text-sm font-medium text-gray-900">
            <input
              type="checkbox"
              checked={autoSwitchEnabled}
              onChange={(event) => onAutoSwitchEnabledChange(event.target.checked)}
              disabled={!desktop}
              className="mt-0.5 h-4 w-4 shrink-0 accent-orange-600"
            />
            Auto-switch when the active account runs out of quota
          </label>
          <p className="text-xs text-gray-500">
            Checks every minute and switches to the next ChatGPT account with quota. May interrupt VS Code or Antigravity extensions; pauses 5m after a switch or error.
          </p>
        </div>
        <div className="flex justify-end p-5 border-t border-gray-100">
          <button
            onClick={onClose}
            disabled={saving}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700 disabled:opacity-50"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
