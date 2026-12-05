"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { finishOnboarding } from "@/app/actions";
import { PRESETS } from "@/lib/format";

export function Onboarding() {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [kws, setKws] = useState<Record<string, string[]>>(
    Object.fromEntries(PRESETS.map((p) => [p.key, p.keywords])),
  );
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [result, setResult] = useState<{ delivered: number } | null>(null);
  const [failed, setFailed] = useState(false);

  const chosen = PRESETS.filter((p) => picked[p.key]);
  const count = chosen.length;

  const start = async () => {
    setStep(3);
    setFailed(false);
    try {
      const r = await finishOnboarding(chosen.map((p) => ({ key: p.key, keywords: kws[p.key] })));
      setResult(r);
    } catch {
      setFailed(true);
    }
  };

  const addKw = (key: string) => {
    const w = (draft[key] ?? "").trim();
    if (!w) return;
    setKws({ ...kws, [key]: [...new Set([...kws[key], w])] });
    setDraft({ ...draft, [key]: "" });
  };

  return (
    <main className="center">
      <div className="dots" aria-label={`${step} / 3`}>
        {[1, 2, 3].map((n) => <span key={n} className={n <= step ? "on" : ""} />)}
      </div>

      {step === 1 && (
        <>
          <h1 style={{ fontSize: 22, margin: "0 0 6px" }}>何について読みたいですか？</h1>
          <p className="lead">あとからいつでも変えられます。</p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {PRESETS.map((p) => (
              <button key={p.key} className="pick" aria-pressed={!!picked[p.key]}
                onClick={() => setPicked({ ...picked, [p.key]: !picked[p.key] })}>
                {p.name}
              </button>
            ))}
          </div>
          <div className="footer-cta">
            <button className="btn primary block" disabled={!count} onClick={() => setStep(2)}>
              {count ? `${count}つ選んで次へ` : "1つ以上選んでください"}
            </button>
          </div>
        </>
      )}

      {step === 2 && (
        <>
          <h1 style={{ fontSize: 22, margin: "0 0 6px" }}>キーワードを確かめる</h1>
          <p className="lead">このキーワードで、はてブ・note・ポッドキャストから集めます。</p>
          {chosen.map((p) => (
            <div className="panel" key={p.key}>
              <h2>{p.name}</h2>
              <div>
                {kws[p.key].map((w) => (
                  <span className="tag" key={w}>
                    {w}
                    <button aria-label={`${w}を外す`}
                      onClick={() => setKws({ ...kws, [p.key]: kws[p.key].filter((x) => x !== w) })}>×</button>
                  </span>
                ))}
              </div>
              <form onSubmit={(e) => { e.preventDefault(); addKw(p.key); }} style={{ display: "flex", gap: 8, marginTop: 6 }}>
                <input className="input" placeholder="キーワードを足す" value={draft[p.key] ?? ""}
                  onChange={(e) => setDraft({ ...draft, [p.key]: e.target.value })} />
                <button className="btn soft" type="submit">追加</button>
              </form>
            </div>
          ))}
          <div className="footer-cta">
            <button className="btn primary block" onClick={start}
              disabled={chosen.every((p) => kws[p.key].length === 0)}>はじめる</button>
            <button className="btn ghost block" onClick={() => setStep(1)}>戻る</button>
          </div>
        </>
      )}

      {step === 3 && (
        <div style={{ textAlign: "center" }}>
          {!result && !failed && (
            <>
              <div className="spinner" />
              <h1 style={{ fontSize: 20 }}>今日の分を集めています</h1>
              <p className="muted">はじめての収集は30秒ほどかかります。</p>
            </>
          )}
          {failed && (
            <>
              <h1 style={{ fontSize: 20, marginTop: 40 }}>うまく集められませんでした</h1>
              <p className="muted">カテゴリは保存されています。明日の朝には届きます。</p>
              <button className="btn primary block" onClick={() => router.replace("/")}>読むへ</button>
            </>
          )}
          {result && (
            <>
              <h1 style={{ fontSize: 22, marginTop: 40 }}>準備ができました</h1>
              <p className="lead">
                {result.delivered
                  ? `今日の分として ${result.delivered} 本届きました。明日からは毎朝届きます。`
                  : "今日はまだ見つかりませんでした。明日の朝から届きます。"}
              </p>
              <button className="btn primary block" onClick={() => router.replace("/")}>読みはじめる</button>
            </>
          )}
        </div>
      )}
    </main>
  );
}
