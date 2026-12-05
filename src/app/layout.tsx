import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "이 회의 꼭 해야 해? | AI 회의 판정기",
  description:
    "공부·업무·연구·운영의 불필요한 회의를 줄여 주는 AI. 안건을 넣으면 회의·비동기·메일 판정, 회의 비용 계산, 바로 보내는 대체 메시지 초안까지 한 번에 제공합니다.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko">
      <body className="min-h-screen bg-gradient-to-b from-slate-50 via-white to-slate-100/70 text-slate-900">
        {children}
      </body>
    </html>
  );
}
