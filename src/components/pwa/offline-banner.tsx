"use client";

import * as React from "react";
import { WifiOff } from "lucide-react";
import { notify } from "@/src/lib/notify";

function subscribeConnectivity(onStoreChange: () => void) {
  const handleOnline = () => {
    onStoreChange();
    notify.success("Conexión restablecida");
  };
  window.addEventListener("offline", onStoreChange);
  window.addEventListener("online", handleOnline);
  return () => {
    window.removeEventListener("offline", onStoreChange);
    window.removeEventListener("online", handleOnline);
  };
}

function getOfflineSnapshot() {
  return !window.navigator.onLine;
}

function getServerOfflineSnapshot() {
  return false;
}

export function OfflineBanner() {
  const isOffline = React.useSyncExternalStore(
    subscribeConnectivity,
    getOfflineSnapshot,
    getServerOfflineSnapshot
  );

  if (!isOffline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 right-4 z-50 mx-auto flex max-w-xl items-center gap-2.5 rounded-2xl border border-[var(--ps-warn-border)] bg-[var(--ps-warn-bg)] px-4 py-3 text-xs font-medium text-[var(--ps-warn-text)] shadow-lg sm:left-auto sm:right-6"
    >
      <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span>
        Sin conexión a internet. Tu trabajo en curso se conserva; reconecta para
        guardar o emitir.
      </span>
    </div>
  );
}
