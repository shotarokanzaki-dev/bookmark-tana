import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "ブクマ棚",
    short_name: "ブクマ棚",
    description: "カテゴリを決めておくと、毎朝その分野の記事とポッドキャストが届く。",
    start_url: "/",
    display: "standalone",
    background_color: "#F3F5F8",
    theme_color: "#F3F5F8",
    lang: "ja",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    ],
  };
}
