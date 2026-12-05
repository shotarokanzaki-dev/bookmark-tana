import { test } from "node:test";
import assert from "node:assert/strict";
import { pickEpisode } from "../lib/spotify.ts";

const ep = (name: string, date: string, id: string) => ({ name, release_date: date, external_urls: { spotify: `https://open.spotify.com/episode/${id}` } });

test("タイトル一致・公開日が近いものを選ぶ", () => {
  const got = pickEpisode("大好評ネジトーク②～ネジの頭に刻まれた、人の名前と特許の物語～_＃69", "2026-12-04T03:00:00Z", [
    ep("全然違う回", "2026-12-04", "x"),
    ep("大好評ネジトーク② ネジの頭に刻まれた、人の名前と特許の物語 #69", "2026-12-04", "ok"),
  ]);
  assert.equal(got, "https://open.spotify.com/episode/ok");
});

test("同名でも公開日が離れていれば選ばない・候補なしは null", () => {
  assert.equal(pickEpisode("#1 はじめに", "2026-12-04T00:00:00Z", [ep("#1 はじめに", "2024-01-01", "old")]), null);
  assert.equal(pickEpisode("何か", null, []), null);
});

test("部分一致は短すぎるとき採らない", () => {
  assert.equal(pickEpisode("第12回 資金調達の話", null, [ep("資金", "2026-12-04", "short")]), null);
  assert.equal(pickEpisode("第12回 資金調達の話", null, [ep("第12回 資金調達の話【前編】", "2026-12-04", "long")]), "https://open.spotify.com/episode/long");
});
