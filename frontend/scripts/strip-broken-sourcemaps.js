const fs = require("fs");
const path = require("path");

const candidateDistDirs = [
  path.resolve(__dirname, "..", "node_modules", "docx-preview", "dist"),
  path.resolve(__dirname, "..", "..", "node_modules", "docx-preview", "dist"),
];

const SOURCE_MAP_LINE_RE = /\r?\n?\/\/# sourceMappingURL=[^\r\n]+\s*$/;

for (const distDir of candidateDistDirs) {
  if (!fs.existsSync(distDir)) continue;
  for (const entry of fs.readdirSync(distDir)) {
    if (!entry.endsWith(".mjs") && !entry.endsWith(".js")) continue;
    const filePath = path.join(distDir, entry);
    const content = fs.readFileSync(filePath, "utf8");
    if (!SOURCE_MAP_LINE_RE.test(content)) continue;
    const cleaned = content.replace(SOURCE_MAP_LINE_RE, "\n");
    fs.writeFileSync(filePath, cleaned, "utf8");
  }
}
