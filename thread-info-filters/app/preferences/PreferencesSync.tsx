import { useEffect } from "react";
import { useAtomValue, useStore } from "jotai";
import { experimental_usePluginId, useRealtime, useRpc, useSdk } from "@get-bb/plugin-sdk/app";
import type { threadListRpcContract } from "../../server.js";
import { PREFERENCES_CHANGED_CHANNEL } from "../../shared/preferences.js";
import {
  applyRemotePreferenceSignal,
  attachPreferencesStore,
  hydratePreferences,
  hydratePreferencesFromMirror,
  preferencesReadyAtom,
} from "./preferences-sync.js";

export function usePreferencesReady(): boolean {
  return useAtomValue(preferencesReadyAtom());
}

let syncOwnerCount = 0;

export function usePreferencesSync(): void {
  const rpc = useRpc<typeof threadListRpcContract>();
  const store = useStore();
  const pluginId = experimental_usePluginId();
  const sdk = useSdk();
  useEffect(() => {
    attachPreferencesStore(store, pluginId);
    syncOwnerCount += 1;
    const refresh = () => {
      void hydratePreferences(rpc).catch((error: unknown) => {
        console.warn(`${pluginId}: loading preferences failed: ${String(error)}`);
      });
    };
    if (syncOwnerCount === 1) {
      hydratePreferencesFromMirror();
      refresh();
    }
    window.addEventListener("focus", refresh);
    const unsubscribe = sdk.subscribe({
      event: "realtime:connection",
      callback: (event) => {
        if (event.reconnected && event.state === "connected") refresh();
      },
    });
    return () => {
      syncOwnerCount -= 1;
      unsubscribe();
      window.removeEventListener("focus", refresh);
    };
  }, [pluginId, rpc, sdk, store]);
  useRealtime(PREFERENCES_CHANGED_CHANNEL, applyRemotePreferenceSignal);
}

export function PreferencesSync() {
  usePreferencesSync();
  return null;
}
