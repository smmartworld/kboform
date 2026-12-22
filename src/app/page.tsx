import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Index } from "@/lib/types";
import App from "./App";

// 빌드할 때 만들어진 목록을 페이지에 넣어 두므로, 열자마자 바로 보인다.
export default function Page() {
  const index: Index = JSON.parse(readFileSync(join(process.cwd(), "public", "data", "index.json"), "utf8"));
  return <App index={index} />;
}
