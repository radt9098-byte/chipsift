/**
 * Shared harness for the ChipSift Clips extension tests.
 *
 * These tests load the unpacked extension into a real headless Edge and drive it
 * over the Chrome DevTools Protocol. There is no unit-test substitute for this:
 * the parts that can break - the isolated world, the message bridge, the CSS
 * Highlight API, storage quotas - only exist inside a browser with the extension
 * installed.
 *
 * Run as: node scripts/ext-tests/run.mjs [suite...]
 */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

export const EXT_DIR = resolve("extensions/chipsift-clip");
export const SITE = "https://chipsift.pages.dev";

/** Read from the manifest so the id can never drift from the real one. */
export function readExtensionId(manifest = join(EXT_DIR, "manifest.json")) {
  const parsed = JSON.parse(readFileSync(manifest, "utf8"));
  if (!parsed.key) throw new Error("manifest has no key, so the id would not be stable");
  return idFromKey(parsed.key);
}

/** Chrome's extension id = first 32 hex chars of SHA-256(DER key), mapped a-p. */
function idFromKey(base64Key) {
  const der = Buffer.from(base64Key, "base64");
  const hex = createHash("sha256").update(der).digest("hex").slice(0, 32);
  return [...hex].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join("");
}

function freePort() {
  return new Promise((res, rej) => {
    const server = createServer();
    server.unref();
    server.on("error", rej);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => res(port));
    });
  });
}

function findBrowser() {
  // Chrome and Edge share the flags and the protocol, so either works. Chrome is
  // tried first because it is the more common Chromium browser and its
  // `chrome.*` namespace matches the extension's.
  const candidates = [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/microsoft-edge",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  ];
  const found = process.env.BROWSER_PATH || candidates.find((path) => existsSync(path));
  if (!found) throw new Error("No Chromium browser found; set BROWSER_PATH");
  return found;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export { sleep };

/**
 * Launch Edge with the extension loaded and return a small CDP client.
 * `close()` stops the browser and removes its profile.
 */
export async function launch() {
  const port = await freePort();
  const profile = mkdtempSync(join(tmpdir(), "chipsift-ext-"));
  const browser = spawn(
    findBrowser(),
    [
      "--headless=new",
      "--disable-gpu",
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-features=Translate",
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${profile}`,
      `--disable-extensions-except=${EXT_DIR}`,
      `--load-extension=${EXT_DIR}`,
      "about:blank",
    ],
    { stdio: "ignore", detached: false },
  );

  const base = `http://127.0.0.1:${port}`;
  let version = null;
  for (let i = 0; i < 60; i++) {
    try {
      version = await (await fetch(`${base}/json/version`)).json();
      break;
    } catch {
      await sleep(500);
    }
  }
  if (!version) {
    browser.kill();
    throw new Error("Edge did not expose a debugging port");
  }

  const client = await connect(version.webSocketDebuggerUrl);
  client.base = base;
  client.close = async () => {
    try {
      await client.send("Browser.close");
    } catch {
      /* already gone */
    }
    client.ws.close();
    browser.kill();
    await sleep(1000);
    try {
      rmSync(profile, { recursive: true, force: true });
    } catch {
      /* the profile is in the temp dir; a leftover is harmless */
    }
  };
  return client;
}

/** Minimal CDP client: send, attach, evaluate. */
export async function connect(webSocketUrl) {
  const ws = new WebSocket(webSocketUrl);
  await new Promise((res, rej) => {
    ws.addEventListener("open", res, { once: true });
    ws.addEventListener("error", rej, { once: true });
  });

  let nextId = 0;
  const pending = new Map();
  const listeners = new Set();

  ws.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const entry = pending.get(message.id);
      pending.delete(message.id);
      message.error ? entry.reject(new Error(JSON.stringify(message.error))) : entry.resolve(message.result);
      return;
    }
    for (const listener of listeners) listener(message);
  });

  const send = (method, params, sessionId) => {
    const id = ++nextId;
    ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
  };

  return {
    ws,
    send,
    on: (fn) => listeners.add(fn),
    off: (fn) => listeners.delete(fn),

    /** Attach to a target and get a scoped evaluator. */
    async attach(targetId) {
      const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
      await send("Runtime.enable", {}, sessionId);
      const call = (method, params) => send(method, params, sessionId);
      const evaluate = async (expression) => {
        const result = await call("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
        if (result.exceptionDetails) {
          const detail = result.exceptionDetails;
          return { __err: detail.exception?.description || detail.text || "evaluation failed" };
        }
        return result.result?.value;
      };
      return { sessionId, call, evaluate };
    },

    /** Open a tab and attach to it. */
    async open(url) {
      const { targetId } = await send("Target.createTarget", { url });
      return this.attach(targetId);
    },

    /** Wait until a page reports a ready state, then until `readyWhen` is true. */
    async waitFor(page, readyWhen, tries = 80) {
      for (let i = 0; i < tries; i++) {
        await sleep(250);
        if ((await page.evaluate("document.readyState")) === "complete") break;
      }
      if (!readyWhen) return;
      for (let i = 0; i < tries; i++) {
        if ((await page.evaluate(readyWhen)) === true) return;
        await sleep(250);
      }
    },

    async screenshot(page, path) {
      const { data } = await page.call("Page.captureScreenshot", { format: "png" });
      writeFileSync(path, Buffer.from(data, "base64"));
      return path;
    },
  };
}

/** Tiny assertion counter, so every suite reports the same way. */
export function reporter(title) {
  let failures = 0;
  let total = 0;
  console.log(`\n${title}\n${"-".repeat(title.length)}`);
  return {
    check(ok, label, extra = "") {
      total += 1;
      if (!ok) failures += 1;
      console.log(`${ok ? "PASS" : "FAIL"}  ${label}${extra ? `  ${extra}` : ""}`);
    },
    finish() {
      console.log(`\n${total - failures}/${total} passed`);
      return failures;
    },
  };
}
