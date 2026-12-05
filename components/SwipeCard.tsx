"use client";

import { useRef, useState } from "react";

const THRESHOLD = 90;

/**
 * 横スワイプできる枠。右＝合う（元の位置に戻る）、左＝合わない（画面外へ飛んで消える）。
 * 縦スクロールは邪魔しない。ドラッグした直後のクリック（リンクを開く）は無効にする。
 */
export function SwipeCard({
  onLike, onDislike, children,
}: {
  onLike: () => void;
  onDislike: () => void;
  children: React.ReactNode;
}) {
  const [dx, setDx] = useState(0);
  const [anim, setAnim] = useState<"none" | "back" | "out">("none");
  const st = useRef<{ x: number; y: number; axis: "x" | "y" | null; id: number } | null>(null);
  const moved = useRef(false);

  const down = (e: React.PointerEvent) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    // ボタンやメニューの上からは始めない
    if ((e.target as HTMLElement).closest("button, select, .menu-pop")) return;
    st.current = { x: e.clientX, y: e.clientY, axis: null, id: e.pointerId };
    moved.current = false;
    setAnim("none");
  };

  const move = (e: React.PointerEvent) => {
    const s = st.current;
    if (!s || s.id !== e.pointerId) return;
    const mx = e.clientX - s.x;
    const my = e.clientY - s.y;
    if (!s.axis) {
      if (Math.abs(mx) > 10 && Math.abs(mx) > Math.abs(my) * 1.2) {
        s.axis = "x";
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } else if (Math.abs(my) > 10) {
        s.axis = "y";
      }
    }
    if (s.axis === "x") {
      moved.current = true;
      setDx(mx);
    }
  };

  const up = () => {
    const s = st.current;
    st.current = null;
    if (!s || s.axis !== "x") return;
    if (dx <= -THRESHOLD) {
      setAnim("out");
      setDx(-window.innerWidth);
      setTimeout(onDislike, 200);
    } else {
      if (dx >= THRESHOLD) onLike();
      setAnim("back");
      setDx(0);
    }
  };

  const p = Math.max(-1, Math.min(1, dx / THRESHOLD));
  return (
    <div
      className="swipe"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onClickCapture={(e) => {
        if (moved.current) { e.preventDefault(); e.stopPropagation(); moved.current = false; }
      }}
      style={{
        transform: `translateX(${dx}px) rotate(${dx / 28}deg)`,
        transition: anim === "none" ? "none" : "transform .22s ease-out, opacity .22s",
        opacity: anim === "out" ? 0 : 1,
      }}
    >
      <span className="swipe-label like" style={{ opacity: Math.max(0, p) }} aria-hidden>合う</span>
      <span className="swipe-label nope" style={{ opacity: Math.max(0, -p) }} aria-hidden>合わない</span>
      {children}
    </div>
  );
}
