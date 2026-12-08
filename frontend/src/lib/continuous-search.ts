/** Durable, contiguous bounded searches. A request is only a disposable batch. */
export interface ExactSolution { n: string | number; x: string | number; y: string | number }
export interface SavedSearch {
  version: 1;
  id: string;
  url: string;
  meta: Record<string, unknown>;
  cursor: string | null;
  complete: boolean;
  fullBoxComplete: boolean;
  totalSolutions: string;
  batches: string;
  resultBatches: string;
  checked: string;
  candidates: string;
  heightVariables: string[];
  createdAt: number;
  updatedAt: number;
}
export interface SavedBatch {
  searchId: string;
  indexLength: number;
  index: string;
  firstSolution: string;
  solutions: ExactSolution[];
}
export type SolverEvent = Record<string, unknown> & { type: string };
const DB_NAME = "diophantix-continuous-searches";
export const RESULT_PREVIEW_SIZE = 500;
let database: Promise<IDBDatabase> | undefined;
let persistenceRequested = false;

/** Ask only after the user starts/resumes a search; denial never blocks it. */
export function requestSearchStoragePersistence() {
  if (persistenceRequested || !navigator.storage?.persist) return;
  persistenceRequested = true;
  try { void navigator.storage.persist().catch(() => {}); } catch { /* Optional persistence may be unavailable in private contexts. */ }
}

function openDatabase(): Promise<IDBDatabase> {
  if (!database) database = new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") { reject(new Error("This browser cannot save search progress. Enable browser storage or use the downloadable worker settings.")); return; }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      db.createObjectStore("searches", { keyPath: "id" }).createIndex("updatedAt", "updatedAt");
      db.createObjectStore("batches", { keyPath: ["searchId", "indexLength", "index"] });
    };
    request.onerror = () => { database = undefined; reject(request.error); };
    request.onblocked = () => { database = undefined; reject(new Error("Close other Diophantix tabs to update saved-search storage.")); };
    request.onsuccess = () => {
      request.result.onversionchange = () => { request.result.close(); database = undefined; };
      resolve(request.result);
    };
  });
  return database;
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error("Could not save search progress."));
    transaction.onabort = () => reject(transaction.error || new Error("Could not save search progress. Storage may be full."));
  });
}

function requestValue<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function createSavedSearch(url: string, meta: Record<string, unknown>): Promise<SavedSearch> {
  const saved: SavedSearch = {
    version: 1, id: crypto.randomUUID(), url, meta: { ...meta }, cursor: null,
    complete: false, fullBoxComplete: false, totalSolutions: "0", batches: "0", resultBatches: "0",
    checked: "0", candidates: "0", heightVariables: [], createdAt: Date.now(), updatedAt: Date.now(),
  };
  const db = await openDatabase();
  const transaction = db.transaction("searches", "readwrite");
  const done = transactionDone(transaction);
  transaction.objectStore("searches").add(saved);
  await done;
  return saved;
}

export async function listSavedSearches(): Promise<SavedSearch[]> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const searches: SavedSearch[] = [];
    const request = db.transaction("searches").objectStore("searches").index("updatedAt").openCursor(null, "prev");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor || searches.length >= 50) { resolve(searches); return; }
      searches.push(cursor.value as SavedSearch);
      cursor.continue();
    };
  });
}

export async function readSavedSearch(id: string): Promise<SavedSearch | undefined> {
  const db = await openDatabase();
  return requestValue(db.transaction("searches").objectStore("searches").get(id));
}

export async function readSavedBatch(id: string, index: string): Promise<SavedBatch | undefined> {
  const db = await openDatabase();
  return requestValue(db.transaction("batches").objectStore("batches").get([id, index.length, index]));
}

export async function recentSavedSolutions(id: string, resultBatches?: string): Promise<ExactSolution[]> {
  if (resultBatches === "0") return [];
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const result: ExactSolution[] = [];
    const lastIndex = resultBatches ? (BigInt(resultBatches) - 1n).toString() : undefined;
    const range = IDBKeyRange.bound([id], lastIndex ? [id, lastIndex.length, lastIndex] : [id, []]);
    const request = db.transaction("batches").objectStore("batches").openCursor(range, "prev");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor || result.length >= RESULT_PREVIEW_SIZE) { resolve(result); return; }
      const rows = (cursor.value as SavedBatch).solutions;
      result.unshift(...rows.slice(-Math.max(0, RESULT_PREVIEW_SIZE - result.length)));
      cursor.continue();
    };
  });
}

function exactCount(value: unknown, name: string): string {
  if (typeof value !== "string" || !/^\d+$/.test(value)) throw new Error(`The solver did not return an exact ${name}.`);
  return BigInt(value).toString();
}

function exactSolution(value: unknown): value is ExactSolution {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return ["n", "x", "y"].every(variable => {
    const coordinate = (value as Record<string, unknown>)[variable];
    return typeof coordinate === "number" ? Number.isSafeInteger(coordinate)
      : typeof coordinate === "string" && /^-?\d+(?:\/[1-9]\d*)?$/.test(coordinate);
  });
}

/** Both results and the next cursor become visible together, or neither does. */
export async function commitSearchBatch(saved: SavedSearch, rows: ExactSolution[], message: SolverEvent, start: SolverEvent): Promise<SavedSearch> {
  if (message.resumable !== true || message.chunk_start_cursor !== saved.cursor || start.chunk_start_cursor !== saved.cursor
      || exactCount(start.chunk_start_assignment_exact, "starting assignment") !== saved.checked
      || exactCount(message.chunk_start_assignment_exact, "starting assignment") !== saved.checked) throw new Error("The solver returned a checkpoint for a different batch. Saved progress has been kept.");
  const exhausted = message.scope_exhausted === true;
  const nextCursor = message.next_cursor;
  if (!exhausted && message.chunk_made_progress === false) throw new Error("This batch made no progress within its request budget. Saved progress has been kept; review the equation and settings before retrying.");
  if (!exhausted && (typeof nextCursor !== "string" || !nextCursor || nextCursor === saved.cursor)) throw new Error("This batch made no resumable progress. Saved progress has been kept; review the equation and settings before retrying.");
  if (exhausted && nextCursor !== null) throw new Error("The solver returned inconsistent completion information.");
  if (String(message.chunk_solutions) !== String(rows.length)) throw new Error("A result batch was incomplete. Its checkpoint has not been advanced.");
  const checked = exactCount(message.assignments_checked_exact, "assignment count");
  const candidates = exactCount(message.candidate_pairs_exact, "scope size");
  if (candidates !== exactCount(start.candidate_pairs_exact, "scope size")
      || (saved.batches !== "0" && candidates !== saved.candidates)
      || BigInt(checked) < BigInt(saved.checked) || BigInt(checked) > BigInt(candidates)
      || BigInt(exactCount(message.chunk_assignments_checked_exact, "batch assignment count")) !== BigInt(checked) - BigInt(saved.checked)
      || (exhausted && checked !== candidates)
      || (saved.cursor === null && start.coverage_from_origin !== true)) throw new Error("The solver returned inconsistent coverage information. Saved progress has been kept.");
  const validHeightVariables = (value: unknown): value is string[] => Array.isArray(value) && value.every(variable => ["n", "x", "y"].includes(variable));
  if (!validHeightVariables(start.rational_height_variables) || !validHeightVariables(message.rational_height_variables)) throw new Error("The solver did not confirm the rational-height coverage of this batch.");
  const heightVariables = [...new Set([...saved.heightVariables, ...start.rational_height_variables, ...message.rational_height_variables])];
  const earlierHeightVariables = heightVariables.filter(variable => !(message.rational_height_variables as string[]).includes(variable));
  const scope = String(message.scope || start.scope || saved.meta.scope || "")
    + (earlierHeightVariables.length ? ` Earlier batches also used height H for free rational values of ${earlierHeightVariables.join(", ")}; full coverage applies to that finite scope.` : "");
  const updated: SavedSearch = {
    ...saved, cursor: exhausted ? null : nextCursor as string, complete: exhausted,
    fullBoxComplete: exhausted && heightVariables.length === 0,
    totalSolutions: (BigInt(saved.totalSolutions) + BigInt(rows.length)).toString(),
    batches: (BigInt(saved.batches) + 1n).toString(), checked, candidates, heightVariables, updatedAt: Date.now(),
    resultBatches: (BigInt(saved.resultBatches) + (rows.length ? 1n : 0n)).toString(),
    meta: {
      ...saved.meta, scope,
      normalizedEquation: start.normalized_equation || saved.meta.normalizedEquation,
      inputNormalization: start.input_normalization ?? saved.meta.inputNormalization,
      searchComplete: exhausted, fullBoxComplete: exhausted && heightVariables.length === 0,
      assignmentsChecked: checked, candidatePairs: candidates, rationalHeightVariables: heightVariables,
      stopReason: exhausted ? undefined : message.stop_reason,
      continuous: true,
      freeSolvedCoordinate: saved.meta.freeSolvedCoordinate === true || message.free_solved_coordinate === true,
    },
  };
  const db = await openDatabase();
  const transaction = db.transaction(["searches", "batches"], "readwrite");
  let conflict = false;
  const done = transactionDone(transaction).catch(error => {
    if (conflict) throw new Error("Another tab advanced this saved search. Reload it before resuming.");
    throw error;
  });
  const store = transaction.objectStore("searches");
  const request = store.get(saved.id);
  request.onsuccess = () => {
    const current = request.result as SavedSearch | undefined;
    if (!current || current.cursor !== saved.cursor || current.batches !== saved.batches || current.complete) {
      conflict = true; transaction.abort(); return;
    }
    if (rows.length) {
      const batch: SavedBatch = { searchId: saved.id, index: saved.resultBatches, indexLength: saved.resultBatches.length, firstSolution: saved.totalSolutions, solutions: rows };
      transaction.objectStore("batches").add(batch);
    }
    store.put(updated);
  };
  await done;
  return updated;
}

export type SearchPhase = "running" | "retrying" | "paused" | "complete";
interface SearchCallbacks {
  event(message: SolverEvent): void;
  committed(saved: SavedSearch, rows: ExactSolution[]): void;
  phase(phase: SearchPhase, message: string, saved: SavedSearch): void;
}

/** The client verifies an unbroken committed chain from the initial cursor. */
export class ContinuousSearch {
  saved: SavedSearch;
  private callbacks: SearchCallbacks;
  private source: EventSource | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private watchdog: ReturnType<typeof setTimeout> | null = null;
  private running = false;
  private retries = 0;
  private committing = false;

  constructor(saved: SavedSearch, callbacks: SearchCallbacks) { this.saved = saved; this.callbacks = callbacks; }

  start() {
    if (this.running || this.committing || this.saved.complete) return;
    this.running = true;
    this.retries = 0;
    this.openBatch();
  }

  pause(message = "Paused. Every completed batch is saved; resume continues from its checkpoint.") {
    this.running = false;
    this.closeConnection();
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.callbacks.phase("paused", message, this.saved);
  }

  private closeConnection() {
    this.source?.close(); this.source = null;
    if (this.watchdog) clearTimeout(this.watchdog);
    this.watchdog = null;
  }

  private retry() {
    this.closeConnection();
    if (!this.running) return;
    // Failures change the retry delay, never how far a search may continue.
    // Saturation keeps the backoff arithmetic bounded during long outages.
    // pause() and unmount still cancel the timer and close the connection.
    this.retries = Math.min(this.retries + 1, 6);
    const delay = Math.min(30, 2 ** (this.retries - 1));
    this.callbacks.phase("retrying", `Connection interrupted. Retrying the uncommitted batch in ${delay}s; saved progress is safe.`, this.saved);
    this.timer = setTimeout(() => { this.timer = null; if (this.running) this.openBatch(); }, delay * 1000);
  }

  private openBatch() {
    if (!this.running) return;
    const url = new URL(this.saved.url, window.location.href);
    url.searchParams.set("resumable", "1");
    if (this.saved.cursor) url.searchParams.set("resume_cursor", this.saved.cursor);
    else url.searchParams.delete("resume_cursor");
    const source = new EventSource(url.toString());
    this.source = source;
    let start: SolverEvent | null = null;
    const rows: ExactSolution[] = [];
    const resetWatchdog = () => {
      if (this.watchdog) clearTimeout(this.watchdog);
      this.watchdog = setTimeout(() => { if (this.source === source) this.retry(); }, 90_000);
    };
    resetWatchdog();
    this.callbacks.phase("running", `Searching continuously — ${this.saved.totalSolutions} saved solutions.`, this.saved);
    source.onerror = () => { if (this.source === source) this.retry(); };
    source.onmessage = event => {
      if (this.source !== source) return;
      resetWatchdog();
      let message: SolverEvent;
      try {
        const parsed: unknown = JSON.parse(event.data);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) || typeof (parsed as Record<string, unknown>).type !== "string") throw new Error("Invalid event");
        message = parsed as SolverEvent;
      }
      catch { this.pause("The server returned an unreadable batch. Saved progress has been kept."); return; }
      if (message.type === "heartbeat") return;
      if (message.type === "error") { this.pause(String(message.message || "The solver rejected this search. Saved progress has been kept.")); return; }
      if (message.type === "start") {
        if (start) { this.pause("The server restarted inside a result batch. Saved progress has been kept."); return; }
        const domains = message.variable_domains as Record<string, unknown> | undefined;
        const confirmed = ["n", "x", "y"].every(variable => domains?.[variable] === url.searchParams.get(`${variable}_domain`))
          && message.coprime_nx === (url.searchParams.get("coprime_nx") === "1")
          && message.search_scope === "bounded" && message.resumable === true;
        if (!confirmed) { this.pause("The solver service needs an update before it can continue saved searches with these domains. Saved progress has been kept."); return; }
        start = message;
      }
      if (message.type === "solutions") {
        if (!start || !Array.isArray(message.data) || rows.length + message.data.length > 10_000 || !message.data.every(exactSolution)) { this.pause("The server returned an invalid result batch. Saved progress has been kept."); return; }
        rows.push(...message.data);
        return;
      }
      if (message.type === "done") {
        this.closeConnection();
        const domains = message.variable_domains as Record<string, unknown> | undefined;
        if (!["n", "x", "y"].every(variable => domains?.[variable] === url.searchParams.get(`${variable}_domain`))
            || message.coprime_nx !== (url.searchParams.get("coprime_nx") === "1") || message.search_scope !== "bounded") {
          this.pause("The solver changed the requested domains or search scope within this batch. Saved progress has been kept."); return;
        }
        if (!start || (!message.scope_exhausted && !["chunk_time", "chunk_results", "chunk_assignments"].includes(String(message.stop_reason)))) {
          this.pause("The solver could not finish this batch. Saved progress has been kept; resume to retry it."); return;
        }
        this.committing = true;
        void commitSearchBatch(this.saved, rows, message, start).then(saved => {
          this.saved = saved;
          this.committing = false;
          this.retries = 0;
          this.callbacks.committed(saved, rows);
          if (saved.complete) { this.running = false; this.callbacks.phase("complete", `${saved.fullBoxComplete ? "Range search complete" : "Finite search scope complete"} — ${saved.totalSolutions} solutions saved.`, saved); }
          else if (this.running) this.openBatch();
          else this.callbacks.phase("paused", "Paused. Every completed batch is saved; resume continues from its checkpoint.", saved);
        }).catch(error => {
          this.committing = false;
          this.pause(error instanceof Error ? error.message : "Could not save this batch. The previous checkpoint is intact.");
        });
        return;
      }
      this.callbacks.event(message);
    };
  }
}

export function workerSettings(saved: Pick<SavedSearch, "url">): string {
  const url = new URL(saved.url, "https://www.diophantix.com");
  const query = Object.fromEntries(url.searchParams);
  delete query.resumable; delete query.resume_cursor; delete query.batch_seconds; delete query.batch_assignments;
  return JSON.stringify({ version: 1, query }, null, 2);
}

export function savedBatchCSV(saved: SavedSearch, batch: SavedBatch): string {
  const quote = (value: unknown) => `"${String(value ?? "").replace(/"/g, '""')}"`;
  const meta = saved.meta;
  const domains = meta.genDomains as Record<string, unknown> | undefined;
  const header = "#,n,x,y,n_domain,x_domain,y_domain,coprime_nx,search_scope,n_min,n_max,x_min,x_max,y_min,y_max,rational_height,results_per_batch,search_complete,full_box_complete,assignments_checked,candidate_pairs,input_equation,normalized_equation\n";
  const suffix = [domains?.n, domains?.x, domains?.y, Boolean(meta.genCoprimeNX), "bounded", meta.nMin, meta.nMax, meta.genXMin, meta.genXMax, meta.genYMin, meta.genYMax, meta.genRationalHeight, meta.genSolutionLimit, saved.complete, saved.fullBoxComplete, saved.checked, saved.candidates, meta.equation, meta.normalizedEquation].map(quote).join(",");
  return header + batch.solutions.map((row, i) => `${BigInt(batch.firstSolution) + BigInt(i) + 1n},${quote(row.n)},${quote(row.x)},${quote(row.y)},${suffix}\n`).join("");
}
