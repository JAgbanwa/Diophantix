import { expect, test } from "@playwright/test";

const rawEquation = "y^2 = 1 + (36n^3 + 54n^2 + 27n - 58)/x(6n+3+x)^2";
const rhs = "1+(36*n**3+54*n**2+27*n-58)/(x*(6*n+3+x)**2)";
const normalizedEquation = `y**2 = ${rhs}`;

test("General LaTeX import preserves exact bounds and domains without starting a search", async ({ page }) => {
  const conversions: unknown[] = [];
  let searches = 0;
  await page.route("**/api/**", async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/from_latex") {
      conversions.push(route.request().postDataJSON());
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, eq: normalizedEquation }) });
      return;
    }
    if (path === "/api/diophantine" || path === "/api/search") searches++;
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: false }) });
  });

  await page.goto("/app");
  await page.getByRole("button", { name: "General Diophantine", exact: true }).click();
  await page.getByLabel("n domain", { exact: true }).selectOption("integer");
  await page.getByLabel("x domain", { exact: true }).selectOption("integer");
  await page.getByLabel("y domain", { exact: true }).selectOption("rational");
  await page.getByRole("checkbox", { name: "Require gcd(n, x) = 1" }).check();
  const bounds = { "gen-n-min": "-1e20", "gen-n-max": "1e20", "gen-x-min": "-1e20", "gen-x-max": "1e20", "gen-y-min": "1.02", "gen-y-max": "1.08" };
  for (const [id, value] of Object.entries(bounds)) await page.locator(`#${id}`).fill(value);
  await page.locator(".latex-import > summary").click();
  await page.locator("#gen-latex-paste").fill(rawEquation);
  await page.getByRole("button", { name: "✓ Convert to Python", exact: true }).click();

  await expect(page.locator("#gen-eq")).toHaveValue(normalizedEquation);
  await expect(page.getByRole("status")).toHaveText("Loaded!");
  await expect(page.locator("#gen-latex-paste")).toHaveValue(rawEquation);
  for (const [id, value] of Object.entries(bounds)) await expect(page.locator(`#${id}`)).toHaveValue(value);
  await expect(page.getByLabel("n domain", { exact: true })).toHaveValue("integer");
  await expect(page.getByLabel("x domain", { exact: true })).toHaveValue("integer");
  await expect(page.getByLabel("y domain", { exact: true })).toHaveValue("rational");
  await expect(page.getByRole("checkbox", { name: "Require gcd(n, x) = 1" })).toBeChecked();
  expect(conversions).toEqual([{ latex: rawEquation, mode: "gen" }]);
  expect(searches).toBe(0);
});

test("EC LaTeX import loads an expression and can switch a full equation to General", async ({ page }) => {
  let conversions = 0;
  let searches = 0;
  await page.route("**/api/**", async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/from_latex") {
      conversions++;
      expect(route.request().postDataJSON().mode).toBe("ec");
      const payload = conversions === 1
        ? { ok: true, expr: rhs }
        : { ok: true, eq: "y**3-y = x**4-2*x-2", auto_gen: true };
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(payload) });
      return;
    }
    if (path === "/api/diophantine" || path === "/api/search") searches++;
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: false }) });
  });

  await page.goto("/app");
  await page.locator(".latex-import > summary").click();
  await page.locator("#latex-paste").fill(rawEquation);
  await page.getByRole("button", { name: "✓ Convert to Python", exact: true }).click();
  await expect(page.locator("#expr-input")).toHaveValue(rhs);
  await expect(page.getByRole("status")).toHaveText("Loaded!");

  await page.locator("#latex-paste").fill("y^3-y = x^4-2x-2");
  await page.getByRole("button", { name: "✓ Convert to Python", exact: true }).click();
  await expect(page.locator("#gen-eq")).toHaveValue("y**3-y = x**4-2*x-2");
  await expect(page.getByRole("status")).toHaveText("Loaded as General Diophantine (equation uses y).");
  await expect(page.locator("#gen-latex-paste")).toHaveValue("y^3-y = x^4-2x-2");
  await expect(page.locator("#gen-y-min")).toHaveValue("1");
  await expect(page.locator("#gen-y-max")).toHaveValue("1.10");
  expect(conversions).toBe(2);
  expect(searches).toBe(0);
});

for (const mode of ["ec", "gen"] as const) {
  test(`${mode} LaTeX import reports HTTP, invalid-response and network errors without replacing input`, async ({ page }) => {
    const failures = [
      { status: 400, contentType: "application/json", body: JSON.stringify({ ok: false, error: "The equation has an unmatched parenthesis." }), expected: "Error: The equation has an unmatched parenthesis." },
      { status: 500, contentType: "text/html", body: "<html>Internal server error</html>", expected: "Equation conversion failed (HTTP 500). Please retry." },
      { status: 200, contentType: "text/html", body: "<html>Unexpected response</html>", expected: "The equation converter returned an invalid response. Please retry." },
      { status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }), expected: "The equation converter returned an incomplete response. Please retry." },
      { status: 503, contentType: "application/json", body: JSON.stringify({ ok: true, expr: "0", eq: "y=0" }), expected: "Equation conversion failed (HTTP 503). Please retry." },
      { expected: "Could not reach the equation converter. Check your connection and retry." },
    ];
    let attempt = 0;
    await page.route("**/api/**", async route => {
      if (new URL(route.request().url()).pathname === "/api/from_latex") {
        const failure = failures[attempt++];
        if (failure.status === undefined) await route.abort("failed");
        else await route.fulfill({ status: failure.status, contentType: failure.contentType, body: failure.body });
        return;
      }
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: false }) });
    });

    await page.goto("/app");
    if (mode === "gen") await page.getByRole("button", { name: "General Diophantine", exact: true }).click();
    const target = page.locator(mode === "gen" ? "#gen-eq" : "#expr-input");
    const original = mode === "gen" ? "y=n+x" : "x**3+n";
    await target.fill(original);
    await page.locator(".latex-import > summary").click();
    const pasted = page.locator(mode === "gen" ? "#gen-latex-paste" : "#latex-paste");
    await pasted.fill(rawEquation);
    for (const failure of failures) {
      await page.getByRole("button", { name: "✓ Convert to Python", exact: true }).click();
      await expect(page.getByRole("status")).toHaveText(failure.expected);
      await expect(target).toHaveValue(original);
      await expect(pasted).toHaveValue(rawEquation);
      await expect(page.getByRole("button", { name: "✓ Convert to Python", exact: true })).toBeEnabled();
    }
    expect(attempt).toBe(failures.length);
    await expect(page.getByText("Request failed — is the server running?", { exact: true })).toBeHidden();
  });
}
