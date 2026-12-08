/**
 * Elliptic Curve Integer Point Finder — frontend logic
 * Handles: LaTeX preview, SSE-based search, results table, CSV export, examples
 */

/* ═══════════════════════════════════════════════════════════════════════════
   EXAMPLE CURVES
   ═══════════════════════════════════════════════════════════════════════════ */
const EXAMPLES = [
  {
    name: "Congruent Number Curve",
    expr: "x**3 - n**2*x",
    nm: -10, nx: 10, xm: -100, xx: 100, nd: 1,
    desc: "y² = x³ − n²x. Integer points exist iff n is a congruent number.",
  },
  {
    name: "Weierstrass y²=x³+n",
    expr: "x**3 + n",
    nm: -5, nx: 20, xm: -50, xx: 50, nd: 1,
    desc: "Classic family. For n=1: Fermat's last theorem (n=1 case).",
  },
  {
    name: "y²=x³−x+n",
    expr: "x**3 - x + n",
    nm: -8, nx: 8, xm: -30, xx: 30, nd: 1,
    desc: "Varies the constant shift n across a fixed cubic.",
  },
  {
    name: "Congruent (rational n)",
    expr: "x**3 - n**2*x",
    nm: 0, nx: 6, xm: -200, xx: 200, nd: 6,
    desc: "Same curve but n runs over multiples of 1/6 — tests rational n.",
  },
  {
    name: "y²=x³+n²x+n",
    expr: "x**3 + n**2*x + n",
    nm: -5, nx: 5, xm: -50, xx: 50, nd: 1,
    desc: "Both linear and quadratic n-dependence in the cubic.",
  },
  {
    name: "y²=x³−n³",
    expr: "x**3 - n**3",
    nm: -6, nx: 6, xm: -80, xx: 80, nd: 1,
    desc: "Related to Fermat: asks when x³−n³ is a perfect square.",
  },
  {
    name: "Torsion test y²=x³−x",
    expr: "x**3 - x",
    nm: 0, nx: 0, xm: -10, xx: 10, nd: 1,
    desc: "Fixed curve (n ignored). Torsion points only: (−1,0),(0,0),(1,0).",
  },
  {
    name: "y²=x³+x²−n",
    expr: "x**3 + x**2 - n",
    nm: -10, nx: 10, xm: -40, xx: 40, nd: 1,
    desc: "Node cubic family; integer points vary richly with n.",
  },
  {
    name: "y\u00b2=(36n+27)\u00b2 family \u2014 large-n known solution",
    expr: "x**3 + (36*n + 27)**2 * x**2 + (15552*n**3 + 34992*n**2 + 26244*n + 6561)*x + (46656*n**4 + 139968*n**3 + 157464*n**2 + 78713*n + 14748)",
    nm: 147498, nx: 147498, nd: 1,
    xMode: "autoscale", xScale: 3.5,
    desc: "y\u00b2 = x\u00b3 + (36n+27)\u00b2x\u00b2 + \u2026 For large n the solution x\u2009\u2248\u2009\u22123n lies far outside the default \u00b11000 range. Auto-scale mode (k=3.5) sets x\u2009\u2208\u2009[\u22123.5n, 3.5n] per n and finds the known solution (n=147498, x=\u2212449511, y=\u00b12312387148693).",
  },
  {
    name: "Weierstrass (large-coeff family)",
    expr: "x**3 + (-45349632*n**4 + 419904*n**3)*x + 3*(39182082048*n**6 - 544195584*n**5 + 1259712*n**4 - 19*n)",
    nm: 1, nx: 10, xm: -5000, xx: 5000, nd: 1,
    skipZeroN: true, skipZeroX: true,
    desc: "y\u00b2 = x\u00b3 + (\u221245349632n\u2074 + 419904n\u00b3)x + 3(39182082048n\u2076 \u2212 \u2026). Excludes trivial n=0, x=0 solutions.",
  },
  {
    name: "Hardy–Ramanujan 1729 family",
    expr: "x**3 - 1729*n**3",
    nm: 1, nx: 50, nd: 1,
    xMode: "window", xCenterExpr: "icbrt(1729*n**3)", xHalfWidth: 5000,
    desc: "1729 = 12³+1³ = 10³+9³. Smart Window mode centres on ∛(1729n³) — correct for any n, including 20+ digit values.",
  },
  {
    name: "y\u00b2 = (6n+3+x)\u00b2 + P(n)/x",
    expr: "(6*n + 3 + x)**2 + (36*n**3 + 54*n**2 + 27*n - 4)/x",
    nm: 1, nx: 100, nd: 1,
    xMode: "divisor",
    xDivisorPoly: "36*n**3 + 54*n**2 + 27*n - 4",
    xDivisorMax: 10000000,
    skipZeroX: true,
    desc: "y\u00b2 = (6n+3+x)\u00b2 + (36n\u00b3+54n\u00b2+27n\u22124)/x. Divisor search: tests only x values that exactly divide the numerator P(n). Known solution: n=77, x=97, y=\u00b1699.",
  },
  {
    name: "Large-solution demo: y\u00b2=x\u00b3+(x\u2212n)\u00b2",
    expr: "x**3 + (x - n)**2",
    nm: "10000000000", nx: "10000000000", nd: 1,
    xMode: "exprrange",
    xStartExpr: "n - 5",
    xEndExpr:   "n + 5",
    xStepExpr:  "1",
    desc: "y\u00b2 = x\u00b3 + (x\u2212n)\u00b2. At x=n with n=k\u00b2: y=\u00b1k\u00b3. With n=10\u00b9\u2070=(10\u2075)\u00b2, finds x=10\u00b9\u2070, y=\u00b110\u00b9\u2075 in seconds via Expression Range. Change n to any perfect square.",
  },
  {
    name: "Stepped coarse scan: y\u00b2=x\u00b3+17",
    expr: "x**3 + 17",
    nm: 0, nx: 0, nd: 1,
    xMode: "exprrange",
    xStartExpr: "0",
    xEndExpr:   "100",
    xStepExpr:  "1",
    desc: "y\u00b2=x\u00b3+17 (n unused). Expression range finds all integral x up to 100: x=2 (y=5), x=4 (y=9), x=8 (y=23), x=43 (y=282), x=52 (y=375). Set start=\"10**10\", end=\"10**10+10**6\" to probe a trillion-scale region.",
  },
  // ──── General Diophantine examples ───────────────────────────────────────────
  {
    name: "y\u00b2 + y = x\u00b3 \u2212 x  (gen. poly.)",
    solverMode: "gen",
    eq: "y**2 + y = x**3 - x",
    nm: 0, nx: 0, xm: -20, xx: 20, ym: -100, yx: 100,
    desc: "y(y+1) = x(x\u00b2\u22121). Solutions: (0,0),(0,\u22121),(1,0),(1,\u22121),(\u22121,0),(\u22121,\u22121),(2,2),(2,\u22123),(\u22122,1),(\u22122,\u22122). Polynomial degree 2 in y \u2014 two solutions per x.",
  },
  {
    name: "Pythagorean triples: x\u00b2 + y\u00b2 = n\u00b2",
    solverMode: "gen",
    eq: "x**2 + y**2 = n**2",
    nm: 1, nx: 30, xm: 0, xx: 30, ym: -100, yx: 100,
    desc: "All Pythagorean triples with legs up to 30. Finds (3,4,5), (5,12,13), (8,15,17), (20,21,29), etc. n is the hypotenuse; x,y are the legs.",
  },
  {
    name: "Sum of two cubes: x\u00b3 + y\u00b3 = n",
    solverMode: "gen",
    eq: "x**3 + y**3 = n",
    nm: 1, nx: 2000, xm: -15, xx: 15, ym: -100, yx: 100,
    desc: "Which n are a sum of two integer cubes? Finds n=1729=12\u00b3+1\u00b3=10\u00b3+9\u00b3 (Hardy\u2013Ramanujan taxi-cab), n=1=1+0, n=2=1+1, n=9=2+1, etc.",
  },
  {
    name: "y\u00b3 \u2212 y = x\u2074 \u2212 2x \u2212 2",
    solverMode: "gen",
    eq: "y**3 - y = x**4 - 2*x - 2",
    nm: 0, nx: 0, xm: -100, xx: 100, ym: -100, yx: 100,
    desc: "The equation from the user request. Degree 3 in y, degree 4 in x. For each x, numpy solves y\u00b3\u2212y\u2212(x\u2074\u22122x\u22122) = 0 exactly. Widen x range if no solutions found here.",
  },
  {
    name: "Perfect powers: x^y = n  (3D brute-force)",
    solverMode: "gen",
    eq: "x**y = n",
    nm: 1, nx: 1024, nd: 1, xm: 2, xx: 32, ym: 1, yx: 10,
    desc: "Find all (n, x, y) with x^y = n. y appears in the exponent \u2014 not polynomial in y \u2014 so the solver uses 3D brute-force. Discovers all perfect squares, cubes, 4th-powers, etc. up to 1024.",
  },
  {
    name: "Coprime n, x; 1 ≤ y ≤ 1.10",
    solverMode: "gen",
    eq: "y^2 = 1 + (36*n^3 + 54*n^2 + 27*n - 58)/(x*(6*n+3+x)^2)",
    nm: "-1e20", nx: "1e20", xm: "-1e20", xx: "1e20", ym: "1", yx: "1.10",
    domains: { n: "integer", x: "integer", y: "rational" }, coprimeNX: true,
    desc: "Large finite search with integral n and x, gcd(n,x)=1 and rational noninteger y between 1 and 11/10. Load and adjust before running.",
  },
];


/* ═══════════════════════════════════════════════════════════════════════════
   DOM REFERENCES
   ═══════════════════════════════════════════════════════════════════════════ */
const exprInput    = document.getElementById("expr-input");
const latexPreview = document.getElementById("latex-preview");
const latexPasteInput   = document.getElementById("latex-paste-input");
const btnConvertLatex   = document.getElementById("btn-convert-latex");
const latexConvertStatus = document.getElementById("latex-convert-status");
const nMinIn       = document.getElementById("n-min");
const nMaxIn       = document.getElementById("n-max");
const nDenomIn     = document.getElementById("n-denom");
const xMinIn       = document.getElementById("x-min");
const xMaxIn       = document.getElementById("x-max");
const btnSearch    = document.getElementById("btn-search");
const btnStop      = document.getElementById("btn-stop");
const btnClear     = document.getElementById("btn-clear");
const btnExport    = document.getElementById("btn-export");
const progressArea = document.getElementById("progress-area");
const progressFill = document.getElementById("progress-fill");
const progressStats= document.getElementById("progress-stats");
const statusArea   = document.getElementById("status-area");
const tableWrap    = document.getElementById("table-wrap");
const resultsBody  = document.getElementById("results-tbody");
const solCount     = document.getElementById("solution-count");
const emptyState      = document.getElementById("empty-state");
const xRangeHintMsg  = document.getElementById("x-range-hint-msg");
const exampleGrid    = document.getElementById("example-grid");
const xModeSelect    = document.getElementById("x-mode-select");
const xFixedRange    = document.getElementById("x-fixed-range");
const xScaleWrap     = document.getElementById("x-scale-wrap");
const xWindowWrap    = document.getElementById("x-window-wrap");
const xScaleFactorIn = document.getElementById("x-scale-factor");
const xCenterExprIn  = document.getElementById("x-center-expr");
const xHalfWidthIn   = document.getElementById("x-half-width");
const xDivisorWrap   = document.getElementById("x-divisor-wrap");
const xDivisorPolyIn = document.getElementById("x-divisor-poly");
const xDivisorMaxIn  = document.getElementById("x-divisor-max");
const xExprRangeWrap = document.getElementById("x-exprrange-wrap");
const xStartExprIn   = document.getElementById("x-start-expr");
const xEndExprIn     = document.getElementById("x-end-expr");
const xStepExprIn    = document.getElementById("x-step-expr");
const skipZeroNChk   = document.getElementById("skip-zero-n");
const skipZeroXChk   = document.getElementById("skip-zero-x");
// Mode tabs & general Diophantine inputs
const tabEC          = document.getElementById("tab-ec");
const tabGen         = document.getElementById("tab-gen");
const ecExprSection  = document.getElementById("ec-expr-section");
const ecXSection     = document.getElementById("ec-x-section");
const genInputs      = document.getElementById("gen-inputs");
const genEqIn        = document.getElementById("gen-eq-input");
const genEqPreview   = document.getElementById("gen-eq-preview");
const genXMinIn      = document.getElementById("gen-x-min");
const genXMaxIn      = document.getElementById("gen-x-max");
const genYMinIn      = document.getElementById("gen-y-min");
const genYMaxIn      = document.getElementById("gen-y-max");
const genDomainInputs = {
  n: document.getElementById("gen-n-domain"),
  x: document.getElementById("gen-x-domain"),
  y: document.getElementById("gen-y-domain"),
};
const genCoprimeNXChk = document.getElementById("gen-coprime-nx");
const genRationalHeightIn = document.getElementById("gen-rational-height");
const genSearchScopeIn = document.getElementById("gen-search-scope");
const genSolutionLimitIn = document.getElementById("gen-solution-limit");
const genSearchScopeResult = document.getElementById("general-search-scope");
const thVerify       = document.getElementById("th-verify");
const btnThemeToggle = document.getElementById("btn-theme-toggle");
// Unknowns sub-tab elements — EC mode
const ecVarTabsEl      = document.getElementById("ec-var-tabs");
const ecTab2Var        = document.getElementById("ec-tab-2var");
const ecTab3Var        = document.getElementById("ec-tab-3var");
const ecNSingleSection = document.getElementById("ec-n-single-section");
const ecNSingleIn      = document.getElementById("ec-n-single");
const nRangeSection    = document.getElementById("n-range-section");
// Unknowns sub-tab elements — Gen mode
const genTab2Var       = document.getElementById("gen-tab-2var");
const genTab3Var       = document.getElementById("gen-tab-3var");
const genYRangeSection = document.getElementById("gen-y-range-section");
const ecEqLabelVars    = document.getElementById("ec-eq-label-vars");
const genEqLabelVars   = document.getElementById("gen-eq-label-vars");

/* ═══════════════════════════════════════════════════════════════════════════
   THEME
   ═══════════════════════════════════════════════════════════════════════════ */
(function initTheme() {
  if (!btnThemeToggle) return;
  const current = document.documentElement.getAttribute("data-theme") || "dark";
  _applyThemeBtn(current);
})();

function _applyThemeBtn(theme) {
  if (!btnThemeToggle) return;
  const icon  = btnThemeToggle.querySelector(".theme-icon");
  const label = btnThemeToggle.querySelector(".theme-label");
  if (theme === "light") {
    if (icon)  icon.textContent  = "\uD83C\uDF19"; // 🌙
    if (label) label.textContent = (typeof t === "function") ? t("theme-dark")  : "Dark mode";
    btnThemeToggle.title = "Switch to dark mode";
  } else {
    if (icon)  icon.textContent  = "\u2600\uFE0F"; // ☀️
    if (label) label.textContent = (typeof t === "function") ? t("theme-light") : "Light mode";
    btnThemeToggle.title = "Switch to light mode";
  }
}

if (btnThemeToggle) {
  btnThemeToggle.addEventListener("click", function () {
    const current = document.documentElement.getAttribute("data-theme") || "dark";
    const next = current === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    localStorage.setItem("theme", next);
    _applyThemeBtn(next);
    if (plotData) renderPlot();
  });
}

/* ═══════════════════════════════════════════════════════════════════════════
   STATE
   ═══════════════════════════════════════════════════════════════════════════ */
let evtSource   = null;   // active EventSource
let allSolutions= [];     // [{n, x, y}, …]
let rowIndex    = 0;      // global row counter for table
let nTotalCount = 0;      // total n-values in last search (for n-summary)
let lastGroupN  = null;   // n-value of the current table group header
let currentSolverMode = "ec";  // "ec" | "gen"
let ecVarMode  = "3var";       // "2var" | "3var"  — for y² = f mode
let genVarMode = "3var";       // "2var" | "3var"  — for General Diophantine
let plotData    = null;   // last successful /api/plot response
let viewport    = null;   // {xMin, xMax, yMin, yMax} — current zoom/pan view
let showPointLabels = true;   // show (x,y) labels next to solution dots
let _canvasEventsReady = false; // guard: interaction events attached once
let currentCurveInfo = null;  // last received curve_info SSE payload
let currentPointFilter = "all"; // "all" | "integer" | "rational"
let plotSolsForN       = [];    // solutions sent to last /api/plot, for client-side filter
// Search metadata — captured at search start, used by PDF/LaTeX export
let searchMeta = {};      // snapshot of search parameters
/* ═══════════════════════════════════════════════════════════════════════════
   PREMIUM MICRO-INTERACTIONS
   ═══════════════════════════════════════════════════════════════════════════ */

// ── Button ripple ──────────────────────────────────────────────────────────
document.addEventListener("pointerdown", e => {
  const btn = e.target.closest("button");
  if (!btn) return;
  const r = btn.getBoundingClientRect();
  const size = Math.max(r.width, r.height) * 2;
  const span = document.createElement("span");
  span.className = "ripple";
  span.style.cssText = `width:${size}px;height:${size}px;left:${e.clientX - r.left - size/2}px;top:${e.clientY - r.top - size/2}px`;
  btn.appendChild(span);
  span.addEventListener("animationend", () => span.remove(), { once: true });
}, { passive: true });

// ── Animated counter for solution badge ───────────────────────────────────
function _animateCount(el, fromVal, toVal, suffix) {
  const duration = 500, start = performance.now();
  const step = now => {
    const p = Math.min((now - start) / duration, 1);
    const ease = 1 - Math.pow(1 - p, 3);
    const val = Math.round(fromVal + (toVal - fromVal) * ease);
    el.textContent = val + " " + suffix;
    if (p < 1) requestAnimationFrame(step);
    else {
      el.textContent = toVal + " " + suffix;
      el.classList.remove("pop");
      void el.offsetWidth;
      el.classList.add("pop");
    }
  };
  requestAnimationFrame(step);
}

// ── Confetti burst ─────────────────────────────────────────────────────────
function burstConfetti() {
  const cv = document.createElement("canvas");
  cv.style.cssText = "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:8000;";
  document.body.appendChild(cv);
  const ctx = cv.getContext("2d");
  const W = cv.width = window.innerWidth;
  const H = cv.height = window.innerHeight;
  const COLORS = ["#a371f7","#58a6ff","#3fb950","#f0883e","#ff7b72","#ffa657","#79c0ff"];
  const pieces = Array.from({ length: 110 }, () => ({
    x:  W * 0.2 + Math.random() * W * 0.6,
    y: -10 - Math.random() * 60,
    vx: (Math.random() - 0.5) * 5,
    vy: 2.5 + Math.random() * 4,
    rot: Math.random() * Math.PI * 2,
    drot: (Math.random() - 0.5) * 0.22,
    w: 7 + Math.random() * 9,
    h: 4 + Math.random() * 6,
    color: COLORS[Math.floor(Math.random() * COLORS.length)],
    life: 1,
    decay: 0.010 + Math.random() * 0.008,
  }));
  let done = false;
  function draw() {
    ctx.clearRect(0, 0, W, H);
    pieces.forEach(p => {
      p.x += p.vx; p.y += p.vy; p.vy += 0.12; p.rot += p.drot; p.life -= p.decay;
      if (p.life <= 0) return;
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.w/2, -p.h/2, p.w, p.h);
      ctx.restore();
    });
    if (!done) requestAnimationFrame(draw);
  }
  requestAnimationFrame(draw);
  setTimeout(() => { done = true; cv.remove(); }, 3200);
}

/* ═══════════════════════════════════════════════════════════════════════════
   LATEX PREVIEW
   ═══════════════════════════════════════════════════════════════════════════ */
let previewTimer = null;

function renderPreview(latexStr) {
  latexPreview.classList.remove("error");
  try {
    latexPreview.innerHTML = "";
    katex.render("y^2 = " + latexStr, latexPreview, {
      throwOnError: false, displayMode: true,
    });
  } catch (_) {
    latexPreview.textContent = "y² = " + latexStr;
  }
}

async function fetchLatex(expr) {
  try {
    const resp = await fetch("/api/latex", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ expr }),
    });
    const data = await resp.json();
    if (data.ok) {
      renderPreview(data.latex);
    } else {
      latexPreview.classList.add("error");
      latexPreview.textContent = data.error;
    }
  } catch (_) {
    latexPreview.textContent = "Preview unavailable";
  }
}

exprInput.addEventListener("input", () => {
  clearTimeout(previewTimer);
  previewTimer = setTimeout(() => fetchLatex(exprInput.value), 400);
});

// Initial render
fetchLatex(exprInput.value);

/* ═══════════════════════════════════════════════════════════════════════════
   LATEX IMPORT
   ═══════════════════════════════════════════════════════════════════════════ */
async function requestLatexConversion(latex, mode) {
  let response;
  try {
    response = await fetch("/api/from_latex", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ latex, mode }),
    });
  } catch (_) {
    throw new Error("Could not reach the equation converter. Check your connection and retry.");
  }
  let data = null;
  try {
    const payload = await response.json();
    if (payload && typeof payload === "object" && !Array.isArray(payload)) data = payload;
  } catch (_) {
    // Proxy and server errors can return HTML rather than the API's JSON.
  }
  if (!response.ok) {
    throw new Error(typeof data?.error === "string" && data.error.trim()
      ? "Error: " + data.error
      : `Equation conversion failed (HTTP ${response.status}). Please retry.`);
  }
  if (!data || typeof data.ok !== "boolean") {
    throw new Error("The equation converter returned an invalid response. Please retry.");
  }
  if (!data.ok) {
    throw new Error(typeof data.error === "string" && data.error.trim()
      ? "Error: " + data.error
      : "Equation conversion failed. Please retry.");
  }
  const general = mode === "gen" || data.auto_gen === true;
  const value = general ? data.eq : data.expr;
  if (typeof value !== "string" || !value.trim()) {
    throw new Error("The equation converter returned an incomplete response. Please retry.");
  }
  return { value, general };
}

btnConvertLatex.addEventListener("click", async () => {
  if (btnConvertLatex.disabled) return;
  const raw = latexPasteInput.value.trim();
  if (!raw) { latexConvertStatus.textContent = "Paste a LaTeX expression first."; latexConvertStatus.className = "latex-convert-status error"; return; }
  btnConvertLatex.disabled = true;
  latexConvertStatus.textContent = "Converting…";
  latexConvertStatus.className = "latex-convert-status";
  try {
    const converted = await requestLatexConversion(raw, "ec");
    if (converted.general) {
      switchSolverMode("gen");
      genEqIn.value = converted.value;
      genLatexPasteInput.value = raw;
      genLatexConvertStatus.textContent = "Loaded as General Diophantine (equation uses y).";
      genLatexConvertStatus.className = "latex-convert-status ok";
      document.getElementById("gen-latex-import").open = true;
      renderGenPreview(converted.value);
    } else {
      exprInput.value = converted.value;
      latexConvertStatus.textContent = "✓ Loaded into expression field!";
      latexConvertStatus.className = "latex-convert-status ok";
      fetchLatex(converted.value);
      document.getElementById("latex-import").open = false;
    }
  } catch (error) {
    latexConvertStatus.textContent = error instanceof Error ? error.message : "Equation conversion failed. Please retry.";
    latexConvertStatus.className = "latex-convert-status error";
  } finally {
    btnConvertLatex.disabled = false;
  }
});

/* General Diophantine "Paste LaTeX equation → Convert to Python" */
const btnConvertLatexGen    = document.getElementById("btn-convert-latex-gen");
const genLatexPasteInput    = document.getElementById("gen-latex-paste-input");
const genLatexConvertStatus = document.getElementById("gen-latex-convert-status");

btnConvertLatexGen.addEventListener("click", async () => {
  if (btnConvertLatexGen.disabled) return;
  const raw = genLatexPasteInput.value.trim();
  if (!raw) {
    genLatexConvertStatus.textContent = "Paste a LaTeX equation first.";
    genLatexConvertStatus.className = "latex-convert-status error";
    return;
  }
  btnConvertLatexGen.disabled = true;
  genLatexConvertStatus.textContent = "Converting…";
  genLatexConvertStatus.className = "latex-convert-status";
  try {
    const converted = await requestLatexConversion(raw, "gen");
    genEqIn.value = converted.value;
    genLatexConvertStatus.textContent = "✓ Loaded into equation field!";
    genLatexConvertStatus.className = "latex-convert-status ok";
    renderGenPreview(converted.value);
    document.getElementById("gen-latex-import").open = false;
  } catch (error) {
    genLatexConvertStatus.textContent = error instanceof Error ? error.message : "Equation conversion failed. Please retry.";
    genLatexConvertStatus.className = "latex-convert-status error";
  } finally {
    btnConvertLatexGen.disabled = false;
  }
});

/* ═══════════════════════════════════════════════════════════════════════════
   N SUMMARY
   ═══════════════════════════════════════════════════════════════════════════ */
function renderNSummary(nList, nTested, isGeneral = false) {
  const section = document.getElementById("n-summary-section");
  const wrap    = document.getElementById("n-summary-wrap");
  if (!section || !wrap) return;
  const title = section.querySelector(".n-summary-title");
  if (isGeneral) {
    nList = [...new Set(allSolutions.map(solution => String(solution.n)))];
    title.removeAttribute("data-i18n");
    title.textContent = "Distinct n values represented in returned solutions";
  } else {
    title.setAttribute("data-i18n", "n-summary-title");
    title.innerHTML = typeof t === "function" ? t("n-summary-title") : "Rational <em>n</em> with integral points";
  }
  if (!nList || nList.length === 0) {
    wrap.innerHTML = isGeneral
      ? `<p class="dim">No n values are represented in returned solutions.</p>`
      : `<p class="dim">No rational <em>n</em> yielded integral points in the searched range.</p>`;
  } else {
    const chips = nList
      .map(n => `<span class="n-chip">${escHtml(String(n))}</span>`)
      .join("");
    wrap.innerHTML = `
      <div class="n-summary-header">
        <span class="n-summary-count">${nList.length}</span>
        ${isGeneral ? "distinct n values represented in returned solutions:" : `of ${nTested.toLocaleString()} n-values tested yielded integral points:`}
      </div>
      <div class="n-chips-row">${chips}</div>`;
  }
  section.style.display = "block";
}

/* ═══════════════════════════════════════════════════════════════════════════
   SEARCH
   ═══════════════════════════════════════════════════════════════════════════ */
function setStatus(msg, cls) {
  statusArea.textContent = msg;
  statusArea.className = cls || "status-idle";
}

function clearResults() {
  allSolutions = [];
  rowIndex     = 0;
  lastGroupN   = null;
  nTotalCount  = 0;
  resultsBody.innerHTML = "";
  solCount.textContent = "0 " + ((typeof t === "function") ? t("sol-plural") : "solutions");
  tableWrap.style.display = "none";
  emptyState.style.display = "none";
  progressArea.style.display = "none";
  progressFill.style.width = "0%";
  const ns = document.getElementById("n-summary-section");
  if (ns) ns.style.display = "none";
  const wb = document.getElementById("search-warning");
  if (wb) { wb.style.display = "none"; wb.textContent = ""; }
  genSearchScopeResult.hidden = true;
  plotData = null;
  viewport = null;
  const ps = document.getElementById("plot-section");
  if (ps) ps.style.display = "none";
  if (xRangeHintMsg) xRangeHintMsg.style.display = "none";
  const glSection = document.getElementById("group-law-section");
  if (glSection) glSection.style.display = "none";
  currentCurveInfo = null;
  currentPointFilter = "all";
  plotSolsForN = [];
  _syncFilterUI("all");
}

function addRows(batch) {
  batch.forEach(({ n, x, y }) => {
    allSolutions.push({ n, x, y });
    rowIndex++;

    // Insert a visual group-header row whenever n changes
    if (String(n) !== lastGroupN) {
      lastGroupN = String(n);
      const gtr = document.createElement("tr");
      gtr.className = "n-group-row";
      gtr.innerHTML = `<td colspan="6">n = ${escHtml(String(n))}</td>`;
      resultsBody.appendChild(gtr);
    }

    // Naive logarithmic height h(P) = ⌊log₂(max(|x|, |y|, 1))⌋ + 1  (bits)
    let hBits = "0";
    try {
      const bigX = BigInt(String(x).replace(/^-/, ""));
      const bigY = BigInt(String(y).replace(/^-/, ""));
      const m    = bigX > bigY ? bigX : bigY;
      if (m > 1n) {
        let bits = 0, v = m;
        while (v > 0n) { v >>= 1n; bits++; }
        hBits = bits.toString();
      }
    } catch (_) { hBits = ""; }

    const tr = document.createElement("tr");
    tr.className = "new-row";
    tr.innerHTML = `
      <td>${rowIndex}</td>
      <td>${escHtml(String(n))}</td>
      <td>${escHtml(String(x))}</td>
      <td>${escHtml(String(y))}</td>
      <td class="cell-height">${hBits}</td>
      <td class="cell-valid">${(typeof t === "function") ? t("cell-verified") : "✓ verified"}</td>`;
    resultsBody.appendChild(tr);
  });
  // keep newest in view
  resultsBody.lastElementChild?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  // refresh group law dropdowns with newly found solutions and show panel
  _showGroupLawSection();
}

function _showGroupLawSection() {
  const glSection = document.getElementById("group-law-section");
  if (glSection) {
    glSection.style.display = "";
    _updateGroupLawOptions();
  }
}

function _updateGroupLawOptions() {
  const selP = document.getElementById("gl-p-select");
  const selQ = document.getElementById("gl-q-select");
  if (!selP || !selQ) return;
  const opts = ['<option value="O">O (point at infinity)</option>'];
  allSolutions.slice(0, 200).forEach((sol, i) => {
    opts.push('<option value="' + i + '">(' + escHtml(String(sol.x)) + ', ' +
      escHtml(String(sol.y)) + ') n=' + escHtml(String(sol.n)) + '</option>');
  });
  selP.innerHTML = opts.join("");
  selQ.innerHTML = opts.join("");
}

function escHtml(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** True if the value string represents an integer (not a fraction or decimal). */
function _isIntegerVal(s) {
  const str = String(s).trim();
  if (str.includes('/')) return false;
  const n = Number(str);
  return Number.isFinite(n) && Number.isInteger(n);
}

/** True if the solution passes the current point-type filter. */
function _passesPointFilter(sol) {
  if (currentPointFilter === "all") return true;
  const isInt = _isIntegerVal(sol.x) && _isIntegerVal(sol.y)
    && (currentSolverMode !== "gen" || _isIntegerVal(sol.n));
  return currentPointFilter === "integer" ? isInt : !isInt;
}

/** Sync active state across all .pt-filter-btn elements and update heading. */
function _syncFilterUI(filter) {
  document.querySelectorAll(".pt-filter-btn").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.filter === filter);
  });
  // Update the table title to reflect the kind of points being shown
  const titleEl = document.querySelector(".table-title");
  if (titleEl) {
    titleEl.textContent = filter === "rational" ? "\u211a Rational (non-integer) Points Found"
                        : filter === "all"      ? "All Rational Points Found"
                        : "\u2124 Integer Points Found";
  }
  // Update the plot legend dot label
  const legendPts = document.querySelector(".plot-legend-points");
  if (legendPts) {
    legendPts.textContent = (filter === "rational" ? "\u25cf Rational non-integer points"
                           : filter === "all"      ? "\u25cf Rational points found"
                           : "\u25cf Integer points found");
  }
}

/** Rebuild the results table from allSolutions respecting currentPointFilter. */
function _rebuildTable() {
  resultsBody.innerHTML = "";
  const filtered = allSolutions.filter(_passesPointFilter);
  let localIdx = 0, localLastN = null;
  filtered.forEach(({ n, x, y }) => {
    localIdx++;
    if (String(n) !== localLastN) {
      localLastN = String(n);
      const gtr = document.createElement("tr");
      gtr.className = "n-group-row";
      gtr.innerHTML = `<td colspan="6">n = ${escHtml(String(n))}</td>`;
      resultsBody.appendChild(gtr);
    }
    let hBits = "0";
    try {
      const strX = String(x).replace(/^-/, "").split("/")[0];
      const strY = String(y).replace(/^-/, "").split("/")[0];
      const bigX = BigInt(strX), bigY = BigInt(strY);
      const m = bigX > bigY ? bigX : bigY;
      if (m > 1n) {
        let bits = 0, v = m; while (v > 0n) { v >>= 1n; bits++; }
        hBits = bits.toString();
      }
    } catch (_) { hBits = ""; }
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${localIdx}</td>
      <td>${escHtml(String(n))}</td>
      <td>${escHtml(String(x))}</td>
      <td>${escHtml(String(y))}</td>
      <td class="cell-height">${hBits}</td>
      <td class="cell-valid">${(typeof t === "function") ? t("cell-verified") : "✓ verified"}</td>`;
    resultsBody.appendChild(tr);
  });
  const cnt = filtered.length;
  const _sp = (typeof t === "function") ? (cnt !== 1 ? t("sol-plural") : t("sol-singular")) : (cnt !== 1 ? "solutions" : "solution");
  solCount.textContent = `${cnt} ${_sp}`;
}

function buildSearchURL() {
  const ec2var = ecVarMode === "2var";
  const p = new URLSearchParams({
    expr:    exprInput.value.trim(),
    n_min:   ec2var ? ecNSingleIn.value : nMinIn.value,
    n_max:   ec2var ? ecNSingleIn.value : nMaxIn.value,
    n_denom: ec2var ? "1"               : nDenomIn.value,
  });
  const mode = xModeSelect.value;
  if (mode === "autoscale") {
    p.set("x_scale", xScaleFactorIn.value);
  } else if (mode === "window") {
    p.set("x_center_expr", xCenterExprIn.value.trim());
    p.set("x_window", xHalfWidthIn.value);
  } else if (mode === "divisor") {
    p.set("x_divisor_poly", xDivisorPolyIn.value.trim());
    p.set("x_divisor_max",  parseInt(xDivisorMaxIn.value, 10) || 1000000);
  } else if (mode === "exprrange") {
    p.set("x_start_expr", xStartExprIn.value.trim());
    p.set("x_end_expr",   xEndExprIn.value.trim());
    p.set("x_step_expr",  xStepExprIn.value.trim() || "1");
  } else {
    p.set("x_min", xMinIn.value);
    p.set("x_max", xMaxIn.value);
  }
  if (skipZeroNChk.checked) p.set("skip_zero_n", "1");
  if (skipZeroXChk.checked) p.set("skip_zero_x", "1");
  if (currentPointFilter !== "integer") p.set("point_type", currentPointFilter);
  return "/api/search?" + p.toString();
}

function startSearch() {
  if (currentSolverMode === "gen" && !_generalAllInteger()
      && !genRationalHeightIn.reportValidity()) return;
  if (currentSolverMode === "gen" && (genSearchScopeIn.value === "bounded" || !_generalAllInteger())
      && !genSolutionLimitIn.reportValidity()) return;
  if (evtSource) { evtSource.close(); evtSource = null; }

  clearResults();
  genSearchScopeResult.hidden = true;
  setStatus((typeof t === "function") ? t("status-starting") : "Starting search…", "status-running");
  progressArea.style.display = "block";
  btnSearch.disabled = true;
  btnStop.disabled   = false;

  // Snapshot all search parameters for later use in PDF / LaTeX export
  const isGen = currentSolverMode === "gen";
  const isEC2var = !isGen && ecVarMode === "2var";
  searchMeta = {
    mode:        currentSolverMode,   // "ec" | "gen"
    ecVarMode:   ecVarMode,
    genVarMode:  genVarMode,
    equation:    isGen ? genEqIn.value.trim() : `y\u00b2 = ${exprInput.value.trim()}`,
    startedAt:   Date.now(),
    finishedAt:  null,
    // n range
    nMin:        isEC2var ? ecNSingleIn.value : nMinIn.value,
    nMax:        isEC2var ? ecNSingleIn.value : nMaxIn.value,
    nDenom:      isGen || isEC2var ? "1"      : nDenomIn.value,
    // x range
    xMode:       isGen ? "fixed" : xModeSelect.value,
    xMin:        isGen ? genXMinIn.value : xMinIn.value,
    xMax:        isGen ? genXMaxIn.value : xMaxIn.value,
    xScaleFactor: xScaleFactorIn.value,
    xCenterExpr:  xCenterExprIn.value,
    xHalfWidth:   xHalfWidthIn.value,
    xDivisorPoly: xDivisorPolyIn.value,
    xDivisorMax:  xDivisorMaxIn.value,
    xStartExpr:   xStartExprIn.value,
    xEndExpr:     xEndExprIn.value,
    xStepExpr:    xStepExprIn.value,
    // y range (gen mode only)
    yMin:        isGen ? genYMinIn.value : null,
    yMax:        isGen ? genYMaxIn.value : null,
    // constraints
    skipZeroN:   skipZeroNChk.checked,
    skipZeroX:   skipZeroXChk.checked,
    genDomains:  isGen ? _generalDomains() : null,
    genCoprimeNX: isGen && genCoprimeNXChk.checked,
    genRationalHeight: isGen ? genRationalHeightIn.value : null,
    genSearchScope: isGen ? genSearchScopeIn.value : null,
    genSolutionLimit: isGen ? genSolutionLimitIn.value : null,
    // filled in from SSE "start" and "done" messages
    nCount:      0,
    totalEvals:  0,
    strategy:    "",
    exhaustive:  false,
    fullBoxComplete: false,
  };

  const searchUrl = currentSolverMode === "gen" ? buildDiophURL() : buildSearchURL();
  evtSource = new EventSource(searchUrl);
  const searchSource = evtSource;
  let contractConfirmed = !isGen;
  const rejectSearchContract = () => {
    searchSource.close(); evtSource = null;
    btnSearch.disabled = false;
    btnStop.disabled = true;
    setStatus("The solver service needs an update before it can honor the selected domains and search mode. Please retry after it is updated.", "status-error");
  };

  // Track solutions received so the onerror handler can show a useful count
  let _ssFnd = 0;

  evtSource.onmessage = (ev) => {
    if (evtSource !== searchSource) return;
    let msg;
    try { msg = JSON.parse(ev.data); }
    catch { return; }
    if (isGen && msg.type === "start") {
      contractConfirmed = Object.entries(searchMeta.genDomains).every(([variable, domain]) => msg.variable_domains?.[variable] === domain)
        && msg.coprime_nx === Boolean(searchMeta.genCoprimeNX)
        && (searchMeta.genSearchScope !== "bounded" || msg.search_scope === "bounded");
      if (!contractConfirmed) { rejectSearchContract(); return; }
    }
    if (!contractConfirmed && (msg.type === "solutions" || msg.type === "done")) {
      rejectSearchContract(); return;
    }

    switch (msg.type) {
      case "heartbeat": return;  // keepalive ping — ignore silently

      case "warning": {
        const wb = document.getElementById("search-warning");
        if (wb) { wb.textContent = "\u26a0 " + msg.message; wb.style.display = "block"; }
        break;
      }

      case "start":
        nTotalCount = msg.n_count;
        searchMeta.nCount     = msg.n_count;
        searchMeta.totalEvals = msg.total_evals || 0;
        searchMeta.strategy   = msg.strategy || "fixed";
        searchMeta.scope      = msg.scope || "";
        searchMeta.normalizedEquation = msg.normalized_equation;
        searchMeta.inputNormalization = msg.input_normalization;
        if (isGen) _showEquationInterpretation(searchMeta.equation, msg.normalized_equation, msg.input_normalization);
        searchMeta.exact      = !!msg.exact;
        searchMeta.candidatePairs = msg.candidate_pairs_exact ?? msg.candidate_pairs ?? msg.total_evals;
        searchMeta.rationalHeightVariables = msg.rational_height_variables || [];
        if (isGen && msg.scope) {
          genSearchScopeResult.textContent = "Exact search scope: " + msg.scope;
          genSearchScopeResult.hidden = false;
        }
        if (isGen && searchMeta.candidatePairs != null) {
          setStatus(`Searching ${searchMeta.candidatePairs.toLocaleString()} exact candidate assignments…`, "status-running");
        } else if (msg.x_scale > 0) {
          setStatus(
            `Searching ${msg.n_count.toLocaleString()} n-values, auto-scaled x (k=${msg.x_scale})`
            + ` — ${msg.total_evals.toLocaleString()} evaluations…`,
            "status-running",
          );
        } else if (msg.strategy === "brute3") {
          setStatus(
            `3D brute-force: ${msg.n_count.toLocaleString()} n × `
            + `${msg.x_count.toLocaleString()} x × `
            + `${msg.y_count.toLocaleString()} y`
            + ` = ${msg.total_evals.toLocaleString()} evaluations…`,
            "status-running",
          );
        } else if (msg.strategy === "brute2") {
          setStatus(
            `2-variable scan: ${msg.n_count.toLocaleString()} n × `
            + `${msg.x_count.toLocaleString()} x`
            + ` = ${msg.total_evals.toLocaleString()} evaluations…`,
            "status-running",
          );
        } else {
          setStatus(
            `Searching ${msg.n_count.toLocaleString()} n-values × `
            + `${msg.x_count.toLocaleString()} x-values `
            + `= ${msg.total_evals.toLocaleString()} evaluations…`,
            "status-running",
          );
        }
        break;

      case "progress": {
        const checked = msg.candidate_pairs_checked_exact ?? msg.assignments_checked_exact ?? msg.candidate_pairs_checked ?? msg.assignments_checked;
        progressFill.style.width = (isGen ? Math.min(msg.pct, 99.9) : msg.pct) + "%";
        progressStats.textContent = isGen && checked != null
          ? `Progress: ${Math.min(msg.pct, 99.9)}%  |  ${checked.toLocaleString()} exact assignments  |  solutions found: ${msg.solutions}`
          : `Progress: ${isGen ? Math.min(msg.pct, 99.9) : msg.pct}%  |  n = ${msg.n}  |  solutions found: ${msg.solutions}`;
        { const _prev = parseInt(solCount.textContent) || 0;
          const _suf  = msg.solutions !== 1 ? "solutions" : "solution";
          if (msg.solutions !== _prev) _animateCount(solCount, _prev, msg.solutions, _suf); }
        break;
      }

      case "solutions":
        if (!msg.data || !msg.data.length) break;
        tableWrap.style.display = "block";
        addRows(msg.data);
        _ssFnd = allSolutions.length;   // keep running total for onerror
        const _sp2 = (typeof t === "function") ? (allSolutions.length !== 1 ? t("sol-plural") : t("sol-singular")) : (allSolutions.length !== 1 ? "solutions" : "solution");
        { const _prev2 = parseInt(solCount.textContent) || 0;
          _animateCount(solCount, _prev2, allSolutions.length, _sp2); }
        break;

      case "curve_info": {
        const ci = msg;
        // Store latest curve info for group law / SageMath export
        currentCurveInfo = ci;
        const def = v => v !== undefined && v !== null ? escHtml(String(v)) : "";

        const badPrimes = Array.isArray(ci.primes_bad_reduction)
          ? (ci.primes_bad_reduction.length ? ci.primes_bad_reduction.join(", ") : "none")
          : def(ci.primes_bad_reduction);

        const errNote = ci.error
          ? `<div class="ci-error">\u26a0 ${def(ci.error)}</div>`
          : "";

        let body = errNote;

        if (ci.A !== undefined) {
          body += `
            <div class="ci-section">
              <div class="ci-sh">Short Weierstrass form</div>
              <div class="ci-kv"><span class="ci-key">Equation</span><span class="ci-val">${def(ci.short_weierstrass)}</span></div>
              <div class="ci-kv"><span class="ci-key">A</span><span class="ci-val">${def(ci.A)}</span></div>
              <div class="ci-kv"><span class="ci-key">B</span><span class="ci-val">${def(ci.B)}</span></div>
            </div>`;
        }

        if (ci.discriminant !== undefined) {
          body += `
            <div class="ci-section">
              <div class="ci-sh">Invariants</div>
              <div class="ci-kv"><span class="ci-key">Discriminant \u0394</span><span class="ci-val">${def(ci.discriminant)}</span></div>
              <div class="ci-kv"><span class="ci-key"><i>j</i>-invariant</span><span class="ci-val">${def(ci.j_invariant)}</span></div>
              <div class="ci-kv"><span class="ci-key">c\u2084</span><span class="ci-val">${def(ci.c4)}</span></div>
              <div class="ci-kv"><span class="ci-key">c\u2086</span><span class="ci-val">${def(ci.c6)}</span></div>
              <div class="ci-kv"><span class="ci-key">Primes of bad reduction</span><span class="ci-val">${escHtml(badPrimes)}</span></div>
            </div>`;
        }

        if (ci.rank !== undefined) {
          body += `
            <div class="ci-section">
              <div class="ci-sh">Rank &amp; Conductor</div>
              <div class="ci-kv"><span class="ci-key">Algebraic rank</span><span class="ci-val ci-na">${def(ci.rank)} \u2014 <em>${def(ci.rank_note)}</em></span></div>
              <div class="ci-kv"><span class="ci-key">Analytic rank</span><span class="ci-val ci-na">${def(ci.analytic_rank)} \u2014 <em>${def(ci.analytic_rank_note)}</em></span></div>
              <div class="ci-kv"><span class="ci-key">Conductor</span><span class="ci-val ci-na">${def(ci.conductor)} \u2014 <em>${def(ci.conductor_note)}</em></span></div>
            </div>`;
        }

        // LMFDB link — use direct search URL when available
        const lmfdbHref = ci.lmfdb_url
          ? escHtml(ci.lmfdb_url)
          : "https://www.lmfdb.org/EllipticCurve/Q/";
        if (ci.lmfdb_ainvs) {
          body += `
            <div class="ci-actions">
              <span class="ci-lmfdb-label">LMFDB a-invariants:</span>
              <code class="ci-lmfdb-ainv">${def(ci.lmfdb_ainvs)}</code>
              <a href="${lmfdbHref}" class="ci-lmfdb-btn"
                 target="_blank" rel="noopener noreferrer">Search LMFDB \u2197</a>
            </div>`;
        }

        // Torsion + Frobenius tool buttons (integer A, B only)
        const ciId = "ci-" + Date.now();
        if (ci.A !== undefined && !String(ci.A).includes("/")) {
          body += `
            <div class="ci-tools-row" id="tools-${ciId}">
              <button class="ci-tool-btn" id="btn-torsion-${ciId}" type="button">\u{1D54B} Torsion Subgroup</button>
              <button class="ci-tool-btn" id="btn-frob-${ciId}" type="button">a<sub>p</sub> Frobenius Traces</button>
            </div>
            <div id="torsion-result-${ciId}" class="ci-inline-result" style="display:none"></div>
            <div id="frob-result-${ciId}" class="ci-inline-result" style="display:none"></div>`;
        }

        const tr = document.createElement("tr");
        tr.className = "curve-info-row";
        tr.innerHTML = `<td colspan="6">
          <details class="curve-info-card">
            <summary class="ci-summary">
              <span class="ci-chevron">\u25b8</span>
              <span class="ci-label">Curve invariants \u2014 n\u202f=\u202f${escHtml(String(ci.n))}</span>
              <span class="ci-badge">${def(ci.curve_class)}</span>
            </summary>
            <div class="ci-body">${body}</div>
          </details>
        </td>`;
        resultsBody.appendChild(tr);

        // Bind torsion + frobenius buttons after appending to DOM
        if (ci.A !== undefined && !String(ci.A).includes("/")) {
          const _btnT = document.getElementById(`btn-torsion-${ciId}`);
          const _btnF = document.getElementById(`btn-frob-${ciId}`);
          const _resT = document.getElementById(`torsion-result-${ciId}`);
          const _resF = document.getElementById(`frob-result-${ciId}`);
          const _ciExpr = exprInput.value.trim();
          const _ciN    = String(ci.n);

          if (_btnT) _btnT.addEventListener("click", async () => {
            _btnT.disabled = true; _btnT.textContent = "Computing\u2026";
            _resT.style.display = "none";
            try {
              const resp = await fetch("/api/torsion", {
                method: "POST", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ expr: _ciExpr, n_val: _ciN }),
              });
              const data = await resp.json();
              _resT.style.display = "block";
              if (data.ok) {
                const pts = data.torsion_points.length === 0
                  ? `<em class="dim">No finite-order integer points found (trivial torsion)</em>`
                  : data.torsion_points.map(p =>
                      `<span class="ci-torsion-pt">(${escHtml(p.x)},\u2009${escHtml(p.y)})<span class="torsion-order">ord\u00a0${escHtml(p.order)}</span></span>`
                    ).join("");
                _resT.innerHTML = `
                  <div class="ci-inline-title">Torsion Subgroup (Nagell-Lutz)</div>
                  <div class="ci-torsion-group">${escHtml(data.group_structure)}</div>
                  <div class="ci-torsion-points">${pts}</div>
                  <div class="dim" style="font-size:.75rem;margin-top:6px">
                    Short Weierstrass: ${escHtml(data.short_weierstrass)}
                    &nbsp;\u2502&nbsp; 4A\u00b3+27B\u00b2 = ${escHtml(data.D)}
                  </div>`;
              } else {
                _resT.innerHTML = `<span class="ci-error">\u26a0 ${escHtml(data.error)}</span>`;
              }
            } catch (e) {
              _resT.style.display = "block";
              _resT.innerHTML = `<span class="ci-error">Request failed.</span>`;
            }
            _btnT.disabled = false; _btnT.textContent = "\u{1D54B} Torsion Subgroup";
          });

          if (_btnF) _btnF.addEventListener("click", async () => {
            _btnF.disabled = true; _btnF.textContent = "Computing\u2026";
            _resF.style.display = "none";
            try {
              const resp = await fetch("/api/frobenius", {
                method: "POST", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ expr: _ciExpr, n_val: _ciN, num_primes: 20 }),
              });
              const data = await resp.json();
              _resF.style.display = "block";
              if (data.ok) {
                const rows = data.traces.map(r => {
                  const cl = r.ap > 0 ? "frobenius-ap-pos" : r.ap < 0 ? "frobenius-ap-neg" : "frobenius-ap-zero";
                  const apHtml = r.type === "bad"
                    ? `<span class="frobenius-bad">bad red.</span>`
                    : `<span class="${cl}">${r.ap > 0 ? "+" : ""}${r.ap}</span>`;
                  return `<tr><td>${r.p}</td><td>${apHtml}</td><td>${r.Np}</td></tr>`;
                }).join("");
                _resF.innerHTML = `
                  <div class="ci-inline-title">Frobenius Traces a<sub>p</sub> = p+1 &minus; #E(\uD835\uDD3D<sub>p</sub>)</div>
                  <table class="frobenius-table">
                    <thead><tr><th>p</th><th>a<sub>p</sub></th><th>#E(\uD835\uDD3D<sub>p</sub>)</th></tr></thead>
                    <tbody>${rows}</tbody>
                  </table>
                  <div class="bsd-heuristic">BSD partial sum: <strong>${data.bsd_heuristic}</strong>
                    <span style="font-size:.72rem"> (positive \u21d2 likely rank \u2265 1)</span>
                  </div>`;
              } else {
                _resF.innerHTML = `<span class="ci-error">\u26a0 ${escHtml(data.error)}</span>`;
              }
            } catch (e) {
              _resF.style.display = "block";
              _resF.innerHTML = `<span class="ci-error">Request failed.</span>`;
            }
            _btnF.disabled = false; _btnF.textContent = "a<sub>p</sub> Frobenius Traces";
          });
        }

        // Show group law panel when EC mode and cubic curve
        if (currentSolverMode === "ec" && ci.A !== undefined) {
          _showGroupLawSection();
        }
        break;
      }

      case "done": {
        evtSource.close(); evtSource = null;
        searchMeta.finishedAt = Date.now();
        searchMeta.exhaustive = isGen ? msg.complete === true : msg.complete !== false && !msg.timed_out;
        searchMeta.fullBoxComplete = searchMeta.exhaustive && searchMeta.genSearchScope === "bounded" && msg.full_box_complete === true;
        searchMeta.stopReason = msg.stop_reason || (msg.timed_out ? "time_limit" : "");
        searchMeta.assignmentsChecked = msg.candidate_pairs_checked_exact ?? msg.assignments_checked_exact ?? msg.candidate_pairs_checked ?? msg.assignments_checked;
        searchMeta.candidatePairs = msg.candidate_pairs_exact ?? msg.candidate_pairs ?? searchMeta.candidatePairs;
        searchMeta.rationalHeightVariables = msg.rational_height_variables || searchMeta.rationalHeightVariables;
        searchMeta.scope = msg.scope || searchMeta.scope;
        searchMeta.normalizedEquation = msg.normalized_equation ?? searchMeta.normalizedEquation;
        searchMeta.inputNormalization = msg.input_normalization ?? searchMeta.inputNormalization;
        btnSearch.disabled = false;
        btnStop.disabled   = true;
        if (searchMeta.exhaustive) progressFill.style.width = "100%";
        renderNSummary(msg.n_with_solutions || [], nTotalCount, isGen);
        if (isGen) {
          const label = _generalCompletionLabel(searchMeta);
          const count = allSolutions.length;
          const suffix = count === 1 ? "solution" : "solutions";
          setStatus(`${label} — ${count} ${suffix} found.`, searchMeta.exhaustive ? "status-done" : "status-warn");
          progressStats.textContent = `${label} — ${count} ${suffix}.`;
          genSearchScopeResult.textContent = `${label}. ${searchMeta.scope || "Coverage has not been confirmed."}`;
          genSearchScopeResult.hidden = false;
          if (!searchMeta.exhaustive) {
            const reason = msg.stop_reason === "search_error"
              ? "The solver stopped because of an error. The results are partial."
              : msg.stop_reason === "solution_limit"
              ? "The result cap was reached. Raise the cap and rerun to cover more of this search scope."
              : msg.stop_reason === "time_limit" || msg.timed_out
                ? "The server time limit was reached. Narrow the intervals to complete a smaller search."
                : "The service did not confirm that the stated search scope was completed.";
            const warning = document.getElementById("search-warning");
            warning.textContent = msg.stop_reason === "search_error" && warning.textContent
              ? `${reason} ${warning.textContent}` : reason;
            warning.style.display = "block";
          }
          if (searchMeta.exhaustive && count === 0) {
            emptyState.style.display = "block";
            tableWrap.style.display = "none";
          }
        } else if (msg.timed_out || msg.complete === false) {
          // Server hit the 245 s soft timeout — partial results are shown
          const _cnt = allSolutions.length;
          const _sp  = (typeof t === "function") ? (_cnt !== 1 ? t("sol-plural") : t("sol-singular")) : (_cnt !== 1 ? "solutions" : "solution");
          const _atN = msg.timed_out_at_n != null ? ` (stopped at n = ${msg.timed_out_at_n})` : "";
          setStatus(
            `Search stopped (${msg.stop_reason === "solution_limit" ? "result cap" : "time limit"}) — ${_cnt} ${_sp} found (partial)${_atN}.`,
            "status-warn",
          );
          progressStats.textContent = `Partial — ${_cnt} ${_sp} found.`;
        } else if (allSolutions.length === 0) {
          emptyState.style.display  = "block";
          tableWrap.style.display  = "none";
          setStatus(currentSolverMode === "gen"
            ? "Search complete — no solutions found in the selected domains and search scope."
            : ((typeof t === "function") ? t("status-no-results") : "Search complete — no integer points found."), "status-done");
          if (xRangeHintMsg) {
            if (msg.x_range_hint) {
              xRangeHintMsg.textContent = msg.x_range_hint;
              xRangeHintMsg.style.display = "block";
            } else {
              xRangeHintMsg.style.display = "none";
            }
          }
        } else {
          const _sp3 = (typeof t === "function") ? (allSolutions.length !== 1 ? t("sol-plural") : t("sol-singular")) : (allSolutions.length !== 1 ? "solutions" : "solution");
          setStatus(
            `${(typeof t === "function") ? t("done-found") || "Done! Found" : "Done! Found"} ${allSolutions.length} ${_sp3}.`,
            "status-done",
          );
          // 🎉 Confetti burst for found solutions
          burstConfetti();
        }
        if (!isGen && searchMeta.exhaustive) {
          const _ts = msg.total_solutions;
          const _tsp = (typeof t === "function") ? (_ts !== 1 ? t("sol-plural") : t("sol-singular")) : (_ts !== 1 ? "solutions" : "solution");
          progressStats.textContent = `Complete — ${_ts} total ${_tsp}.`;
        }
        saveSearchToHistory();
        setTimeout(loadPlot, 80);
        break;
      }

      case "error":
        evtSource.close(); evtSource = null;
        btnSearch.disabled = false;
        btnStop.disabled   = true;
        setStatus((typeof t === "function") ? ("Error: " + msg.message) : ("Error: " + msg.message), "status-error");
        progressArea.style.display = "none";
        break;
    }
  };

  evtSource.onerror = () => {
    // Browsers sometimes fire onerror BEFORE dispatching the final onmessage
    // ("done") event when the server closes the connection cleanly.  Delaying
    // by one macrotask (setTimeout 0) lets any pending onmessage events fire
    // first — the done handler sets evtSource = null, so the check below
    // correctly suppresses the spurious error in that case.
    const capturedSource = evtSource;
    const capturedCount  = _ssFnd;   // solutions received before the drop
    setTimeout(() => {
      if (evtSource && evtSource === capturedSource) {
        evtSource.close();
        evtSource = null;
        btnSearch.disabled = false;
        btnStop.disabled   = true;
        const errBase = (typeof t === "function") ? t("status-conn-error") : null;
        const errMsg = capturedCount > 0
          ? `Connection lost — ${capturedCount} result(s) found before interruption. Try a smaller range or use Smart Window / Divisor mode for large searches.`
          : (errBase || "Connection error — search interrupted. Try a smaller range.");
        setStatus(errMsg, "status-error");
      }
    }, 0);
  };
}

function stopSearch() {
  if (evtSource) { evtSource.close(); evtSource = null; }
  btnSearch.disabled = false;
  btnStop.disabled   = true;
  if (searchMeta.mode === "gen" && searchMeta.startedAt) {
    searchMeta.exhaustive = false;
    searchMeta.fullBoxComplete = false;
    searchMeta.stopReason = "user_stop";
    setStatus("Partial results — search stopped by user.", "status-warn");
    genSearchScopeResult.textContent = `Partial results. ${searchMeta.scope || "The search scope was not completed."}`;
    genSearchScopeResult.hidden = false;
  } else {
    setStatus((typeof t === "function") ? t("status-stopped") : "Search stopped by user.", "status-idle");
    progressFill.style.width = "0%";
  }
}

btnSearch.addEventListener("click", startSearch);
btnStop.addEventListener("click",   stopSearch);
btnClear.addEventListener("click",  () => {
  stopSearch();
  clearResults();
  setStatus((typeof t === "function") ? t('status-idle') : 'Enter a curve expression and click Run Search.', "status-idle");
});

xModeSelect.addEventListener("change", () => {
  const m = xModeSelect.value;
  xFixedRange.style.display   = m === "fixed"     ? "block" : "none";
  xScaleWrap.style.display    = m === "autoscale" ? "block" : "none";
  xWindowWrap.style.display   = m === "window"    ? "block" : "none";
  xDivisorWrap.style.display  = m === "divisor"   ? "block" : "none";
  xExprRangeWrap.style.display= m === "exprrange" ? "block" : "none";
});

/* ═════════════════════════════════════════════════════════════════════════════
   SOLVER MODE SWITCH
   ═════════════════════════════════════════════════════════════════════════════ */
function switchSolverMode(mode) {
  currentSolverMode = mode;
  const isEC = mode === "ec";
  ecExprSection.style.display = isEC ? "" : "none";
  ecXSection.style.display    = isEC ? "" : "none";
  genInputs.style.display     = isEC ? "none" : "";
  document.getElementById("n-denom-field").hidden = !isEC;
  nDenomIn.disabled = !isEC;
  if (ecVarTabsEl) ecVarTabsEl.style.display = isEC ? "" : "none";
  tabEC.classList.toggle("active", isEC);
  tabGen.classList.toggle("active", !isEC);
  if (thVerify) thVerify.textContent =
    isEC ? (typeof t === "function" ? t("th-verify-ec") : "Verify\u00a0(y\u00b2\u00a0=\u00a0f(n,x))") : (typeof t === "function" ? t("th-verify-gen") : "Verify\u00a0(F\u00a0=\u00a00)");
  // Sync single-n / n-range visibility with the current EC var mode
  if (isEC) {
    if (ecNSingleSection) ecNSingleSection.style.display = ecVarMode === "2var" ? "" : "none";
    if (nRangeSection)    nRangeSection.style.display    = ecVarMode === "2var" ? "none" : "";
  } else {
    if (ecNSingleSection) ecNSingleSection.style.display = "none";
    if (nRangeSection)    nRangeSection.style.display    = "";
  }
  clearResults();
  _syncGeneralDomains();
}

tabEC.addEventListener("click",  () => switchSolverMode("ec"));
tabGen.addEventListener("click", () => switchSolverMode("gen"));

/* ═══════════════════════════════════════════════════════════════════════════
   UNKNOWNS COUNT SUB-TABS
   ═══════════════════════════════════════════════════════════════════════════ */
function switchECVarMode(mode) {
  ecVarMode = mode;
  const is2var = mode === "2var";
  if (ecNSingleSection) ecNSingleSection.style.display = is2var ? "" : "none";
  if (nRangeSection)    nRangeSection.style.display    = is2var ? "none" : "";
  if (ecTab2Var) ecTab2Var.classList.toggle("active", is2var);
  if (ecTab3Var) ecTab3Var.classList.toggle("active", !is2var);
  if (ecEqLabelVars) ecEqLabelVars.textContent = is2var ? "f(x)" : "f(n, x)";
  clearResults();
}

function switchGenVarMode(mode) {
  genVarMode = mode;
  const is3var = mode === "3var";
  if (genYRangeSection) genYRangeSection.style.display = is3var || genSearchScopeIn.value === "bounded" ? "" : "none";
  if (genTab2Var) genTab2Var.classList.toggle("active", !is3var);
  if (genTab3Var) genTab3Var.classList.toggle("active", is3var);
  if (genEqLabelVars) genEqLabelVars.innerHTML =
    is3var ? "F(n,&thinsp;x,&thinsp;y)" : "F(n,&thinsp;x)";
  clearResults();
}

ecTab2Var.addEventListener("click",  () => switchECVarMode("2var"));
ecTab3Var.addEventListener("click",  () => switchECVarMode("3var"));
genTab2Var.addEventListener("click", () => switchGenVarMode("2var"));
genTab3Var.addEventListener("click", () => switchGenVarMode("3var"));

/* LaTeX preview for general Diophantine equation */
let genPreviewTimer = null;
let genNormalizationRequest = null;

function _showEquationInterpretation(input, normalized, note) {
  if (genEqIn.value.trim() !== input.trim()) return;
  const box = document.getElementById("gen-equation-interpretation");
  box.hidden = !(note && typeof normalized === "string");
  document.getElementById("gen-normalized-equation").textContent = normalized || "";
}

async function _fetchEquationInterpretation(eq) {
  if (genNormalizationRequest) genNormalizationRequest.abort();
  if (!eq.trim()) { _showEquationInterpretation(eq, "", null); return; }
  const controller = new AbortController();
  genNormalizationRequest = controller;
  try {
    const response = await fetch("/api/normalize-equation", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ eq }), signal: controller.signal,
    });
    if (!response.ok) return;
    const data = await response.json();
    if (data.ok && !controller.signal.aborted) _showEquationInterpretation(eq, data.normalized_equation, data.input_normalization);
  } catch { /* Older services may not provide the optional preview. */ }
}

function renderGenPreview(eq) {
  _fetchEquationInterpretation(eq);
  if (!eq) {
    genEqPreview.innerHTML = '<span class="dim">LaTeX preview loads here\u2026</span>';
    return;
  }
  try {
    const tex = eq.replace(/\^/g, "**").replace(/\*\*/g, "^").replace(/\*/g, " \\cdot ");
    katex.render(tex, genEqPreview, { throwOnError: false });
  } catch (_) {
    genEqPreview.textContent = eq;
  }
}

genEqIn.addEventListener("input", () => {
  document.getElementById("gen-equation-interpretation").hidden = true;
  clearTimeout(genPreviewTimer);
  genPreviewTimer = setTimeout(() => renderGenPreview(genEqIn.value), 400);
});

/* ═════════════════════════════════════════════════════════════════════════════
   GENERAL DIOPHANTINE URL BUILDER
   ═════════════════════════════════════════════════════════════════════════════ */
function buildDiophURL() {
  const domains = _generalDomains();
  const p = new URLSearchParams({
    eq:      genEqIn.value.trim(),
    x_min:   genXMinIn.value,
    x_max:   genXMaxIn.value,
    y_min:   genYMinIn.value,
    y_max:   genYMaxIn.value,
    n_min:   nMinIn.value,
    n_max:   nMaxIn.value,
    n_denom: "1",
    n_domain: domains.n,
    x_domain: domains.x,
    y_domain: domains.y,
    point_type: _generalAllInteger() ? "integer" : "all",
    rational_height: genRationalHeightIn.value,
    solution_limit: genSolutionLimitIn.value,
    search_scope: genSearchScopeIn.value,
    prefer_integer_y: domains.y === "rational" ? "0" : "1",
  });
  if (genSearchScopeIn.value === "bounded") {
    p.set("projection_mode", "adaptive");
    p.set("deep_engine", "off");
  }
  if (skipZeroNChk.checked) p.set("skip_zero_n", "1");
  if (skipZeroXChk.checked) p.set("skip_zero_x", "1");
  if (genCoprimeNXChk.checked && !genCoprimeNXChk.disabled) p.set("coprime_nx", "1");
  return "/api/diophantine?" + p.toString();
}

// Reuse the solver's exact string parameters: legacy share links use different
// names (nm/xm/ym), which the current app intentionally does not interpret.
function _continuousSearchParams() {
  const params = new URLSearchParams(buildDiophURL().split("?")[1]);
  params.set("search_scope", "bounded");
  return params;
}

function _updateContinuousSearchLink() {
  const link = document.getElementById("gen-continuous-app");
  if (!link) return;
  const params = _continuousSearchParams();
  params.set("resumable", "1");
  // A local Flask /app is this classic page too; use the hosted modern app.
  link.href = "https://www.diophantix.com/app?" + params.toString();
}

(function _initContinuousSearchLinks() {
  const link = document.getElementById("gen-continuous-app");
  if (link) link.addEventListener("click", _updateContinuousSearchLink);
  for (const element of [genInputs, nMinIn, nMaxIn, skipZeroNChk, skipZeroXChk]) {
    element.addEventListener("input", _updateContinuousSearchLink);
    element.addEventListener("change", _updateContinuousSearchLink);
  }
  const download = document.getElementById("gen-worker-settings");
  if (download) download.addEventListener("click", () => {
    const config = { version: 1, query: Object.fromEntries(_continuousSearchParams()) };
    const blob = new Blob([JSON.stringify(config, null, 2) + "\n"], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "diophantix-worker-settings.json";
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  _updateContinuousSearchLink();
})();

function _generalDomains() {
  return Object.fromEntries(Object.entries(genDomainInputs).map(([name, input]) => [name, input.value]));
}

function _generalAllInteger() {
  return Object.values(_generalDomains()).every(domain => domain === "integer");
}

function _generalCompletionLabel(meta) {
  if (meta.exhaustive !== true) return "Partial results";
  return meta.fullBoxComplete === true ? "Range search complete" : "Finite search scope complete";
}

function _syncGeneralDomains() {
  const domains = _generalDomains();
  const allInteger = _generalAllInteger();
  const bounded = genSearchScopeIn.value === "bounded";
  genCoprimeNXChk.disabled = domains.n !== "integer" || domains.x !== "integer";
  if (genCoprimeNXChk.disabled) genCoprimeNXChk.checked = false;
  document.getElementById("gen-rational-settings").hidden = allInteger;
  document.getElementById("gen-result-cap-section").hidden = !bounded && allInteger;
  document.getElementById("gen-bounded-help").hidden = !bounded;
  document.getElementById("gen-continuous-help").hidden = !bounded;
  document.getElementById("gen-y-value-help").hidden = !bounded;
  document.getElementById("gen-discovery-help").hidden = bounded || allInteger;
  document.getElementById("gen-integer-engine-help").hidden = bounded || !allInteger;
  if (genYRangeSection) genYRangeSection.style.display = bounded || genVarMode === "3var" ? "" : "none";
  for (const input of [nMinIn, nMaxIn]) {
    const exactBounds = currentSolverMode === "gen" && bounded;
    input.inputMode = exactBounds ? "decimal" : "numeric";
    if (exactBounds) input.removeAttribute("pattern");
    else input.setAttribute("pattern", "-?[0-9]+");
  }
  for (const input of [genXMinIn, genXMaxIn]) {
    input.inputMode = bounded ? "decimal" : "numeric";
  }
  for (const input of [genYMinIn, genYMaxIn]) input.inputMode = "decimal";
}

function _restoreGeneralDomains(domains, coprime, height, scope = "bounded", limit = "2000") {
  for (const [name, input] of Object.entries(genDomainInputs)) {
    input.value = ["integer", "rational", "all"].includes(domains?.[name])
      ? domains[name] : "integer";
  }
  genCoprimeNXChk.checked = !!coprime;
  genRationalHeightIn.value = height || "12";
  genSearchScopeIn.value = scope === "discovery" ? "discovery" : "bounded";
  genSolutionLimitIn.value = limit || "2000";
  _syncGeneralDomains();
}

genSearchScopeIn.addEventListener("change", _syncGeneralDomains);
Object.values(genDomainInputs).forEach(input => input.addEventListener("change", () => {
  _syncGeneralDomains();
  currentPointFilter = "all";
  _syncFilterUI("all");
  if (allSolutions.length) _rebuildTable();
}));
_syncGeneralDomains();

/* ═══════════════════════════════════════════════════════════════════════════
   CURVE VISUALIZATION
   ═══════════════════════════════════════════════════════════════════════════ */

/**
 * Fetch plot data from /api/plot and render the canvas chart.
 * Called 80 ms after a search completes (to allow the DOM to settle).
 */
async function loadPlot() {
  const isGen = currentSolverMode === "gen";


  // Determine if this is a 2-variable search (n fixed or absent)
  const isEC2var = !isGen && ecVarMode === "2var";
  const isGen2var = isGen && (genVarMode === "2var" || (searchMeta.nMin === searchMeta.nMax));

  // Compute x plot range from search params, then expand to include solutions
  let xMin, xMax;
  if (isGen) {
    xMin = parseFloat(genXMinIn.value) || -50;
    xMax = parseFloat(genXMaxIn.value) ||  50;
  } else {
    const mode = xModeSelect.value;
    if (mode === "fixed") {
      xMin = parseFloat(xMinIn.value) || -100;
      xMax = parseFloat(xMaxIn.value) ||  100;
    } else {
      xMin = -100; xMax = 100;
    }
  }

  // Expand range to fully contain all found solution x values
  const solXs = allSolutions.map(s => parseFloat(s.x)).filter(Number.isFinite);
  if (solXs.length) {
    const lo = Math.min(...solXs), hi = Math.max(...solXs);
    const pad = Math.max(5, (hi - lo) * 0.15);
    xMin = Math.min(xMin, lo - pad);
    xMax = Math.max(xMax, hi + pad);
  }

  // Clamp to a sensible plotting span
  const span = xMax - xMin;
  if (span > 4000) {
    const cx = (xMin + xMax) / 2;
    xMin = cx - 200; xMax = cx + 200;
  }

  // If 2-variable mode (n fixed or absent), plot all solutions; else, plot for first n
  let plotN;
  let solsForN;
  if (isEC2var || isGen2var) {
    // n is fixed or absent, plot all (x, y)
    solsForN = allSolutions.map(s => ({ x: s.x, y: s.y }));
    plotN = allSolutions.length > 0 ? String(allSolutions[0].n ?? "") : (searchMeta.nMin || "0");
  } else {
    // n varies, plot for first n with solutions (or midpoint if none)
    if (allSolutions.length > 0) {
      plotN = String(allSolutions[0].n);
    } else {
      const nm = parseFloat(searchMeta.nMin || "0");
      const nx = parseFloat(searchMeta.nMax || "0");
      plotN = String(Math.round((nm + nx) / 2));
    }
    solsForN = allSolutions.filter(s => String(s.n) === plotN).map(s => ({ x: s.x, y: s.y }));
  }
  plotSolsForN = solsForN;

  const body = { mode: isGen ? "gen" : "ec", n_val: plotN,
                 x_min: xMin, x_max: xMax, solutions: solsForN };
  if (isGen) { body.eq   = genEqIn.value.trim(); }
  else        { body.expr = exprInput.value.trim(); }

  try {
    const resp = await fetch("/api/plot", {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify(body),
    });
    const data = await resp.json();
    if (data.ok) {
      // Don't open an empty panel — nothing useful to render
      const hasAnything = data.pos_segments.length > 0
                       || data.neg_segments.length > 0
                       || data.sol_points.length  > 0;
      // Always show plot section if there are any solutions, even if curve is missing
      const sec = document.getElementById("plot-section");
      if (hasAnything || solsForN.length > 0) {
        if (sec) sec.style.display = "";
        plotData = data;
        viewport = { xMin: data.x_min, xMax: data.x_max, yMin: data.y_min, yMax: data.y_max };
        const _lblBtn = document.getElementById("btn-toggle-labels");
        if (_lblBtn) _lblBtn.textContent = showPointLabels ? "Hide labels" : "Show labels";
        searchMeta.pgfplots = data.pgfplots;
        searchMeta.eqLatex  = data.eq_latex;
        const lbl = document.getElementById("plot-n-label");
        if (lbl) lbl.textContent = `n\u202f=\u202f${plotN}`;
        renderPlot();
      } else {
        if (sec) sec.style.display = "";
        // Show warning overlay if nothing to plot
        const canvas = document.getElementById("curve-canvas");
        if (canvas) {
          const ctx = canvas.getContext("2d");
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.font = "bold 18px sans-serif";
          ctx.fillStyle = "#b91c1c";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText("No integer points to plot.", canvas.width/2, canvas.height/2 - 10);
          ctx.font = "14px sans-serif";
          ctx.fillStyle = "#b45309";
          ctx.fillText("Check your equation or search range.", canvas.width/2, canvas.height/2 + 18);
        }
      }
    }
  } catch (_) {
    // Visualization is optional
  }
}

/** Draw the curve + integer points on the canvas using the 2D API. */
function renderPlot() {
  if (!plotData || !viewport) return;
  const canvas = document.getElementById("curve-canvas");
  if (!canvas) return;
  _setupCanvasInteraction();

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const container = canvas.parentElement;
  const W = Math.max(300, Math.min((container ? container.clientWidth - 24 : 700), 860));
  const H = Math.round(W * 0.5);   // 2:1 aspect

  canvas.width  = W * dpr;
  canvas.height = H * dpr;
  canvas.style.width  = W + "px";
  canvas.style.height = H + "px";

  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);

  const PAD_L = 54, PAD_R = 20, PAD_T = 24, PAD_B = 38;
  const PW = W - PAD_L - PAD_R;
  const PH = H - PAD_T - PAD_B;

  const { pos_segments, neg_segments, sol_points } = plotData;
  const { xMin: x_min, xMax: x_max, yMin: y_min, yMax: y_max } = viewport;

  // Filtered solution points to draw, based on currentPointFilter
  const _visSolPts = plotSolsForN.length > 0
    ? plotSolsForN.filter(_passesPointFilter)
        .map(s => [parseFloat(s.x), parseFloat(s.y)])
        .filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b))
    : sol_points;

  const isDark = document.documentElement.getAttribute("data-theme") !== "light";
  const tx = x => PAD_L + (x - x_min) / (x_max - x_min) * PW;
  const ty = y => PAD_T + (1 - (y - y_min) / (y_max - y_min)) * PH;

  // Background
  ctx.fillStyle = isDark ? "#161b22" : "#ffffff";
  ctx.fillRect(0, 0, W, H);

  // Grid lines
  ctx.strokeStyle = isDark ? "#21262d" : "#e5e7eb";
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 4]);
  const NX = 8, NY = 6;
  for (let i = 0; i <= NX; i++) {
    const gx = PAD_L + (i / NX) * PW;
    ctx.beginPath(); ctx.moveTo(gx, PAD_T); ctx.lineTo(gx, PAD_T + PH); ctx.stroke();
  }
  for (let i = 0; i <= NY; i++) {
    const gy = PAD_T + (i / NY) * PH;
    ctx.beginPath(); ctx.moveTo(PAD_L, gy); ctx.lineTo(PAD_L + PW, gy); ctx.stroke();
  }
  ctx.setLineDash([]);

  // Axis lines through origin
  ctx.strokeStyle = isDark ? "#8b949e" : "#9ca3af";
  ctx.lineWidth = 1.2;
  if (x_min <= 0 && 0 <= x_max) {
    const ax = tx(0);
    ctx.beginPath(); ctx.moveTo(ax, PAD_T); ctx.lineTo(ax, PAD_T + PH); ctx.stroke();
  }
  if (y_min <= 0 && 0 <= y_max) {
    const ay = ty(0);
    ctx.beginPath(); ctx.moveTo(PAD_L, ay); ctx.lineTo(PAD_L + PW, ay); ctx.stroke();
  }

  // Axis tick labels
  ctx.fillStyle = isDark ? "#8b949e" : "#6b7280";
  ctx.font = "11px sans-serif";
  ctx.textAlign = "center"; ctx.textBaseline = "top";
  for (let i = 0; i <= NX; i += 2) {
    const gx  = PAD_L + (i / NX) * PW;
    const val = x_min + (i / NX) * (x_max - x_min);
    ctx.fillText(_fmtNum(val), gx, PAD_T + PH + 5);
  }
  ctx.textAlign = "right"; ctx.textBaseline = "middle";
  for (let i = 0; i <= NY; i += 2) {
    const gy  = PAD_T + (i / NY) * PH;
    const val = y_max - (i / NY) * (y_max - y_min);
    ctx.fillText(_fmtNum(val), PAD_L - 5, gy);
  }

  // Axis labels
  ctx.fillStyle = isDark ? "#8b949e" : "#6b7280";
  ctx.font = "bold 11px sans-serif";
  ctx.textAlign = "center"; ctx.textBaseline = "top";
  ctx.fillText("x", PAD_L + PW + 10, PAD_T + PH / 2 - 6);
  ctx.textAlign = "left"; ctx.textBaseline = "middle";
  ctx.fillText("y", PAD_L + 4, PAD_T - 10);

  // Curve segments (clipped to plot area)
  const curveColor = isDark ? "#60a5fa" : "#2563eb";
  ctx.save();
  ctx.beginPath();
  ctx.rect(PAD_L, PAD_T, PW, PH);
  ctx.clip();

  ctx.strokeStyle = curveColor;
  ctx.lineWidth   = 2;
  ctx.lineJoin    = "round";

  const drawSeg = seg => {
    if (seg.length < 2) return;
    ctx.beginPath();
    ctx.moveTo(tx(seg[0][0]), ty(seg[0][1]));
    for (let i = 1; i < seg.length; i++) ctx.lineTo(tx(seg[i][0]), ty(seg[i][1]));
    ctx.stroke();
  };
  for (const seg of pos_segments) drawSeg(seg);
  for (const seg of neg_segments) drawSeg(seg);

  // Solution points + labels (clipped; filtered by point-type toggle)
  for (const [sx, sy] of _visSolPts) {
    const px = tx(sx), py = ty(sy);
    // dot
    ctx.fillStyle   = "#ef4444";
    ctx.strokeStyle = isDark ? "#161b22" : "#ffffff";
    ctx.lineWidth   = 2;
    ctx.beginPath(); ctx.arc(px, py, 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // (x, y) label
    if (showPointLabels) {
      const lx = _fmtNum(sx), ly = _fmtNum(sy);
      const label = `(${lx}, ${ly})`;
      ctx.font = "bold 11px sans-serif";
      const tw = ctx.measureText(label).width;
      // position label: prefer above-right; nudge left if near right edge
      const lpad = 4;
      let lxPos = px + 8;
      let lyPos = py - 10;
      if (lxPos + tw + lpad > PAD_L + PW) lxPos = px - tw - 8;
      // background pill for readability
      ctx.fillStyle = isDark ? "rgba(22,27,34,0.82)" : "rgba(255,255,255,0.82)";
      ctx.fillRect(lxPos - 2, lyPos - 11, tw + 4, 14);
      ctx.fillStyle = isDark ? "#f0f6fc" : "#111827";
      ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
      ctx.fillText(label, lxPos, lyPos);
    }
  }

  ctx.restore();

  // Plot border
  ctx.strokeStyle = isDark ? "#30363d" : "#d1d5db";
  ctx.lineWidth = 1;
  ctx.strokeRect(PAD_L, PAD_T, PW, PH);

  // Caption
  const cap = document.getElementById("plot-caption");
  if (cap) {
    const hasCurve = pos_segments.length > 0 || neg_segments.length > 0;
    const _ptNote = currentPointFilter === "integer" ? " \u2014 \u2124 filter active"
                  : currentPointFilter === "rational" ? " \u2014 \u211a filter active" : "";
    let capText = `Curve for n\u202f=\u202f${plotData.n_val}\u2002|\u2002`
      + `${_visSolPts.length} point${_visSolPts.length !== 1 ? "s" : ""} highlighted${_ptNote}`;
    if (!hasCurve) {
      const s = plotData.curve_strategy || "";
      const reason = s === "brute3"          ? "equation is not polynomial in y \u2014 curve shape unavailable"
                   : s === "poly_y_no_real"   ? "no real branches in this x range"
                   : s === "ec_no_real"       ? "no real branches in this x range"
                   : "curve shape unavailable";
      capText += `\u2002\u2014\u2002\u26a0 ${reason}`;
    } else if (sol_points.length < allSolutions.length) {
      capText += ` (${allSolutions.length} total across all n)`;
    }
    cap.textContent = capText;
  }
}

function _fmtNum(v) {
  if (!Number.isFinite(v)) return "";
  const a = Math.abs(v);
  if (a >= 1e15)  return v.toExponential(2);
  if (a >= 10000) return v.toExponential(1);
  if (a >= 100)   return Math.round(v).toString();
  if (Number.isInteger(v)) return v.toString();
  return v.toFixed(1);
}

/** Zoom the current viewport in or out centered on the plot midpoint. */
function _zoomCenter(factor) {
  if (!viewport) return;
  const cx = (viewport.xMin + viewport.xMax) / 2;
  const cy = (viewport.yMin + viewport.yMax) / 2;
  viewport = {
    xMin: cx - (cx - viewport.xMin) * factor,
    xMax: cx + (viewport.xMax - cx) * factor,
    yMin: cy - (cy - viewport.yMin) * factor,
    yMax: cy + (viewport.yMax - cy) * factor,
  };
  renderPlot();
}

/** Attach zoom/pan mouse & touch events to the canvas once. */
function _setupCanvasInteraction() {
  if (_canvasEventsReady) return;
  const canvas = document.getElementById("curve-canvas");
  if (!canvas) return;
  _canvasEventsReady = true;

  const _getPadding = () => ({ PAD_L: 54, PAD_R: 20, PAD_T: 24, PAD_B: 38 });

  // ── Mouse-wheel zoom (centered on cursor) ──────────────────────────────
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    if (!viewport) return;
    const rect          = canvas.getBoundingClientRect();
    const W             = parseFloat(canvas.style.width)  || canvas.offsetWidth;
    const H             = parseFloat(canvas.style.height) || canvas.offsetHeight;
    const { PAD_L, PAD_R, PAD_T, PAD_B } = _getPadding();
    const PW = W - PAD_L - PAD_R, PH = H - PAD_T - PAD_B;
    const mx = e.clientX - rect.left, my = e.clientY - rect.top;
    // Only zoom when the cursor is inside the plot area
    if (mx < PAD_L || mx > PAD_L + PW || my < PAD_T || my > PAD_T + PH) return;
    const { xMin, xMax, yMin, yMax } = viewport;
    const cx = xMin + (mx - PAD_L) / PW * (xMax - xMin);
    const cy = yMax - (my - PAD_T) / PH * (yMax - yMin);
    const factor = e.deltaY > 0 ? 1.25 : 0.8;
    viewport = {
      xMin: cx - (cx - xMin) * factor, xMax: cx + (xMax - cx) * factor,
      yMin: cy - (cy - yMin) * factor, yMax: cy + (yMax - cy) * factor,
    };
    renderPlot();
  }, { passive: false });

  // ── Mouse drag — pan ────────────────────────────────────────────────────
  let _drag = null;
  canvas.style.cursor = "grab";

  canvas.addEventListener("mousedown", (e) => {
    if (!viewport || e.button !== 0) return;
    _drag = { x: e.clientX, y: e.clientY, vp: { ...viewport } };
    canvas.style.cursor = "grabbing";
    e.preventDefault();
  });

  canvas.addEventListener("mousemove", (e) => {
    if (!_drag) return;
    const W  = parseFloat(canvas.style.width)  || canvas.offsetWidth;
    const H  = parseFloat(canvas.style.height) || canvas.offsetHeight;
    const { PAD_L, PAD_R, PAD_T, PAD_B } = _getPadding();
    const PW = W - PAD_L - PAD_R, PH = H - PAD_T - PAD_B;
    const { xMin, xMax, yMin, yMax } = _drag.vp;
    const dx = (e.clientX - _drag.x) / PW * (xMax - xMin);
    const dy = (e.clientY - _drag.y) / PH * (yMax - yMin);
    viewport = { xMin: xMin - dx, xMax: xMax - dx, yMin: yMin + dy, yMax: yMax + dy };
    renderPlot();
  });

  const _endDrag = () => { _drag = null; canvas.style.cursor = "grab"; };
  canvas.addEventListener("mouseup",    _endDrag);
  canvas.addEventListener("mouseleave", _endDrag);

  // ── Touch — single-finger pan, two-finger pinch zoom ───────────────────
  let _lastTouches = null;

  canvas.addEventListener("touchstart", (e) => {
    e.preventDefault();
    _lastTouches = Array.from(e.touches).map(t => ({ x: t.clientX, y: t.clientY }));
  }, { passive: false });

  canvas.addEventListener("touchmove", (e) => {
    e.preventDefault();
    if (!viewport || !_lastTouches) return;
    const rect = canvas.getBoundingClientRect();
    const W    = parseFloat(canvas.style.width)  || canvas.offsetWidth;
    const H    = parseFloat(canvas.style.height) || canvas.offsetHeight;
    const { PAD_L, PAD_R, PAD_T, PAD_B } = _getPadding();
    const PW   = W - PAD_L - PAD_R, PH = H - PAD_T - PAD_B;
    const cur  = Array.from(e.touches).map(t => ({ x: t.clientX, y: t.clientY }));
    const { xMin, xMax, yMin, yMax } = viewport;

    if (cur.length === 1 && _lastTouches.length >= 1) {
      // Pan
      const dx = (cur[0].x - _lastTouches[0].x) / PW * (xMax - xMin);
      const dy = (cur[0].y - _lastTouches[0].y) / PH * (yMax - yMin);
      viewport = { xMin: xMin - dx, xMax: xMax - dx, yMin: yMin + dy, yMax: yMax + dy };
      renderPlot();
    } else if (cur.length === 2 && _lastTouches.length === 2) {
      // Pinch zoom
      const oldD = Math.hypot(_lastTouches[0].x - _lastTouches[1].x,
                              _lastTouches[0].y - _lastTouches[1].y);
      const newD = Math.hypot(cur[0].x - cur[1].x, cur[0].y - cur[1].y);
      if (oldD < 1) { _lastTouches = cur; return; }
      const factor = oldD / newD;
      const midX   = (cur[0].x + cur[1].x) / 2 - rect.left;
      const midY   = (cur[0].y + cur[1].y) / 2 - rect.top;
      const cx     = xMin + Math.max(0, midX - PAD_L) / PW * (xMax - xMin);
      const cy     = yMax - Math.max(0, midY - PAD_T) / PH * (yMax - yMin);
      viewport = {
        xMin: cx - (cx - xMin) * factor, xMax: cx + (xMax - cx) * factor,
        yMin: cy - (cy - yMin) * factor, yMax: cy + (yMax - cy) * factor,
      };
      renderPlot();
    }
    _lastTouches = cur;
  }, { passive: false });

  canvas.addEventListener("touchend", (e) => {
    _lastTouches = Array.from(e.touches).map(t => ({ x: t.clientX, y: t.clientY }));
  });
}

/* ═══════════════════════════════════════════════════════════════════════════
   EXPORT  (CSV + PDF + LaTeX)
   ═══════════════════════════════════════════════════════════════════════════ */
const btnExportPdf   = document.getElementById("btn-export-pdf");
const btnExportLatex  = document.getElementById("btn-export-latex");
const btnTogglePlot   = document.getElementById("btn-toggle-plot");
const curveCanvas     = document.getElementById("curve-canvas");

// Toggle plot visibility
if (btnTogglePlot) {
  btnTogglePlot.addEventListener("click", () => {
    const pc = document.getElementById("plot-container");
    if (!pc) return;
    const hidden = pc.style.display === "none";
    pc.style.display = hidden ? "" : "none";
    btnTogglePlot.textContent = hidden
      ? ((typeof t === "function") ? t("btn-toggle-plot-hide") : "Hide plot")
      : ((typeof t === "function") ? t("btn-toggle-plot-show") : "Show plot");
    if (hidden && plotData) renderPlot();
  });
}

// Zoom controls
const btnZoomIn       = document.getElementById("btn-zoom-in");
const btnZoomOut      = document.getElementById("btn-zoom-out");
const btnZoomReset    = document.getElementById("btn-zoom-reset");
const btnToggleLabels = document.getElementById("btn-toggle-labels");

if (btnZoomIn)    btnZoomIn.addEventListener("click",    () => _zoomCenter(0.7));
if (btnZoomOut)   btnZoomOut.addEventListener("click",   () => _zoomCenter(1 / 0.7));
if (btnZoomReset) btnZoomReset.addEventListener("click", () => {
  if (plotData) {
    viewport = { xMin: plotData.x_min, xMax: plotData.x_max,
                 yMin: plotData.y_min, yMax: plotData.y_max };
    renderPlot();
  }
});
if (btnToggleLabels) {
  btnToggleLabels.addEventListener("click", () => {
    showPointLabels = !showPointLabels;
    btnToggleLabels.textContent = showPointLabels
      ? ((typeof t === "function") ? t("btn-hide-labels") : "Hide labels")
      : ((typeof t === "function") ? t("btn-show-labels") : "Show labels");
    if (plotData) renderPlot();
  });
}

// Point-type filter toggle (All / ℤ Integer / ℚ Rational)
document.addEventListener("click", e => {
  const btn = e.target.closest(".pt-filter-btn");
  if (!btn) return;
  const newFilter = btn.dataset.filter || "all";
  if (newFilter === currentPointFilter) return;  // no-op
  currentPointFilter = newFilter;
  _syncFilterUI(currentPointFilter);
  if (currentSolverMode === "gen") {
    _rebuildTable();
    if (plotData) renderPlot();
    return;
  }
  // If a search has been run, re-run it with the new point_type so the
  // backend searches for the right kind of solutions.
  if (searchMeta && searchMeta.startedAt) {
    startSearch();
  } else if (allSolutions.length > 0) {
    // Fallback: just re-filter what we already have client-side
    _rebuildTable();
    if (plotData) renderPlot();
  }
});

// Re-render on window resize
window.addEventListener("resize", () => { if (plotData) renderPlot(); });

function buildExportMeta() {
  const isGen = (searchMeta.mode || currentSolverMode) === "gen";
  const eqStr = searchMeta.equation
    || (isGen ? genEqIn.value.trim() : `y\u00b2 = ${exprInput.value.trim()}`);
  return { isGen, eqStr };
}

/* ── Shared helper: builds human-readable search-bounds block ── */
function buildBoundsLines(forLatex) {
  const m   = searchMeta;
  const isG = m.mode === "gen";
  const exactGeneral = isG && (m.genSearchScope === "bounded" || m.exact
    || Object.values(m.genDomains || {}).some(domain => domain !== "integer"));
  const lines = [];

  // Helper: translated string with English fallback
  const T = (key, fallback) => (typeof t === "function") ? (t(key) || fallback) : fallback;

  // Equation
  if (forLatex) {
    const eqTex = m.equation
      .replace(/\*\*/g, "^").replace(/\*/g, " \\cdot ")
      .replace(/y\u00b2/g, "y^2");
    lines.push(`\\textbf{${T("bp-equation","Equation:")}} $${eqTex}$`);
  } else {
    lines.push(`${T("bp-equation","Equation:")} ${m.equation}`);
  }
  if (isG && m.normalizedEquation) {
    lines.push(forLatex
      ? `\\textbf{Interpreted equation:} $${m.normalizedEquation.replace(/\*\*/g, "^").replace(/\*/g, " \\cdot ")}$`
      : `Interpreted equation: ${m.normalizedEquation}`);
    if (m.inputNormalization) lines.push(forLatex
      ? `\\textbf{Input interpretation:} ${m.inputNormalization.replace(/([#$%&_{}])/g, "\\$1")}`
      : `Input interpretation: ${m.inputNormalization}`);
  }

  if (isG && m.genDomains) {
    const labels = { integer: "integers only", rational: "rational non-integers", all: "all rational numbers" };
    const domains = Object.entries(m.genDomains).map(([name, domain]) => `${name}: ${labels[domain] || domain}`).join("; ");
    lines.push(forLatex ? `\\textbf{Variable domains:} ${domains}` : `Variable domains: ${domains}`);
    const modeLabel = m.genSearchScope === "bounded" ? "Complete range search" : "Discovery search";
    lines.push(forLatex ? `\\textbf{Search mode:} ${modeLabel}` : `Search mode: ${modeLabel}`);
    if (m.genSolutionLimit) lines.push(`Result cap: ${m.genSolutionLimit}`);
    if (exactGeneral) {
      lines.push(forLatex
        ? `\\textbf{Fractional scan height:} $H = ${m.genRationalHeight || "12"}$; integer scans use their full intervals.`
        : `Fractional scan height: H = ${m.genRationalHeight || "12"}; integer scans use their full intervals.`);
    }
  }

  // n range
  const nDesc = m.nDenom && m.nDenom !== "1"
    ? ` (step 1/${m.nDenom})`
    : "";
  if (m.nMin === m.nMax) {
    lines.push(forLatex
      ? `\\textbf{${T("bp-param-n","Parameter n:")}} \\textbf{${T("bp-param-n-fixed","fixed at n =")}} $n = ${m.nMin}$${nDesc}`
      : `${T("bp-param-n","Parameter n:")} ${T("bp-param-n-fixed","fixed at n =")} ${m.nMin}${nDesc}`);
  } else {
    lines.push(forLatex
      ? `\\textbf{${T("bp-param-n","Parameter n:")}} $${m.nMin} \\leq n \\leq ${m.nMax}$${nDesc ? ` ${nDesc}` : ""}`
      : `${T("bp-param-n","Parameter n:")} ${m.nMin} \u2264 n \u2264 ${m.nMax}${nDesc}`);
  }
  if (!isG && m.nCount) {
    lines.push(forLatex
      ? `\\textbf{${T("bp-curves-searched","Curves searched:")}} ${m.nCount.toLocaleString()}`
      : `${T("bp-curves-searched","Curves searched:")} ${m.nCount.toLocaleString()}`);
  }

  // x range
  if (!isG) {
    switch (m.xMode) {
      case "fixed":
        lines.push(forLatex
          ? `\\textbf{${T("bp-variable-x","Variable x:")}} $${m.xMin} \\leq x \\leq ${m.xMax}$`
          : `${T("bp-variable-x","Variable x:")} ${m.xMin} \u2264 x \u2264 ${m.xMax}`);
        break;
      case "autoscale":
        lines.push(forLatex
          ? `\\textbf{${T("bp-variable-x","Variable x:")}} ${T("bp-x-autoscaled","auto-scaled, |x| \u2264 k|n| with k =")} $k = ${m.xScaleFactor}$`
          : `${T("bp-variable-x","Variable x:")} ${T("bp-x-autoscaled","auto-scaled, |x| \u2264 k|n| with k =")} ${m.xScaleFactor}`);
        break;
      case "window":
        lines.push(forLatex
          ? `\\textbf{${T("bp-variable-x","Variable x:")}} ${T("bp-x-window","smart window centred on")} $${m.xCenterExpr}$, ${T("bp-x-window-hw","half-width")} $${m.xHalfWidth}$`
          : `${T("bp-variable-x","Variable x:")} ${T("bp-x-window","smart window centred on")} ${m.xCenterExpr} \u00b1 ${m.xHalfWidth}`);
        break;
      case "divisor":
        lines.push(forLatex
          ? `\\textbf{${T("bp-variable-x","Variable x:")}} ${T("bp-x-divisor","divisor search, x | P(n) =")} ${m.xDivisorPoly}$, $${T("bp-x-divisor-max","|x| \u2264")} ${m.xDivisorMax}$`
          : `${T("bp-variable-x","Variable x:")} ${T("bp-x-divisor","divisor search, x | P(n) =")} ${m.xDivisorPoly}, ${T("bp-x-divisor-max","|x| \u2264")} ${m.xDivisorMax}`);
        break;
      case "exprrange":
        lines.push(forLatex
          ? `\\textbf{${T("bp-variable-x","Variable x:")}} ${T("bp-x-exprrange","expression range")} $[${m.xStartExpr},\\, ${m.xEndExpr}]$, ${T("bp-x-step","step")} $${m.xStepExpr}$`
          : `${T("bp-variable-x","Variable x:")} ${T("bp-x-exprrange","expression range")} [${m.xStartExpr}, ${m.xEndExpr}], ${T("bp-x-step","step")} ${m.xStepExpr}`);
        break;
    }
  } else {
    lines.push(forLatex
      ? `\\textbf{${T("bp-variable-x","Variable x:")}} $${m.xMin} \\leq x \\leq ${m.xMax}$`
      : `${T("bp-variable-x","Variable x:")} ${m.xMin} \u2264 x \u2264 ${m.xMax}`);
  }

  // y range (gen mode)
  if (isG && m.yMin !== null) {
    lines.push(forLatex
      ? `\\textbf{${T("bp-variable-y","Variable y:")}} $${m.yMin} \\leq y \\leq ${m.yMax}$`
      : `${T("bp-variable-y","Variable y:")} ${m.yMin} \u2264 y \u2264 ${m.yMax}`);
  }

  // Height bound note
  const xAbsMax = isG ? (m.xMax ? Math.max(Math.abs(+m.xMax), Math.abs(+m.xMin)) : "?")
                      : (m.xMode === "fixed" ? Math.max(Math.abs(+m.xMax), Math.abs(+m.xMin)) : "\u221e (adaptive)");
  if (exactGeneral) {
    const scopeNote = m.genSearchScope === "bounded"
      ? "All returned coordinates obey their inclusive value intervals and selected domains. Solved roots have no height cap."
      : "One coordinate is solved exactly with no magnitude bound; all returned coordinates obey their selected domains.";
    lines.push(forLatex ? `\\textbf{Exact search:} ${scopeNote}` : `Exact search: ${scopeNote}`);
    if (!forLatex && m.scope) lines.push(`Search scope: ${m.scope}`);
    lines.push(`Coverage: ${_generalCompletionLabel(m)}${m.stopReason ? ` (${m.stopReason.replace(/_/g, " ")})` : ""}.`);
    if (m.rationalHeightVariables?.length) {
      lines.push(`Coordinates restricted by rational height: ${m.rationalHeightVariables.join(", ")}. This scope does not include every rational point in the box.`);
    }
    if (m.assignmentsChecked != null) {
      lines.push(`Candidate assignments checked: ${m.assignmentsChecked}${m.candidatePairs != null ? ` / ${m.candidatePairs}` : ""}.`);
    }
  } else if (m.xMode === "fixed" || isG) {
    lines.push(forLatex
      ? `\\textbf{${T("bp-height-bound","Naive height bound: |x| \u2264")}} $${xAbsMax}$${isG && m.yMax !== null ? `, $|y| \\leq ${Math.max(Math.abs(+m.yMax), Math.abs(+m.yMin))}$` : ""}`
      : `${T("bp-height-bound","Naive height bound: |x| \u2264")} ${xAbsMax}${isG && m.yMax !== null ? `, |y| \u2264 ${Math.max(Math.abs(+m.yMax), Math.abs(+m.yMin))}` : ""}`);
    if (isG) {
      lines.push(`Coverage: ${_generalCompletionLabel(m)}.`);
    } else {
      lines.push(forLatex
        ? `\\textbf{${T("bp-exhaustive","Search is exhaustive within the stated bounds")}}`
        : T("bp-exhaustive","Search is exhaustive within the stated bounds"));
    }
  } else {
    lines.push(forLatex
      ? `\\textbf{${T("bp-exhaustive-x","Search is exhaustive within the stated x-range for each n")}}`
      : T("bp-exhaustive-x","Search is exhaustive within the stated x-range for each n"));
  }

  // Constraints
  const constraints = [];
  if (m.skipZeroN) constraints.push("n \u2260 0");
  if (m.skipZeroX) constraints.push("x \u2260 0");
  if (isG && m.genCoprimeNX) constraints.push("gcd(n, x) = 1");
  if (constraints.length) {
    lines.push(forLatex
      ? `\\textbf{${T("bp-constraints","Constraints:")}} $${constraints.join(",\\; ")}$`
      : `${T("bp-constraints","Constraints:")} ${constraints.join(", ")}`);
  }

  // Strategy
  const stratKey = {
    "": "strat-fixed",
    "fixed": "strat-fixed",
    "autoscale": "strat-autoscale",
    "window": "strat-window",
    "divisor": "strat-divisor",
    "exprrange": "strat-exprrange",
    "poly_y": "strat-poly_y",
    "brute3": "strat-brute3",
    "brute2": "strat-brute2",
  }[m.strategy] || null;
  const stratFallback = {
    "": "fixed-range y\u00b2=f(n,x) scan",
    "fixed": "fixed-range y\u00b2=f(n,x) scan",
    "autoscale": "auto-scaled x range",
    "window": "smart window (exact big-integer)",
    "divisor": "divisor search",
    "exprrange": "expression range (exact big-integer)",
    "poly_y": "polynomial-in-y solve (general Diophantine)",
    "brute3": "3D brute-force (general Diophantine)",
    "brute2": "2-variable scan (general Diophantine)",
  }[m.strategy] || m.strategy;
  const strategyLabel = stratKey ? T(stratKey, stratFallback) : stratFallback;
  lines.push(forLatex
    ? `\\textbf{${T("bp-strategy","Search strategy:")}} ${strategyLabel}`
    : `${T("bp-strategy","Search strategy:")} ${strategyLabel}`);

  // Total evals
  if (!isG && m.totalEvals) {
    lines.push(forLatex
      ? `\\textbf{${T("bp-total-evals","Total evaluations:")}} ${m.totalEvals.toLocaleString()}`
      : `${T("bp-total-evals","Total evaluations:")} ${m.totalEvals.toLocaleString()}`);
  }

  // Compute time
  if (m.finishedAt && m.startedAt) {
    const ms = m.finishedAt - m.startedAt;
    const timeStr = ms < 1000 ? `${ms} ms`
                  : ms < 60000 ? `${(ms / 1000).toFixed(2)} s`
                  : `${Math.floor(ms / 60000)} min ${((ms % 60000) / 1000).toFixed(1)} s`;
    lines.push(forLatex
      ? `\\textbf{${T("bp-compute-time","Compute time:")}} ${timeStr}`
      : `${T("bp-compute-time","Compute time:")} ${timeStr}`);
  }

  return lines;
}

/* ── CSV ── */
btnExport.addEventListener("click", () => {
  if (!allSolutions.length) return;
  const { isGen, eqStr } = buildExportMeta();
  const rawEq = isGen ? eqStr : eqStr.replace(/^y[²2]\s*=\s*/i, "");
  const header = isGen
    ? "n,x,y,equation,n_domain,x_domain,y_domain,coprime_nx,rational_height,search_scope,n_min,n_max,x_min,x_max,y_min,y_max,solution_limit,search_complete,full_box_complete,stop_reason,rational_height_variables,assignments_checked,candidate_pairs,normalized_equation,input_normalization\n"
    : "n,x,y,curve_expr\n";
  const domains = searchMeta.genDomains || { n: "integer", x: "integer", y: "integer" };
  const domainColumns = isGen
    ? "," + [domains.n, domains.x, domains.y, !!searchMeta.genCoprimeNX, searchMeta.genRationalHeight || "12", searchMeta.genSearchScope || "discovery", searchMeta.nMin, searchMeta.nMax, searchMeta.xMin, searchMeta.xMax, searchMeta.yMin, searchMeta.yMax, searchMeta.genSolutionLimit, searchMeta.exhaustive === true, searchMeta.fullBoxComplete === true, searchMeta.stopReason || "", (searchMeta.rationalHeightVariables || []).join(";"), searchMeta.assignmentsChecked, searchMeta.candidatePairs, searchMeta.normalizedEquation, searchMeta.inputNormalization].map(value => `"${String(value ?? "").replace(/"/g, '""')}"`).join(",")
    : "";
  const rows = allSolutions
    .map(({ n, x, y }) => `${n},${x},${y},"${rawEq.replace(/"/g, '""')}"${domainColumns}`)
    .join("\n");
  const blob = new Blob([header + rows], { type: "text/csv" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = (typeof t === "function") ? t("export-filename-csv") : "diophantine_solutions.csv";
  a.click();
  URL.revokeObjectURL(a.href);
  _showCopyToast("✓ CSV downloaded!");
});

/* ── PDF (browser print-to-PDF) ── */
btnExportPdf.addEventListener("click", () => {
  if (!allSolutions.length) return;
  const { isGen, eqStr } = buildExportMeta();
  const date  = new Date().toLocaleString();
  const count = allSolutions.length;
  const boundsLines = buildBoundsLines(false);

  let hdr = document.getElementById("print-header");
  if (!hdr) {
    hdr = document.createElement("div");
    hdr.id = "print-header";
    hdr.style.display = "none";
    const tableWrapEl = document.getElementById("table-wrap");
    tableWrapEl.parentNode.insertBefore(hdr, tableWrapEl);
  }
  const _intPts  = isGen ? "Exact solutions" : ((typeof t === "function") ? t("export-int-points") : "Integer Points");
  const _gen     = (typeof t === "function") ? t("export-generated")     : "Generated";
  const _solFnd  = (typeof t === "function") ? t("export-solutions-found") : "solution(s) found";
  const _srchPrm = (typeof t === "function") ? t("export-search-params") : "Search parameters";
  const _curvViz = (typeof t === "function") ? t("export-curve-viz")     : "Curve Visualization";

  hdr.innerHTML =
    `<h2>${_intPts} &mdash; ${escHtml(eqStr)}</h2>` +
    `<p class="ph-generated">${_gen}: ${escHtml(date)} &nbsp;&bull;&nbsp; ` +
    `${escHtml(count.toLocaleString())} ${escHtml(_solFnd)}</p>` +
    `<div class="ph-meta"><strong>${_srchPrm}</strong><ul>` +
    boundsLines.map(l => `<li>${escHtml(l)}</li>`).join("") +
    `</ul></div>`;

  // Include curve plot image if visible
  const _canvas = document.getElementById("curve-canvas");
  const _plotSec = document.getElementById("plot-section");
  if (_canvas && plotData && _plotSec && _plotSec.style.display !== "none") {
    const _imgData = _canvas.toDataURL("image/png");
    hdr.innerHTML +=
      '<div class="ph-plot"><strong>' + ((typeof t === "function") ? t("export-curve-viz") : "Curve Visualization") + '</strong>'
      + '<br/><img class="ph-plot-img" src="' + _imgData + '"/></div>';
  }
  window.print();
  _showCopyToast("✓ Print dialog opened — save as PDF!");
});

/* ── LaTeX (.tex file download) ── */
btnExportLatex.addEventListener("click", () => {
  if (!allSolutions.length) return;
  const { isGen, eqStr } = buildExportMeta();
  const date  = new Date().toISOString().replace("T", " ").slice(0, 19) + " UTC";
  const count = allSolutions.length;
  const boundsLines = buildBoundsLines(true);

  // Equation in TeX
  const rawEq = isGen ? eqStr : eqStr.replace(/^y[²2]\s*=\s*/i, "");
  const eqTex = rawEq
    .replace(/\*\*/g, "^").replace(/\*/g, " \\cdot ")
    .replace(/y\u00b2/g, "y^2");

  // Solutions table rows
  const tableRows = allSolutions
    .map(({ n, x, y }) =>
      `  ${String(n).replace(/-/g, "$-$")} & ${String(x).replace(/-/g, "$-$")} & ${String(y).replace(/-/g, "$-$")} \\\\`)
    .join("\n");

  const _secEq  = (typeof t === "function") ? t("latex-sec-equation")   || "Equation"  : "Equation";
  const _secSP  = (typeof t === "function") ? t("latex-sec-search")     || "Search Parameters" : "Search Parameters";
  const _secRes = (typeof t === "function") ? t("latex-sec-results")    || "Results"   : "Results";
  const _secCV  = (typeof t === "function") ? t("latex-sec-curve")      || "Curve Visualization" : "Curve Visualization";
  const _secNt  = (typeof t === "function") ? t("latex-sec-notes")      || "Notes"     : "Notes";

  const pointLabel = isGen ? "exact solution" : "integer point";
  const reportTitle = isGen ? "Exact Solutions of a Diophantine Equation" : "Integer Points on Diophantine Equation";
  const tex = `% Elliptic Curve Solver — ${reportTitle}
% Generated: ${date}
\\documentclass[12pt,a4paper]{article}
\\usepackage{amsmath,amssymb,booktabs,geometry,hyperref,pgfplots}
\\pgfplotsset{compat=1.18}
\\geometry{margin=25mm}
\\hypersetup{colorlinks=true,urlcolor=blue}
\\title{${reportTitle}}
\\date{${date}}
\\author{Elliptic Curve Solver}
\\begin{document}
\\maketitle

\\section*{${_secEq}}
\\[
  ${eqTex}
\\]

\\section*{${_secSP}}
\\begin{itemize}
${boundsLines.map(l => `  \\item ${l}`).join("\n")}
\\end{itemize}

\\section*{${_secRes}}
${count === 0
  ? "\\textit{No solutions found within the stated search scope.}"
  : `${count.toLocaleString()} ${pointLabel}${count !== 1 ? "s" : ""} found:

\\begin{center}
\\begin{tabular}{rrr}
\\toprule
$n$ & $x$ & $y$ \\\\
\\midrule
${tableRows}
\\bottomrule
\\end{tabular}
\\end{center}`}

\\section*{${_secCV}}
${searchMeta.pgfplots
  ? `\\medskip\n${searchMeta.pgfplots}\n\\medskip`
  : '\\textit{(Plot not available.)}'}

\\section*{${_secNt}}
\\begin{itemize}
  \\item All solutions listed have been verified by exact arithmetic.
  \\item ${searchMeta.exhaustive ? "The stated finite search scope was completed." : "The stated finite search scope was not completed."}
        Solutions outside this scope may exist.
  \\item Tool: \\href{https://github.com/JAgbanwa/elliptic-curve-solver-app-or-website}{Elliptic Curve Solver} — powered by NumPy, SymPy, Flask.
\\end{itemize}

\\end{document}
`;

  const blob = new Blob([tex], { type: "text/x-tex" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = ((typeof t === "function") ? t("export-filename-tex") : "diophantine_solutions") + ".tex";
  a.click();
  URL.revokeObjectURL(a.href);
  _showCopyToast("✓ LaTeX .tex file downloaded!");
});

/* ── BibTeX citation copy ── */
function _showCopyToast(msg) {
  const toast = document.getElementById("copy-toast");
  if (!toast) return;
  toast.textContent = msg;
  toast.classList.add("visible");
  clearTimeout(toast._tid);
  toast._tid = setTimeout(() => toast.classList.remove("visible"), 2600);
}

const btnExportBibtex = document.getElementById("btn-export-bibtex");
if (btnExportBibtex) {
  btnExportBibtex.addEventListener("click", () => {
    const { eqStr } = buildExportMeta();
    const year  = new Date().getFullYear();
    const count = allSolutions.length;
    const solWord = count !== 1 ? "solutions" : "solution";

    // Sanitise equation for BibTeX: strip backslashes / braces that would break it
    const eqSafe = eqStr.replace(/[{}\\]/g, " ").replace(/\s+/g, " ").trim();

    // Build a short citekey: ecs + year + first 6 chars of equation (alphanum only)
    const slug = eqStr.replace(/[^a-z0-9]/gi, "").slice(0, 8).toLowerCase() || "curve";
    const citekey = `ecs${year}${slug}`;

    // Note line with search summary
    const nRange = searchMeta
      ? (searchMeta.nMin === searchMeta.nMax
          ? `n = ${searchMeta.nMin}`
          : `n \\in [${searchMeta.nMin},\\, ${searchMeta.nMax}]`)
      : "";
    const noteStr = `${count} integer ${solWord} found${nRange ? ` for \\(${nRange}\\)` : ""} via Elliptic Curve Solver.`;

    const bibtex = `@misc{${citekey},
  title        = {{Integer Points on the Diophantine Equation: ${eqSafe}}},
  author       = {{Elliptic Curve Solver}},
  year         = {${year}},
  howpublished = {\\url{https://github.com/JAgbanwa/elliptic-curve-solver-app-or-website}},
  note         = {${noteStr}}
}`;

    navigator.clipboard.writeText(bibtex).then(() => {
      _showCopyToast((typeof t === "function") ? t("bibtex-copied") : "BibTeX citation copied to clipboard!");
      btnExportBibtex.textContent = (typeof t === "function") ? (t("bibtex-copied-btn") || "✓ Copied!") : "✓ Copied!";
      setTimeout(() => {
        btnExportBibtex.textContent = (typeof t === "function") ? (t("btn-export-bibtex") || "📄 Cite BibTeX") : "📄 Cite BibTeX";
      }, 2200);
    }).catch(() => {
      // Fallback: open a small dialog with the text pre-selected
      const msg = (typeof t === "function") ? t("bibtex-copy-fail") : "Copy the BibTeX below:";
      prompt(msg, bibtex);
    });
  });
}

/* ═══════════════════════════════════════════════════════════════════════════
   GROUP LAW CALCULATOR
   ═══════════════════════════════════════════════════════════════════════════ */
{
  const btnGL = document.getElementById("btn-compute-gl");
  if (btnGL) {
    btnGL.addEventListener("click", async () => {
      const selP = document.getElementById("gl-p-select");
      const selQ = document.getElementById("gl-q-select");
      const resDiv = document.getElementById("gl-result");
      if (!selP || !selQ || !resDiv) return;

      const getPoint = (sel) => {
        if (sel.value === "O") return null;
        const sol = allSolutions[parseInt(sel.value)];
        return sol ? { x: String(sol.x), y: String(sol.y) } : null;
      };

      const p1 = getPoint(selP);
      const p2 = getPoint(selQ);
      const expr = exprInput.value.trim();
      const nVal = allSolutions.length > 0 ? String(allSolutions[0].n)
        : (currentCurveInfo ? String(currentCurveInfo.n) : "0");

      resDiv.style.display = "none";
      btnGL.disabled = true; btnGL.textContent = "Computing…";

      try {
        const resp = await fetch("/api/group_law", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ expr, n_val: nVal,
            p1: p1 || { x: null, y: null }, p2: p2 || { x: null, y: null } }),
        });
        const data = await resp.json();
        resDiv.style.display = "block";
        if (data.ok) {
          if (data.is_infinity) {
            resDiv.innerHTML =
              '<div class="gl-result-title">P ⊕ Q =</div>' +
              '<div class="gl-result-infinity">O (point at infinity — identity element)</div>';
          } else {
            const intNote = data.is_integer
              ? '<div class="gl-result-integer">✓ Integer point</div>'
              : '<div class="gl-result-rational">⚠ Rational (non-integer) point</div>';
            resDiv.innerHTML =
              '<div class="gl-result-title">P ⊕ Q =</div>' +
              '<div class="gl-result-point">(' + escHtml(data.result.x) + ', ' + escHtml(data.result.y) + ')</div>' +
              intNote;
          }
        } else {
          resDiv.innerHTML = '<span class="ci-error">⚠ ' + escHtml(data.error) + '</span>';
        }
      } catch (e) {
        resDiv.style.display = "block";
        resDiv.innerHTML = '<span class="ci-error">Request failed: ' + escHtml(String(e)) + '</span>';
      }
      btnGL.disabled = false; btnGL.textContent = "Compute P + Q";
    });
  }
}

/* ═══════════════════════════════════════════════════════════════════════════
   SAGE MATH EXPORT
   ═══════════════════════════════════════════════════════════════════════════ */
{
  const btnSage = document.getElementById("btn-export-sage");
  if (btnSage) {
    btnSage.addEventListener("click", () => {
      if (!currentCurveInfo && allSolutions.length === 0) {
        alert("Run a search first to get solutions for the SageMath script.");
        return;
      }
      const ci = currentCurveInfo || {};
      const date = new Date().toISOString().replace("T", " ").slice(0, 19) + " UTC";
      const expr = exprInput.value.trim();
      const A = ci.A, B = ci.B;
      const shift = ci.x_shift || "0";
      const solutionLines = allSolutions.slice(0, 500)
        .map(s => "    (" + s.n + ", " + s.x + ", " + s.y + "),")
        .join("\n");

      const ecLines = A !== undefined ? [
        "",
        "A = " + A,
        "B = " + B,
        "E = EllipticCurve(QQ, [A, B])",
        "print('Elliptic curve E:', E)",
        "print('Discriminant:', E.discriminant())",
        "print('j-invariant:', E.j_invariant())",
        "print('Conductor:', E.conductor())",
        "",
        "# Torsion subgroup",
        "T = E.torsion_subgroup()",
        "print('\nTorsion subgroup:', T.invariants())",
        "for P in T.points(): print('  ', P)",
        "",
        "# Rank",
        "try:",
        "    r = E.rank()",
        "    print('\nRank:', r)",
        "    if r > 0: print('Generators:', E.gens())",
        "except Exception as exc:",
        "    print('\nRank computation:', exc)",
      ] : [
        "",
        "# Short Weierstrass form unavailable for this curve.",
        "# Define E manually in SageMath if needed.",
      ];

      const sage = [
        "# SageMath Analysis Script — Elliptic Curve Solver",
        "# Generated: " + date,
        "# Original curve: y^2 = " + expr,
        A !== undefined
          ? ("# Short Weierstrass: " + (ci.short_weierstrass || ("y^2 = x^3 + " + A + "*x + " + B)))
          : "# Short Weierstrass: unavailable",
        A !== undefined
          ? ("# Coordinate note: X_W = x_orig + (" + shift + ") when x^2 term present.")
          : "",
      ].concat(ecLines).concat([
        "",
        "# Integer points found (original curve coordinates):",
        "solutions = [",
        solutionLines,
        "]",
        "print('\nInteger points found (n, x, y):')",
        "for row in solutions: print('  n=%s: (%s, %s)' % row)",
      ]).join("\n");

      const blob = new Blob([sage], { type: "text/plain" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "elliptic_curve_analysis.sage";
      a.click();
      URL.revokeObjectURL(a.href);
    });
  }
}

/* ═══════════════════════════════════════════════════════════════════════════
   EXAMPLE CARDS
   ═══════════════════════════════════════════════════════════════════════════ */

// Category / icon / tag metadata for each example (parallel to EXAMPLES array)
const GALLERY_AUG = [
  { icon: "∿", category: "Congruent",    tags: ["congruent", "BSD", "rank"] },
  { icon: "Ω", category: "Weierstrass",  tags: ["classic", "Weierstrass"] },
  { icon: "σ", category: "Weierstrass",  tags: ["cubic", "shift"] },
  { icon: "ℚ", category: "Congruent",    tags: ["rational n", "congruent"] },
  { icon: "⊕", category: "Weierstrass",  tags: ["mixed", "quadratic"] },
  { icon: "∛", category: "Fermat",       tags: ["Fermat", "cubes"] },
  { icon: "⊙", category: "Torsion",      tags: ["torsion", "rank 0"] },
  { icon: "κ", category: "Weierstrass",  tags: ["node cubic"] },
  { icon: "★", category: "Large-N",      tags: ["autoscale", "known solution"] },
  { icon: "★", category: "Large-N",      tags: ["large coefficients"] },
  { icon: "✦", category: "Historical",   tags: ["taxicab", "1729", "Ramanujan"] },
  { icon: "÷", category: "Advanced",     tags: ["divisor search"] },
  { icon: "∞", category: "Large-N",      tags: ["expression range", "big n"] },
  { icon: "∮", category: "Advanced",     tags: ["expression range"] },
  { icon: "≡", category: "Diophantine",  tags: ["general", "polynomial"] },
  { icon: "△", category: "Diophantine",  tags: ["Pythagorean", "classic"] },
  { icon: "∑", category: "Historical",   tags: ["taxicab", "cubes", "1729"] },
  { icon: "⁴", category: "Diophantine",  tags: ["degree 4", "roots"] },
  { icon: "ⁿ", category: "Diophantine",  tags: ["3D", "powers"] },
  { icon: "ℚ", category: "Diophantine",  tags: ["coprime", "rational y", "exact intervals"] },
];

// Build category filter bar
(function buildGalleryCats() {
  const grid = document.getElementById("example-grid");
  if (!grid) return;
  const cats = ["All", ...new Set(GALLERY_AUG.map(a => a.category))];
  const bar = document.createElement("div");
  bar.className = "gallery-categories";
  bar.setAttribute("role", "group");
  bar.setAttribute("aria-label", "Filter by category");
  cats.forEach(cat => {
    const btn = document.createElement("button");
    btn.className = "gallery-cat-btn" + (cat === "All" ? " active" : "");
    btn.textContent = cat;
    btn.type = "button";
    btn.addEventListener("click", () => {
      bar.querySelectorAll(".gallery-cat-btn").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      grid.querySelectorAll(".example-card").forEach(card => {
        card.style.display = (cat === "All" || card.dataset.category === cat) ? "" : "none";
      });
    });
    bar.appendChild(btn);
  });
  grid.parentElement.insertBefore(bar, grid);
})();

EXAMPLES.forEach((ex, idx) => {
  const aug = GALLERY_AUG[idx] || { icon: "∮", category: "Other", tags: [] };
  const card = document.createElement("div");
  card.className = "example-card";
  card.dataset.category = aug.category;
  card.setAttribute("role", "button");
  card.setAttribute("tabindex", "0");
  card.setAttribute("aria-label", "Load example: " + ex.name);

  const isGenMode = ex.solverMode === "gen";
  const exprLine  = isGenMode
    ? escHtml(ex.eq || "")
    : `y² = ${escHtml(ex.expr || "")}`;
  const tagHtml = aug.tags.map(t => `<span class="example-tag">${escHtml(t)}</span>`).join("");

  card.innerHTML = `
    <div class="example-card-header">
      <span class="example-card-icon" aria-hidden="true">${aug.icon}</span>
      <div>
        <div class="example-card-name">${escHtml(ex.name)}</div>
        <div class="example-card-eq"><code>${exprLine}</code></div>
      </div>
    </div>
    <div class="example-math" id="ex-math-${idx}"></div>
    <p class="example-card-desc">${escHtml(ex.desc)}</p>
    <div class="example-card-tags">${tagHtml}</div>
    <button class="example-card-action" type="button">${isGenMode ? "↗ Load example" : "↗ Load &amp; Run"}</button>`;
  exampleGrid.appendChild(card);

  function loadExample() {
    // ── General Diophantine mode ──────────────────────────────────────────
    if (ex.solverMode === "gen") {
      switchSolverMode("gen");
      switchGenVarMode(/\by\b/.test(ex.eq || "") ? "3var" : "2var");
      genEqIn.value   = ex.eq || "";
      nMinIn.value    = ex.nm ?? 0;
      nMaxIn.value    = ex.nx ?? 0;
      nDenomIn.value  = ex.nd ?? 1;
      genXMinIn.value = ex.xm ?? -1000;
      genXMaxIn.value = ex.xx ?? 1000;
      genYMinIn.value = ex.ym ?? -1000;
      genYMaxIn.value = ex.yx ?? 1000;
      skipZeroNChk.checked = !!ex.skipZeroN;
      skipZeroXChk.checked = !!ex.skipZeroX;
      if (ex.domains) _restoreGeneralDomains(ex.domains, ex.coprimeNX, "12", "bounded", "2000");
      renderGenPreview(ex.eq || "");
      document.querySelector(".main-grid").scrollIntoView({ behavior: "smooth" });
      setStatus("Example loaded. Choose the variable domains and click Run Search.", "status-idle");
      return;
    }
    // ── y² = f(n,x) mode ─────────────────────────────────────────────────
    switchSolverMode("ec");
    switchECVarMode("3var");
    exprInput.value = ex.expr;
    nMinIn.value    = ex.nm;
    nMaxIn.value    = ex.nx;
    nDenomIn.value  = ex.nd;
    const mode = ex.xMode || (ex.autoScale ? "autoscale" : "fixed");
    xModeSelect.value = mode;
    xFixedRange.style.display   = mode === "fixed"     ? "block" : "none";
    xScaleWrap.style.display    = mode === "autoscale" ? "block" : "none";
    xWindowWrap.style.display   = mode === "window"    ? "block" : "none";
    xDivisorWrap.style.display  = mode === "divisor"   ? "block" : "none";
    xExprRangeWrap.style.display= mode === "exprrange" ? "block" : "none";
    if (mode === "autoscale") {
      xScaleFactorIn.value = ex.xScale || 15;
    } else if (mode === "window") {
      xCenterExprIn.value = ex.xCenterExpr || "12*n";
      xHalfWidthIn.value  = ex.xHalfWidth  || 5000;
    } else if (mode === "divisor") {
      xDivisorPolyIn.value = ex.xDivisorPoly || "";
      xDivisorMaxIn.value  = ex.xDivisorMax  || 1000000;
    } else if (mode === "exprrange") {
      xStartExprIn.value = ex.xStartExpr || "-100";
      xEndExprIn.value   = ex.xEndExpr   || "100";
      xStepExprIn.value  = ex.xStepExpr  || "1";
    } else {
      xMinIn.value = ex.xm ?? -1000;
      xMaxIn.value = ex.xx ?? 1000;
    }
    skipZeroNChk.checked = !!ex.skipZeroN;
    skipZeroXChk.checked = !!ex.skipZeroX;
    fetchLatex(ex.expr);
    document.querySelector(".main-grid").scrollIntoView({ behavior: "smooth" });
    startSearch();
  }

  card.addEventListener("click",   loadExample);
  card.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") loadExample(); });
});

// Render KaTeX in example cards after the library is available
window.addEventListener("load", () => {
  EXAMPLES.forEach((ex, i) => {
    const el = document.getElementById("ex-math-" + i);
    if (!el) return;
    const raw = ex.solverMode === "gen" ? (ex.eq || "") : ("y^2 = " + (ex.expr || ""));
    try {
      katex.render(raw.replace(/\*\*/g, "^").replace(/\*/g, "\\cdot "), el, {
        throwOnError: false, displayMode: false,
      });
    } catch (_) {
      el.textContent = raw;
    }
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
   SEARCH HISTORY
   ═══════════════════════════════════════════════════════════════════════════ */

const HISTORY_KEY = "ecs-search-history";
const MAX_HISTORY = 50;

function _getHistory() {
  try { return JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]"); } catch { return []; }
}
function _setHistory(arr) {
  localStorage.setItem(HISTORY_KEY, JSON.stringify(arr));
}

function saveSearchToHistory() {
  if (!searchMeta || !searchMeta.finishedAt) return;
  const entry = {
    id:            Date.now(),
    timestamp:     new Date().toISOString(),
    params:        Object.assign({}, searchMeta),
    results:       allSolutions.slice(0, 500),  // cap at 500 rows to keep storage reasonable
    solutionCount: allSolutions.length,
    computeMs:     searchMeta.finishedAt - searchMeta.startedAt,
  };
  const history = _getHistory();
  history.unshift(entry);
  if (history.length > MAX_HISTORY) history.length = MAX_HISTORY;
  _setHistory(history);
  _syncHistoryBadge();
}

function _syncHistoryBadge() {
  const badge = document.getElementById("history-count-badge");
  if (!badge) return;
  const count = _getHistory().length;
  badge.textContent = count;
  badge.classList.toggle("visible", count > 0);
}

function _formatRelTime(isoStr) {
  const diff = Date.now() - new Date(isoStr).getTime();
  const sec  = Math.floor(diff / 1000);
  if (sec < 60)  return "just now";
  const min  = Math.floor(sec / 60);
  if (min < 60)  return `${min}m ago`;
  const hr   = Math.floor(min / 60);
  if (hr  < 24)  return `${hr}h ago`;
  const day  = Math.floor(hr / 24);
  return `${day}d ago`;
}

function _ht(key, fallback) {
  return (typeof t === "function") ? (t(key) || fallback) : fallback;
}

function renderHistoryPanel() {
  const list = document.getElementById("history-list");
  if (!list) return;
  const history = _getHistory();
  list.innerHTML = "";

  if (history.length === 0) {
    list.innerHTML = `
      <div class="history-empty">
        <div class="history-empty-icon">🕐</div>
        <div>${_ht("history-empty", "No searches saved yet.")}</div>
        <div style="font-size:.8rem;margin-top:4px;opacity:.75">${_ht("history-empty-sub", "Run a search and it will appear here.")}</div>
      </div>`;
    return;
  }

  history.forEach((entry) => {
    const p       = entry.params;
    const nRange  = p.nMin === p.nMax ? `n = ${p.nMin}` : `n ∈ [${p.nMin}, ${p.nMax}]`;
    const modeStr = p.mode === "gen" ? "Diophantine" : `EC · ${p.xMode || ""}`;
    const secs    = ((entry.computeMs || 0) / 1000).toFixed(2);
    const solWord = _ht(entry.solutionCount !== 1 ? "sol-plural" : "sol-singular", entry.solutionCount !== 1 ? "solutions" : "solution");

    const card = document.createElement("div");
    card.className  = "history-entry";
    card.dataset.id = entry.id;
    card.innerHTML  = `
      <div class="history-entry-meta">
        <span class="history-entry-time">${entry.pinned ? "📌 " : ""}${_formatRelTime(entry.timestamp)}</span>
        <span class="history-entry-sols">${entry.solutionCount} ${solWord}</span>
      </div>
      <div class="history-entry-expr">${escHtml(p.equation || "—")}</div>
      <div class="history-entry-detail">${escHtml(nRange)} &nbsp;·&nbsp; ${escHtml(modeStr)} &nbsp;·&nbsp; ${secs}s</div>
      ${p.mode === "gen" && p.genSearchScope ? `<div class="history-entry-detail">${p.genSearchScope === "bounded" ? "Complete range search" : "Discovery search"} · ${_generalCompletionLabel(p)}</div>` : ""}
      <div class="history-entry-actions">
        <button class="history-restore-btn" type="button">${_ht("history-restore", "↩ Restore")}</button>
        <button class="history-delete-btn"  type="button">${_ht("history-delete",  "Delete")}</button>
      </div>`;

    card.querySelector(".history-restore-btn").addEventListener("click", () => {
      restoreFromHistory(entry);
      closeHistoryDrawer();
    });
    card.querySelector(".history-delete-btn").addEventListener("click", () => {
      deleteHistoryEntry(entry.id);
    });

    list.appendChild(card);
  });
}

function deleteHistoryEntry(id) {
  _setHistory(_getHistory().filter(e => e.id !== id));
  _syncHistoryBadge();
  renderHistoryPanel();
}

function restoreFromHistory(entry) {
  const p = entry.params;

  if (p.mode === "gen") {
    tabGen && tabGen.click();
    switchGenVarMode(p.genVarMode || "3var");
    if (genEqIn)   genEqIn.value   = (p.equation || "").trim();
    if (genXMinIn) genXMinIn.value = p.xMin  || "-50";
    if (genXMaxIn) genXMaxIn.value = p.xMax  || "50";
    if (genYMinIn) genYMinIn.value = p.yMin  || "-1000";
    if (genYMaxIn) genYMaxIn.value = p.yMax  || "1000";
    _restoreGeneralDomains(p.genDomains, p.genCoprimeNX, p.genRationalHeight, p.genSearchScope || "discovery", p.genSolutionLimit);
    renderGenPreview(genEqIn.value);
    _showEquationInterpretation(genEqIn.value, p.normalizedEquation, p.inputNormalization);
  } else {
    tabEC && tabEC.click();
    const rawExpr = (p.equation || "").replace(/^y[²2]\s*=\s*/i, "").trim();
    if (exprInput) { exprInput.value = rawExpr; fetchLatex(rawExpr); }

    if (xModeSelect) {
      xModeSelect.value = p.xMode || "autoscale";
      xModeSelect.dispatchEvent(new Event("change"));
    }
    if      (p.xMode === "autoscale" && xScaleFactorIn)  xScaleFactorIn.value  = p.xScaleFactor || 10;
    else if (p.xMode === "window") {
      if (xCenterExprIn) xCenterExprIn.value = p.xCenterExpr || "12*n";
      if (xHalfWidthIn)  xHalfWidthIn.value  = p.xHalfWidth  || 5000;
    } else if (p.xMode === "divisor") {
      if (xDivisorPolyIn) xDivisorPolyIn.value = p.xDivisorPoly || "";
      if (xDivisorMaxIn)  xDivisorMaxIn.value  = p.xDivisorMax  || 1000000;
    } else if (p.xMode === "exprrange") {
      if (xStartExprIn) xStartExprIn.value = p.xStartExpr || "-100";
      if (xEndExprIn)   xEndExprIn.value   = p.xEndExpr   || "100";
      if (xStepExprIn)  xStepExprIn.value  = p.xStepExpr  || "1";
    } else {
      if (xMinIn) xMinIn.value = p.xMin ?? -1000;
      if (xMaxIn) xMaxIn.value = p.xMax ??  1000;
    }
  }

  // n range
  if (p.mode === "gen") {
    nMinIn.value = p.nMin ?? "0";
    nMaxIn.value = p.nMax ?? "0";
  } else if (p.ecVarMode === "2var") {
    ecTab2Var && ecTab2Var.click();
    if (ecNSingleIn) ecNSingleIn.value = p.nMin;
  } else {
    ecTab3Var && ecTab3Var.click();
    if (nMinIn)   nMinIn.value   = p.nMin   || 1;
    if (nMaxIn)   nMaxIn.value   = p.nMax   || 10;
    if (nDenomIn) nDenomIn.value = p.nDenom || 1;
  }

  if (skipZeroNChk) skipZeroNChk.checked = !!p.skipZeroN;
  if (skipZeroXChk) skipZeroXChk.checked = !!p.skipZeroX;

  // Restore saved results directly without re-running the search
  clearResults();
  searchMeta = { ...p, nDenom: p.mode === "gen" ? "1" : p.nDenom };
  if (entry.results && entry.results.length > 0) {
    tableWrap.style.display  = "block";
    emptyState.style.display = "none";
    addRows(entry.results);
    const solWord = _ht(entry.solutionCount !== 1 ? "sol-plural" : "sol-singular", entry.solutionCount !== 1 ? "solutions" : "solution");
    solCount.textContent = `${entry.solutionCount} ${solWord}`;
    if (entry.solutionCount > entry.results.length) {
      // Some results were trimmed at save time
      setStatus(`${_ht("history-restore-note", "Restored")} ${entry.results.length} / ${entry.solutionCount} ${solWord} ${_ht("history-from", "from history")}.`, "status-done");
    } else {
      setStatus(`${_ht("history-restore-note", "Restored")} ${entry.solutionCount} ${solWord} ${_ht("history-from", "from history")}.`, "status-done");
    }
  } else {
    emptyState.style.display = "block";
    setStatus(_ht("status-no-results", "Search complete — no integer points found."), "status-done");
  }
  if (p.mode === "gen") {
    const label = _generalCompletionLabel(searchMeta);
    setStatus(`${label} — restored ${entry.results?.length || 0} / ${entry.solutionCount} solutions from history.`, searchMeta.exhaustive === true ? "status-done" : "status-warn");
    emptyState.style.display = searchMeta.exhaustive === true && !entry.results?.length ? "block" : "none";
    genSearchScopeResult.textContent = `${label}. ${searchMeta.scope || "This older history entry has no saved scope description."}`;
    genSearchScopeResult.hidden = false;
  }
  document.querySelector(".main-grid").scrollIntoView({ behavior: "smooth" });
}

function openHistoryDrawer() {
  renderHistoryPanel();
  const drawer   = document.getElementById("history-drawer");
  const backdrop = document.getElementById("history-backdrop");
  if (drawer)   drawer.classList.add("open");
  if (backdrop) backdrop.classList.add("open");
  document.body.style.overflow = "hidden";
}

function closeHistoryDrawer() {
  const drawer   = document.getElementById("history-drawer");
  const backdrop = document.getElementById("history-backdrop");
  if (drawer)   drawer.classList.remove("open");
  if (backdrop) backdrop.classList.remove("open");
  document.body.style.overflow = "";
}

(function initHistoryUI() {
  const btnH        = document.getElementById("btn-history");
  const btnClose    = document.getElementById("btn-history-close");
  const btnClearAll = document.getElementById("btn-history-clear");
  const backdrop    = document.getElementById("history-backdrop");

  if (btnH)        btnH.addEventListener("click", openHistoryDrawer);
  if (btnClose)    btnClose.addEventListener("click", closeHistoryDrawer);
  if (backdrop)    backdrop.addEventListener("click", closeHistoryDrawer);
  if (btnClearAll) btnClearAll.addEventListener("click", () => {
    if (confirm(_ht("history-confirm-clear", "Clear all search history?"))) {
      _setHistory([]);
      _syncHistoryBadge();
      renderHistoryPanel();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeHistoryDrawer();
  });

  _syncHistoryBadge();
})();

/* ═══════════════════════════════════════════════════════════════════════════
   SHAREABLE SEARCH URLs
   ═══════════════════════════════════════════════════════════════════════════ */

/** Collect current search params into a plain object */
function _collectSearchParams() {
  const mode = currentSolverMode;
  if (mode === "gen") {
    const genEq    = document.getElementById("gen-eq-input");
    const genXMin  = document.getElementById("gen-x-min");
    const genXMax  = document.getElementById("gen-x-max");
    const genYMin  = document.getElementById("gen-y-min");
    const genYMax  = document.getElementById("gen-y-max");
    return {
      mode: "gen",
      eq:   genEq?.value   || "",
      nm:   nMinIn.value, nx: nMaxIn.value, nd: "1",
      xm:   genXMin?.value || "", xx: genXMax?.value || "",
      ym:   genYMin?.value || "", yx: genYMax?.value || "",
      n_domain: genDomainInputs.n.value,
      x_domain: genDomainInputs.x.value,
      y_domain: genDomainInputs.y.value,
      coprime_nx: genCoprimeNXChk.checked ? "1" : "0",
      rational_height: genRationalHeightIn.value,
      search_scope: genSearchScopeIn.value,
      solution_limit: genSolutionLimitIn.value,
    };
  }
  return {
    mode: "ec",
    expr: exprInput.value || "",
    nm:   nMinIn.value, nx: nMaxIn.value, nd: nDenomIn.value,
    xm:   xMinIn.value,  xx: xMaxIn.value,
  };
}

/** Apply params object → fill form fields */
function _applySearchParams(p) {
  if (!p) return;
  if (p.mode === "gen") {
    switchSolverMode("gen");
    const genEq   = document.getElementById("gen-eq-input");
    const genXMin = document.getElementById("gen-x-min");
    const genXMax = document.getElementById("gen-x-max");
    const genYMin = document.getElementById("gen-y-min");
    const genYMax = document.getElementById("gen-y-max");
    if (genEq   && p.eq) genEq.value   = p.eq;
    if (genXMin && p.xm) genXMin.value = p.xm;
    if (genXMax && p.xx) genXMax.value = p.xx;
    if (genYMin && p.ym) genYMin.value = p.ym;
    if (genYMax && p.yx) genYMax.value = p.yx;
    _restoreGeneralDomains(
      { n: p.n_domain, x: p.x_domain, y: p.y_domain },
      p.coprime_nx === "1", p.rational_height, p.search_scope, p.solution_limit,
    );
    switchGenVarMode(/\by\b/.test(genEq?.value || "") ? "3var" : "2var");
    renderGenPreview(genEq?.value || "");
  } else {
    switchSolverMode("ec");
    if (p.expr) exprInput.value = p.expr;
    if (p.xm)   xMinIn.value   = p.xm;
    if (p.xx)   xMaxIn.value   = p.xx;
  }
  if (p.nm !== undefined) nMinIn.value   = p.nm;
  if (p.nx !== undefined) nMaxIn.value   = p.nx;
  if (p.mode !== "gen" && p.nd !== undefined) nDenomIn.value = p.nd;
}

/** Push current params to URL bar (no page reload) */
function _pushSearchToURL(params) {
  const p = params || _collectSearchParams();
  const qs = new URLSearchParams(p).toString();
  const newURL = window.location.pathname + "?" + qs;
  window.history.replaceState(null, "", newURL);
}

/** Copy shareable link to clipboard */
function shareSearchURL() {
  _pushSearchToURL();
  const url = window.location.href;
  navigator.clipboard.writeText(url).then(
    () => _showCopyToast("🔗 Link copied to clipboard!"),
    () => {
      prompt("Copy this link:", url);
    }
  );
}

/** On page load: auto-fill form from URL params if present */
(function _loadFromURL() {
  const sp = new URLSearchParams(window.location.search);
  if (!sp.has("expr") && !sp.has("eq")) return;   // nothing to restore
  const p = {};
  for (const [k, v] of sp.entries()) p[k] = v;
  // defer until DOM is ready
  window.addEventListener("DOMContentLoaded", () => _applySearchParams(p), { once: true });
  // if DOM already ready:
  if (document.readyState !== "loading") _applySearchParams(p);
})();

// Wire the Share button
(function _initShareBtn() {
  const btn = document.getElementById("btn-share-url");
  if (btn) btn.addEventListener("click", shareSearchURL);
})();

/* ═══════════════════════════════════════════════════════════════════════════
   PIN TO HISTORY  (localStorage — pins a search to the top of the drawer)
   ═══════════════════════════════════════════════════════════════════════════ */

(function _initPinSearch() {
  const btn = document.getElementById("btn-save-search");
  if (!btn) return;
  btn.addEventListener("click", () => {
    if (!searchMeta || !searchMeta.equation) {
      _showCopyToast("⚠ Run a search first, then pin it.");
      return;
    }
    const entry = {
      id:            Date.now(),
      timestamp:     new Date().toISOString(),
      params:        Object.assign({}, searchMeta),
      results:       allSolutions.slice(0, 500),
      solutionCount: allSolutions.length,
      computeMs:     searchMeta.finishedAt
                       ? searchMeta.finishedAt - searchMeta.startedAt
                       : 0,
      pinned:        true,
    };
    // Remove any existing entry with the same equation + n-range, then prepend
    const hist = _getHistory().filter(
      h => !(h.params && h.params.equation === entry.params.equation
             && h.params.nMin === entry.params.nMin
             && h.params.nMax === entry.params.nMax)
    );
    hist.unshift(entry);
    _setHistory(hist.slice(0, MAX_HISTORY));
    _syncHistoryBadge();
    _showCopyToast("📌 Pinned to history!");
  });
})();

/* ═══════════════════════════════════════════════════════════════════════════
   HERO TYPEWRITER  — cycles through famous elliptic curve equations
   ═══════════════════════════════════════════════════════════════════════════ */
(function _heroTypewriter() {
  const PHRASES = [
    "y² = f(n, x)",
    "y² = x³ − n²x",
    "y² = x³ + n",
    "y² = x³ − x",
    "y² = x³ + ax + b",
    "y² = x³ − 2",
    "y² = x³ + 17",
  ];
  let phraseIdx = 0;
  let charIdx = 0;
  let typing = true;     // true = typing forward, false = deleting
  let timer = null;

  function tick() {
    const el = document.querySelector(".hero-eq");
    if (!el) { timer = setTimeout(tick, 500); return; }
    // Make sure cursor exists right next to the eq span
    let cursor = el.parentNode && el.parentNode.querySelector(".hero-eq-cursor");
    if (!cursor && el.parentNode) {
      cursor = document.createElement("span");
      cursor.className = "hero-eq-cursor";
      cursor.setAttribute("aria-hidden", "true");
      cursor.textContent = "|";
      el.parentNode.insertBefore(cursor, el.nextSibling);
    }
    const phrase = PHRASES[phraseIdx];

    if (typing) {
      charIdx++;
      el.textContent = phrase.slice(0, charIdx);
      if (charIdx >= phrase.length) {
        typing = false;
        timer = setTimeout(tick, 2000);   // pause when full
        return;
      }
      timer = setTimeout(tick, 70 + Math.random() * 60);
    } else {
      charIdx--;
      el.textContent = phrase.slice(0, charIdx);
      if (charIdx <= 0) {
        typing = true;
        phraseIdx = (phraseIdx + 1) % PHRASES.length;
        timer = setTimeout(tick, 350);
        return;
      }
      timer = setTimeout(tick, 35);
    }
  }
  // start once DOM is ready
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => { setTimeout(tick, 1500); });
  } else {
    setTimeout(tick, 1500);
  }
})();

/* ═══════════════════════════════════════════════════════════════════════════
   RANDOM CURVE BUTTON  (🎲)
   ═══════════════════════════════════════════════════════════════════════════ */
(function _initRandomCurve() {
  const btn = document.getElementById("btn-random-curve");
  if (!btn) return;
  btn.addEventListener("click", () => {
    if (!Array.isArray(EXAMPLES) || EXAMPLES.length === 0) return;
    const ex = EXAMPLES[Math.floor(Math.random() * EXAMPLES.length)];
    // y²=f(n,x) mode (most examples)
    if (typeof switchSolverMode === "function") switchSolverMode("ec");
    if (typeof switchECVarMode === "function")  switchECVarMode("3var");
    if (exprInput) exprInput.value = ex.expr || "x**3 - n**2*x";
    if (nMinIn)    nMinIn.value    = ex.nm ?? -10;
    if (nMaxIn)    nMaxIn.value    = ex.nx ?? 10;
    if (nDenomIn)  nDenomIn.value  = ex.nd ?? 1;
    if (xMinIn)    xMinIn.value    = ex.xm ?? -100;
    if (xMaxIn)    xMaxIn.value    = ex.xx ?? 100;
    if (typeof fetchLatex === "function" && exprInput) fetchLatex(exprInput.value);
    _showCopyToast("🎲 " + (ex.name || "Random curve loaded!"));
    // record achievement
    _achRecord({ randomUsed: true });
    // optional auto-run
    if (typeof startSearch === "function") setTimeout(startSearch, 250);
  });
})();

/* ═══════════════════════════════════════════════════════════════════════════
   MATH FACTS  — rotates inside the empty-state card
   ═══════════════════════════════════════════════════════════════════════════ */
(function _initMathFacts() {
  const FACTS = [
    "Fermat's Last Theorem (1637) was finally proven in 1995 using elliptic curves.",
    "The congruent number problem — which integers are areas of right triangles with rational sides? — reduces to finding rational points on y² = x³ − n²x.",
    "Mordell's Theorem (1922): the rational points on an elliptic curve form a finitely generated abelian group.",
    "The Birch and Swinnerton-Dyer conjecture is one of the seven Millennium Prize Problems — $1 million is on the line.",
    "The smallest known elliptic curve with rank ≥ 28 was discovered by Noam Elkies in 2006.",
    "Elliptic curve cryptography (ECC) secures Bitcoin, iMessage, and TLS — using the curve secp256k1.",
    "An elliptic curve over ℚ has at most 16 torsion points, by Mazur's Theorem.",
    "The j-invariant classifies elliptic curves over ℂ up to isomorphism — there's exactly one curve for each complex number j.",
    "Wiles' proof of Fermat's Last Theorem hinges on the modularity of semistable elliptic curves.",
    "The point at infinity on an elliptic curve serves as the identity element of its group law.",
    "Euler proved there are no positive integer solutions to x³ + y³ = z³ — the n=3 case of Fermat.",
    "The chord-and-tangent construction for adding points on a cubic dates back to Diophantus, c. 250 AD.",
    "Bachet's curve y² = x³ − 2 has only the integer points (3, ±5) — proved by Fermat by infinite descent.",
    "An elliptic curve y² = x³ + ax + b is non-singular iff its discriminant 4a³ + 27b² ≠ 0.",
    "Andrew Wiles worked alone on Fermat's Last Theorem for seven years in his attic.",
    "Goldfeld conjectured that 50% of elliptic curves have rank 0 and 50% have rank 1 — ranks ≥ 2 are 'sparse'.",
    "The Sato–Tate conjecture (now theorem) describes how elliptic curves' Frobenius traces distribute over primes.",
    "Lenstra's elliptic curve factorization is the third-fastest known integer factoring algorithm.",
    "An integer n is congruent iff y² = x³ − n²x has positive rank — and BSD predicts this from a single L-value.",
    "The Mordell curve y² = x³ + k has been computed for all |k| ≤ 10,000 — but the general case is open.",
    "The number of integer points on y² = x³ + k is finite (Siegel, 1929) but counting them is hard.",
    "ECC keys are ~10x shorter than RSA keys for equivalent security — a 256-bit ECC key matches 3072-bit RSA.",
    "The CM (complex multiplication) elliptic curves have endomorphism rings larger than ℤ.",
    "Tate's algorithm computes the local data of an elliptic curve at any prime in finite steps.",
    "The L-function of an elliptic curve encodes deep arithmetic info — its leading coefficient at s=1 conjecturally equals the regulator times the Tate–Shafarevich order.",
  ];

  let factIdx = Math.floor(Math.random() * FACTS.length);
  const el = document.getElementById("math-fact-text");
  if (!el) return;
  el.textContent = FACTS[factIdx];

  function rotate() {
    if (!el || !el.isConnected) return;
    el.classList.add("fade");
    setTimeout(() => {
      factIdx = (factIdx + 1) % FACTS.length;
      el.textContent = FACTS[factIdx];
      el.classList.remove("fade");
    }, 350);
  }
  setInterval(rotate, 9000);
})();

/* ═══════════════════════════════════════════════════════════════════════════
   ACHIEVEMENTS  — localStorage badge system
   ═══════════════════════════════════════════════════════════════════════════ */
const ACH_KEY = "ecs-achievements";

const ACHIEVEMENTS = [
  { id: "first_search",  icon: "🌱", name: "First Steps",        desc: "Run your first search",
    test: s => s.searches >= 1 },
  { id: "curious",       icon: "🔍", name: "Curious",            desc: "Run 10 searches",
    test: s => s.searches >= 10 },
  { id: "marathon",      icon: "🏃", name: "Marathon Runner",    desc: "Run 50 searches",
    test: s => s.searches >= 50 },
  { id: "first_find",    icon: "🎯", name: "First Find",         desc: "Discover your first integer point",
    test: s => s.solutions >= 1 },
  { id: "centurion",     icon: "💯", name: "Centurion",          desc: "Find 100 integer points total",
    test: s => s.solutions >= 100 },
  { id: "thousand",      icon: "🚀", name: "Thousand-Point Club", desc: "Find 1,000 integer points total",
    test: s => s.solutions >= 1000 },
  { id: "speed_demon",   icon: "⚡", name: "Speed Demon",         desc: "Complete a search in under 1 second",
    test: s => s.minComputeMs > 0 && s.minComputeMs < 1000 },
  { id: "polyglot",      icon: "🌍", name: "Polyglot",           desc: "Use 3 different languages",
    test: s => (s.langs || []).length >= 3 },
  { id: "aesthete",      icon: "🎨", name: "Aesthete",           desc: "Try 3 different wallpapers",
    test: s => (s.themes || []).length >= 3 },
  { id: "collector",     icon: "📌", name: "Collector",          desc: "Pin 5 searches to history",
    test: s => s.pinned >= 5 },
  { id: "lucky_roll",    icon: "🎲", name: "Lucky Roll",         desc: "Use the random curve button",
    test: s => !!s.randomUsed },
  { id: "switcheroo",    icon: "🌗", name: "Switcheroo",         desc: "Toggle between dark and light mode",
    test: s => !!s.themeToggled },
  { id: "sharer",        icon: "🔗", name: "Good Sharer",        desc: "Copy a shareable link",
    test: s => !!s.shared },
  { id: "scholar",       icon: "📚", name: "Scholar",            desc: "Load 3 examples from the gallery",
    test: s => s.examplesLoaded >= 3 },
  { id: "big_hunter",    icon: "∞", name: "Big Hunter",          desc: "Search with n range ≥ 100",
    test: s => s.maxNRange >= 100 },
];

function _achLoad() {
  try {
    const data = JSON.parse(localStorage.getItem(ACH_KEY) || "{}");
    return {
      unlocked: data.unlocked || [],
      stats: data.stats || {},
    };
  } catch {
    return { unlocked: [], stats: {} };
  }
}
function _achSave(data) {
  localStorage.setItem(ACH_KEY, JSON.stringify(data));
}

/** Update stats and check for newly-unlocked achievements */
function _achRecord(delta) {
  const data = _achLoad();
  const s = data.stats;

  // Counters
  if (delta.searchRun)         s.searches     = (s.searches     || 0) + 1;
  if (delta.solutionsFound)    s.solutions    = (s.solutions    || 0) + delta.solutionsFound;
  if (delta.pinnedAdd)         s.pinned       = (s.pinned       || 0) + 1;
  if (delta.exampleLoaded)     s.examplesLoaded = (s.examplesLoaded || 0) + 1;

  // Min compute
  if (typeof delta.computeMs === "number" && delta.computeMs > 0) {
    s.minComputeMs = s.minComputeMs ? Math.min(s.minComputeMs, delta.computeMs) : delta.computeMs;
  }
  // Max n range
  if (typeof delta.nRange === "number") {
    s.maxNRange = Math.max(s.maxNRange || 0, delta.nRange);
  }
  // Sets
  if (delta.lang)  {
    s.langs = s.langs || [];
    if (!s.langs.includes(delta.lang)) s.langs.push(delta.lang);
  }
  if (delta.theme) {
    s.themes = s.themes || [];
    if (!s.themes.includes(delta.theme)) s.themes.push(delta.theme);
  }
  // Flags
  if (delta.randomUsed)   s.randomUsed   = true;
  if (delta.themeToggled) s.themeToggled = true;
  if (delta.shared)       s.shared       = true;

  // Check for newly unlocked
  const newly = [];
  for (const ach of ACHIEVEMENTS) {
    if (!data.unlocked.includes(ach.id) && ach.test(s)) {
      data.unlocked.push(ach.id);
      newly.push(ach);
    }
  }

  _achSave(data);
  _achSyncBadge();

  // Fire toasts (one at a time)
  newly.forEach((ach, i) => {
    setTimeout(() => _achToast(ach), i * 1800);
  });
}

function _achToast(ach) {
  const toast = document.getElementById("copy-toast");
  if (!toast) return;
  toast.textContent = `${ach.icon} Achievement unlocked: ${ach.name}!`;
  toast.classList.add("visible", "ach-toast");
  clearTimeout(toast._tid);
  toast._tid = setTimeout(() => {
    toast.classList.remove("visible", "ach-toast");
  }, 3200);
}

function _achSyncBadge() {
  const badge = document.getElementById("ach-count-badge");
  if (!badge) return;
  const data = _achLoad();
  const count = data.unlocked.length;
  badge.textContent = count;
  badge.classList.toggle("visible", count > 0);
}

function _achRender() {
  const grid = document.getElementById("ach-grid");
  const prog = document.getElementById("ach-progress");
  if (!grid) return;
  const data = _achLoad();
  grid.innerHTML = "";
  if (prog) prog.textContent = `${data.unlocked.length} / ${ACHIEVEMENTS.length}`;

  ACHIEVEMENTS.forEach(ach => {
    const unlocked = data.unlocked.includes(ach.id);
    const card = document.createElement("div");
    card.className = "ach-card " + (unlocked ? "unlocked" : "locked");
    card.innerHTML = `
      <span class="ach-card-icon">${ach.icon}</span>
      <div class="ach-card-name">${ach.name}</div>
      <div class="ach-card-desc">${unlocked ? ach.desc : "🔒 " + ach.desc}</div>
    `;
    grid.appendChild(card);
  });
}

(function _initAchievementsUI() {
  const btn      = document.getElementById("btn-achievements");
  const modal    = document.getElementById("ach-modal");
  const backdrop = document.getElementById("ach-backdrop");
  const closeBtn = document.getElementById("ach-close");

  function open() {
    _achRender();
    modal && modal.classList.add("open");
    backdrop && backdrop.classList.add("open");
    document.body.style.overflow = "hidden";
  }
  function close() {
    modal && modal.classList.remove("open");
    backdrop && backdrop.classList.remove("open");
    document.body.style.overflow = "";
  }
  if (btn)      btn.addEventListener("click", open);
  if (closeBtn) closeBtn.addEventListener("click", close);
  if (backdrop) backdrop.addEventListener("click", close);
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && modal && modal.classList.contains("open")) close();
  });
  _achSyncBadge();
})();

/* ── Hook achievement triggers into existing app actions ────────────────── */

// Track searches: wrap saveSearchToHistory (called on every search completion)
if (typeof saveSearchToHistory === "function") {
  const _origSave = saveSearchToHistory;
  saveSearchToHistory = function () {
    _origSave.apply(this, arguments);
    try {
      const computeMs = (searchMeta && searchMeta.finishedAt && searchMeta.startedAt)
        ? searchMeta.finishedAt - searchMeta.startedAt : 0;
      const nRange = (searchMeta && typeof searchMeta.nMin === "number" && typeof searchMeta.nMax === "number")
        ? Math.abs(searchMeta.nMax - searchMeta.nMin) : 0;
      _achRecord({
        searchRun: true,
        solutionsFound: (allSolutions || []).length,
        computeMs,
        nRange,
      });
    } catch {}
  };
}

// Track language changes
(function _achWatchLang() {
  const sel = document.getElementById("lang-select");
  if (!sel) return;
  sel.addEventListener("change", () => _achRecord({ lang: sel.value }));
  _achRecord({ lang: sel.value || "en" });   // record current
})();

// Track wallpaper changes
document.addEventListener("click", e => {
  const opt = e.target.closest && e.target.closest(".wp-opt");
  if (opt && opt.dataset.wp) _achRecord({ theme: opt.dataset.wp });
});

// Track theme toggle (dark/light)
(function _achWatchThemeToggle() {
  const tbtn = document.getElementById("btn-theme-toggle");
  if (!tbtn) return;
  tbtn.addEventListener("click", () => _achRecord({ themeToggled: true }));
})();

// Track share button
(function _achWatchShare() {
  const sbtn = document.getElementById("btn-share-url");
  if (!sbtn) return;
  sbtn.addEventListener("click", () => _achRecord({ shared: true }));
})();

// Track pin button
(function _achWatchPin() {
  const pbtn = document.getElementById("btn-save-search");
  if (!pbtn) return;
  pbtn.addEventListener("click", () => _achRecord({ pinnedAdd: true }));
})();

// Track example loads (delegated on the gallery grid)
(function _achWatchExamples() {
  const grid = document.getElementById("example-grid")
            || document.querySelector(".example-grid")
            || document.querySelector(".gallery-grid");
  if (!grid) return;
  grid.addEventListener("click", e => {
    if (e.target.closest(".example-card") || e.target.closest(".example-card-action")) {
      _achRecord({ exampleLoaded: true });
    }
  });
})();

/* ═══════════════════════════════════════════════════════════════════════════
   BUY ME A COFFEE  — floating button: remember if user dismissed it
   ═══════════════════════════════════════════════════════════════════════════ */
(function _initBMC() {
  const btn = document.getElementById("bmc-float");
  if (!btn) return;
  const KEY = "ecs-bmc-hidden-until";

  // If dismissed within the last 7 days, stay hidden
  const hiddenUntil = parseInt(localStorage.getItem(KEY) || "0", 10);
  if (hiddenUntil && Date.now() < hiddenUntil) {
    btn.classList.add("bmc-hidden");
  }

  const closeBtn = btn.querySelector(".bmc-close");
  if (closeBtn) {
    closeBtn.addEventListener("click", e => {
      e.preventDefault();
      e.stopPropagation();
      btn.classList.add("bmc-hidden");
      // Hide for 7 days
      localStorage.setItem(KEY, String(Date.now() + 7 * 24 * 3600 * 1000));
    });
  }
})();
