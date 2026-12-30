import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "CallForMe 피드백 확인",
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return children;
}
