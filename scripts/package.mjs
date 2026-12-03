import { execFileSync } from "node:child_process";
import { existsSync, rmSync } from "node:fs";

if (!existsSync("dist/manifest.json") || !existsSync("dist/background.js")) {
  console.error("Build dist/ first. manifest.json and background.js must sit at the extension root.");
  process.exit(1);
}

rmSync("neushua-studio-side-by-side.zip", { force: true });
execFileSync("zip", ["-r", "-q", "../neushua-studio-side-by-side.zip", "."], {
  cwd: "dist",
  stdio: "inherit",
});
console.log("Wrote neushua-studio-side-by-side.zip");
