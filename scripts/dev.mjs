import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const web = join(root, "web");
const next = join(web, "node_modules", "next", "dist", "bin", "next");
const windows = process.platform === "win32";

if (!existsSync(next)) {
  console.error("Install frontend dependencies first with npm ci --prefix web.");
  process.exit(1);
}

const workDir = mkdtempSync(join(tmpdir(), "courtflow-"));
const api = join(workDir, windows ? "courtflow.exe" : "courtflow");
const running = new Set();
let stopping = false;

function start(command, args, cwd, env = process.env) {
  const child = spawn(command, args, { cwd, env, stdio: "inherit", detached: !windows });
  running.add(child);
  return new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("close", (code) => {
      running.delete(child);
      resolve(code ?? 1);
    });
  });
}

function stop() {
  if (stopping) return;
  stopping = true;
  for (const child of running) {
    if (!child.pid) continue;
    if (windows) {
      spawnSync("taskkill.exe", ["/pid", String(child.pid), "/t", "/f"], { stdio: "ignore" });
    } else {
      try {
        process.kill(-child.pid, "SIGTERM");
      } catch (error) {
        if (error.code !== "ESRCH") console.error(error.message);
      }
    }
  }
}

process.on("SIGINT", stop);
process.on("SIGTERM", stop);

try {
  const buildStatus = await start("go", ["-C", "api", "build", "-o", api, "."], root);
  if (!stopping && buildStatus === 0) {
    const env = {
      ...process.env,
      COURTFLOW_DEMO: process.env.COURTFLOW_DEMO ?? (process.env.DATABASE_URL ? "0" : "1"),
    };
    const servers = [
      start(api, [], root, env),
      start(process.execPath, [next, "dev", "--webpack", "--hostname", "127.0.0.1"], web),
    ];
    try {
      const status = await Promise.race(servers);
      if (!stopping) process.exitCode = status;
    } finally {
      stop();
      await Promise.allSettled(servers);
    }
  } else if (!stopping) {
    process.exitCode = buildStatus;
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  stop();
  rmSync(workDir, { recursive: true, force: true, maxRetries: 3 });
}
