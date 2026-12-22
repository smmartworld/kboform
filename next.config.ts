import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 예전 주소로 들어오면 새 주소로 보낸다
  redirects: async () => [
    { source: "/:path*", has: [{ type: "host", value: "kbobatter20.vercel.app" }], destination: "https://kboform.vercel.app/:path*", permanent: false },
  ],
};

export default nextConfig;
