import { expect, test, type Page, type Route } from "@playwright/test";

const domains = { n: "integer", x: "integer", y: "rational" };
const equation = "y = (x+1)/x";
const row = (n: number) => ({ n: String(n), x: "16", y: "17/16" });
const startEvent = (cursor: string | null, start: string, candidates = "2") => ({
  type: "start", resumable: true, search_scope: "bounded", variable_domains: domains, coprime_nx: false,
  chunk_start_cursor: cursor, chunk_start_assignment_exact: start, coverage_from_origin: cursor === null,
  candidate_pairs_exact: candidates, assignments_checked_exact: start, rational_height_variables: [],
  scope: "Inclusive exact intervals. Solved rational y has no height cap.",
});
const doneEvent = (cursor: string | null, start: string, end: string, count: number, next: string | null, candidates = "2") => ({
  ...startEvent(cursor, start, candidates), type: "done", next_cursor: next, chunk_solutions: count,
  assignments_checked_exact: end, chunk_assignments_checked_exact: (BigInt(end) - BigInt(start)).toString(),
  chunk_made_progress: end !== start, scope_exhausted: next === null,
  complete: cursor === null && next === null, full_box_complete: cursor === null && next === null,
  stop_reason: next === null ? undefined : "chunk_results",
});
async function sse(route: Route, events: unknown[]) {
  await route.fulfill({ status: 200, contentType: "text/event-stream", body: events.map(event => `data: ${JSON.stringify(event)}\n\n`).join("") });
}
async function otherApi(route: Route) {
  await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: false }) });
}
async function configure(page: Page) {
  await page.goto("/app");
  await page.getByRole("button", { name: "General Diophantine" }).click();
  await page.locator("#gen-eq").fill(equation);
  for (const [variable, domain] of Object.entries(domains)) await page.getByLabel(`${variable} domain`, { exact: true }).selectOption(domain);
  for (const variable of ["n", "x"]) {
    await page.locator(`#gen-${variable}-min`).fill("-1e20");
    await page.locator(`#gen-${variable}-max`).fill("1e20");
  }
  await page.getByLabel("Results per batch", { exact: true }).fill("1");
  await expect(page.getByRole("checkbox", { name: "Continue automatically and save progress" })).toBeChecked();
}
async function downloadText(page: Page, name: string) {
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name, exact: true }).click();
  const stream = await (await pending).createReadStream();
  if (!stream) throw new Error("Download was not readable");
  let contents = "";
  for await (const chunk of stream) contents += chunk.toString();
  return contents;
}

test("bounded searches continue beyond a result batch and prove coverage across the committed chain", async ({ page }) => {
  const queries: URLSearchParams[] = [];
  await page.route("**/api/**", async route => {
    const url = new URL(route.request().url());
    if (url.pathname !== "/api/diophantine") return otherApi(route);
    queries.push(url.searchParams);
    const cursor = url.searchParams.get("resume_cursor");
    const index = cursor ? 1 : 0;
    await sse(route, [startEvent(cursor, String(index)), { type: "solutions", data: [row(index)] }, doneEvent(cursor, String(index), String(index + 1), 1, index ? null : "cursor-one")]);
  });
  await configure(page);
  await page.getByRole("button", { name: /Run Search/ }).click();
  await expect(page.locator(".status-area")).toHaveText("Range search complete — 2 solutions saved.");
  expect(queries).toHaveLength(2);
  expect(queries[0].get("resume_cursor")).toBeNull();
  expect(queries[1].get("resume_cursor")).toBe("cursor-one");
  for (const query of queries) {
    expect(query.get("resumable")).toBe("1");
    expect(query.get("solution_limit")).toBe("1");
    expect(query.get("n_min")).toBe("-1e20");
    expect(query.get("x_max")).toBe("1e20");
    expect(query.get("y_min")).toBe("1");
    expect(query.get("y_max")).toBe("1.10");
  }
  await expect(page.locator(".table-scroll tbody tr.new-row")).toHaveCount(2);
  await expect(page.locator(".progress-bar-fill")).toHaveAttribute("style", "width: 100%;");
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("ecs-search-history") || "[]")[0]?.fullBoxComplete)).toBe(true);
  const job = JSON.parse(await downloadText(page, "Download worker settings"));
  expect(job).toMatchObject({ version: 1, query: { eq: equation, n_min: "-1e20", y_min: "1", y_max: "1.10", n_domain: "integer", x_domain: "integer", y_domain: "rational" } });
  expect(job.query.resume_cursor).toBeUndefined();
  expect(job.query.resumable).toBeUndefined();
  await page.getByLabel("Saved result batch", { exact: true }).fill("2");
  const csv = await downloadText(page, "Download batch CSV");
  expect(csv).toContain('2,"1","16","17/16"');
  expect(csv).not.toContain('1,"0","16","17/16"');
});

test("reload restores the last durable checkpoint without automatically computing", async ({ page }) => {
  const queries: URLSearchParams[] = [];
  let finish = false;
  await page.route("**/api/**", async route => {
    const url = new URL(route.request().url());
    if (url.pathname !== "/api/diophantine") return otherApi(route);
    queries.push(url.searchParams);
    const cursor = url.searchParams.get("resume_cursor");
    if (!cursor) return sse(route, [startEvent(null, "0"), { type: "solutions", data: [row(0)] }, doneEvent(null, "0", "1", 1, "cursor-one")]);
    if (!finish) return sse(route, [startEvent(cursor, "1"), { type: "solutions", data: [row(1)] }]);
    return sse(route, [startEvent(cursor, "1"), { type: "solutions", data: [row(1)] }, doneEvent(cursor, "1", "2", 1, null)]);
  });
  await configure(page);
  await page.getByRole("button", { name: /Run Search/ }).click();
  await expect(page.locator(".status-area")).toContainText("Connection interrupted");
  await page.getByRole("button", { name: "Pause search", exact: true }).click();
  await expect(page.locator(".table-scroll tbody tr.new-row")).toHaveCount(1);
  const beforeReload = queries.length;
  await page.reload();
  await expect(page.locator(".status-area")).toContainText("Saved search restored");
  await expect(page.getByRole("button", { name: "Resume saved search", exact: true })).toBeEnabled();
  await expect(page.locator("#gen-eq")).toHaveValue(equation);
  await expect(page.locator("#gen-y-max")).toHaveValue("1.10");
  await expect(page.locator(".table-scroll tbody tr.new-row")).toHaveCount(1);
  expect(queries).toHaveLength(beforeReload);
  finish = true;
  await page.getByRole("button", { name: "Resume saved search", exact: true }).click();
  await expect(page.locator(".status-area")).toHaveText("Range search complete — 2 solutions saved.");
  await expect(page.locator(".table-scroll tbody tr.new-row")).toHaveCount(2);
  expect(queries.at(-1)?.get("resume_cursor")).toBe("cursor-one");
});

test("a failed stream retries its uncommitted results without duplicates", async ({ page }) => {
  const cursors: (string | null)[] = [];
  await page.route("**/api/**", async route => {
    const url = new URL(route.request().url());
    if (url.pathname !== "/api/diophantine") return otherApi(route);
    cursors.push(url.searchParams.get("resume_cursor"));
    if (cursors.length === 1) return sse(route, [startEvent(null, "0"), { type: "solutions", data: [row(0)] }]);
    return sse(route, [startEvent(null, "0"), { type: "solutions", data: [row(0), row(1)] }, doneEvent(null, "0", "2", 2, null)]);
  });
  await configure(page);
  await page.getByLabel("Results per batch", { exact: true }).fill("2");
  await page.getByRole("button", { name: /Run Search/ }).click();
  await expect(page.locator(".status-area")).toHaveText("Range search complete — 2 solutions saved.");
  expect(cursors).toEqual([null, null]);
  await expect(page.locator(".table-scroll tbody tr.new-row")).toHaveCount(2);
  const csv = await downloadText(page, "Download batch CSV");
  expect(csv.trim().split("\n")).toHaveLength(3);
});

test("continuous results stay bounded on screen while complete saved batches remain exportable", async ({ page }) => {
  await page.route("**/api/**", async route => {
    if (new URL(route.request().url()).pathname !== "/api/diophantine") return otherApi(route);
    await sse(route, [startEvent(null, "0", "600"), { type: "solutions", data: Array.from({ length: 600 }, (_, i) => row(i)) }, doneEvent(null, "0", "600", 600, null, "600")]);
  });
  await configure(page);
  await page.getByLabel("Results per batch", { exact: true }).fill("1000");
  await page.getByRole("button", { name: /Run Search/ }).click();
  await expect(page.locator(".status-area")).toHaveText("Range search complete — 600 solutions saved.");
  await expect(page.locator(".table-scroll tbody tr.new-row")).toHaveCount(500);
  await expect(page.getByRole("note").filter({ hasText: "Displaying the latest" })).toContainText("latest 500 of 600");
  const csv = await downloadText(page, "Download batch CSV");
  expect(csv.trim().split("\n")).toHaveLength(601);
  expect(csv).toContain('1,"0","16","17/16"');
  expect(csv).toContain('600,"599","16","17/16"');
});

for (const failure of ["no progress", "false exhaustion", "changed scope"] as const) {
  test(`invalid ${failure} cannot advance a saved checkpoint or claim completion`, async ({ page }) => {
    let requests = 0;
    await page.route("**/api/**", async route => {
      if (new URL(route.request().url()).pathname !== "/api/diophantine") return otherApi(route);
      requests++;
      const done = doneEvent(null, "0", failure === "false exhaustion" ? "1" : "0", 0, failure === "no progress" ? "unused-cursor" : null);
      if (failure === "changed scope") done.variable_domains = { ...domains, n: "rational" };
      await sse(route, [startEvent(null, "0"), done]);
    });
    await configure(page);
    await page.getByRole("button", { name: /Run Search/ }).click();
    await expect(page.getByRole("button", { name: "Resume saved search", exact: true })).toBeEnabled();
    await expect(page.locator(".status-area")).not.toContainText("Range search complete");
    await expect(page.locator(".continuous-search-panel")).toContainText("0 completed batches");
    expect(requests).toBe(1);
  });
}

test("a failed browser-storage transaction keeps the old checkpoint and no partial result batch", async ({ page }) => {
  await page.addInitScript(() => {
    const original = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (...args: Parameters<typeof original>) {
      const transaction = original.apply(this, args);
      const stores = args[0];
      if (Array.isArray(stores) && stores.includes("batches") && args[1] === "readwrite") queueMicrotask(() => transaction.abort());
      return transaction;
    };
  });
  let requests = 0;
  await page.route("**/api/**", async route => {
    if (new URL(route.request().url()).pathname !== "/api/diophantine") return otherApi(route);
    requests++;
    await sse(route, [startEvent(null, "0"), { type: "solutions", data: [row(0), row(1)] }, doneEvent(null, "0", "2", 2, null)]);
  });
  await configure(page);
  await page.getByLabel("Results per batch", { exact: true }).fill("2");
  await page.getByRole("button", { name: /Run Search/ }).click();
  await expect(page.getByRole("button", { name: "Resume saved search", exact: true })).toBeEnabled();
  await expect(page.locator(".status-area")).toContainText("Could not save search progress");
  await expect(page.locator(".continuous-search-panel")).toContainText("0 completed batches");
  await expect(page.locator(".table-scroll")).toBeHidden();
  await page.reload();
  await expect(page.locator(".status-area")).toContainText("Saved search restored");
  await expect(page.locator(".continuous-search-panel")).toContainText("0 saved solutions");
  expect(requests).toBe(1);
});

test("two tabs cannot commit the same saved batch twice", async ({ page, context }) => {
  const waiting: { route: Route; release(): void }[] = [];
  await context.route("**/api/**", async route => {
    const url = new URL(route.request().url());
    if (url.pathname !== "/api/diophantine") return otherApi(route);
    const cursor = url.searchParams.get("resume_cursor");
    if (!cursor) return sse(route, [startEvent(null, "0"), { type: "solutions", data: [row(0)] }, doneEvent(null, "0", "1", 1, "cursor-one")]);
    await new Promise<void>(release => waiting.push({ route, release }));
  });
  await configure(page);
  await page.getByRole("button", { name: /Run Search/ }).click();
  await expect.poll(() => waiting.length).toBe(1);
  const second = await context.newPage();
  await second.goto("/app");
  await expect(second.locator(".status-area")).toContainText("Saved search restored");
  await second.getByRole("button", { name: "Resume saved search", exact: true }).click();
  await expect.poll(() => waiting.length).toBe(2);
  const events = [startEvent("cursor-one", "1"), { type: "solutions", data: [row(1)] }, doneEvent("cursor-one", "1", "2", 1, null)];
  await sse(waiting[0].route, events); waiting[0].release();
  await expect(page.locator(".status-area")).toHaveText("Range search complete — 2 solutions saved.");
  await sse(waiting[1].route, events); waiting[1].release();
  await expect(second.locator(".status-area")).toContainText("Another tab advanced this saved search");
  await second.reload();
  await expect(second.locator(".status-area")).toHaveText("Range search complete — 2 solutions saved.");
  await expect(second.locator(".table-scroll tbody tr.new-row")).toHaveCount(2);
});
