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
  await page.route("**/api/**", async route => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/diophantine") {
      searches.push(url.searchParams);
      const events = [
        { type: "start", n_count: 1, scope: "n and x are integers; y is a rational non-integer; gcd(n,x)=1.", variable_domains: { n: "integer", x: "integer", y: "rational" }, coprime_nx: true },
        { type: "solutions", data: [{ n: "13", x: "-144", y: "695/756", exact: true }] },
        { type: "done", complete: true, total_solutions: 1 },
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
  await expect(page.getByRole("checkbox", { name: "Search integral y values first" })).toBeDisabled();
  await page.getByRole("button", { name: /Run Search/ }).click();
  await expect.poll(() => searches.length).toBe(1);
  const query = searches[0];
  expect(query.get("n_domain")).toBe("integer");
  expect(query.get("x_domain")).toBe("integer");
  expect(query.get("y_domain")).toBe("rational");
  expect(query.get("coprime_nx")).toBe("1");
  expect(query.get("prefer_integer_y")).toBe("0");
  expect(query.get("n_denom")).toBe("1");
  await expect(page.getByRole("cell", { name: "695/756", exact: true })).toBeVisible();

  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("ecs-search-history") || "[]")[0]?.genCoprimeNX)).toBe(true);
  const savedDomains = await page.evaluate(() => JSON.parse(localStorage.getItem("ecs-search-history") || "[]")[0].genDomains);
  expect(savedDomains).toEqual({ n: "integer", x: "integer", y: "rational" });

  // Editing future search settings must not change the exported result's settings.
  await nDomain.selectOption("rational");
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
  expect(csv).toContain("1,13,-144,695/756,integer,integer,rational,true");

  await page.locator("button.btn-history").click();
  await page.getByRole("dialog", { name: "Search History" }).getByText(equation, { exact: true }).click();
  await expect(nDomain).toHaveValue("integer");
  await expect(xDomain).toHaveValue("integer");
  await expect(yDomain).toHaveValue("rational");
  await expect(coprime).toBeChecked();
});

test("General domains restore from a shared URL and select the integer engine", async ({ page }) => {
  let query: URLSearchParams | undefined;
  await page.route("**/api/**", async route => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/diophantine") {
      query = url.searchParams;
      await route.fulfill({
        status: 200,
        contentType: "text/event-stream",
        body: [
          { type: "start", n_count: 1, variable_domains: { n: "integer", x: "integer", y: "integer" }, coprime_nx: true },
          { type: "done", complete: true, total_solutions: 0 },
        ].map(event => `data: ${JSON.stringify(event)}\n\n`).join(""),
      });
      return;
    }
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: false }) });
  });
  const params = new URLSearchParams({ eq: "y^2=n+x", n_domain: "integer", x_domain: "integer", y_domain: "integer", coprime_nx: "1" });
  await page.goto(`/app?${params}`);
  await expect(page.getByLabel("n domain", { exact: true })).toHaveValue("integer");
  await expect(page.getByLabel("x domain", { exact: true })).toHaveValue("integer");
  await expect(page.getByLabel("y domain", { exact: true })).toHaveValue("integer");
  await expect(page.getByRole("checkbox", { name: "Require gcd(n, x) = 1" })).toBeChecked();
  await expect(page.getByLabel("Rational height H", { exact: true })).toBeHidden();
  expect(query).toBeUndefined();
  await page.getByRole("button", { name: /Run Search/ }).click();
  await expect.poll(() => query?.get("point_type")).toBe("integer");
  expect(query?.get("coprime_nx")).toBe("1");
  const proofButton = page.getByRole("button", { name: /Attempt rigorous proof of infeasibility/ });
  await expect(proofButton).toBeVisible();
  await page.getByLabel("y domain", { exact: true }).selectOption("rational");
  await expect(proofButton).toBeHidden();
  await expect(page.getByText("Congruence proofs are available when all variables are restricted to integers.")).toBeVisible();
});

test("General search rejects a solver that does not confirm the requested domains", async ({ page }) => {
  await page.route("**/api/**", async route => {
    if (new URL(route.request().url()).pathname === "/api/diophantine") {
      const events = [
        { type: "start", n_count: 1 },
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
  await page.getByLabel("n domain", { exact: true }).selectOption("integer");
  await page.getByLabel("x domain", { exact: true }).selectOption("integer");
  await page.getByLabel("y domain", { exact: true }).selectOption("rational");
  await page.getByRole("button", { name: /Run Search/ }).click();
  await expect(page.getByText("The solver service needs an update before it can honor the selected variable domains. Please retry after it is updated.")).toBeVisible();
  await expect(page.getByRole("cell", { name: "5/7", exact: true })).toBeHidden();
  await expect(page.getByRole("button", { name: /Run Search/ })).toBeEnabled();
});
