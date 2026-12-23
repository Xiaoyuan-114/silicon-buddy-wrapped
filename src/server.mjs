import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildPortablePayload } from "./bundle-html.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIR = path.join(__dirname, "web");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};

function isLocalHostHeader(hostHeader) {
  if (!hostHeader) return true;
  return /^(127\.0\.0\.1|localhost)(:\d+)?$/i.test(hostHeader.trim());
}

/**
 * Starts a strictly local (127.0.0.1) zero-dependency HTTP server
 * with Host header validation against DNS rebinding.
 */
export function startLocalServer({
  summary,
  narrative,
  localLabels = null,
  redactionLabels = localLabels,
  paSummary = null,
  paLocalLabels = null,
  checkup = null,
  defaultShowEval = false,
  defaultOwner = "",
  port = 0,
}) {
  const apiPayload = JSON.stringify(buildPortablePayload({
    summary, narrative, localLabels, redactionLabels, paSummary, paLocalLabels, checkup, defaultShowEval, defaultOwner,
  }));

  const server = http.createServer(async (req, res) => {
    if (!isLocalHostHeader(req.headers.host)) {
      res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Forbidden: local access only.");
      return;
    }

    const urlPath = (req.url || "/").split("?")[0];

    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Method Not Allowed");
      return;
    }

    if (urlPath === "/favicon.ico") {
      res.writeHead(204, { "Cache-Control": "no-store" });
      res.end();
      return;
    }

    if (urlPath === "/api/data") {
      res.writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      });
      res.end(apiPayload);
      return;
    }

    // Re-export `/src/web/*.js` via ESM facade (HTTP 200, zero 302) so browsers share ONE module instance with `/*.js`.
    if (urlPath.startsWith("/src/web/")) {
      const targetRel = urlPath.slice("/src/web/".length).replace(/^\/+/, "");
      const targetResolved = path.resolve(WEB_DIR, targetRel);
      if (
        !targetRel ||
        !targetResolved.startsWith(WEB_DIR + path.sep) ||
        !fs.existsSync(targetResolved) ||
        fs.statSync(targetResolved).isDirectory()
      ) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Not Found");
        return;
      }
      const ext = path.extname(targetResolved).toLowerCase();
      if (ext === ".js") {
        const cleanRel = targetRel.replace(/\\/g, "/");
        res.writeHead(200, {
          "Content-Type": "text/javascript; charset=utf-8",
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
        });
        res.end(req.method === "HEAD" ? undefined : `export * from "/${cleanRel}";\n`);
        return;
      }
      res.writeHead(200, {
        "Content-Type": MIME[ext] || "application/octet-stream",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      });
      if (req.method === "HEAD") {
        res.end();
        return;
      }
      fs.createReadStream(targetResolved).pipe(res);
      return;
    }

    const safeRel = urlPath === "/" || urlPath === "/checkup" ? "index.html" : urlPath.replace(/^\/+/, "");
    const resolved = path.resolve(WEB_DIR, safeRel);
    if (!resolved.startsWith(WEB_DIR + path.sep) || !fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not Found");
      return;
    }

    const ext = path.extname(resolved).toLowerCase();
    res.writeHead(200, {
      "Content-Type": MIME[ext] || "application/octet-stream",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    });
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    fs.createReadStream(resolved).pipe(res);
  });

  return new Promise((resolve, reject) => {
    server.on("error", reject);
    server.listen(port, "127.0.0.1", () => {
      const addr = server.address();
      const actualPort = typeof addr === "object" && addr ? addr.port : port;
      resolve({
        server,
        port: actualPort,
        url: `http://127.0.0.1:${actualPort}`,
      });
    });
  });
}
