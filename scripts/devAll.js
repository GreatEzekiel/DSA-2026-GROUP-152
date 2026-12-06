import { spawn } from "node:child_process";
import process from "node:process";

const BLUE = "\x1b[34m";
const GREEN = "\x1b[32m";
const RESET = "\x1b[0m";
const BOLD = "\x1b[1m";

function logPrefixed(prefix, color, data) {
  const lines = data.toString().split(/\r?\n/);
  for (const line of lines) {
    if (line.trim().length > 0) {
      console.log(`${color}${BOLD}[${prefix}]${RESET} ${line}`);
    }
  }
}

console.log(`${BOLD}Starting EventPulse fullstack development environment...${RESET}\n`);

const isWindows = process.platform === "win32";
const npxCmd = isWindows ? "npx.cmd" : "npx";

// Spawn backend API server
const backend = spawn(process.execPath, ["src/server/createAppServer.js"], {
  env: { ...process.env, NODE_ENV: "development" },
  stdio: ["ignore", "pipe", "pipe"],
});

backend.stdout.on("data", (data) => logPrefixed("API", BLUE, data));
backend.stderr.on("data", (data) => logPrefixed("API", BLUE, data));

// Spawn Vite frontend dev server
const vite = spawn(npxCmd, ["vite"], {
  env: { ...process.env },
  stdio: ["ignore", "pipe", "pipe"],
});

vite.stdout.on("data", (data) => logPrefixed("Vite", GREEN, data));
vite.stderr.on("data", (data) => logPrefixed("Vite", GREEN, data));

function cleanup() {
  console.log(`\n${BOLD}Shutting down servers...${RESET}`);
  backend.kill("SIGTERM");
  vite.kill("SIGTERM");
  setTimeout(() => process.exit(0), 500);
}

process.on("SIGINT", cleanup);
process.on("SIGTERM", cleanup);

backend.on("exit", (code) => {
  if (code !== 0 && code !== null) {
    console.error(`[API] Server process exited with code ${code}`);
  }
});

vite.on("exit", (code) => {
  if (code !== 0 && code !== null) {
    console.error(`[Vite] Dev server process exited with code ${code}`);
  }
});
