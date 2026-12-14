# Job board starter

A small job board for an insiderOne work sample. It is made up: the jobs and
companies are not real.

## Run it

You need Node 20 or newer. There are no packages to install.

```
npm start      # then open http://localhost:3000
npm test       # runs the tests in test/
```

## What is here

- `server.js`: the web server. `GET /api/jobs?q=` lists jobs, `GET /` serves the page.
- `lib/jobs.js`: reading and searching the jobs. Pure functions.
- `jobs.json`: the jobs.
- `public/`: the page and its script.
- `test/`: tests, using Node's built-in test runner.

## Your task

See the work sample brief on insiderOne: add saved jobs (save, list, remove),
with tests, and add a short section to this README about what you built.

## My Work

Created simple API routes as instructed to save jobs, view saved jobs, and delete a job from the saved list. Used a json file to simulate a DB as instructed, and added it to git ignore as well. USed the same API route name (api/saved), with differet REST methods to prevent adding multiple routes and making the appliction more complex. Achieved persistant data even after page referesh, using session ID, to remember a device without having a dedicated log-in feature.

All API's tested with edge cases, none of them crash our website. The server side json file to store saved jobs makes our webiste lightweight. When a job is saved or removed, the server writes the updated list to saved.json.tmp. Once the write succeeds, it atomically renames the temporary file over saved.json. That way, a GET request sees either the complete old version or the complete new version, and a failed write leaves the original file intact. This way, we prevent partial writes and inconsistancies, maintaining atomicity.

The main functionality I would add next is a dedicated Login/Sign-Up page so we can have perisistant memory across decives and browser sessions.
