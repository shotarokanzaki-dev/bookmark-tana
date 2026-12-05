"use client";

import { formatDuration, SOURCE_LABEL, spotifySearchUrl } from "@/lib/format";
import type { Item } from "@/lib/types";

export function openUrl(item: Item) {
  if (item.kind !== "podcast") return item.url;
  return item.spotify_url || spotifySearchUrl(item.site_name, item.title);
}

export function ItemCard({
  item, read, liked, onOpen, children,
}: {
  item: Item;
  read?: boolean;
  liked?: boolean;
  onOpen?: () => void;
  children?: React.ReactNode;
}) {
  const href = openUrl(item);
  const meta = [item.site_name, formatDuration(item.duration_sec)].filter(Boolean).join(" · ");
  return (
    <article className={`card${read ? " read" : ""}`}>
      <div className="card-head">
        <span className={`badge ${item.source}`}>{SOURCE_LABEL[item.source]}</span>
        {liked && <span className="badge liked">合う</span>}
        {read && <span className="badge read">読んだ</span>}
        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{meta}</span>
      </div>
      <h3 className="card-title">
        <a href={href} target="_blank" rel="noopener noreferrer" onClick={onOpen}>{item.title}</a>
      </h3>
      {item.summary && <p className="card-summary">{item.summary}</p>}
      <div className="card-actions">
        <a className="btn soft" href={href} target="_blank" rel="noopener noreferrer" onClick={onOpen}>
          {item.kind === "podcast" ? "Spotifyで聴く" : "開く"}
        </a>
        {children}
      </div>
    </article>
  );
}
