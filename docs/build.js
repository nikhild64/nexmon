import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const srcDir = path.join(__dirname, "src");
const outDir = path.join(__dirname, "_site");

console.log("🚀 Building Nexmon DX Webpage into docs/_site...");

if (!fs.existsSync(outDir)) {
  fs.mkdirSync(outDir, { recursive: true });
}

const filesToCopy = ["index.html", "styles.css", "app.js"];

filesToCopy.forEach((file) => {
  const srcPath = path.join(srcDir, file);
  const siteDestPath = path.join(outDir, file);
  const docsDestPath = path.join(__dirname, file);

  if (fs.existsSync(srcPath)) {
    fs.copyFileSync(srcPath, siteDestPath);
    fs.copyFileSync(srcPath, docsDestPath);
    console.log(`  ✓ Copied ${file} -> docs/${file} & docs/_site/${file}`);
  } else {
    console.warn(`  ⚠️ Warning: Source file ${srcPath} does not exist!`);
  }
});

console.log("✨ Build completed successfully! Static site generated in docs/ and docs/_site.");
