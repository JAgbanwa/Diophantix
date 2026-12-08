"use client";

import { useState } from "react";
import { readSavedBatch, savedBatchCSV, workerSettings, type SavedSearch } from "@/lib/continuous-search";

export function downloadText(contents: string, name: string, type = "application/json") {
  const url = URL.createObjectURL(new Blob([contents], { type }));
  const anchor = document.createElement("a");
  anchor.href = url; anchor.download = name; anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

interface FileWriter { write(data: string): Promise<void>; close(): Promise<void>; abort(): Promise<void> }
interface SaveFileWindow extends Window {
  showSaveFilePicker?: (options: Record<string, unknown>) => Promise<{ createWritable(): Promise<FileWriter> }>;
}

export default function ContinuousSearchPanel({ saved, searches, isRunning, onOpen, onResume, onError }: {
  saved: SavedSearch;
  searches: SavedSearch[];
  isRunning: boolean;
  onOpen(id: string): void;
  onResume(): void;
  onError(message: string): void;
}) {
  const [exporting, setExporting] = useState(false);
  const [page, setPage] = useState("1");
  const [exportNote, setExportNote] = useState("");
  const lastPage = BigInt(saved.resultBatches);
  const pageNumber = /^\d+$/.test(page) ? BigInt(page) : 0n;
  const canExportPage = pageNumber >= 1n && pageNumber <= lastPage;

  async function exportPage() {
    if (!canExportPage) return;
    try {
      const batch = await readSavedBatch(saved.id, (pageNumber - 1n).toString());
      if (!batch) throw new Error("This saved result batch could not be read.");
      downloadText(savedBatchCSV(saved, batch), `diophantix-results-${pageNumber}-of-${saved.resultBatches}.csv`, "text/csv");
    } catch (error) { onError(error instanceof Error ? error.message : "Could not export this result batch."); }
  }

  async function exportAll() {
    const picker = (window as SaveFileWindow).showSaveFilePicker;
    if (!picker) {
      setExportNote("This browser downloads one saved result batch at a time. Use the batch number below to export every batch; each CSV includes its original row numbers and coverage.");
      return;
    }
    let writer: FileWriter | undefined;
    setExporting(true);
    try {
      const handle = await picker.call(window, { suggestedName: "diophantix-all-saved-results.csv", types: [{ description: "CSV results", accept: { "text/csv": [".csv"] } }] });
      writer = await handle.createWritable();
      // Capture the current batch count: a continuing search cannot extend this export forever.
      for (let index = 0n; index < lastPage; index++) {
        const batch = await readSavedBatch(saved.id, index.toString());
        if (!batch) throw new Error("A saved batch could not be read. The export has not been completed.");
        const csv = savedBatchCSV(saved, batch);
        await writer.write(index === 0n ? csv : csv.slice(csv.indexOf("\n") + 1));
      }
      await writer.close(); writer = undefined;
      setExportNote(`Exported all ${saved.totalSolutions} solutions saved when the export started.`);
    } catch (error) {
      if (writer) await writer.abort().catch(() => {});
      if (!(error instanceof DOMException && error.name === "AbortError")) onError(error instanceof Error ? error.message : "Could not export saved results.");
    } finally { setExporting(false); }
  }

  return (
    <section className="continuous-search-panel" aria-label="Saved continuous search">
      <div className="continuous-search-heading">
        <strong>{saved.complete ? "Saved range search" : "Continuous range search"}</strong>
        {!saved.complete && <button className="btn btn-primary btn-sm" type="button" disabled={isRunning} onClick={onResume}>Resume saved search</button>}
      </div>
      <p className="continuous-search-equation">{String(saved.meta.equation || "")}</p>
      <p><strong>{BigInt(saved.totalSolutions).toLocaleString()}</strong> saved solutions · <strong>{BigInt(saved.checked).toLocaleString()}</strong> committed assignments{saved.candidates !== "0" ? ` of ${BigInt(saved.candidates).toLocaleString()}` : ""} · {BigInt(saved.batches).toLocaleString()} completed batches.</p>
      <p className="hint">Request time and result budgets apply to each batch. The next batch continues automatically, with no total runtime or result cap. Small coordinates are searched first; very large ranges can still require impractical amounts of computing time.</p>
      <p className="hint">Keep this tab open to compute. Pause, a lost connection, or a reload preserves completed batches in this browser. Resume rechecks any unfinished batch. Clearing site data removes saved work; browser storage can be full or evicted if persistent storage is not granted. Worker settings start a new search from the beginning with the same equation and ranges; they do not transfer this browser’s checkpoint or results. The repository’s command-line worker can run without the browser.</p>
      {searches.length > 1 && <label className="continuous-search-picker">Recent saved search
        <select aria-label="Open saved search" className="mode-select" disabled={isRunning} value={saved.id} onChange={event => onOpen(event.target.value)}>
          {searches.map(search => <option key={search.id} value={search.id}>{String(search.meta.equation).slice(0, 90)} · {search.totalSolutions} saved · {new Date(search.updatedAt).toLocaleString()}</option>)}
        </select>
      </label>}
      <div className="btn-row">
        <button className="btn btn-ghost btn-sm" type="button" onClick={() => downloadText(workerSettings(saved), "diophantix-worker-settings.json")}>Download worker settings</button>
        {lastPage > 0n && <button className="btn btn-ghost btn-sm" type="button" disabled={exporting} onClick={() => void exportAll()}>{exporting ? "Exporting saved results…" : "Export all saved CSV"}</button>}
      </div>
      {lastPage > 0n && <div className="continuous-export-pages">
        <label htmlFor="saved-result-batch">Saved result batch</label>
        <button className="btn btn-ghost btn-sm" type="button" aria-label="Previous saved result batch" disabled={pageNumber <= 1n} onClick={() => setPage((pageNumber - 1n).toString())}>←</button>
        <input id="saved-result-batch" className="num-input" type="text" inputMode="numeric" value={page} onChange={event => setPage(event.target.value)} />
        <span>of {saved.resultBatches}</span>
        <button className="btn btn-ghost btn-sm" type="button" aria-label="Next saved result batch" disabled={pageNumber >= lastPage} onClick={() => setPage((pageNumber + 1n).toString())}>→</button>
        <button className="btn btn-ghost btn-sm" type="button" disabled={!canExportPage} onClick={() => void exportPage()}>Download batch CSV</button>
      </div>}
      {exportNote && <p className="hint" role="status">{exportNote}</p>}
    </section>
  );
}
