import * as fs from "fs";
import * as path from "path";
import * as cp from "child_process";

const rootDir = ".";

const entries = fs.readdirSync(rootDir, { withFileTypes: true });

let hasFailure = false;

for (const entry of entries) {
  if (!entry.isDirectory()) continue;

  const subdir = entry.name;
  if (subdir === "scripts" || subdir === "node_modules" || subdir === "snippets" || subdir === ".git" || subdir === ".github") continue;

  const pkgPath = path.join(rootDir, subdir, "package.json");
  if (!fs.existsSync(pkgPath)) continue;

  console.log(`--> Found package.json in '${subdir}'. Running 'npm run compile'...`);

  try {
    cp.execSync("npm run compile", {
      cwd: path.join(rootDir, subdir),
      stdio: "inherit",
    });
    console.log(`Successfully compiled '${subdir}'.`);
  } catch {
    console.error(`ERROR: Compilation failed for '${subdir}'. Check the output above.`);
    hasFailure = true;
    break;
  }
}

if (hasFailure) {
  process.exit(1);
}

console.log("Package compilation search complete.");
