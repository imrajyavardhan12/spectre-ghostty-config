"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  BookOpen,
  Check,
  Download,
  Ellipsis,
  FileUp,
  GitBranch,
  Ghost,
  Layers,
  Loader2,
  Palette,
  Redo2,
  RotateCcw,
  Search,
  Undo2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useConfigStore } from "@/lib/store/config-store";
import { describeResetEntries, type ResetEntry } from "@/lib/utils/reset-scope";
import { useToastStore } from "@/lib/store/toast-store";
import { useCanRedo, useCanUndo, useHistoryStore } from "@/lib/store/history-store";
import { ImportReviewDialog } from "@/components/editor/ImportReviewDialog";
import { PresetsDialog } from "@/components/editor/PresetsDialog";
import { configValuesEqual } from "@/lib/utils/config-normalization";
import { registerEditorActions } from "@/lib/editor-actions";
import { restoreFocus } from "@/lib/utils/restore-focus";
import { ResetDialog } from "@/components/editor/ResetDialog";
import { allOptions } from "@/data/ghostty-options";
import { TABLET_QUERY, useMediaQuery, WIDE_QUERY } from "@/lib/hooks/use-media-query";
import {
  ImportFileCoordinator,
  type PendingImportFile,
} from "@/lib/utils/config-import-coordinator";
import type { ConfigValues } from "@/lib/schema/types";
import { SPECTRE_VERSION } from "@/lib/version";
import { downloadConfigFile } from "@/lib/utils/download-config";

const GITHUB_URL = "https://github.com/imrajyavardhan12/spectre-ghostty-config";
const GHOSTTY_DOCS_URL = "https://ghostty.org/docs/config";

/** CommandSearch listens for ⌘K on the document. */
function openCommandSearch(event: React.MouseEvent<HTMLButtonElement>) {
  // Safari doesn't focus a button on click, and the palette gives focus back to whatever had it.
  event.currentTarget.focus();
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "k", metaKey: true, bubbles: true }));
}

/** An icon-only control; universal actions get a tooltip and an aria-label instead of a visible label. */
function IconAction({ label, children }: { label: string; children: React.ReactElement }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side="bottom">
        <p>{label}</p>
      </TooltipContent>
    </Tooltip>
  );
}

function describeConfigCount(): string {
  const count = Object.keys(useConfigStore.getState().config).length;
  return count === 0 ? "no settings" : `${count} ${count === 1 ? "setting" : "settings"}`;
}

export function Header() {
  // Use selectors to properly subscribe to config changes
  const config = useConfigStore((state) => state.config);
  const exportConfig = useConfigStore((state) => state.exportConfig);
  const undo = useConfigStore((state) => state.undo);
  const redo = useConfigStore((state) => state.redo);
  const canUndo = useCanUndo();
  const canRedo = useCanRedo();
  const [historyMessage, setHistoryMessage] = useState("");
  const modifiedCount = Object.keys(config).length;
  const [exportState, setExportState] = useState<"idle" | "success">("idle");
  const [importState, setImportState] = useState<"idle" | "loading" | "success">("idle");
  const [importStatusMessage, setImportStatusMessage] = useState("");
  const [importErrorMessage, setImportErrorMessage] = useState("");
  const [pendingImport, setPendingImport] = useState<PendingImportFile | null>(null);
  // Set when import starts from the search palette; otherwise the Import button gets focus back.
  const importOpenerRef = useRef<HTMLElement | null>(null);
  const moreButtonRef = useRef<HTMLButtonElement>(null);
  const router = useRouter();
  const [resetOpen, setResetOpen] = useState(false);
  // Taken when the dialog opens, so it still lists them while it fades out after a reset.
  const [resetEntries, setResetEntries] = useState<ResetEntry[]>([]);
  const [presetsOpen, setPresetsOpen] = useState(false);
  const presetsReturnRef = useRef<HTMLElement | null>(null);
  // Actions that don't fit the header at this width move into the overflow menu.
  const isWide = useMediaQuery(WIDE_QUERY);
  const isTablet = useMediaQuery(TABLET_QUERY);
  const importFeedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const exportFeedbackTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const importCoordinatorRef = useRef<ImportFileCoordinator | null>(null);

  const clearImportFeedbackTimer = () => {
    if (importFeedbackTimerRef.current !== null) {
      clearTimeout(importFeedbackTimerRef.current);
      importFeedbackTimerRef.current = null;
    }
  };

  const announceHistory = useCallback((message: string) => {
    setHistoryMessage(message);
  }, []);

  const handleUndo = useCallback(() => {
    if (useHistoryStore.getState().past.length === 0) {
      announceHistory("Nothing to undo.");
      return;
    }
    undo();
    announceHistory(`Undid change (${describeConfigCount()}).`);
  }, [undo, announceHistory]);

  const handleRedo = useCallback(() => {
    if (useHistoryStore.getState().future.length === 0) {
      announceHistory("Nothing to redo.");
      return;
    }
    redo();
    announceHistory(`Redid change (${describeConfigCount()}).`);
  }, [redo, announceHistory]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      // Native text undo wins inside editable fields; store history applies
      // everywhere else. This precedence is intentional and documented.
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) {
        return;
      }
      if (!event.metaKey && !event.ctrlKey) return;
      const key = event.key.toLowerCase();
      if (key === "z" && !event.shiftKey) {
        event.preventDefault();
        handleUndo();
      } else if ((key === "z" && event.shiftKey) || key === "y") {
        event.preventDefault();
        handleRedo();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [handleUndo, handleRedo]);

  useEffect(() => {
    const coordinator = new ImportFileCoordinator({
      getCurrentSettingCount: () =>
        Object.keys(useConfigStore.getState().config).length,
      onStart: () => {
        if (importFeedbackTimerRef.current !== null) {
          clearTimeout(importFeedbackTimerRef.current);
          importFeedbackTimerRef.current = null;
        }
        setPendingImport(null);
        setImportStatusMessage("");
        setImportErrorMessage("");
        setImportState("loading");
      },
      onSuccess: (pending) => {
        setPendingImport(pending);
        setImportState("idle");
      },
      onError: (error) => {
        setImportErrorMessage(error.message);
        setImportState("idle");
      },
    });
    importCoordinatorRef.current = coordinator;

    return () => {
      coordinator.cancel();
      importCoordinatorRef.current = null;
      if (importFeedbackTimerRef.current !== null) {
        clearTimeout(importFeedbackTimerRef.current);
      }
      clearTimeout(exportFeedbackTimerRef.current);
    };
  }, []);

  const handleExport = () => {
    downloadConfigFile(exportConfig());
    setExportState("success");
    clearTimeout(exportFeedbackTimerRef.current);
    exportFeedbackTimerRef.current = setTimeout(() => setExportState("idle"), 2000);
  };

  const handleImport = (opener: HTMLElement | null) => {
    importOpenerRef.current = opener;
    const input = document.createElement("input");
    input.type = "file";
    input.onchange = (event) => {
      const file = (event.target as HTMLInputElement).files?.[0];
      if (file) void importCoordinatorRef.current?.select(file);
    };
    input.click();
  };

  const restoreImportFocus = () => {
    // Below the wide breakpoint Import is in the overflow menu, so its button is marked as a fallback too.
    setTimeout(() => restoreFocus(importOpenerRef.current, "import"), 0);
  };

  const openReset = () => {
    setResetEntries(describeResetEntries(config, Object.keys(config)));
    setResetOpen(true);
  };

  const handleConfirmReset = () => {
    const count = resetEntries.length;
    // Reset what the dialog listed, even if the config moved while it was open.
    const changed = useConfigStore.getState().resetValues(resetEntries.map((entry) => entry.key));
    setResetOpen(false);
    if (changed) useToastStore.getState().show(`Reset ${count} ${count === 1 ? "setting" : "settings"}`);
  };

  const openPresets = (returnFocusTo: HTMLElement | null) => {
    presetsReturnRef.current = returnFocusTo;
    setPresetsOpen(true);
  };

  // The search palette offers the same actions; it runs them through this registry.
  useEffect(
    () =>
      registerEditorActions({
        export: () => handleExport(),
        import: handleImport,
        presets: openPresets,
        themes: () => router.push("/themes"),
      })
  );

  const transientIcon = (state: "idle" | "loading" | "success", idle: React.ReactNode) =>
    state === "loading" ? (
      <Loader2 className="animate-spin" />
    ) : state === "success" ? (
      <Check className="text-success" />
    ) : (
      idle
    );

  const closeImportReview = () => {
    setPendingImport(null);
    restoreImportFocus();
  };

  const handleConfirmImport = (candidate: ConfigValues) => {
    const resultingCount = pendingImport?.analysis.summary.resultingSettingCount ?? 0;
    const skippedCount = pendingImport?.analysis.summary.skippedLineCount ?? 0;
    const before = useConfigStore.getState().config;
    useConfigStore.getState().applyImportedCandidate(candidate);
    if (!configValuesEqual(before, useConfigStore.getState().config)) {
      useToastStore.getState().show(
        `Imported ${resultingCount} ${resultingCount === 1 ? "setting" : "settings"}${
          skippedCount > 0 ? ` · ${skippedCount} ${skippedCount === 1 ? "line" : "lines"} skipped` : ""
        }`,
        "success"
      );
    }
    setPendingImport(null);
    setImportErrorMessage("");
    setImportState("success");
    const resultMessage = resultingCount === 0
      ? "Imported configuration defaults"
      : `Imported ${resultingCount} ${resultingCount === 1 ? "setting" : "settings"}`;
    const skippedMessage = skippedCount > 0
      ? ` and skipped ${skippedCount} ${skippedCount === 1 ? "line" : "lines"}`
      : "";
    setImportStatusMessage(`${resultMessage}${skippedMessage}.`);
    restoreImportFocus();
    clearImportFeedbackTimer();
    importFeedbackTimerRef.current = setTimeout(() => {
      setImportState("idle");
      setImportStatusMessage("");
      importFeedbackTimerRef.current = null;
    }, 2000);
  };

  return (
    <header className="sticky top-0 z-50 w-full border-b border-border bg-background">
      <TooltipProvider>
        <div className="flex h-14 w-full items-center gap-3 px-4">
          <Link
            href="/"
            className="flex shrink-0 items-center gap-2 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            <Ghost className="size-5 text-primary" aria-hidden="true" />
            <span className="sr-only text-[15px] font-semibold tracking-tight min-[360px]:not-sr-only">
              Spectre
            </span>
            <span className="hidden font-mono text-[11px] text-subtle-foreground xl:inline">
              v{SPECTRE_VERSION}
            </span>
          </Link>

          <button
            type="button"
            data-focus-fallback="search"
            onClick={openCommandSearch}
            className="hidden h-8 w-full max-w-72 min-w-0 items-center gap-2 rounded-md border border-input bg-field px-2.5 text-[13px] text-subtle-foreground transition-colors hover:border-border-strong hover:text-muted-foreground md:flex xl:ml-6 xl:max-w-sm"
          >
            <Search className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="flex-1 truncate text-left">
              <span className="xl:hidden">Search options</span>
              <span className="hidden xl:inline">Search {allOptions.length} options</span>
            </span>
            <Kbd variant="hint">⌘K</Kbd>
          </button>

          <div className="ml-auto flex items-center gap-1">
            <IconAction label="Search settings">
              <Button variant="ghost" size="icon" data-focus-fallback="search" onClick={openCommandSearch} aria-label="Search settings" className="md:hidden">
                <Search />
              </Button>
            </IconAction>

            {modifiedCount > 0 && (
              <span className="mr-1 hidden h-7 items-center gap-1.5 rounded-full bg-accent px-2.5 text-xs font-medium text-accent-foreground sm:inline-flex">
                <span className="size-1.5 rounded-full bg-primary" aria-hidden="true" />
                {modifiedCount} configured
              </span>
            )}

            <IconAction label="Undo">
              <Button variant="ghost" size="icon" onClick={handleUndo} aria-label="Undo" disabled={!canUndo} className="md:size-8">
                <Undo2 />
              </Button>
            </IconAction>
            <IconAction label="Redo">
              <Button variant="ghost" size="icon" onClick={handleRedo} aria-label="Redo" disabled={!canRedo} className="md:size-8">
                <Redo2 />
              </Button>
            </IconAction>

            <div className="mx-1.5 hidden h-5 w-px bg-border xl:block" aria-hidden="true" />

            <Button
              variant="ghost"
              size="sm"
              onClick={(event) => openPresets(event.currentTarget)}
              aria-label="Configuration presets"
              className="hidden xl:inline-flex"
            >
              <Layers />
              Presets
            </Button>
            <Button variant="ghost" size="sm" asChild className="hidden xl:inline-flex">
              <Link href="/themes" aria-label="Browse themes">
                <Palette />
                Themes
              </Link>
            </Button>

            <div className="mx-1.5 hidden h-5 w-px bg-border xl:block" aria-hidden="true" />

            <Button
              data-focus-fallback="import"
              variant="outline"
              size="sm"
              onClick={() => handleImport(null)}
              aria-label="Import config"
              className="hidden xl:inline-flex"
            >
              {transientIcon(importState, <FileUp />)}
              Import
            </Button>
            <Button
              size="sm"
              onClick={handleExport}
              aria-label="Export config"
              className="ml-1 hidden md:inline-flex"
            >
              {transientIcon(exportState, <Download />)}
              Export
            </Button>

            {/* Non-modal: the page stays in the accessibility tree and scrollable while it is open. */}
            <DropdownMenu modal={false}>
              <IconAction label="More actions">
                <DropdownMenuTrigger asChild>
                  <Button ref={moreButtonRef} data-focus-fallback="import" variant="ghost" size="icon" aria-label="More actions" className="ml-1 md:size-8">
                    <Ellipsis />
                  </Button>
                </DropdownMenuTrigger>
              </IconAction>
              <DropdownMenuContent align="end">
                {!isWide && (
                  <>
                    <DropdownMenuItem onSelect={() => openPresets(moreButtonRef.current)}>
                      <Layers />
                      Presets
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <Link href="/themes">
                        <Palette />
                        Browse themes
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => handleImport(null)}>
                      <FileUp />
                      Import config…
                    </DropdownMenuItem>
                    {!isTablet && (
                      <DropdownMenuItem onSelect={handleExport}>
                        <Download />
                        Export config
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuSeparator />
                  </>
                )}
                <DropdownMenuItem asChild>
                  <a href={GHOSTTY_DOCS_URL} target="_blank" rel="noopener noreferrer">
                    <BookOpen />
                    <span className="flex-1">Ghostty docs</span>
                    <ArrowUpRight className="size-3.5" />
                  </a>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer">
                    <GitBranch />
                    <span className="flex-1">Source on GitHub</span>
                    <ArrowUpRight className="size-3.5" />
                  </a>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onSelect={openReset} disabled={modifiedCount === 0}>
                  <RotateCcw />
                  Reset all settings
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </TooltipProvider>

      <ResetDialog
        open={resetOpen}
        onOpenChange={setResetOpen}
        title={`Reset all ${resetEntries.length} ${resetEntries.length === 1 ? "setting" : "settings"}?`}
        confirmLabel="Reset all"
        entries={resetEntries}
        onConfirm={handleConfirmReset}
        onCloseAutoFocus={(event) => {
          // The menu item that opened this is gone; hand focus back to the menu's button.
          event.preventDefault();
          moreButtonRef.current?.focus();
        }}
      />

      <PresetsDialog
        trigger={null}
        open={presetsOpen}
        onOpenChange={setPresetsOpen}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          restoreFocus(presetsReturnRef.current, "search");
        }}
      />

      {pendingImport && (
        <ImportReviewDialog
          open
          fileName={pendingImport.fileName}
          fileSize={pendingImport.fileSize}
          currentSettingCount={pendingImport.currentSettingCount}
          analysis={pendingImport.analysis}
          onOpenChange={(open) => {
            if (!open) closeImportReview();
          }}
          onConfirm={handleConfirmImport}
        />
      )}

      <p className="sr-only" role="status" aria-live="polite">
        {importStatusMessage}
      </p>
      <p className="sr-only" role="status" aria-live="polite">
        {historyMessage}
      </p>
      {importErrorMessage && (
        <p className="sr-only" role="alert">
          {importErrorMessage}
        </p>
      )}
    </header>
  );
}
