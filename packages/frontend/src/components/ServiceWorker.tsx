"use client";

import { useMountEffect } from "@/hooks/useMountEffect";

export function ServiceWorker() {
  useMountEffect(() => {
    if (!window.isSecureContext || !("serviceWorker" in navigator)) return;

    navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch((error) => {
      console.warn("Could not register the Verseline service worker", error);
    });
  });

  return null;
}
