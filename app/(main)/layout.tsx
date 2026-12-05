import { TabBar } from "@/components/TabBar";

export default function MainLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div className="shell">{children}</div>
      <TabBar />
    </>
  );
}
