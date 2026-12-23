import { useState, useEffect, useCallback, useRef } from "react";
import { invokeBackend, isTauriRuntime, openExternalUrl } from "../lib/platform";

export const CHECK_FOR_UPDATES_EVENT = "codex-switcher:check-for-updates";
const UPDATE_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;
const LATEST_RELEASE_API = "https://api.github.com/repos/ciagnij/codex-switcher/releases/latest";

type ReleaseInfo = {
  tag: string;
  version: string;
  downloadUrl: string;
  htmlUrl: string;
  size: number | null;
  sha256: string | null;
};

type UpdateStatus =
  | { kind: "idle" }
  | { kind: "checking"; manual: boolean }
  | { kind: "up-to-date" }
  | { kind: "available"; release: ReleaseInfo }
  | { kind: "downloading"; release: ReleaseInfo }
  | { kind: "error"; message: string; fallbackUrl?: string };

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
        cache: "no-store",
      });
      if (!response.ok) {
        throw new Error(`Release check returned ${response.status}`);
      }

      const data = (await response.json()) as {
        tag_name?: string;
        html_url?: string;
        assets?: Array<{
          name?: string;
          browser_download_url?: string;
          size?: number;
          digest?: string;
        }>;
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
            size: typeof setupAsset?.size === "number" ? setupAsset.size : null,
            sha256: typeof setupAsset?.digest === "string" ? setupAsset.digest : null,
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

  const handleInstallUpdate = useCallback(async (release: ReleaseInfo) => {
    setStatus({ kind: "downloading", release });
    try {
      await invokeBackend("download_and_run_update", {
        url: release.downloadUrl,
        expectedSize: release.size,
        expectedSha256: release.sha256,
      });
    } catch (err) {
      setStatus({
        kind: "error",
        message: err instanceof Error ? err.message : String(err),
        fallbackUrl: release.downloadUrl,
      });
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
      {status.kind === "downloading" && (
        <div className="flex items-center gap-2.5">
          <span className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-[#a32b59] border-t-transparent" />
          <div>
            <p className="text-sm font-semibold">Downloading {status.release.tag}...</p>
            <p className="text-xs text-[#715769]">Verifying &amp; launching installer</p>
          </div>
        </div>
      )}
      {status.kind === "error" && (
        <div className="space-y-2">
          <p className="text-sm font-medium text-red-700">Update failed</p>
          <p className="text-xs text-[#715769]">{status.message}</p>
          <div className="flex items-center gap-2">
            {status.fallbackUrl && (
              <button
                onClick={() => {
                  void openExternalUrl(status.fallbackUrl!);
                  setDismissed(true);
                }}
                className="rounded-lg bg-[#a32b59] px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90"
              >
                Open in browser
              </button>
            )}
            <button
              onClick={() => setDismissed(true)}
              className="rounded-lg bg-[#f7eaf0] px-3 py-1.5 text-xs font-semibold hover:bg-[#ecd4dc]"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}
      {status.kind === "available" && (
        <div className="space-y-3">
          <div>
            <p className="text-sm font-semibold">
              Update available ({status.release.tag})
            </p>
            <p className="text-xs text-[#715769] mt-0.5">
              Download, install silently, and restart automatically?
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => void handleInstallUpdate(status.release)}
              className="flex-1 rounded-lg bg-[#a32b59] px-3 py-2 text-xs font-semibold text-white hover:opacity-90"
            >
              Yes, update now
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
