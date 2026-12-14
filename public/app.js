const list = document.getElementById("jobs");
const search = document.getElementById("search");

async function show(query = "") {
  const res = await fetch(`/api/jobs?q=${encodeURIComponent(query)}`);
  const jobs = await res.json();
  list.innerHTML = "";
  for (const job of jobs) {
    const li = document.createElement("li");
    li.textContent = `${job.title} at ${job.company}, ${job.location}. Rs ${job.stipend.toLocaleString("en-IN")} a month.`;
    const saveButton = document.createElement("button");
    saveButton.type = "button";
    saveButton.textContent = job.saved ? "Saved" : "Save";
    saveButton.disabled = job.saved;


    saveButton.addEventListener("click", async () => {
      saveButton.disabled = true;

      try {
        const res = await fetch("/api/saved", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ jobId: String(job.id) }),
        });
        if (!res.ok) {
          throw new Error("Save request failed");
        }

        saveButton.textContent = "Saved";
        await showSaved();
      } catch {
        saveButton.textContent = "Retry save";
        saveButton.disabled = false;
      }
    });

    li.append(" ", saveButton);
        list.append(li);
      }
    }

const savedList = document.getElementById("saved-jobs");
const savedStatus = document.getElementById("saved-status");
let savedRequestId = 0;

async function showSaved() {
  const requestId = ++savedRequestId;

  try {
    const res = await fetch("/api/saved", { cache: "no-store" });
    if (!res.ok) throw new Error("Could not load saved jobs");

    const jobs = await res.json();
    if (requestId !== savedRequestId) return;

    savedList.replaceChildren();
    savedStatus.textContent = jobs.length ? "" : "No saved jobs yet.";

    for (const job of jobs) {
      const li = document.createElement("li");
      li.textContent = `${job.title} at ${job.company}, ${job.location}`;
      const removeButton = document.createElement("button");
      removeButton.type = "button";
      removeButton.textContent = "Remove";

      removeButton.addEventListener("click", async () => {
        removeButton.disabled = true;

        try {
          const res = await fetch(`/api/saved/${encodeURIComponent(job.id)}`, {
            method: "DELETE",
          });
          if (!res.ok) throw new Error("Remove request failed");
        } catch {
          removeButton.disabled = false;
          savedStatus.textContent = "Could not remove the job. Try again.";
          return;
        }

        await showSaved();

        try {
          await show(search.value);
        } catch {
          savedStatus.textContent = "Job removed. Reload to refresh the search results.";
        }
      });

      li.append(" ", removeButton);
      savedList.append(li);
    }
  } catch {
    if (requestId === savedRequestId) {
      savedStatus.textContent = "Could not load saved jobs.";
    }
  }
}

search.addEventListener("input", () => show(search.value));
show();
void showSaved();