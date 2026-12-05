"use client";

import { useTransition } from "react";
import { moveCategory } from "@/app/actions";

export function CategoryRowActions({ id, first, last }: { id: string; first: boolean; last: boolean }) {
  const [pending, start] = useTransition();
  return (
    <div style={{ display: "flex", gap: 4 }}>
      <button className="icon-btn" aria-label="上へ" disabled={first || pending}
        onClick={() => start(() => moveCategory(id, -1))} style={{ opacity: first ? 0.3 : 1 }}>↑</button>
      <button className="icon-btn" aria-label="下へ" disabled={last || pending}
        onClick={() => start(() => moveCategory(id, 1))} style={{ opacity: last ? 0.3 : 1 }}>↓</button>
    </div>
  );
}
