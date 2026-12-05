import { test } from "node:test";
import assert from "node:assert/strict";
import { selectForCategory, type Candidate } from "../lib/select.ts";
import { hostOf } from "../lib/sources/util.ts";

const now = new Date("2026-12-05T00:00:00Z");
const art = (id: string, title: string, url: string, hoursAgo: number, extra: Partial<Candidate> = {}): Candidate => ({
  id, kind: "article", title, summary: null, siteName: hostOf(url), url,
  publishedAt: new Date(now.getTime() - hoursAgo * 3600_000).toISOString(), viaHashtag: false, ...extra,
});
const pod = (id: string, title: string, show: string, hoursAgo: number): Candidate => ({
  id, kind: "podcast", title, summary: null, siteName: show, url: `https://podcasts.apple.com/${id}`,
  publishedAt: new Date(now.getTime() - hoursAgo * 3600_000).toISOString(), viaHashtag: false,
});
const rule = { keywords: ["PMF", "資金調達"], exclude_keywords: ["求人"], article_count: 2, podcast_count: 1 };
const noMutes = { sites: new Set<string>(), shows: new Set<string>() };

test("新しい順・本数・キーワード一致", () => {
  const out = selectForCategory([
    art("a", "PMFの話", "https://a.com/1", 1),
    art("b", "資金調達のメモ", "https://b.com/1", 2),
    art("c", "PMF再訪", "https://c.com/1", 3),
    art("d", "関係ない話", "https://d.com/1", 0),
    pod("p1", "PMF回", "番組A", 5),
    pod("p2", "PMF回2", "番組A", 1),
  ], rule, new Set(), noMutes, hostOf, now);
  assert.deepEqual(out.map((c) => c.id), ["a", "b", "p2"]);
});

test("既読・除外・ミュート・古いものを外す", () => {
  const out = selectForCategory([
    art("a", "PMFの話", "https://a.com/1", 1),
    art("b", "PMF 求人あり", "https://b.com/1", 1),
    art("c", "PMFまとめ", "https://muted.com/1", 1),
    art("d", "PMF昔の記事", "https://d.com/1", 24 * 10),
    art("e", "PMF note", "https://note.com/x/n/1", 1, { siteName: "note · 太郎" }),
    pod("p", "PMF", "ミュート番組", 1),
  ], rule, new Set(["a"]), { sites: new Set(["muted.com", "note · 太郎"]), shows: new Set(["ミュート番組"]) }, hostOf, now);
  assert.deepEqual(out.map((c) => c.id), []);
});

test("同じサイトは2本まで、ハッシュタグ由来はキーワード不問", () => {
  const out = selectForCategory([
    art("a", "PMFその1", "https://same.com/1", 1),
    art("b", "PMFその2", "https://same.com/2", 2),
    art("c", "PMFその3", "https://same.com/3", 3),
    art("n", "創業の話", "https://note.com/u/n/1", 4, { viaHashtag: true }),
  ], { ...rule, article_count: 5 }, new Set(), noMutes, hostOf, now);
  assert.deepEqual(out.map((c) => c.id), ["a", "b", "n"]);
});

test("0本設定なら出さない", () => {
  const out = selectForCategory([pod("p", "PMF", "番組", 1)], { ...rule, podcast_count: 0 }, new Set(), noMutes, hostOf, now);
  assert.equal(out.length, 0);
});

test("ポッドキャストは番組名だけの一致では拾わない", () => {
  const out = selectForCategory([
    pod("p1", "ネジの頭の話", "理系男の人生取締役会", 1),
    pod("p2", "取締役会の運営について", "経営ラジオ", 2),
  ], { ...rule, keywords: ["取締役会"], podcast_count: 5 }, new Set(), noMutes, hostOf, now);
  assert.deepEqual(out.map((c) => c.id), ["p2"]);
});

test("海外（英語）の記事・番組は外す", () => {
  const out = selectForCategory([
    art("en", "PMF explained for founders", "https://techcrunch.com/1", 1),
    pod("enp", "PMF and the AI market", "Tech Daily", 1),
    art("ja", "PMFの見極め方", "https://a.jp/1", 2),
    art("mix", "PMF", "https://b.jp/1", 3, { summary: "シード期に考えること" }),
  ], { ...rule, article_count: 5, podcast_count: 5 }, new Set(), noMutes, hostOf, now);
  assert.deepEqual(out.map((c) => c.id), ["ja", "mix"]);
});

test("意味の近さ：意図から大きく外れる記事を落とし、好みに近い記事を上げる", () => {
  const items = Array.from({ length: 12 }, (_, i) => art(`a${i}`, `PMFの話${i}`, `https://s${i}.jp/1`, i));
  const sem = new Map(items.map((c, i) => [c.id, { intent: i === 11 ? -0.9 : 0.5 + (i % 3) * 0.01, like: i === 7 ? 0.9 : 0.1, dislike: null }]));
  const out = selectForCategory(items, { ...rule, article_count: 12 }, new Set(), noMutes, hostOf, now, 7, undefined, sem);
  assert.ok(!out.some((c) => c.id === "a11"));
  assert.equal(out[0].id, "a7");
});
