import * as vscode from "vscode";
import {
  buildRequest,
  findRequestAt,
  formatRunResult,
  parseHttpFile,
  toCurl,
  type ResolvedRequest,
  type RunResult,
} from "./http";
import { LicenseManager } from "./license";

const HISTORY_KEY = "apideck-runner.history";
const MAX_HISTORY = 20;
const MAX_BODY_PREVIEW = 100_000;

interface HistoryEntry {
  method: string;
  url: string;
  status: number;
  elapsedMs: number;
  at: string;
}

type FetchFn = typeof fetch;

async function executeRequest(
  req: ResolvedRequest,
  fetchFn: FetchFn = fetch
): Promise<RunResult> {
  const headers: Record<string, string> = {};
  for (const h of req.headers) headers[h.name] = h.value;
  const started = Date.now();
  const res = await fetchFn(req.url, {
    method: req.method,
    headers,
    body: req.body,
    signal: AbortSignal.timeout(30_000),
  });
  const text = await res.text();
  const elapsedMs = Date.now() - started;
  const responseHeaders: Record<string, string> = {};
  res.headers.forEach((value, key) => {
    responseHeaders[key] = value;
  });
  const body =
    text.length > MAX_BODY_PREVIEW
      ? text.slice(0, MAX_BODY_PREVIEW) + `\n... (truncated, ${text.length} chars total)`
      : text;
  return {
    method: req.method,
    url: req.url,
    status: res.status,
    statusText: res.statusText,
    headers: responseHeaders,
    body,
    elapsedMs,
  };
}

export function activate(context: vscode.ExtensionContext): void {
  const license = new LicenseManager(
    {
      get: (key) => context.secrets.get(key),
      store: (key, value) => context.secrets.store(key, value),
      delete: (key) => context.secrets.delete(key),
    },
    () => vscode.workspace.getConfiguration("apideck-runner").get<string>("gumroadProductId", ""),
    fetch,
    () => vscode.workspace.getConfiguration("apideck-runner").get<string>("allAccessProductId", "")
  );

  const statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  statusBar.command = "apideck-runner.showLicenseStatus";
  context.subscriptions.push(statusBar);

  const refreshStatusBar = async (): Promise<void> => {
    statusBar.text = (await license.isPro()) ? "$(key) ApiDeck Pro" : "$(key) ApiDeck Free";
    statusBar.tooltip = "ApiDeck license status";
    statusBar.show();
  };
  void refreshStatusBar();
  void license.recheckStored().then(refreshStatusBar, refreshStatusBar);

  const promptUpgrade = async (reason: string): Promise<void> => {
    const purchase = await vscode.window.showWarningMessage(reason, "Buy Pro", "Enter License Key");
    if (purchase === "Buy Pro") {
      await vscode.commands.executeCommand("apideck-runner.openPurchasePage");
    } else if (purchase === "Enter License Key") {
      await vscode.commands.executeCommand("apideck-runner.activateLicense");
    }
  };

  const requirePro = async (feature: string): Promise<boolean> => {
    if (await license.isPro()) return true;
    await promptUpgrade(`${feature} is a Pro feature.`);
    return false;
  };

  const recordHistory = async (entry: HistoryEntry): Promise<void> => {
    const history = context.globalState.get<HistoryEntry[]>(HISTORY_KEY, []);
    await context.globalState.update(HISTORY_KEY, [entry, ...history].slice(0, MAX_HISTORY));
  };

  const openPreview = async (content: string, language = "plaintext"): Promise<void> => {
    const doc = await vscode.workspace.openTextDocument({ content, language });
    await vscode.window.showTextDocument(doc, { preview: true });
  };

  const runResolved = async (req: ResolvedRequest): Promise<RunResult | undefined> => {
    if (req.missingVariables.length > 0) {
      void vscode.window.showWarningMessage(
        `Unresolved variable(s): ${req.missingVariables.join(", ")}. Sending as-is.`
      );
    }
    try {
      const result = await vscode.window.withProgress(
        { location: vscode.ProgressLocation.Notification, title: `ApiDeck: ${req.method} ${req.url}`, cancellable: false },
        () => executeRequest(req)
      );
      await recordHistory({
        method: result.method,
        url: result.url,
        status: result.status,
        elapsedMs: result.elapsedMs,
        at: new Date().toISOString(),
      });
      return result;
    } catch (err) {
      void vscode.window.showErrorMessage(
        `Request failed: ${err instanceof Error ? err.message : String(err)}`
      );
      return undefined;
    }
  };

  const activeParsed = () => {
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
      void vscode.window.showErrorMessage("Open a .http file first.");
      return undefined;
    }
    const parsed = parseHttpFile(editor.document.getText());
    if (parsed.requests.length === 0) {
      void vscode.window.showErrorMessage("No HTTP requests found in this file.");
      return undefined;
    }
    return { editor, parsed };
  };

  context.subscriptions.push(
    vscode.commands.registerCommand("apideck-runner.runRequest", async () => {
      const got = activeParsed();
      if (!got) return;
      const request = findRequestAt(got.parsed, got.editor.selection.active.line);
      if (!request) {
        void vscode.window.showErrorMessage("Place the cursor inside a request block first.");
        return;
      }
      const result = await runResolved(buildRequest(request, got.parsed.variables));
      if (result) await openPreview(formatRunResult(result));
    }),
    vscode.commands.registerCommand("apideck-runner.runAll", async () => {
      if (!(await requirePro("Running all requests"))) return;
      const got = activeParsed();
      if (!got) return;
      const confirmed = await vscode.window.showWarningMessage(
        `Send all ${got.parsed.requests.length} request(s) in this file?`,
        { modal: true },
        "Send all"
      );
      if (confirmed !== "Send all") return;
      const sections: string[] = [];
      for (const request of got.parsed.requests) {
        const result = await runResolved(buildRequest(request, got.parsed.variables));
        if (result) sections.push(formatRunResult(result), "\n================\n");
      }
      if (sections.length) await openPreview(sections.join("\n"));
    }),
    vscode.commands.registerCommand("apideck-runner.exportCurl", async () => {
      if (!(await requirePro("cURL export"))) return;
      const got = activeParsed();
      if (!got) return;
      const request = findRequestAt(got.parsed, got.editor.selection.active.line);
      const targets = request ? [request] : got.parsed.requests;
      const lines: string[] = [];
      for (const r of targets) {
        if (r.title || r.name) lines.push(`# ${r.title ?? r.name}`);
        lines.push(toCurl(buildRequest(r, got.parsed.variables)), "");
      }
      await openPreview(lines.join("\n") + "\n", "shellscript");
    }),
    vscode.commands.registerCommand("apideck-runner.showHistory", async () => {
      if (!(await requirePro("Run history"))) return;
      const history = context.globalState.get<HistoryEntry[]>(HISTORY_KEY, []);
      if (history.length === 0) {
        void vscode.window.showInformationMessage("No requests have been run yet.");
        return;
      }
      const lines = history.map(
        (h, i) => `#${i + 1} ${h.at}  ${h.method} ${h.url}  -> ${h.status} (${h.elapsedMs} ms)`
      );
      await openPreview(lines.join("\n") + "\n");
    }),
    vscode.commands.registerCommand("apideck-runner.openPurchasePage", async () => {
      const url = vscode.workspace.getConfiguration("apideck-runner").get<string>("purchaseUrl", "").trim();
      if (!url) {
        void vscode.window.showWarningMessage(
          "The purchase URL is not configured yet. Set apideck-runner.purchaseUrl (see LAUNCH_CHECKLIST.md)."
        );
        return;
      }
      await vscode.env.openExternal(vscode.Uri.parse(url));
    }),
    vscode.commands.registerCommand("apideck-runner.activateLicense", async () => {
      const key = await vscode.window.showInputBox({
        title: "ApiDeck Pro",
        prompt: "Paste the license key from your Gumroad receipt",
        password: true,
        ignoreFocusOut: true,
        validateInput: (value) => (value.trim() ? undefined : "License key is required."),
      });
      if (!key) return;
      const outcome = await vscode.window.withProgress(
        { location: vscode.ProgressLocation.Notification, title: "Verifying license on Gumroad...", cancellable: false },
        () => license.verify(key, true)
      );
      if (outcome.ok) {
        void vscode.window.showInformationMessage("ApiDeck Pro is activated. Thank you!");
      } else {
        void vscode.window.showErrorMessage(`Activation failed: ${outcome.reason}`);
      }
      await refreshStatusBar();
    }),
    vscode.commands.registerCommand("apideck-runner.deactivateLicense", async () => {
      await license.deactivate();
      await refreshStatusBar();
      void vscode.window.showInformationMessage("License key removed from this installation.");
    }),
    vscode.commands.registerCommand("apideck-runner.showLicenseStatus", async () => {
      if (await license.isPro()) {
        const state = await license.getState();
        void vscode.window.showInformationMessage(
          `ApiDeck Pro is active.${state ? ` Verified at ${state.verifiedAt}.` : ""}`
        );
      } else {
        await promptUpgrade("ApiDeck is running in Free mode.");
      }
    })
  );
}

export function deactivate(): void {
  // Nothing to dispose manually; SecretStorage persists the license.
}
