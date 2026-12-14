import os from "node:os";
import path from "node:path";

import react from "@vitejs/plugin-react";
import { createLogger, defineConfig, type Logger } from "vite";

/**
 * 这些接口上的地址外部无法访问（回环别名、docker 网桥等），
 * 不应在启动横幅里当作 Network URL 展示。
 */
const VIRTUAL_IFACE_RE = /^(lo|docker|br-|veth|virbr)/i;

/** 启动时枚举一次真实网卡上的地址，作为「外部可达」的判定依据。 */
function routableAddresses(): Set<string> {
  const addresses = new Set<string>();
  for (const [name, entries] of Object.entries(os.networkInterfaces())) {
    if (VIRTUAL_IFACE_RE.test(name)) continue;
    for (const entry of entries ?? []) {
      if (!entry.internal) addresses.add(entry.address);
    }
  }
  return addresses;
}

const ANSI_RE = /\x1b\[[0-9;]*m/g;

/** 拦截 Network 行的打印：host 不在真实网卡上则直接丢弃该行。 */
function filterUnroutableNetworkUrls(logger: Logger): Logger {
  const routable = routableAddresses();
  const info = logger.info.bind(logger);
  logger.info = (msg, options) => {
    const plain = msg.replace(ANSI_RE, "");
    if (plain.includes("Network:")) {
      const match = msg.match(/https?:\/\/\[([^\]]+)\]|https?:\/\/([^\s/:]+)/);
      const host = match?.[1] ?? match?.[2];
      if (host && !routable.has(host)) return;
    }
    info(msg, options);
  };
  return logger;
}

export default defineConfig({
  customLogger: filterUnroutableNetworkUrls(createLogger()),
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    port: 10012,
    host: "0.0.0.0",
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8010",
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: "dist",
    sourcemap: false,
  },
});
