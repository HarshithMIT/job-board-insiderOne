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
        const res = await fetch(
          `/api/saved?jobId=${encodeURIComponent(job.id)}`,
          { method: "POST" },
        );

        if (!res.ok) {
          throw new Error("Save request failed");
        }

        saveButton.textContent = "Saved";
      } catch {
        saveButton.textContent = "Retry save";
        saveButton.disabled = false;
      }
    });

    li.append(" ", saveButton);
        list.append(li);
      }
    }

search.addEventListener("input", () => show(search.value));
show();
