/**
 * Cloudflare Workers AI の日本語埋め込みモデル（PFN の plamo-embedding-1b）。
 * 無料枠は 1日 10,000 Neurons。Workers Free プランなら超えてもエラーになるだけで課金されない。
 * CLOUDFLARE_ACCOUNT_ID / CLOUDFLARE_AI_TOKEN が無ければ何もしない（言葉の点数だけで動く）。
 */

const MODEL = "@cf/pfnet/plamo-embedding-1b";
const BATCH = 16;

export function embeddingEnabled() {
  return !!(process.env.CLOUDFLARE_ACCOUNT_ID && process.env.CLOUDFLARE_AI_TOKEN);
}

/** 埋め込みに使う文章（タイトル＋説明の頭） */
export function textForEmbedding(title: string, summary: string | null): string {
  return `${title}\n${(summary ?? "").slice(0, 300)}`.trim();
}

class QuotaError extends Error {}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** 混雑（3040）やタイムアウトは待ってやり直す。無料枠切れ（4006 など）はやめる */
async function embedBatchRetry(texts: string[]): Promise<number[][]> {
  let last: unknown;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      return await embedBatch(texts);
    } catch (e) {
      last = e;
      const msg = String(e);
      if (/4006|daily free allocation|neurons/i.test(msg)) throw new QuotaError(msg);
      await sleep(1500 * 2 ** attempt);
    }
  }
  throw last;
}

async function embedBatch(texts: string[]): Promise<number[][]> {
  const url = `https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/ai/run/${MODEL}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.CLOUDFLARE_AI_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ text: texts }),
    cache: "no-store",
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`workers-ai ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const j = (await res.json()) as { result?: { data?: number[][] } };
  const data = j.result?.data;
  if (!Array.isArray(data) || data.length !== texts.length) throw new Error("workers-ai: unexpected response");
  return data;
}

/** まとめて埋め込む。途中で失敗したバッチは null を返す（次回やり直し） */
export async function embedAll(texts: string[], concurrency = 2, errors: string[] = []): Promise<(number[] | null)[]> {
  const out: (number[] | null)[] = new Array(texts.length).fill(null);
  const batches: number[] = [];
  for (let i = 0; i < texts.length; i += BATCH) batches.push(i);
  let next = 0;
  let stop = false;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, batches.length) }, async () => {
      while (!stop && next < batches.length) {
        const start = batches[next++];
        try {
          const vecs = await embedBatchRetry(texts.slice(start, start + BATCH));
          vecs.forEach((v, k) => (out[start + k] = v));
        } catch (e) {
          if (errors.length < 3) errors.push(String(e).slice(0, 200));
          // 無料枠を使い切ったら今日は打ち切る（明日また続きから）
          if (e instanceof QuotaError) stop = true;
        }
      }
    }),
  );
  return out;
}

export const toVectorLiteral = (v: number[]) => `[${v.map((x) => (Number.isFinite(x) ? x.toFixed(4) : "0")).join(",")}]`;
