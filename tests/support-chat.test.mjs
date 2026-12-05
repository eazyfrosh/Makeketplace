import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";

const source = ts.transpileModule(readFileSync(new URL("../src/app/api/support-chat/route.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const id = uid => createHash("sha256").update(uid).digest("hex");
const requestId = "12345678-1234-4123-8123-123456789abc";
function setup() {
  const records = new Map();
  const auth = { caller: { uid: "alice", email: "alice@example.test", role: "customer" } };
  function ref(path) {
    return {
      id: path.split("/").at(-1), path,
      doc(key) { return ref(`${path}/${key}`); },
      collection(key) { return ref(`${path}/${key}`); },
      orderBy() { return this; }, limit() { return this; },
      async get() { return { docs: [...records].filter(([key]) => key.startsWith(`${path}/`) && key.split("/").length === path.split("/").length + 1).sort((a,b) => String(b[1].createdAt || b[1].updatedAt).localeCompare(String(a[1].createdAt || a[1].updatedAt))).map(([key, value]) => ({ id: key.split("/").at(-1), data: () => value })) }; },
    };
  }
  const database = {
    collection: ref,
    async runTransaction(fn) {
      const writes = [];
      const result = await fn({
        async get(target) { const value = records.get(target.path); return { exists: Boolean(value), data: () => value }; },
        set(target, value, options) { writes.push([target.path, options?.merge ? { ...records.get(target.path), ...value } : value]); },
      });
      writes.forEach(([key, value]) => records.set(key, value));
      return result;
    },
  };
  const dbModule = { isAdminDbConfigured: true, adminDb: database };
  const exports = {};
  runInNewContext(source, { exports, URL, Date, require(name) {
    if (name === "node:crypto") return { createHash };
    if (name === "next/server") return { NextResponse: { json: (data, options) => Response.json(data, options) } };
    if (name.endsWith("admin-db")) return dbModule;
    if (name.endsWith("verify-auth")) return { verifyCaller: async () => auth.caller };
    throw new Error(name);
  } });
  const get = query => exports.GET(new Request(`https://example.test/api/support-chat${query || ""}`));
  const post = body => exports.POST(new Request("https://example.test/api/support-chat", { method: "POST", body: JSON.stringify(body) }));
  return { records, auth, get, post, dbModule };
}

test("private messages require authentication and return non-cacheable responses", async () => {
  const app = setup(); app.auth.caller = null;
  const response = await app.get();
  assert.equal(response.status, 401);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal((await app.post({ text: "Hi", id: requestId })).status, 401);
});

test("identity and sender come from verified auth; retries do not duplicate messages", async () => {
  const app = setup();
  const message = { id: requestId, text: "Hello", userId: "victim", sender: "support", email: "victim@example.test" };
  assert.equal((await app.post(message)).status, 200);
  assert.equal((await app.post(message)).status, 200);
  const conversation = app.records.get(`supportChatConversations/${id("alice")}`);
  assert.equal(conversation.userId, "alice");
  assert.equal(conversation.email, "alice@example.test");
  assert.equal(conversation.awaitingReply, true);
  const messages = (await (await app.get()).json()).messages;
  assert.equal(messages.length, 1);
  assert.equal(messages[0].sender, "customer");
  assert.equal((await app.post({ ...message, text: "Overwrite" })).status, 409);
});

test("customers cannot read, send to, or list another customer's conversation", async () => {
  const app = setup();
  await app.post({ id: requestId, text: "Private" });
  app.auth.caller = { uid: "bob", email: "bob@example.test", role: "customer" };
  assert.equal((await app.get(`?conversationId=${id("alice")}`)).status, 403);
  assert.equal((await app.post({ id: requestId, text: "Intrude", conversationId: id("alice") })).status, 403);
  assert.equal((await app.get("?inbox=1")).status, 403);
  assert.deepEqual((await (await app.get()).json()).messages, []);
});

test("admins read and reply; customers receive the saved support reply", async () => {
  const app = setup();
  await app.post({ id: requestId, text: "Help" });
  app.auth.caller = { uid: "admin", email: "admin@example.test", role: "admin" };
  const inbox = await (await app.get("?inbox=1")).json();
  assert.equal(inbox.conversations[0].email, "alice@example.test");
  assert.equal((await app.post({ id: "22345678-1234-4123-8123-123456789abc", text: "We can help", conversationId: id("alice") })).status, 200);
  app.auth.caller = { uid: "alice", email: "alice@example.test", role: "customer" };
  const messages = (await (await app.get()).json()).messages;
  assert.equal(messages.find(message => message.sender === "support").text, "We can help");
  assert.equal(app.records.get(`supportChatConversations/${id("alice")}`).awaitingReply, false);
});

test("invalid input, rapid sends and absent conversations fail without saving", async () => {
  const app = setup();
  for (const text of [" ", "a".repeat(2001)]) assert.equal((await app.post({ id: requestId, text })).status, 400);
  assert.equal((await app.get("?conversationId=../bad")).status, 400);
  await app.post({ id: requestId, text: "Hello" });
  assert.equal((await app.post({ id: "22345678-1234-4123-8123-123456789abc", text: "Too soon" })).status, 429);
  app.auth.caller = { uid: "admin", email: "admin@example.test", role: "admin" };
  assert.equal((await app.post({ id: requestId, text: "Hello", conversationId: id("absent") })).status, 404);
});

test("storage outage is explicit and never pretends a message was delivered", async () => {
  const app = setup(); app.dbModule.isAdminDbConfigured = false;
  assert.equal((await app.get()).status, 503);
  assert.equal((await app.post({ id: requestId, text: "Hello" })).status, 503);
  assert.equal(app.records.size, 0);
});
