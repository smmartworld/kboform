import type { Metadata, Viewport } from "next";
import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "20타석 분석기 | KBO 타자 최근 성적과 폼",
  description: "KBO 타자의 최근 20타석 성적과, 평소 대비 지금 폼을 봅니다.",
};
export const viewport: Viewport = { themeColor: "#ffffff", colorScheme: "light", viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
