import { test } from "node:test";
import assert from "node:assert/strict";
import { buildProfile, isRejectedSource, preferenceScore, summarize, wordsOf, type FeedbackRow } from "../lib/tuning.ts";
import { selectForCategory, type Candidate } from "../lib/select.ts";
import { hostOf } from "../lib/sources/util.ts";

test("タイトルから言葉を取り出す（助詞・数字・カテゴリのキーワードは除く）", () => {
  const w = wordsOf("初めての資金調達で学んだPMFの見極め方 2026", ["PMF"]);
  assert.ok(w.includes("資金") && w.includes("調達") && w.includes("見極め"));
  assert.ok(!w.includes("の") && !w.includes("2026") && !w.includes("pmf"));
});

const fb = (verdict: 1 | -1, title: string, sourceKey: string, category_id = "c1"): FeedbackRow => ({ verdict, title, sourceKey, category_id });

test("合う言葉は＋、合わない言葉は−、出どころは全カテゴリ共通", () => {
  const p = buildProfile([
    fb(1, "シード期の資金調達", "a.com"),
    fb(1, "資金調達の失敗談", "a.com"),
    fb(-1, "株価が急落", "kabu.com"),
    fb(-1, "株価の見通し", "kabu.com", "c2"),
  ], "c1", []);
  assert.ok(preferenceScore(p, "資金調達ラウンドの話", "b.com") > 0);
  assert.ok(preferenceScore(p, "今日の株価", "b.com") < 0);
  assert.ok(preferenceScore(p, "関係ない話", "kabu.com") < 0);
  const s = summarize(p);
  assert.ok(s.likedWords.some((x) => x.value === "資金"));
  assert.ok(s.dislikedSources.some((x) => x.value === "kabu.com"));
});

test("外した言葉は使わない・3回合わないで出どころを止める", () => {
  const rows = [fb(-1, "株価a", "x.com"), fb(-1, "株価b", "x.com"), fb(-1, "株価c", "x.com")];
  const p = buildProfile(rows, "c1", [], [{ kind: "word", value: "株価", category_id: "c1" }]);
  assert.equal(p.words.has("株価"), false);
  assert.equal(isRejectedSource(p, "x.com"), true);
  assert.equal(isRejectedSource(buildProfile(rows, "c1", [], [{ kind: "source", value: "x.com", category_id: null }]), "x.com"), false);
});

test("好みが並び順に効く", () => {
  const now = new Date("2026-12-05T00:00:00Z");
  const art = (id: string, title: string, url: string, h: number): Candidate => ({
    id, kind: "article", title, summary: null, siteName: hostOf(url), url,
    publishedAt: new Date(now.getTime() - h * 3600_000).toISOString(), viaHashtag: false,
  });
  const p = buildProfile([fb(1, "資金調達の話", "good.com"), fb(1, "資金調達まとめ", "good.com")], "c1", []);
  const rule = { keywords: ["スタートアップ"], exclude_keywords: [], article_count: 1, podcast_count: 0 };
  const cands = [art("new", "スタートアップの雑談", "other.com/1", 1), art("fav", "スタートアップの資金調達", "good.com/2", 30)];
  const noMutes = { sites: new Set<string>(), shows: new Set<string>() };
  assert.equal(selectForCategory(cands, rule, new Set(), noMutes, hostOf, now)[0].id, "new");
  assert.equal(selectForCategory(cands, rule, new Set(), noMutes, hostOf, now, 7, p)[0].id, "fav");
});
