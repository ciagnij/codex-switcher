import { useState, useEffect, useCallback, useRef } from "react";
import { isTauriRuntime, openExternalUrl } from "../lib/platform";

export const CHECK_FOR_UPDATES_EVENT = "codex-switcher:check-for-updates";
const UPDATE_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;
const LATEST_RELEASE_API = "https://api.github.com/repos/ciagnij/codex-switcher/releases/latest";

type ReleaseInfo = {
  tag: string;
  version: string;
  downloadUrl: string;
  htmlUrl: string;
};

type UpdateStatus =
  | { kind: "idle" }
  | { kind: "checking"; manual: boolean }
  | { kind: "up-to-date" }
  | { kind: "available"; release: ReleaseInfo }
  | { kind: "error"; message: string };

function normalizeVersion(tag: string): string {
  return tag.trim().replace(/^v/i, "").split("-")[0] ?? "";
}

function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map((n) => parseInt(n, 10) || 0);
  const pb = b.split(".").map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i += 1) {
    const da = pa[i] ?? 0;
    const db = pb[i] ?? 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}

export function UpdateChecker() {
  const [status, setStatus] = useState<UpdateStatus>({ kind: "idle" });
  const [dismissed, setDismissed] = useState(false);
  const checkInFlightRef = useRef(false);
  const manualRequestedRef = useRef(false);

  const checkForUpdate = useCallback(async (manual = false) => {
    if (!isTauriRuntime()) return;

    if (manual) {
      manualRequestedRef.current = true;
      setDismissed(false);
      setStatus({ kind: "checking", manual: true });
    }
    if (checkInFlightRef.current) return;

    checkInFlightRef.current = true;
    try {
      const { getVersion } = await import("@tauri-apps/api/app");
      const currentVersion = await getVersion();

      const response = await fetch(LATEST_RELEASE_API, {
        headers: { Accept: "application/vnd.github+json" },
      });
      if (!response.ok) {
        throw new Error(`Release check returned ${response.status}`);
      }

      const data = (await response.json()) as {
        tag_name?: string;
        html_url?: string;
        assets?: Array<{ name?: string; browser_download_url?: string }>;
      };
      const tag = data.tag_name ?? "";
      const latestVersion = normalizeVersion(tag);
      const setupAsset = data.assets?.find((a) =>
        a.name?.toLowerCase().endsWith("-setup.exe")
      );
      const downloadUrl = setupAsset?.browser_download_url ?? data.html_url ?? "";

      if (latestVersion && compareVersions(latestVersion, currentVersion) > 0 && downloadUrl) {
        setDismissed(false);
        setStatus({
          kind: "available",
          release: {
            tag,
            version: latestVersion,
            downloadUrl,
            htmlUrl: data.html_url ?? downloadUrl,
          },
        });
      } else {
        setStatus(manualRequestedRef.current ? { kind: "up-to-date" } : { kind: "idle" });
      }
    } catch (err) {
      if (manualRequestedRef.current) {
        setStatus({
          kind: "error",
          message: err instanceof Error ? err.message : String(err),
        });
      } else {
        setStatus({ kind: "idle" });
      }
    } finally {
      manualRequestedRef.current = false;
      checkInFlightRef.current = false;
    }
  }, []);

  useEffect(() => {
    if (!isTauriRuntime()) return;

    const handleManualCheck = () => {
      void checkForUpdate(true);
    };
    window.addEventListener(CHECK_FOR_UPDATES_EVENT, handleManualCheck);
    void checkForUpdate();

    const interval = window.setInterval(() => {
      void checkForUpdate();
    }, UPDATE_CHECK_INTERVAL_MS);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener(CHECK_FOR_UPDATES_EVENT, handleManualCheck);
    };
  }, [checkForUpdate]);

  useEffect(() => {
    if (status.kind !== "up-to-date" || dismissed) return;
    const timer = window.setTimeout(() => setDismissed(true), 5000);
    return () => window.clearTimeout(timer);
  }, [status.kind, dismissed]);

  if (!isTauriRuntime()) return null;
  if (status.kind === "idle" || (status.kind === "checking" && !status.manual) || dismissed) {
    return null;
  }

  return (
    <div className="fixed bottom-4 right-4 z-50 max-w-sm rounded-2xl border border-[#ecd4dc] bg-[#fffbfc] p-4 shadow-xl text-[#351e2b]">
      {status.kind === "checking" && (
        <p className="text-sm font-medium">Checking for updates...</p>
      )}
      {status.kind === "up-to-date" && (
        <p className="text-sm font-medium">You&apos;re on the latest version.</p>
      )}
      {status.kind === "error" && (
        <div className="space-y-2">
          <p className="text-sm font-medium text-red-700">Update check failed</p>
          <p className="text-xs text-[#715769]">{status.message}</p>
          <button
            onClick={() => setDismissed(true)}
            className="rounded-lg bg-[#f7eaf0] px-3 py-1.5 text-xs font-semibold hover:bg-[#ecd4dc]"
          >
            Dismiss
          </button>
        </div>
      )}
      {status.kind === "available" && (
        <div className="space-y-3">
          <div>
            <p className="text-sm font-semibold">
              Update available ({status.release.tag})
            </p>
            <p className="text-xs text-[#715769] mt-0.5">
              A new version of Codex Switcher is ready. Update now?
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                void openExternalUrl(status.release.downloadUrl);
                setDismissed(true);
              }}
              className="flex-1 rounded-lg bg-[#a32b59] px-3 py-2 text-xs font-semibold text-white hover:opacity-90"
            >
              Yes, download update
            </button>
            <button
              onClick={() => setDismissed(true)}
              className="rounded-lg bg-[#f7eaf0] px-3 py-2 text-xs font-semibold text-[#351e2b] hover:bg-[#ecd4dc]"
            >
              Not now
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
