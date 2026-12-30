"use client";

import { useEffect } from "react";
import { useConfigStore } from "@/lib/store/config-store";
import { takeEarlyInput } from "@/lib/utils/early-input";

export function StoreProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    const replayEarlyInput = takeEarlyInput();
    useConfigStore.persist.rehydrate();
    // By the next microtask React has drawn the fields with the saved config.
    queueMicrotask(() => replayEarlyInput(useConfigStore.getState().config));
  }, []);

  return <>{children}</>;
}
