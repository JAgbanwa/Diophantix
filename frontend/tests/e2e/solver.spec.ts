import { expect, test } from "@playwright/test";

const exactMap = {
  family: "eqref_1_71_mordell_weil_fibration",
  forward: "X=-2*x; Y=y",
  inverse: "x=-X/2; y=Y",
  weierstrass_equation:
    "Y^2=X^3+36*n^2*X^2+12*n*(36*n^3-19)*X+(36*n^3-19)^2",
  torsion_section: "T=(0,36*n^3-19), with 3*T=O",
  discriminant: "-432*(4*n^3-19)*(36*n^3-19)^3",
  condition: "(4*n^3-19)*(36*n^3-19) != 0",
  scope: "Exact on every fixed rational n fiber in the bounded family search.",
  source: "https://github.com/JAgbanwa/heading-somewhere-with-this",
};

test("EXACT MAP opens the verified forward and inverse formulas", async ({
  page,
}) => {
  await page.route("**/api/**", async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/diophantine") {
      const events = [
        {
          type: "start",
          n_count: 54,
          variable_domains: { n: "all", x: "all", y: "all" },
          coprime_nx: false,
          search_scope: "discovery",
          scope: "Recognized eqref{1.71} bounded family scope.",
          curve_classification: {
            equation_kind: "eqref_1_71_elliptic_fibration",
            genus: 1,
            exact_birational_model: exactMap,
          },
        },
        {
          type: "solutions",
          data: [{ n: "15", x: "-29087/2", y: "5666832" }],
        },
        {
          type: "done",
          complete: true,
          bounded_family_scope: true,
          global_complete: false,
          total_solutions: 1,
        },
      ];
      await route.fulfill({
        status: 200,
        contentType: "text/event-stream",
        headers: { "Cache-Control": "no-cache" },
        body: events.map(event => `data: ${JSON.stringify(event)}\n\n`).join(""),
      });
      return;
    }
    if (path === "/api/latex") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true, latex: "x^3-n^2x" }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: false }),
    });
  });

  await page.goto("/app");
  await page.getByRole("button", { name: "General Diophantine" }).click();
  await page.getByRole("checkbox", { name: "Continue automatically and save progress" }).uncheck();
  await page.getByLabel("Search mode", { exact: true }).selectOption("discovery");
  await page.getByRole("button", { name: /Run Search/ }).click();

  const mapButton = page.getByRole("button", {
    name: "View exact birational map",
  });
  await expect(mapButton).toBeVisible();
  await expect(mapButton).toHaveAttribute("aria-expanded", "false");
  await expect(mapButton).toHaveAccessibleName("View exact birational map");
  await expect
    .poll(async () => (await mapButton.boundingBox())?.height ?? 0)
    .toBeGreaterThanOrEqual(36);
  await mapButton.click();

  await expect(mapButton).toHaveAttribute("aria-expanded", "true");
  await expect(mapButton).toHaveAccessibleName("View exact birational map");
  const panel = page.getByRole("region", { name: "Exact birational map" });
  await expect(panel).toBeVisible();
  await expect(panel.getByText("X=-2*x; Y=y", { exact: true })).toBeVisible();
  await expect(panel.getByText("x=-X/2; y=Y", { exact: true })).toBeVisible();
  await expect(
    panel.getByText("T=(0,36*n^3-19), with 3*T=O", { exact: true }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Close exact map" }).click();
  await expect(panel).toBeHidden();
});

test("General search sends per-variable domains and preserves them in history and exports", async ({ page }) => {
  const searches: URLSearchParams[] = [];
  const exactCandidateCount = "400000000000040000000000001";
  await page.route("**/api/**", async route => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/diophantine") {
      searches.push(url.searchParams);
      const events = [
        { type: "start", n_count: 1, scope: "All coordinates obey their inclusive intervals; n and x are integers; y is a rational non-integer; gcd(n,x)=1.", variable_domains: { n: "integer", x: "integer", y: "rational" }, coprime_nx: true, search_scope: "bounded", candidate_pairs: Number(exactCandidateCount), candidate_pairs_exact: exactCandidateCount, rational_height_variables: [] },
        { type: "solutions", data: [{ n: "13", x: "-144", y: "695/756", exact: true }] },
        { type: "done", search_scope: "bounded", complete: true, full_box_complete: true, total_solutions: 1, candidate_pairs: Number(exactCandidateCount), candidate_pairs_exact: exactCandidateCount, candidate_pairs_checked: Number(exactCandidateCount), candidate_pairs_checked_exact: exactCandidateCount },
      ];
      await route.fulfill({
        status: 200,
        contentType: "text/event-stream",
        body: events.map(event => `data: ${JSON.stringify(event)}\n\n`).join(""),
      });
      return;
    }
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: false }) });
  });

  await page.goto("/app");
  await page.getByRole("button", { name: "General Diophantine" }).click();
  await page.getByRole("checkbox", { name: "Continue automatically and save progress" }).uncheck();
  const equation = "y^2 = 1 + (36*n^3 + 54*n^2 + 27*n - 58)/(x*(6*n+3+x)^2)";
  await page.locator("#gen-eq").fill(equation);
  const nDomain = page.getByLabel("n domain", { exact: true });
  const xDomain = page.getByLabel("x domain", { exact: true });
  const yDomain = page.getByLabel("y domain", { exact: true });
  const coprime = page.getByRole("checkbox", { name: "Require gcd(n, x) = 1" });

  // Domain choices are present before any solver request starts.
  await expect(nDomain).toBeVisible();
  await expect(xDomain).toBeVisible();
  await expect(yDomain).toBeVisible();
  expect(searches).toHaveLength(0);
  await expect(coprime).toBeDisabled();
  await nDomain.selectOption("integer");
  await xDomain.selectOption("integer");
  await yDomain.selectOption("rational");
  await coprime.check();
  await expect(page.getByLabel("Search mode", { exact: true })).toHaveValue("bounded");
  await expect(page.getByRole("checkbox", { name: "Search integral y values first" })).toBeHidden();
  await page.locator("#gen-n-min").fill("13");
  await page.locator("#gen-n-max").fill("13");
  await page.locator("#gen-x-min").fill("-144");
  await page.locator("#gen-x-max").fill("-144");
  await page.locator("#gen-y-min").fill("-1");
  await page.locator("#gen-y-max").fill("1");
  await page.getByLabel("Rational height H", { exact: true }).fill("1");
  await page.getByLabel("Result cap", { exact: true }).fill("100");
  await page.getByRole("button", { name: /Run Search/ }).click();
  await expect.poll(() => searches.length).toBe(1);
  const query = searches[0];
  expect(query.get("n_domain")).toBe("integer");
  expect(query.get("x_domain")).toBe("integer");
  expect(query.get("y_domain")).toBe("rational");
  expect(query.get("coprime_nx")).toBe("1");
  expect(query.get("prefer_integer_y")).toBe("0");
  expect(query.get("n_denom")).toBe("1");
  expect(query.get("search_scope")).toBe("bounded");
  expect(query.get("projection_mode")).toBe("adaptive");
  expect(query.get("deep_engine")).toBe("off");
  expect(query.get("n_min")).toBe("13");
  expect(query.get("n_max")).toBe("13");
  expect(query.get("x_min")).toBe("-144");
  expect(query.get("x_max")).toBe("-144");
  expect(query.get("y_min")).toBe("-1");
  expect(query.get("y_max")).toBe("1");
  expect(query.get("rational_height")).toBe("1");
  expect(query.get("solution_limit")).toBe("100");
  await expect(page.getByRole("cell", { name: "695/756", exact: true })).toBeVisible();
  await expect(page.locator(".status-area")).toHaveText("Range search complete — 1 solution found.");
  await expect(page.locator(".progress-bar-fill")).toHaveAttribute("style", "width: 100%;");

  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("ecs-search-history") || "[]")[0]?.genCoprimeNX)).toBe(true);
  const savedDomains = await page.evaluate(() => JSON.parse(localStorage.getItem("ecs-search-history") || "[]")[0].genDomains);
  expect(savedDomains).toEqual({ n: "integer", x: "integer", y: "rational" });
  const savedCoverage = await page.evaluate(() => JSON.parse(localStorage.getItem("ecs-search-history") || "[]")[0]);
  expect(savedCoverage).toMatchObject({ genSearchScope: "bounded", searchComplete: true, fullBoxComplete: true, assignmentsChecked: exactCandidateCount, candidatePairs: exactCandidateCount });

  // Editing future search settings must not change the exported result's settings.
  await nDomain.selectOption("rational");
  await page.getByLabel("Search mode", { exact: true }).selectOption("discovery");
  await expect(coprime).toBeDisabled();
  await expect(coprime).not.toBeChecked();
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: /Export CSV/ }).click();
  const download = await downloadPromise;
  const stream = await download.createReadStream();
  let csv = "";
  if (!stream) throw new Error("CSV download was not readable");
  for await (const chunk of stream) csv += chunk.toString();
  expect(csv).toContain("#,n,x,y,n_domain,x_domain,y_domain,coprime_nx");
  expect(csv).toContain('1,13,-144,695/756,"integer","integer","rational","true","bounded","13","13","-144","-144","-1","1","1","100","true","true"');
  expect(csv).toContain(`,"${exactCandidateCount}","${exactCandidateCount}"`);

  await page.locator("button.btn-history").click();
  await page.getByRole("dialog", { name: "Search History" }).getByText(equation, { exact: true }).click();
  await expect(nDomain).toHaveValue("integer");
  await expect(xDomain).toHaveValue("integer");
  await expect(yDomain).toHaveValue("rational");
  await expect(coprime).toBeChecked();
  await expect(page.getByLabel("Search mode", { exact: true })).toHaveValue("bounded");
  await expect(page.getByLabel("Result cap", { exact: true })).toHaveValue("100");
});

test("Shared General search defaults to complete ranges and exposes the cap for integer domains", async ({ page }) => {
  let query: URLSearchParams | undefined;
  await page.route("**/api/**", async route => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/diophantine") {
      query = url.searchParams;
      await route.fulfill({
        status: 200,
        contentType: "text/event-stream",
        body: [
          { type: "start", n_count: 1, variable_domains: { n: "integer", x: "integer", y: "integer" }, coprime_nx: true, search_scope: "bounded" },
          { type: "done", search_scope: "bounded", complete: true, full_box_complete: true, total_solutions: 0 },
        ].map(event => `data: ${JSON.stringify(event)}\n\n`).join(""),
      });
      return;
    }
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: false }) });
  });
  const params = new URLSearchParams({ eq: "n+x=0", n_domain: "integer", x_domain: "integer", y_domain: "integer", coprime_nx: "1" });
  await page.goto(`/app?${params}`);
  await page.getByRole("checkbox", { name: "Continue automatically and save progress" }).uncheck();
  await expect(page.getByLabel("n domain", { exact: true })).toHaveValue("integer");
  await expect(page.getByLabel("x domain", { exact: true })).toHaveValue("integer");
  await expect(page.getByLabel("y domain", { exact: true })).toHaveValue("integer");
  await expect(page.getByRole("checkbox", { name: "Require gcd(n, x) = 1" })).toBeChecked();
  await expect(page.getByLabel("Rational height H", { exact: true })).toBeHidden();
  await expect(page.getByLabel("Result cap", { exact: true })).toBeVisible();
  await expect(page.locator("#gen-y-min")).toBeVisible();
  await expect(page.locator("#gen-y-max")).toBeVisible();
  expect(query).toBeUndefined();
  await page.getByRole("button", { name: /Run Search/ }).click();
  await expect.poll(() => query?.get("point_type")).toBe("integer");
  expect(query?.get("coprime_nx")).toBe("1");
  expect(query?.get("search_scope")).toBe("bounded");
  await expect(page.locator(".status-area")).toHaveText("Range search complete — 0 solutions found.");
  await expect(page.locator(".progress-bar-fill")).toHaveAttribute("style", "width: 100%;");
  const proofButton = page.getByRole("button", { name: /Attempt rigorous proof of infeasibility/ });
  await expect(proofButton).toBeVisible();
  await page.getByLabel("y domain", { exact: true }).selectOption("rational");
  await expect(proofButton).toBeHidden();
  await expect(page.getByText("Congruence proofs are available when all variables are restricted to integers.")).toBeVisible();
});

test("General search preserves exact decimal, scientific and fraction bounds and shows denominator grouping", async ({ page, context }) => {
  const rawEquation = "y^2 = 1 + (36n^3 + 54n^2 + 27n - 58)/x(6n+3+x)^2";
  const normalizedEquation = "y**2 = 1 + (36*n**3 + 54*n**2 + 27*n - 58)/(x*(6*n+3+x)**2)";
  const normalizationNote = `Implicit denominator products are grouped together. Interpreted equation: ${normalizedEquation}`;
  const searches: URLSearchParams[] = [];
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.route("**/api/**", async route => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/normalize-equation") {
      const { eq } = route.request().postDataJSON();
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, normalized_equation: normalizedEquation, input_normalization: eq === rawEquation ? normalizationNote : null }) });
      return;
    }
    if (url.pathname === "/api/diophantine") {
      searches.push(url.searchParams);
      const calibrationInRange = url.searchParams.get("y_min") !== "1.02";
      const events = [
        { type: "start", n_count: 1, search_scope: "bounded", variable_domains: { n: "integer", x: "integer", y: "rational" }, coprime_nx: false, normalized_equation: normalizedEquation, input_normalization: normalizationNote, scope: "Inclusive exact bounds for all coordinates; roots in y have no height cap." },
        { type: "solutions", data: calibrationInRange ? [{ n: "2", x: "16", y: "63/62", exact: true }] : [] },
        { type: "done", search_scope: "bounded", complete: false, full_box_complete: false, stop_reason: calibrationInRange ? "solution_limit" : "time_limit", total_solutions: calibrationInRange ? 1 : 0, normalized_equation: normalizedEquation, input_normalization: normalizationNote },
      ];
      await route.fulfill({ status: 200, contentType: "text/event-stream", body: events.map(event => `data: ${JSON.stringify(event)}\n\n`).join("") });
      return;
    }
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: false }) });
  });

  await page.goto("/app");
  await page.getByRole("button", { name: "General Diophantine" }).click();
  await page.getByRole("checkbox", { name: "Continue automatically and save progress" }).uncheck();
  await expect(page.locator("#gen-y-min")).toHaveValue("1");
  await expect(page.locator("#gen-y-max")).toHaveValue("1.10");
  await page.locator(".examples-accordion > summary").click();
  await page.getByText("Coprime n, x; 1 ≤ y ≤ 1.10", { exact: true }).click();
  await expect(page.getByLabel("n domain", { exact: true })).toHaveValue("integer");
  await expect(page.getByLabel("x domain", { exact: true })).toHaveValue("integer");
  await expect(page.getByLabel("y domain", { exact: true })).toHaveValue("rational");
  const coprime = page.getByRole("checkbox", { name: "Require gcd(n, x) = 1" });
  await expect(coprime).toBeChecked();
  await expect(page.locator("#gen-y-min")).toHaveValue("1");
  await expect(page.locator("#gen-y-max")).toHaveValue("1.10");
  await expect(page.locator("#general-y-range-hint")).toContainText("the numerator and denominator of y may be much larger");
  expect(searches).toHaveLength(0);

  // This exact calibration point has gcd(2, 16) = 2, so the test explicitly disables coprimality.
  await coprime.uncheck();
  await page.locator("#gen-eq").fill(rawEquation);
  await page.locator("#gen-y-min").fill("1/1");
  await page.getByLabel("Result cap", { exact: true }).fill("1");
  const interpreted = page.getByRole("note", { name: "Interpreted equation" });
  await expect(interpreted.getByText(normalizedEquation, { exact: true })).toBeVisible();
  await expect(page.locator("#gen-eq")).toHaveValue(rawEquation);
  await expect(page.locator("#gen-y-max")).toHaveAttribute("inputmode", "decimal");
  expect(searches).toHaveLength(0);
  await page.getByRole("button", { name: /Run Search/ }).click();
  await expect(page.getByRole("cell", { name: "63/62", exact: true })).toBeVisible();
  const expectedBounds = { n_min: "-1e20", n_max: "1e20", x_min: "-1e20", x_max: "1e20", y_min: "1/1", y_max: "1.10" };
  for (const [name, value] of Object.entries(expectedBounds)) expect(searches[0].get(name)).toBe(value);
  expect(searches[0].get("eq")).toBe(rawEquation);
  expect(searches[0].get("coprime_nx")).toBeNull();

  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("ecs-search-history") || "[]")[0]?.normalizedEquation)).toBe(normalizedEquation);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("ecs-search-history") || "[]")[0]);
  expect(saved).toMatchObject({ nMin: "-1e20", nMax: "1e20", genXMin: "-1e20", genXMax: "1e20", genYMin: "1/1", genYMax: "1.10", inputNormalization: normalizationNote });
  // Editing the next equation must not replace the completed result's interpretation in exports.
  await page.locator("#gen-eq").fill("y=2");
  await expect(interpreted).toBeHidden();
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: /Export CSV/ }).click();
  const stream = await (await downloadPromise).createReadStream();
  if (!stream) throw new Error("CSV download was not readable");
  let csv = "";
  for await (const chunk of stream) csv += chunk.toString();
  expect(csv).toContain('"-1e20","1e20","-1e20","1e20","1/1","1.10"');
  expect(csv).toContain(normalizedEquation);
  expect(csv).toContain(normalizationNote);

  await page.locator("#gen-eq").fill(rawEquation);
  await page.getByRole("button", { name: "URL", exact: true }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain("y_max=1.10");
  const sharedURL = await page.evaluate(() => navigator.clipboard.readText());
  const sharedParams = new URL(sharedURL).searchParams;
  for (const [name, value] of Object.entries(expectedBounds)) expect(sharedParams.get(name)).toBe(value);
  expect(sharedParams.get("eq")).toBe(rawEquation);
  await page.locator("#gen-y-max").fill("2");
  await page.locator("button.btn-history").click();
  await page.getByRole("dialog", { name: "Search History" }).getByText(rawEquation, { exact: true }).click();
  await expect(page.locator("#gen-y-max")).toHaveValue("1.10");
  await expect(page.locator("#gen-y-min")).toHaveValue("1/1");
  await page.goto(sharedURL);
  await expect(page.locator("#gen-y-max")).toHaveValue("1.10");
  await expect(page.locator("#gen-y-min")).toHaveValue("1/1");
  await expect(page.locator("#gen-n-min")).toHaveValue("-1e20");
  expect(searches).toHaveLength(1);

  // User adjustments survive equation edits, mode changes and subsequent runs.
  await page.locator("#gen-y-min").fill("1.02");
  await page.locator("#gen-y-max").fill("1.08");
  await page.locator("#gen-eq").fill(normalizedEquation);
  await page.getByLabel("Search mode", { exact: true }).selectOption("discovery");
  await expect(page.locator("#gen-y-max")).toHaveAttribute("inputmode", "decimal");
  await expect(page.locator("#general-y-range-hint")).toBeHidden();
  await page.getByLabel("Search mode", { exact: true }).selectOption("bounded");
  await page.locator("#gen-eq").fill(rawEquation);
  for (let run = 2; run <= 3; run++) {
    await page.getByRole("button", { name: /Run Search/ }).click();
    await expect.poll(() => searches.length).toBe(run);
    await expect(page.locator(".status-area")).toHaveText("Partial results — 0 solutions found.");
    expect(searches[run - 1].get("y_min")).toBe("1.02");
    expect(searches[run - 1].get("y_max")).toBe("1.08");
    await expect(page.locator("#gen-y-min")).toHaveValue("1.02");
    await expect(page.locator("#gen-y-max")).toHaveValue("1.08");
  }
});

for (const missingContract of ["domains", "bounded scope"] as const) {
test(`General search rejects a solver that does not confirm the requested ${missingContract}`, async ({ page }) => {
  await page.route("**/api/**", async route => {
    if (new URL(route.request().url()).pathname === "/api/diophantine") {
      const events = [
        { type: "start", n_count: 1, ...(missingContract === "bounded scope" ? { variable_domains: { n: "integer", x: "integer", y: "rational" }, coprime_nx: false } : {}) },
        { type: "solutions", data: [{ n: "1/2", x: "2/3", y: "5/7" }] },
        { type: "done", complete: true, total_solutions: 1 },
      ];
      await route.fulfill({ status: 200, contentType: "text/event-stream", body: events.map(event => `data: ${JSON.stringify(event)}\n\n`).join("") });
      return;
    }
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: false }) });
  });
  await page.goto("/app");
  await page.getByRole("button", { name: "General Diophantine" }).click();
  await page.getByRole("checkbox", { name: "Continue automatically and save progress" }).uncheck();
  await page.getByLabel("n domain", { exact: true }).selectOption("integer");
  await page.getByLabel("x domain", { exact: true }).selectOption("integer");
  await page.getByLabel("y domain", { exact: true }).selectOption("rational");
  await page.getByRole("button", { name: /Run Search/ }).click();
  await expect(page.getByText("The solver service needs an update before it can honor the selected domains and search mode. Please retry after it is updated.")).toBeVisible();
  await expect(page.getByRole("cell", { name: "5/7", exact: true })).toBeHidden();
  await expect(page.getByRole("button", { name: /Run Search/ })).toBeEnabled();
});
}

for (const outcome of [
  { name: "result cap", complete: false, stopReason: "solution_limit", warning: "The result cap was reached." },
  { name: "time limit", complete: false, stopReason: "time_limit", warning: "The server time limit was reached." },
  { name: "missing completion confirmation", complete: undefined, stopReason: undefined, warning: "The service did not confirm" },
  { name: "height-limited completion", complete: true, stopReason: undefined, warning: undefined },
] as const) {
  test(`General search reports ${outcome.name} without claiming full box coverage`, async ({ page }) => {
    await page.route("**/api/**", async route => {
      if (new URL(route.request().url()).pathname === "/api/diophantine") {
        const events = [
          {
            type: "start", n_count: 10, candidate_pairs: 10,
            search_scope: "bounded", variable_domains: { n: "all", x: "all", y: "all" }, coprime_nx: false,
            rational_height_variables: ["n", "x"],
            scope: "Inclusive value intervals; rational n and x have height at most H. Higher-height fractions are outside this finite scope.",
          },
          { type: "solutions", data: [{ n: "1", x: "1/2", y: "3/2", exact: true }] },
          { type: "progress", pct: 100, assignments_checked: 3, solutions: 1 },
          {
            type: "done", search_scope: "bounded", complete: outcome.complete,
            full_box_complete: false, stop_reason: outcome.stopReason,
            candidate_pairs: 10, candidate_pairs_checked: outcome.complete ? 10 : 3,
            rational_height_variables: ["n", "x"], total_solutions: 1,
          },
        ];
        await route.fulfill({ status: 200, contentType: "text/event-stream", body: events.map(event => `data: ${JSON.stringify(event)}\n\n`).join("") });
        return;
      }
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: false }) });
    });
    await page.goto("/app");
    await page.getByRole("button", { name: "General Diophantine" }).click();
  await page.getByRole("checkbox", { name: "Continue automatically and save progress" }).uncheck();
    await page.locator("#gen-eq").fill("y=n+x");
    await page.locator("#gen-y-min").fill("-2");
    await page.locator("#gen-y-max").fill("2");
    await page.getByRole("button", { name: /Run Search/ }).click();
    const label = outcome.complete ? "Finite search scope complete" : "Partial results";
    await expect(page.locator(".status-area")).toHaveText(`${label} — 1 solution found.`);
    await expect(page.locator(".status-area")).toHaveClass(outcome.complete ? /status-done/ : /status-warn/);
    await expect(page.locator(".progress-bar-fill")).toHaveAttribute("style", outcome.complete ? "width: 100%;" : "width: 99.9%;");
    await expect(page.locator(".exact-scope-banner")).toContainText("Higher-height fractions are outside this finite scope.");
    await expect(page.getByRole("cell", { name: "3/2", exact: true })).toBeVisible();
    if (outcome.warning) await expect(page.locator(".warning-banner")).toContainText(outcome.warning);
    else await expect(page.locator(".warning-banner")).toBeHidden();
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("ecs-search-history") || "[]")[0]?.searchComplete)).toBe(outcome.complete === true);
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("ecs-search-history") || "[]")[0]);
    expect(saved).toMatchObject({ genSearchScope: "bounded", fullBoxComplete: false, rationalHeightVariables: ["n", "x"], assignmentsChecked: outcome.complete ? 10 : 3, candidatePairs: 10 });
    if (outcome.stopReason) expect(saved.stopReason).toBe(outcome.stopReason);
  });
}
