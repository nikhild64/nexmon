import * as fs from "node:fs";
import * as http from "node:http";
import * as path from "node:path";
import { exec } from "node:child_process";
import { fileURLToPath } from "node:url";
import { generateProjectFiles, type ProjectOptions } from "./generator.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface ServerConfig {
  port?: number;
  openBrowser?: boolean;
  baseDir?: string;
}

export function startWebBuilderServer(config: ServerConfig = {}): Promise<http.Server> {
  const port = config.port ?? 3333;
  const baseDir = config.baseDir || process.cwd();
  const openBrowser = config.openBrowser !== false;

  return new Promise((resolve, reject) => {
    const server = http.createServer(async (req, res) => {
      // CORS headers for local server
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type");

      if (req.method === "OPTIONS") {
        res.writeHead(204);
        res.end();
        return;
      }

      const url = req.url || "/";

      // GET / -> Serve UI HTML
      if (req.method === "GET" && (url === "/" || url === "/index.html")) {
        try {
          const htmlPath = path.join(__dirname, "ui", "index.html");
          if (fs.existsSync(htmlPath)) {
            const html = fs.readFileSync(htmlPath, "utf-8");
            res.writeHead(200, { "Content-Type": "text/html" });
            res.end(html);
          } else {
            // Fallback inline UI if html file is missing
            res.writeHead(200, { "Content-Type": "text/html" });
            res.end(
              "<html><body><h1>Nexmon Web Builder</h1><p>UI file loading...</p></body></html>",
            );
          }
        } catch (err) {
          res.writeHead(500, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: (err as Error).message }));
        }
        return;
      }

      // POST /api/preview -> Generate file list in memory for live UI preview
      if (req.method === "POST" && url === "/api/preview") {
        let body = "";
        req.on("data", (chunk) => {
          body += chunk.toString();
        });
        req.on("end", () => {
          try {
            const options: ProjectOptions = JSON.parse(body);
            const files = generateProjectFiles(options);
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ success: true, files }));
          } catch (err) {
            res.writeHead(400, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ success: false, error: (err as Error).message }));
          }
        });
        return;
      }

      // POST /api/generate -> Generate and write file structure directly to local disk!
      if (req.method === "POST" && url === "/api/generate") {
        let body = "";
        req.on("data", (chunk) => {
          body += chunk.toString();
        });
        req.on("end", () => {
          try {
            const options: ProjectOptions = JSON.parse(body);

            // Resolve target directory relative to current working directory
            const targetDir = path.isAbsolute(options.outputDir)
              ? options.outputDir
              : path.resolve(baseDir, options.outputDir || options.projectName);

            const files = generateProjectFiles(options);

            // Create target directory if it doesn't exist
            fs.mkdirSync(targetDir, { recursive: true });

            // Write generated files to disk
            for (const file of files) {
              const fullFilePath = path.join(targetDir, file.path);
              const dir = path.dirname(fullFilePath);
              fs.mkdirSync(dir, { recursive: true });
              fs.writeFileSync(fullFilePath, file.content, "utf-8");
            }

            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(
              JSON.stringify({
                success: true,
                targetDir,
                fileCount: files.length,
                generatedFiles: files.map((f) => f.path),
              }),
            );
          } catch (err) {
            res.writeHead(500, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ success: false, error: (err as Error).message }));
          }
        });
        return;
      }

      // 404 Not Found
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Endpoint not found" }));
    });

    server.listen(port, () => {
      const serverUrl = `http://localhost:${port}`;
      console.log(`\nNexmon Web Project Builder is running at: ${serverUrl}\n`);

      if (openBrowser) {
        openUrl(serverUrl);
      }

      resolve(server);
    });

    server.on("error", (err) => {
      reject(err);
    });
  });
}

function openUrl(url: string) {
  const startCmd =
    process.platform === "win32"
      ? `start ${url}`
      : process.platform === "darwin"
        ? `open ${url}`
        : `xdg-open ${url}`;

  exec(startCmd, (err) => {
    if (err) {
      console.log(`Tip: Open ${url} in your browser to start building.`);
    }
  });
}
