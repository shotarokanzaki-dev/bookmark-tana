import { LoginForm } from "./LoginForm";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ deleted?: string; error?: string }> }) {
  const sp = await searchParams;
  return (
    <main className="center">
      <div className="logo">ブクマ棚</div>
      <p className="lead">
        カテゴリを決めておくと、毎朝その分野の記事とポッドキャストが静かに届きます。
      </p>
      {sp.deleted && <p className="muted">アカウントを削除しました。ご利用ありがとうございました。</p>}
      {sp.error && <p className="muted" style={{ color: "var(--danger)" }}>ログインに失敗しました。もう一度お試しください。</p>}
      <LoginForm />
      <p className="muted" style={{ marginTop: "auto", paddingTop: 32, textAlign: "center" }}>
        続けると<a href="/terms">利用規約</a>と<a href="/privacy">プライバシーポリシー</a>に同意したことになります。
      </p>
    </main>
  );
}
