"use client";

import { useEffect, useRef, useState } from "react";

const TRIGGER = 60; // 表示上この高さ以上引っ張って離すと実行（指の移動は約2倍）

/**
 * 画面のいちばん上で下に引っ張ると onRefresh を呼ぶ。
 * 横スワイプや、途中からのスクロールでは反応しない。
 */
export function PullToRefresh({ onRefresh, busy }: { onRefresh: () => Promise<void>; busy: boolean }) {
  const [pull, setPull] = useState(0);
  const st = useRef<{ x: number; y: number; active: boolean } | null>(null);
  const pullRef = useRef(0);
  const busyRef = useRef(busy);
  busyRef.current = busy;

  useEffect(() => {
    const start = (e: TouchEvent) => {
      if (window.scrollY > 0 || busyRef.current || e.touches.length !== 1) { st.current = null; return; }
      st.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, active: false };
    };
    const move = (e: TouchEvent) => {
      const s = st.current;
      if (!s) return;
      const dy = e.touches[0].clientY - s.y;
      const dx = e.touches[0].clientX - s.x;
      if (!s.active) {
        if (dy > 8 && dy > Math.abs(dx) * 1.5 && window.scrollY <= 0) s.active = true;
        else if (Math.abs(dx) > 8 || dy < -8) { st.current = null; return; }
      }
      if (s.active) {
        const v = Math.min(120, dy * 0.5);
        pullRef.current = v;
        setPull(v);
      }
    };
    const end = () => {
      const s = st.current;
      st.current = null;
      if (s?.active && pullRef.current >= TRIGGER) void onRefresh();
      pullRef.current = 0;
      setPull(0);
    };
    window.addEventListener("touchstart", start, { passive: true });
    window.addEventListener("touchmove", move, { passive: true });
    window.addEventListener("touchend", end);
    window.addEventListener("touchcancel", end);
    return () => {
      window.removeEventListener("touchstart", start);
      window.removeEventListener("touchmove", move);
      window.removeEventListener("touchend", end);
      window.removeEventListener("touchcancel", end);
    };
  }, [onRefresh]);

  const ready = pull >= TRIGGER;
  const h = busy ? 44 : pull;
  return (
    <div className="ptr" style={{ height: h }} aria-live="polite">
      {(busy || pull > 8) && (
        <span className="ptr-label">
          {busy ? <span className="ptr-spin" /> : <span style={{ transform: `rotate(${ready ? 180 : 0}deg)`, transition: "transform .15s", display: "inline-block" }}>↓</span>}
          {busy ? "新しい候補を探しています" : ready ? "離すと新しい候補を探します" : "引っ張って新しい候補を探す"}
        </span>
      )}
    </div>
  );
}
