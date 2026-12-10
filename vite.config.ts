import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react(), {
    name: "production-content-policy",
    apply: "build",
    transformIndexHtml() {
      return [{ tag: "meta", attrs: { "http-equiv": "Content-Security-Policy",
        content: "default-src 'self'; connect-src 'self' https://data-api.binance.vision wss://data-stream.binance.vision https://hn.algolia.com; style-src 'self' 'unsafe-inline'; img-src 'self' data:; script-src 'self'; object-src 'none'; base-uri 'none'"
      }, injectTo: "head-prepend" }];
    }
  }],
  build: { license: { fileName: "third-party-licenses.txt" } },
  base: "./"
});
