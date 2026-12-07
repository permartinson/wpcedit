// Builds the app and pushes dist/ to the gh-pages branch.
// Uses Node's own child_process, so the deploy needs no extra packages.
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");

const run = (command, args) => execFileSync(command, args, { stdio: "inherit" });

// Go back to the branch we started on, not a fixed name.
const branch = execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], { encoding: "utf8" }).trim();

try {
  run("git", ["checkout", "--orphan", "gh-pages"]);
  console.log("Building...");
  run("npm", ["run", "build"]);
  // Understand if it's dist or build folder
  const folderName = fs.existsSync("dist") ? "dist" : "build";
  run("git", ["--work-tree", folderName, "add", "--all"]);
  run("git", ["--work-tree", folderName, "commit", "-m", "gh-pages"]);
  console.log("Pushing to gh-pages...");
  run("git", ["push", "origin", "HEAD:gh-pages", "--force"]);
  fs.rmSync(folderName, { recursive: true, force: true });
  run("git", ["checkout", "-f", branch]);
  run("git", ["branch", "-D", "gh-pages"]);
  console.log("Successfully deployed");
} catch (e) {
  console.log(e.message);
  process.exit(1);
}
