import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import react from "@vitejs/plugin-react";
import { createLogger, defineConfig, type Logger, type Plugin } from "vite";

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
const BACKEND_PORT =
  process.env.AFE_BACKEND_PORT || process.env.SERVER_PORT || "8010";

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

const PREVIEW_DOCS_DIR = path.resolve(__dirname, "../docs/ui-preview");
const PREVIEW_MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
};

/** 开发服务器按原 /ui-preview/* 地址提供 docs 下的静态对照稿，生产构建不打包。 */
function serveUiPreviewDocs(): Plugin {
  return {
    name: "serve-ui-preview-docs",
    configureServer(server) {
      server.middlewares.use("/ui-preview", (req, res, next) => {
        if (req.method !== "GET" && req.method !== "HEAD") return next();
        let pathname: string;
        try {
          pathname = decodeURIComponent((req.url ?? "/").split("?")[0] ?? "/");
        } catch {
          res.statusCode = 400;
          res.end("Bad Request");
          return;
        }
        const relative =
          pathname === "/" || pathname === ""
            ? "index.html"
            : pathname.replace(/^\/+/, "");
        const filePath = path.resolve(PREVIEW_DOCS_DIR, relative);
        if (
          filePath !== PREVIEW_DOCS_DIR &&
          !filePath.startsWith(PREVIEW_DOCS_DIR + path.sep)
        ) {
          res.statusCode = 403;
          res.end("Forbidden");
          return;
        }
        const contentType = PREVIEW_MIME[path.extname(filePath).toLowerCase()];
        if (!contentType) {
          res.statusCode = 404;
          res.end("Not Found");
          return;
        }
        fs.readFile(filePath, (err, data) => {
          if (err) {
            res.statusCode = 404;
            res.end("Not Found");
            return;
          }
          res.setHeader("Content-Type", contentType);
          if (req.method === "HEAD") {
            res.end();
            return;
          }
          res.end(data);
        });
      });
    },
  };
}

export default defineConfig({
  customLogger: filterUnroutableNetworkUrls(createLogger()),
  plugins: [react(), serveUiPreviewDocs()],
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
        target: `http://127.0.0.1:${BACKEND_PORT}`,
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: "dist",
    sourcemap: false,
  },
});
