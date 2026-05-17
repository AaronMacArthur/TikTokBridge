const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const distCli = path.join(root, "dist", "cli.js");
const exePath = path.join(root, "dist", "TTSBridge.exe");

if (!fs.existsSync(distCli)) {
  const build = spawnSync(process.platform === "win32" ? "npm.cmd" : "npm", ["run", "build"], {
    cwd: root,
    stdio: "inherit"
  });
  if (build.status !== 0) process.exit(build.status || 1);
}

const pkgBin = path.join(root, "node_modules", "@yao-pkg", "pkg", "lib-es5", "bin.js");

if (!pkgBin) {
  console.error("Could not find @yao-pkg/pkg executable. Run npm install first.");
  process.exit(1);
}

if (!fs.existsSync(pkgBin)) {
  console.error("Could not find @yao-pkg/pkg executable. Run npm install first.");
  process.exit(1);
}

const result = spawnSync(process.execPath, [
  pkgBin,
  ".",
  "--targets",
  "node22-win-x64",
  "--output",
  exePath,
  "--public-packages",
  "*"
], {
  cwd: root,
  stdio: "inherit"
});

if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}

if (result.status !== 0) {
  process.exit(result.status || 1);
}

console.log(`Built ${exePath}`);
