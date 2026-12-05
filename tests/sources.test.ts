import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { feedSpecsFor, hatenaFeedUrl, noteFeedUrl, parseHatena, parseItunes, parseNote } from "../lib/sources/feeds.ts";
import { spotifySearchUrl, visibleDeliveryDate, jstDate, formatDuration } from "../lib/format.ts";

const fx = (n: string) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), "utf8");

test("はてブRDFを読める（追跡パラメータ除去・危険URL除外）", () => {
  const items = parseHatena(fx("hatena.rdf"));
  assert.equal(items.length, 2);
  assert.equal(items[0].url, "https://example.com/pmf-guide");
  assert.equal(items[0].title, "PMFを見極める & 3つの指標");
  assert.equal(items[0].summary, "シード期の PMF 判断について");
  assert.equal(items[0].siteName, "example.com");
  assert.equal(items[0].publishedAt, "2026-12-04T00:12:00.000Z");
  assert.equal(items[1].siteName, "blog.example.jp");
});

test("note RSSを読める（書き手名をサイト名に）", () => {
  const [it] = parseNote(fx("note.xml"));
  assert.equal(it.source, "note");
  assert.equal(it.siteName, "note · 山田 花子");
  assert.equal(it.summary, "組織が10人を超えたとき");
});

test("iTunesのエピソードだけを拾う", () => {
  const items = parseItunes(fx("itunes.json"));
  assert.equal(items.length, 2);
  assert.equal(items[0].kind, "podcast");
  assert.equal(items[0].siteName, "スタートアップ放送局");
  assert.equal(items[0].durationSec, 2460);
  assert.equal(items[0].summary, "PMFの手前でやるべきこと");
  assert.deepEqual(parseItunes("not json"), []);
});

test("フィードURLを組み立てる", () => {
  assert.match(hatenaFeedUrl("資金調達"), /^https:\/\/b\.hatena\.ne\.jp\/q\/%E8%B3%87.*mode=rss/);
  assert.equal(noteFeedUrl("#個人開発"), "https://note.com/hashtag/%E5%80%8B%E4%BA%BA%E9%96%8B%E7%99%BA/rss");
  const specs = feedSpecsFor({ keywords: ["PMF", " "], note_hashtags: ["スタートアップ"] });
  assert.deepEqual(specs.map((s) => s.kind), ["hatena", "itunes", "note"]);
});

test("Spotify検索URL・日付", () => {
  assert.equal(spotifySearchUrl("番組", "回"), "https://open.spotify.com/search/%E7%95%AA%E7%B5%84%20%E5%9B%9E/episodes");
  // 2026-12-05 05:30 JST = 2026-12-04T20:30Z
  const now = new Date("2026-12-04T20:30:00Z");
  assert.equal(jstDate(now), "2026-12-05");
  assert.equal(visibleDeliveryDate(6, now), "2026-12-04"); // 6時前は前日分
  assert.equal(visibleDeliveryDate(5, now), "2026-12-05");
  assert.equal(formatDuration(2460), "41分");
  assert.equal(formatDuration(5400), "1時間30分");
});

test("はてブ実データ形式（&#x..; だらけ）でも読める", () => {
  const items = parseHatena(fx("hatena-real.rdf"));
  assert.equal(items.length, 2);
  assert.equal(items[0].title, "キオクシア、OpenAIショックに対抗 : 市況かぶ");
  assert.equal(items[0].summary, "OpenAIのARR(年換算売上高)が急減速");
  assert.equal(items[0].publishedAt, "2026-12-04T08:26:47.000Z");
  assert.equal(items[1].url, "https://example.com/a?x=1");
  assert.equal(items[1].summary, "太字 と本文");
  // 上限1000を超える量の実体参照
  const many = "&#x3042;".repeat(1500);
  const big = fx("hatena-real.rdf").replace("<title>&#x8CC7;", `<title>${many}&#x8CC7;`);
  assert.equal(parseHatena(big).length, 2);
});
