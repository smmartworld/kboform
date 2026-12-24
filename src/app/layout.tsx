import type { Metadata, Viewport } from "next";
import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "크보폼체크 | KBO 선발 예측과 타자·투수 폼",
  description: "KBO 10개 팀의 선발 로테이션 예측과 타자의 최근 20타석, 투수의 최근 등판과 폼을 봅니다.",
};
export const viewport: Viewport = { themeColor: "#ffffff", colorScheme: "light", viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
