// Test the built browser artifact, including CSS and signature verification.
// Playwright intercepts every request. No reader keys or public writes are needed.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { schnorr } from "@noble/curves/secp256k1.js";

const bundle = readFileSync(new URL("../dist/comments.js", import.meta.url));
const asset = "https://cdn.eachroot.com/kintalk/v1/comments.js";
const relay = "wss://kintalk.eachroot.com/";
const article = "https://blog.example/notes/ordinary-slug/";
const explicitTopic = "https://blog.example/6b1a80a5-298e-4d4e-9588-016afb98fe3c/";
const localAsset = "https://blog.example/kinpage-plugins/kintalk/comments.js";
const records = new Map();
const listeners = new Map();
const writes = [];
const errors = [];
const tag = (event, name) => event.tags.find(t => t[0] === name)?.[1];

function hash({ pubkey, created_at, kind, tags, content }) {
  return createHash("sha256").update(JSON.stringify([0, pubkey, created_at, kind, tags, content])).digest();
}

function identity() {
  const { secretKey, publicKey } = schnorr.keygen();
  const pubkey = Buffer.from(publicKey).toString("hex");
  function sign(draft) {
    const event = { ...draft, pubkey };
    const digest = hash(event);
    return { ...event, id: digest.toString("hex"), sig: Buffer.from(schnorr.sign(digest, secretKey)).toString("hex") };
  }
  function comment(topic, content) {
    return sign({
      created_at: Math.floor(Date.now() / 1000) - 2, kind: 1111, content,
      tags: [["I", topic], ["K", "web"], ["i", topic], ["k", "web"]],
    });
  }
  return { pubkey, sign, comment };
}

function publish(event, ws) {
  const topic = tag(event, "I");
  assert.equal(topic, listeners.get(ws).topic);
  assert.equal(event.kind, 1111);
  assert.equal(tag(event, "K"), "web");
  const digest = hash(event);
  assert.equal(event.id, digest.toString("hex"));
  assert(schnorr.verify(Buffer.from(event.sig, "hex"), digest, Buffer.from(event.pubkey, "hex")));
  const prior = records.get(topic) || [];
  if (tag(event, "k") === "1111") {
    const parent = prior.find(e => e.id === tag(event, "e"));
    assert(parent);
    assert.equal(tag(event, "p"), parent.pubkey);
  } else {
    assert.equal(tag(event, "k"), "web");
    assert.equal(tag(event, "i"), topic);
  }
  writes.push(event);
  records.set(topic, [...prior, event]);
  ws.send(JSON.stringify(["OK", event.id, true, "accepted"]));
  for (const subscriber of listeners.values()) {
    if (subscriber.topic === topic) subscriber.emit(event);
  }
}

function attachRelay(ws, subscriptions, options) {
  let declined;
  ws.onClose(() => listeners.delete(ws));
  ws.onMessage(raw => {
    try {
      const [op, id, filter] = JSON.parse(raw);
      if (op === "CLOSE") return void listeners.delete(ws);
      if (op === "EVENT") {
        if (options.declineOnce && !declined) {
          declined = id;
          return ws.send(JSON.stringify(["OK", id.id, false, "test"]));
        }
        if (declined) assert.deepEqual(id, declined);
        return publish(id, ws);
      }
      assert.equal(op, "REQ");
      assert.deepEqual(filter.kinds, [1111]);
      assert.equal(filter["#I"].length, 1);
      const topic = filter["#I"][0];
      const emit = event => ws.send(JSON.stringify(["EVENT", id, event]));
      const subscription = { ws, address: ws.url(), topic, emit };
      subscriptions.push(subscription);
      listeners.set(ws, subscription);
      for (const event of records.get(topic) || []) emit(event);
      ws.send(JSON.stringify(["EOSE", id]));
    } catch (err) {
      errors.push(err);
    }
  });
}

const embed = attrs => '<script src="' + asset + '" defer ' + (attrs || "") + '></script>';

function staticPage({ attrs, canonical, before = "", after = "", head = false }) {
  return `<!doctype html><html lang="zh-CN">
    <head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
      ${canonical ? '<link rel="canonical" href="' + canonical + '">' : ""}
      ${head ? embed(attrs) : ""}
    </head>
    <body><main><article>One static article</article>
      ${before}${head ? "" : embed(attrs)}${after}
    </main></body></html>`;
}

// The publisher pre-renders the panel, supplies trusted configuration and uses its local script.
function publishedPage(approved, hidden) {
  const config = { version: 1, topic: explicitTopic, relay, archive: [approved], hidden: [hidden.id] };
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"></head><body>
    <article><section class="kintalk-comments" id="nostr-comments" data-kintalk-comments>
      <h2>Comments</h2><ol data-comments><li data-event-id="${approved.id}">Approved comment</li></ol>
      <p data-no-comments hidden></p><p data-relay-status></p>
      <form hidden>
        <p data-reply-label></p><button type="button" data-clear-reply hidden></button>
        <label>Comment<textarea required></textarea></label>
        <button type="submit"></button><button type="button" data-discard hidden></button>
      </form>
      <p data-comment-status></p>
      <script type="application/json" data-comment-config>${JSON.stringify(config).replaceAll("<", "\\u003c")}</script>
    </section></article>
    <script defer src="../kinpage-plugins/kintalk/comments.js"></script>
  </body></html>`;
}

async function reader(url, options = {}) {
  const context = await browser.newContext({
    locale: "zh-CN", serviceWorkers: "block", colorScheme: options.scheme || "light",
    viewport: { width: options.width || 900, height: 900 },
  });
  const subscriptions = [];
  const resources = [];
  if (!options.noSigner) {
    const signer = identity();
    await context.exposeFunction("signDraft", draft => {
      const event = signer.sign(draft);
      if (options.badSigner) event.sig = "0".repeat(128);
      return event;
    });
    await context.addInitScript(pubkey => {
      window.nostr = { signEvent: draft => window.signDraft(draft), getPublicKey: async () => pubkey };
    }, signer.pubkey);
  }
  await context.route("**/*", route => {
    const request = route.request();
    if (request.isNavigationRequest()) {
      return route.fulfill({
        contentType: "text/html; charset=utf-8", body: options.page || staticPage(options),
        headers: options.sandbox ? { "content-security-policy": "sandbox allow-scripts allow-forms" } : {},
      });
    }
    resources.push(request.url());
    if (request.url() === asset || request.url() === localAsset) {
      return route.fulfill({ contentType: "application/javascript", body: bundle });
    }
    return route.abort();
  });
  await context.routeWebSocket(/.*/, ws => attachRelay(ws, subscriptions, options));
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  page.on("pageerror", err => errors.push(err));
  await page.goto(url);
  const panel = page.locator("section[data-kintalk-comments]");
  await panel.locator("[data-no-comments]:visible, [data-reply]:visible").first().waitFor();
  assert.equal(await panel.count(), 1);
  assert.equal(subscriptions.length, 1);
  assert(resources.includes(options.page ? localAsset : asset));
  assert(resources.every(r => r === (options.page ? localAsset : asset)), "unexpected extra assets " + resources);
  const { topic, address, emit } = subscriptions[0];
  assert.equal(await panel.getAttribute("data-topic"), topic);
  return {
    context, page, panel, topic, address, emit, rows: panel.locator("[data-event-id]"),
    async post(text) {
      await panel.locator("form textarea").fill(text);
      await panel.locator("form [type=submit]").click();
    },
    async close() {
      for (const { ws } of subscriptions) listeners.delete(ws);
      await context.close();
    },
  };
}

async function conversation() {
  const first = await reader(article + "?from=example#comments", { width: 320 });
  const second = await reader(article, { width: 390, attrs: 'data-theme="dark" data-lang="en"' });
  assert.equal(first.topic, second.topic);
  assert.match(first.topic, /^https:\/\/blog\.example\/\.well-known\/nostr-comments\/[\da-f]{8}-[\da-f]{4}-8[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}\/$/);
  assert.equal(first.address, relay);
  assert.equal(await first.panel.getAttribute("data-theme"), "light");
  assert.equal(await second.panel.getAttribute("data-theme"), "dark");
  for (const item of [first, second]) await item.panel.locator("[data-identity]").selectOption("nostr");
  assert.equal(await first.panel.locator("[type=submit]").textContent(), "签名并发送");
  assert.equal(await second.panel.locator("[type=submit]").textContent(), "Sign and send");

  const content = "Public question <img src=x onerror='window.injected=true'>";
  await first.post(content);
  await second.rows.first().waitFor();
  assert.equal(writes.length, 1);
  assert.equal(writes[0].content, content);
  assert.equal(await second.rows.locator("img").count(), 0);
  await second.panel.locator("[data-reply]").first().click();
  await second.post("Answered by another signer");
  await first.panel.locator("[data-comments] li li").first().waitFor();
  assert.equal(writes.length, 2);
  assert.equal(tag(writes[1], "e"), writes[0].id);
  assert.notEqual(writes[0].pubkey, writes[1].pubkey);
  assert.equal(await first.rows.count(), 2);

  const sender = identity();
  first.emit({ ...sender.comment(first.topic, "Invalid signature"), sig: "0".repeat(128) });
  first.emit(sender.comment(explicitTopic, "Different article"));
  first.emit({ ...writes[0], content: "Modified comment" });
  first.emit(writes[1]);
  first.emit(sender.comment(first.topic, "Last valid message"));
  await first.panel.getByText("Last valid message", { exact: true }).waitFor();
  assert.equal(await first.rows.count(), 3);
  for (const item of [first, second]) {
    assert(await item.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "mobile overflow");
  }
  await first.page.emulateMedia({ colorScheme: "dark" });
  await first.page.waitForFunction(() => document.querySelector("[data-kintalk-comments]").dataset.theme === "dark");
  await first.page.evaluate(() => { document.documentElement.lang = "en"; });
  await first.panel.locator("h2", { hasText: "Comments" }).waitFor();
  assert.equal(await first.panel.locator("[data-reply]").first().textContent(), "Reply");
  await first.close();
  await second.close();
  console.log("PASS one-line embed, two signers, live replies, verification, text escaping, themes and language");
  return first.topic;
}

async function configuration(topic) {
  const alias = await reader("https://blog.example/alias#fragment", {
    canonical: "/notes/ordinary-slug/?utm_source=test#page", noSigner: true,
  });
  assert.equal(alias.topic, topic);
  await alias.panel.locator("[data-comments] li li").first().waitFor();
  await alias.panel.locator("[data-identity]").selectOption("nostr");
  await alias.post("No signer");
  await alias.panel.locator("[data-comment-status]", { hasText: "NIP-07" }).waitFor();
  await alias.close();

  const custom = await reader("https://blog.example/other/", {
    before: '<div id="nostr-comments"></div>', attrs: 'data-relay="wss://secondary.example/nostr" data-theme="light"',
    scheme: "dark",
  });
  assert.notEqual(custom.topic, topic);
  assert.equal(custom.address, "wss://secondary.example/nostr");
  assert.equal(await custom.panel.getAttribute("data-theme"), "light");
  assert.equal(await custom.rows.count(), 0);
  assert.equal(await custom.page.locator("#nostr-comments > section[data-kintalk-comments]").count(), 1);
  await custom.close();

  const explicit = await reader(article, { attrs: 'data-topic="' + explicitTopic + '"', badSigner: true });
  assert.equal(explicit.topic, explicitTopic);
  await explicit.panel.locator("[data-identity]").selectOption("nostr");
  await explicit.post("Bad signature");
  await explicit.panel.locator("[data-comment-status]", { hasText: /签名/ }).waitFor();
  assert.equal(writes.length, 2);
  await explicit.close();

  const duplicate = await reader("https://blog.example/duplicate/", { after: embed() });
  await duplicate.close();
  const head = await reader("https://blog.example/head/", { head: true });
  assert.equal(await head.page.locator("article section[data-kintalk-comments]").count(), 1);
  await head.close();
  console.log("PASS canonical URL, explicit topic, missing/invalid signer, relay override, duplicate and head loading");
}

async function publisher() {
  const sender = identity();
  const approved = sender.comment(explicitTopic, "Approved comment");
  const hidden = sender.comment(explicitTopic, "Hidden item");
  records.set(explicitTopic, [hidden]);
  const published = await reader(explicitTopic, { page: publishedPage(approved, hidden) });
  assert.equal(published.topic, explicitTopic);
  assert.equal(published.address, relay);
  published.emit(approved);
  published.emit(sender.comment(explicitTopic, "Last visible comment"));
  await published.panel.getByText("Last visible comment", { exact: true }).waitFor();
  assert.equal(await published.rows.count(), 2);
  assert(!(await published.panel.innerText()).includes(hidden.content));
  await published.panel.locator('[data-event-id="' + approved.id + '"] [data-reply]').first().click();
  records.set(explicitTopic, [approved, hidden]);
  await published.post("Reply to the archive");
  await published.panel.locator("[data-comments] li li").first().waitFor();
  assert.equal(tag(writes[2], "e"), approved.id);
  assert.equal(writes.length, 3);
  await published.close();
  console.log("PASS local script, pre-rendered archive, hidden events and reply to archived comment");
}

async function failuresAndRetry() {
  const target = "https://guest.example/recovery/";
  const blocked = await reader(target, { noSigner: true });
  await blocked.post("Keep this identity");
  await blocked.panel.getByText("Keep this identity", { exact: true }).waitFor();
  const saved = writes.length;
  const checked = await blocked.page.evaluate(async () => {
    const open = indexedDB.open("kintalk-guest");
    await new Promise((resolve, reject) => { open.onsuccess = resolve; open.onerror = reject; });
    const db = open.result;
    const tx = db.transaction("identities", "readwrite");
    const store = tx.objectStore("identities");
    const req = store.get(location.origin);
    let wrapped = false;
    req.onsuccess = () => {
      const { key, ciphertext, iv } = req.result;
      wrapped = key instanceof CryptoKey && !key.extractable && ciphertext.byteLength === 48 && iv.byteLength === 12;
      store.put({ key, iv, ciphertext: new Uint8Array(48).buffer }, location.origin);
    };
    await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onabort = reject; });
    db.close();
    return wrapped;
  });
  assert(checked);
  await blocked.post("Keep this draft");
  await blocked.panel.locator("[data-temporary]:visible").waitFor();
  assert.equal(writes.length, saved);
  assert.equal(await blocked.panel.locator("textarea").inputValue(), "Keep this draft");
  await blocked.close();

  const item = await reader(target, { noSigner: true, declineOnce: true });
  await item.post("Retry once");
  const retry = item.panel.locator("[type=submit]");
  await item.panel.getByText("重新发送", { exact: true }).waitFor();
  assert(await item.panel.locator("[data-identity]").isDisabled());
  assert(await item.panel.locator("textarea").evaluate(e => e.readOnly));
  await retry.click();
  await item.panel.getByText("Retry once", { exact: true }).waitFor();
  assert.equal(writes.length, saved + 1);
  assert.equal(await item.panel.locator("textarea").inputValue(), "");
  assert(!(await item.panel.locator("[data-identity]").isDisabled()));
  await item.close();
  console.log("PASS non-exportable wrapping key, corrupt storage, retained drafts and same-event retry");
}

async function guests() {
  const url = "https://guest.example/first/";
  const guest = await reader(url, { noSigner: true, width: 320 });
  const { page, panel } = guest;
  const mode = panel.locator("[data-identity]");
  const databases = () => page.evaluate(async () => (await indexedDB.databases()).length);
  assert.equal(await databases(), 0, "reading must not create an identity");
  assert.equal(await mode.inputValue(), "guest");
  const sent = async (p, text) => {
    await p.locator("textarea").fill(text);
    await p.locator("[type=submit]").click();
    await p.locator("[data-comments]").getByText(text, { exact: true }).first().waitFor();
    return writes.find(e => e.content === text);
  };
  const other = await page.context().newPage();
  await other.goto(url);
  await other.locator("[data-no-comments]:visible").waitFor();
  const [first, concurrent] = await Promise.all([
    sent(panel, "First guest"), sent(other.locator("[data-kintalk-comments]"), "Concurrent guest"),
  ]);
  assert.equal(first.pubkey, concurrent.pubkey, "concurrent tabs must agree on first use");
  assert.deepEqual(Object.keys(first).sort(), ["content","created_at","id","kind","pubkey","sig","tags"]);
  await other.close();
  assert.equal(await databases(), 1);
  assert(await page.evaluate(() => !localStorage.length && !sessionStorage.length));
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.reload();
  await panel.locator('[data-reply="' + first.id + '"]').click();
  const reply = await sent(panel, "Guest reply");
  assert.equal(reply.pubkey, first.pubkey);
  assert.equal(tag(reply, "e"), first.id);
  await page.goto("https://guest.example/another/");
  const sibling = await sent(panel, "Another article");
  assert.equal(sibling.pubkey, first.pubkey);
  await page.goto("https://second.example/first/");
  const foreign = await sent(panel, "Another host");
  assert.notEqual(foreign.pubkey, first.pubkey);
  await page.goto(url);
  await page.evaluate(async () => {
    for (const db of await indexedDB.databases()) {
      await new Promise((resolve, reject) => {
        const req = indexedDB.deleteDatabase(db.name);
        req.onsuccess = resolve;
        req.onerror = reject;
      });
    }
  });
  await page.reload();
  const afterClear = await sent(panel, "New identity after clearing data");
  assert.notEqual(afterClear.pubkey, first.pubkey);
  await guest.close();

  const sandbox = await reader(url, { noSigner: true, sandbox: true, width: 320 });
  const before = writes.length;
  await sandbox.post("Use only for this page");
  await sandbox.panel.locator("[data-temporary]:visible").waitFor();
  assert.equal(writes.length, before, "storage failure must not silently change identities");
  assert.equal(await sandbox.panel.locator("textarea").inputValue(), "Use only for this page");
  await sandbox.panel.locator("[data-temporary]").click();
  assert.equal(writes.length, before);
  const one = await sent(sandbox.panel, "Use only for this page");
  const two = await sent(sandbox.panel, "Still temporary");
  assert.equal(one.pubkey, two.pubkey);
  await sandbox.page.reload();
  await sandbox.panel.locator("[data-reply]").first().waitFor();
  await sandbox.post("New temporary");
  await sandbox.panel.locator("[data-temporary]").click();
  const three = await sent(sandbox.panel, "New temporary");
  assert.notEqual(three.pubkey, one.pubkey);
  await sandbox.close();

  const both = await reader(url, { width: 375 });
  const local = await sent(both.panel, "Default even with extension");
  await both.panel.locator("[data-identity]").selectOption("nostr");
  const external = await sent(both.panel, "Explicit extension");
  assert.notEqual(local.pubkey, external.pubkey);
  await both.panel.locator("[data-identity]").selectOption("guest");
  const again = await sent(both.panel, "Back to guest");
  assert.equal(local.pubkey, again.pubkey);
  await both.close();
  console.log("PASS guest signing, concurrent tabs, reload, replies, site isolation, clearing data, temporary mode and signer switch");
}

const chrome = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: "chrome" };
const browser = await chromium.launch({ ...chrome, headless: true });
try {
  const topic = await conversation();
  await configuration(topic);
  await publisher();
  await guests();
  await failuresAndRetry();
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
