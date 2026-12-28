export interface HttpRequest {
  title?: string;
  name?: string;
  method: string;
  url: string;
  headers: { name: string; value: string }[];
  body: string;
  /** 0-based index of the block's first line (### separator or request line). */
  blockStart: number;
  /** 0-based index of the request line. */
  requestLine: number;
  /** 0-based index of the block's last line (inclusive). */
  endLine: number;
}

export interface ParsedHttpFile {
  variables: Map<string, string>;
  requests: HttpRequest[];
}

const REQUEST_LINE = /^\s*(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+(\S+)(?:\s+HTTP\/[\d.]+)?\s*$/i;
const VAR_LINE = /^\s*@([\w.-]+)\s*=\s*(.*)$/;
const NAME_LINE = /^\s*(?:#\s*)?@name\s+(\S+)\s*$/;

export function parseHttpFile(text: string): ParsedHttpFile {
  const variables = new Map<string, string>();
  const requests: HttpRequest[] = [];
  const lines = text.split(/\r?\n/);

  let title: string | undefined;
  let name: string | undefined;
  let method = "";
  let url = "";
  let headers: { name: string; value: string }[] = [];
  let bodyLines: string[] = [];
  let blockStart = 0;
  let requestLine = -1;
  let inBody = false;
  let lastContentLine = -1;

  const flush = (endLine: number) => {
    if (method && url) {
      requests.push({
        title,
        name,
        method: method.toUpperCase(),
        url,
        headers,
        body: bodyLines.join("\n"),
        blockStart,
        requestLine,
        endLine,
      });
    }
    title = undefined;
    name = undefined;
    method = "";
    url = "";
    headers = [];
    bodyLines = [];
    requestLine = -1;
    inBody = false;
  };

  lines.forEach((line, idx) => {
    if (line.startsWith("###")) {
      flush(Math.max(blockStart, lastContentLine));
      title = line.slice(3).trim() || undefined;
      blockStart = idx;
      lastContentLine = idx;
      return;
    }
    if (idx === 0) blockStart = 0;

    if (!method) {
      const nameMatch = NAME_LINE.exec(line);
      if (nameMatch) {
        name = nameMatch[1];
        lastContentLine = idx;
        return;
      }
      const varMatch = VAR_LINE.exec(line);
      if (varMatch) {
        variables.set(varMatch[1], varMatch[2].trim());
        lastContentLine = idx;
        return;
      }
      const reqMatch = REQUEST_LINE.exec(line);
      if (reqMatch) {
        method = reqMatch[1].toUpperCase();
        url = reqMatch[2];
        requestLine = idx;
        lastContentLine = idx;
        return;
      }
      return;
    }

    lastContentLine = idx;
    if (!inBody) {
      if (line.trim() === "") {
        inBody = true;
        return;
      }
      const colon = line.indexOf(":");
      if (colon > 0) {
        headers.push({ name: line.slice(0, colon).trim(), value: line.slice(colon + 1).trim() });
      }
      return;
    }
    bodyLines.push(line);
  });

  flush(Math.max(blockStart, lastContentLine));
  return { variables, requests };
}

export function findRequestAt(parsed: ParsedHttpFile, line: number): HttpRequest | undefined {
  return parsed.requests.find((r) => line >= r.blockStart && line <= r.endLine);
}

export function resolveVariables(
  text: string,
  variables: Map<string, string>
): { text: string; missing: string[] } {
  const missing = new Set<string>();
  const resolved = text.replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (whole, name: string) => {
    const value = variables.get(name);
    if (value === undefined) {
      missing.add(name);
      return whole;
    }
    return value;
  });
  return { text: resolved, missing: [...missing] };
}

export interface ResolvedRequest {
  method: string;
  url: string;
  headers: { name: string; value: string }[];
  body?: string;
  missingVariables: string[];
}

export function buildRequest(request: HttpRequest, variables: Map<string, string>): ResolvedRequest {
  const url = resolveVariables(request.url, variables);
  const missing = new Set<string>(url.missing);
  const headers = request.headers.map((h) => {
    const value = resolveVariables(h.value, variables);
    value.missing.forEach((m) => missing.add(m));
    return { name: h.name, value: value.text };
  });
  let body: string | undefined;
  if (request.body.trim() !== "") {
    const resolvedBody = resolveVariables(request.body, variables);
    resolvedBody.missing.forEach((m) => missing.add(m));
    body = resolvedBody.text;
  }
  return { method: request.method, url: url.text, headers, body, missingVariables: [...missing] };
}

function shellQuote(value: string): string {
  return "'" + value.replace(/'/g, "'\\''") + "'";
}

export function toCurl(request: ResolvedRequest): string {
  const parts = ["curl", "-X", request.method, shellQuote(request.url)];
  for (const h of request.headers) {
    parts.push("-H", shellQuote(`${h.name}: ${h.value}`));
  }
  if (request.body !== undefined) {
    parts.push("--data-raw", shellQuote(request.body));
  }
  return parts.join(" ");
}

export interface RunResult {
  method: string;
  url: string;
  status: number;
  statusText: string;
  headers: Record<string, string>;
  body: string;
  elapsedMs: number;
}

export function formatRunResult(result: RunResult): string {
  const lines = [
    `${result.method} ${result.url}`,
    `Status: ${result.status} ${result.statusText} (${result.elapsedMs} ms)`,
    ``,
    `--- Response headers ---`,
    ...Object.entries(result.headers).map(([k, v]) => `${k}: ${v}`),
    ``,
    `--- Body ---`,
    result.body,
    ``,
  ];
  return lines.join("\n");
}
