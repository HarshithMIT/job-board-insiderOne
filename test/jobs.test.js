import { test } from "node:test";
import assert from "node:assert/strict";
import { findJob, loadJobs, searchJobs } from "../lib/jobs.js";
import { once } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { createApp } from "../server.js";

test("loads the jobs file", async () => {
  const jobs = await loadJobs();
  assert.ok(jobs.length >= 8);
  assert.ok(jobs.every((j) => j.id && j.title));
});

test("search matches title, company and place, ignoring case", async () => {
  const jobs = await loadJobs();
  assert.deepEqual(searchJobs(jobs, "intern").length, jobs.length);
  assert.deepEqual(searchJobs(jobs, "REMOTE").map((j) => j.id), ["j1", "j3", "j6", "j8"]);
  assert.deepEqual(searchJobs(jobs, "kosha").map((j) => j.id), ["j4"]);
  assert.equal(searchJobs(jobs, "").length, jobs.length);
});

test("findJob returns null for an unknown id", async () => {
  const jobs = await loadJobs();
  assert.equal(findJob(jobs, "j2").company, "Kite Learning");
  assert.equal(findJob(jobs, "nope"), null);
});


const jobs = await loadJobs();
assert.ok(jobs.length > 0, "The tests need at least one job in jobs.json");
const jobId = String(jobs[0].id);

async function setup(t) {
  const directory = await mkdtemp(join(tmpdir(), "saved-jobs-test-"));
  const savedFile = pathToFileURL(join(directory, "saved.json"));
  const closeServers = [];

  t.after(async () => {
    for (const close of closeServers) {
      await close();
    }
    await rm(directory, { recursive: true, force: true });
  });

  await writeFile(savedFile, "{}", "utf8");

  async function start(cookie) {
    const server = createApp({ savedFile });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");

    let closing;
    function close() {
      closing ??= new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
        server.closeIdleConnections?.();
      });
      return closing;
    }
    closeServers.push(close);

    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    if (!cookie) {
      const page = await fetch(`${baseUrl}/`);
      assert.equal(page.status, 200);
      await page.text();

      const setCookie = page.headers.get("set-cookie");
      assert.ok(setCookie, "GET / should set a session cookie");
      cookie = setCookie.split(";")[0];
    }

    function request(path, options = {}) {
      const headers = new Headers(options.headers);
      headers.set("Cookie", cookie);
      return fetch(`${baseUrl}${path}`, { ...options, headers });
    }

    return { request, cookie, close };
  }

  return { start };
}

function save(app, id) {
  return app.request("/api/saved", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jobId: id }),
  });
}

async function listIds(app) {
  const res = await app.request("/api/saved");
  assert.equal(res.status, 200);
  const savedJobs = await res.json();
  return savedJobs.map((job) => String(job.id));
}

test("POST saves a job", async (t) => {
  const { start } = await setup(t);
  const app = await start();

  const res = await save(app, jobId);

  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { jobId: jobs[0].id, saved: true });
});

test("GET lists the jobs saved for the current session", async (t) => {
  const { start } = await setup(t);
  const app = await start();
  assert.deepEqual(await listIds(app), []);

  const res = await save(app, jobId);
  assert.equal(res.status, 200);
  await res.json();

  assert.deepEqual(await listIds(app), [jobId]);
});

test("saving the same job twice keeps one copy", async (t) => {
  const { start } = await setup(t);
  const app = await start();

  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await save(app, jobId);
    assert.equal(res.status, 200);
    await res.json();
  }

  assert.deepEqual(await listIds(app), [jobId]);
});

test("an unknown job ID returns 404 and leaves the saved list empty", async (t) => {
  const { start } = await setup(t);
  const app = await start();

  let unknownId = "missing-job";
  while (jobs.some((job) => String(job.id) === unknownId)) {
    unknownId += "-missing";
  }

  const res = await save(app, unknownId);

  assert.equal(res.status, 404);
  assert.deepEqual(await res.json(), { error: "Job not found" });
  assert.deepEqual(await listIds(app), []);
});

test("DELETE removes a saved job and returns 404 if repeated", async (t) => {
  const { start } = await setup(t);
  const app = await start();

  const saved = await save(app, jobId);
  assert.equal(saved.status, 200);
  await saved.json();

  const path = `/api/saved/${encodeURIComponent(jobId)}`;
  const removed = await app.request(path, { method: "DELETE" });
  assert.equal(removed.status, 204);
  assert.equal(await removed.text(), "");
  assert.deepEqual(await listIds(app), []);

  const repeated = await app.request(path, { method: "DELETE" });
  assert.equal(repeated.status, 404);
  assert.deepEqual(await repeated.json(), {
    error: "Job is not in your saved list",
  });
});

test("saved jobs persist when the server restarts", async (t) => {
  const { start } = await setup(t);
  const first = await start();

  const res = await save(first, jobId);
  assert.equal(res.status, 200);
  await res.json();
  await first.close();

  const restarted = await start(first.cookie);
  assert.deepEqual(await listIds(restarted), [jobId]);
});