// A small job board: a JSON API and one page. Run with `npm start`.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { loadJobs, searchJobs } from "./lib/jobs.js";
import { randomUUID } from "node:crypto";
import { rename, writeFile } from "node:fs/promises";

const PORT = Number(process.env.PORT ?? 3000);

function getSessionId(req) {
  const cookie = (req.headers.cookie ?? "")
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("job_board_session="));

  const sessionId = cookie?.slice("job_board_session=".length);
  const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

  return uuidPattern.test(sessionId ?? "") ? sessionId : undefined;
}

const savedFile = new URL("./saved.json", import.meta.url);
const tempSavedFile = new URL("./saved.json.tmp", import.meta.url);
let pendingSave = Promise.resolve();

async function readSavedJobs() {
  return JSON.parse(await readFile(savedFile, "utf8"));
}

function updateSavedJobs(sessionId, update) {
  const operation = pendingSave.then(async () => {
    const savedBySession = await readSavedJobs();
    const currentIds = savedBySession[sessionId] ?? [];
    const nextIds = update(currentIds);

    if (nextIds === currentIds) return false;

    savedBySession[sessionId] = nextIds;
    await writeFile(tempSavedFile, JSON.stringify(savedBySession, null, 2), "utf8");
    await rename(tempSavedFile, savedFile);
    return true;
  });

  pendingSave = operation.catch(() => {});
  return operation;
}

function saveJob(sessionId, jobId) {
  return updateSavedJobs(sessionId, (ids) =>
    ids.includes(jobId) ? ids : [...ids, jobId],
  );
}

function sendJson(res, status, body) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

export function createApp() {
  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://localhost");
      if (req.method === "GET" && url.pathname === "/api/jobs") {
        const jobs = await loadJobs();
        const sessionId = getSessionId(req);
        const savedBySession = sessionId ? await readSavedJobs() : {};
        const savedIds = new Set(savedBySession[sessionId] ?? []);
        const matches = searchJobs(jobs, url.searchParams.get("q"));
        return sendJson(
              res,
              200,
              matches.map((job) => ({
                ...job,
                saved: savedIds.has(String(job.id)),
              })),
            );
      }
      if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/app.js")) {
        const file = url.pathname === "/" ? "index.html" : "app.js";
        const type = file.endsWith(".html") ? "text/html" : "text/javascript";
        const body = await readFile(new URL(`./public/${file}`, import.meta.url));

        if (url.pathname === "/") {
          const sessionId = getSessionId(req) ?? randomUUID();

          res.setHeader(
            "Set-Cookie",
            `job_board_session=${sessionId}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000`,
          );
        }

        res.writeHead(200, { "content-type": `${type}; charset=utf-8` });
        return res.end(body);
      }
      if (req.method === "POST" && url.pathname === "/api/saved") {
        const chunks = [];
        for await (const chunk of req) {
          chunks.push(chunk);
        }

        let body;
        try {
          body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        } catch {
          return sendJson(res, 400, { error: "Request body must be valid JSON" });
        }

        const jobId = typeof body?.jobId === "string" ? body.jobId.trim() : "";
        if (!jobId) {
          return sendJson(res, 400, { error: "jobId must be a non-empty string" });
        }
        const jobs = await loadJobs();
        const job = jobs.find((job) => String(job.id) === jobId);
        if (!job) {
          return sendJson(res, 404, { error: "Job not found" });
        }

        const sessionId = getSessionId(req);
        if (!sessionId) {
          return sendJson(res, 400, { error: "Open the job board first" });
        }

        await saveJob(sessionId, jobId);
        return sendJson(res, 200, { jobId: job.id, saved: true });
      }
      if (req.method === "GET" && url.pathname === "/api/saved") {
      const sessionId = getSessionId(req);
      if (!sessionId) {
        return sendJson(res, 200, []);
      }

      const [jobs, savedBySession] = await Promise.all([
        loadJobs(),
        readSavedJobs(),
      ]);
      const savedIds = new Set(savedBySession[sessionId] ?? []);
      const savedJobs = jobs.filter((job) => savedIds.has(String(job.id)));

      return sendJson(res, 200, savedJobs);
     }

    const savedJobMatch = /^\/api\/saved\/([^/]+)$/.exec(url.pathname);

    if (req.method === "DELETE" && savedJobMatch) {
      let jobId;
      try {
        jobId = decodeURIComponent(savedJobMatch[1]).trim();
      } catch {
        return sendJson(res, 400, { error: "Invalid job ID in URL" });
      }

      if (!jobId) {
        return sendJson(res, 400, { error: "jobId is required" });
      }

      const sessionId = getSessionId(req);
      if (!sessionId) {
        return sendJson(res, 400, { error: "Open the job board first" });
      }

      const removed = await updateSavedJobs(sessionId, (ids) =>
        ids.includes(jobId) ? ids.filter((id) => id !== jobId) : ids,
      );

      if (!removed) {
        return sendJson(res, 404, { error: "Job is not in your saved list" });
      }

      res.writeHead(204);
      return res.end();
    }
    sendJson(res, 404, { error: "Not found" });
    } catch (err) {
      console.error(err);
      sendJson(res, 500, { error: "Something went wrong" });
    }
  });
}

// Started directly (npm start), not imported by a test.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  createApp().listen(PORT, () => console.log(`Job board on http://localhost:${PORT}`));
}
