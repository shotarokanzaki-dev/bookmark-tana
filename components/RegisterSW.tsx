"use client";
import { useEffect } from "react";

/** ホーム画面に追加できるよう Service Worker を登録（通知は使わない） */
export function RegisterSW() {
  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);
  return null;
}
