import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  // 페이스북과 카카오톡 링크 미리보기에 app/opengraph-image.png가 쓰인다.
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || "https://callforme-web-app.vercel.app"),
  title: "CallForMe - 한국어로 부탁하면 AI가 영어로 전화해요",
  description: "병원 예약, 식당 예약, 고객센터 문의까지. 캐나다 한인을 위한 AI 전화 비서입니다.",
  // 아이폰 홈 화면에 추가했을 때의 이름과 모양
  appleWebApp: { capable: true, title: "CallForMe", statusBarStyle: "default" },
};

export const viewport: Viewport = { themeColor: "#ffdf8f" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="ko"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
