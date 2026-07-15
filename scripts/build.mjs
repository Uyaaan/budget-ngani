import { spawnSync } from "node:child_process";
import process from "node:process";

const cli = "node_modules/vinext/dist/cli.js";
const major = Number(process.versions.node.split(".")[0]);
const command = major === 22
  ? { file: process.execPath, args: [cli, "build"] }
  : {
      file: "npx",
      args: ["--yes", "--package=node@22", "node", cli, "build"],
    };

const result = spawnSync(command.file, command.args, {
  cwd: process.cwd(),
  env: process.env,
  shell: process.platform === "win32" && major !== 22,
  stdio: "inherit",
});

if (result.error) console.error(result.error.message);
process.exit(result.status ?? 1);
