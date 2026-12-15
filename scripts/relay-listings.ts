// Read only the public listings configured by this deployment. The remote side checks the URL and cadence again.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { setTimeout as pause } from "node:timers/promises";

const defs = JSON.parse(readFileSync(new URL("../industry/sources.json", import.meta.url), "utf8")).sources;
function remote(input?: object) {
  const task = "sudo -n docker exec -i powerai-ai-worker-1 node scripts/receive-listing.ts";
  const output = execFileSync("ssh", ["-T", "-oBatchMode=yes", "-oConnectTimeout=10", "e-ai-production", input ? task : task + " --due"],
    { input: input ? JSON.stringify(input) : "", encoding: "utf8", timeout: 90_000, windowsHide: true });
  return JSON.parse(output.trim().split("\n").at(-1)!);
}

const due = new Set<string>(remote());
const searches = [...due].filter(id => id.startsWith("web-ccgp-"));
const selected = searches[Math.floor(Date.now() / 900_000) % searches.length];
for (const { id, config } of defs) {
  if (!due.has(id)) continue;
  const url = config.url ?? config.feedUrl;
  const government = id.startsWith("web-ccgp-");
  // Spread the seven queries over separate runs. Do not retry denials or follow redirects.
  if (government && id !== selected) continue;
  try {
    const raw = execFileSync("curl", ["-q", "--proto", "=https", "-fsS", "--max-time", "45", "--max-filesize", "3000000",
      "--compressed", "--user-agent", "PowerAIHotBot/1.0", "--write-out", "%{http_code}", url],
      { maxBuffer: 3_000_010, timeout: 50_000, windowsHide: true });
    if (raw.subarray(-3).toString() !== "200") throw new Error("listing unavailable");
    const body = raw.subarray(0, -3);
    if (!body.length || /<title[^>]*>\s*(?:频繁访问|验证码|请求过于频繁)/i.test(body.toString())) throw new Error("listing unavailable");
    const result = remote({ id, url, at: Date.now(), body: body.toString("base64") });
    console.log(id, result.status, result.found);
    if (result.status !== "ok") process.exitCode = 1;
  } catch {
    console.error(id, "listing unavailable");
    process.exitCode = 1;
  }
  await pause(4000);
}
