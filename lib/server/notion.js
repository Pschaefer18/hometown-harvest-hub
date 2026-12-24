// Read-only Notion client. Runs on the server only, so the token stays secret.
const VERSION = "2026-12-01";
const BASE = (process.env.NODE_ENV !== "production" && process.env.NOTION_API_BASE) || "https://api.notion.com";
const GAP_MS = 350; // Notion allows about 3 requests per second
const MAX_TRIES = 5;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let nextSlot = 0;

export class NotionError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.userMessage = message;
    this.status = status;
  }
}

function explain(status, body) {
  if (status === 401) return "Notion rejected the token. Check NOTION_TOKEN.";
  if (status === 403) return "The Notion connection needs the \"Read content\" capability.";
  if (status === 404) return "Notion can't find that database. Has it been shared with the connection?";
  if (status === 429) return "Notion is limiting requests. Wait a minute and try again.";
  return `Notion error: ${body?.message || status}`;
}

async function notion(path, body) {
  const token = process.env.NOTION_TOKEN;
  if (!token) throw new NotionError("NOTION_TOKEN isn't set on the server yet.", 503);
  for (let attempt = 1; ; attempt++) {
    const wait = Math.max(0, nextSlot - Date.now());
    nextSlot = Date.now() + wait + GAP_MS;
    if (wait) await sleep(wait);
    // Every call here only reads, so retrying a POST query is safe.
    const res = await fetch(`${BASE}/v1/${path}`, {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        "Notion-Version": VERSION,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
    });
    const data = await res.json().catch(() => null);
    if (res.ok) return data;
    const retry = [429, 500, 502, 503, 504, 529].includes(res.status) && data?.code !== "public_api_request_blocked";
    if (!retry || attempt >= MAX_TRIES) throw new NotionError(explain(res.status, data), res.status === 404 ? 404 : 502);
    const seconds = Number(res.headers.get("retry-after")) || 2 ** (attempt - 1);
    if (seconds > 20) throw new NotionError(explain(429));
    await sleep(seconds * 1000 + Math.random() * 250);
  }
}

const plain = (rich) => (rich || []).map((r) => r.plain_text ?? "").join("").trim();
const summarize = (ds) => ({
  id: ds.id,
  title: plain(ds.title) || "Untitled database",
  properties: Object.entries(ds.properties || {})
    .map(([name, p]) => ({ id: p.id, name: p.name || name, type: p.type }))
    .sort((a, b) => a.name.localeCompare(b.name)),
});

// Databases shared with the connection. Notion's search can lag or miss some,
// so the settings page also accepts a pasted link (see findByLink).
export async function listDataSources() {
  const found = [];
  let cursor;
  do {
    const res = await notion("search", {
      filter: { property: "object", value: "data_source" },
      ...(cursor ? { start_cursor: cursor } : {}),
    });
    found.push(...res.results.filter((r) => r.object === "data_source" && !r.in_trash));
    cursor = res.has_more ? res.next_cursor : null;
  } while (cursor);
  return found.map(summarize).sort((a, b) => a.title.localeCompare(b.title));
}

export async function findByLink(link) {
  // The ID is the last 32 hex digits of the path; ?v= is the view, not the database.
  const id = link.split(/[?#]/)[0].replace(/-/g, "").match(/[0-9a-f]{32}(?![0-9a-f])/gi)?.pop();
  if (!id) throw new NotionError("That doesn't look like a Notion database link.", 400);
  const database = await notion(`databases/${id}`);
  const sources = [];
  for (const { id: sourceId } of database.data_sources || []) sources.push(summarize(await notion(`data_sources/${sourceId}`)));
  return sources;
}

// Property IDs arrive already URL-encoded; only escape what would break the query.
const decode = (id) => { try { return decodeURIComponent(id); } catch { return id; } };
const queryValue = (id) => id.replace(/[&#+\s]/g, encodeURIComponent);

// All rows of one data source. `complete` is false if Notion cut the results short.
export async function readRows(sourceId, propertyIds) {
  const qs = [...new Set(propertyIds)].map((id) => `filter_properties=${queryValue(id)}`).join("&");
  const pages = [];
  let complete = true;
  let cursor;
  do {
    const res = await notion(`data_sources/${sourceId}/query?${qs}`, { page_size: 100, ...(cursor ? { start_cursor: cursor } : {}) });
    pages.push(...res.results.filter((r) => r.object === "page" && !r.in_trash));
    if (res.request_status?.type === "incomplete") complete = false;
    cursor = res.has_more ? res.next_cursor : null;
  } while (cursor);
  return { pages, complete };
}

// Titles of related pages, for databases that store the crop as a relation.
export async function relationTitles(pages, propertyIds) {
  const wanted = new Set(propertyIds.map(decode));
  const ids = new Set();
  for (const page of pages) {
    for (const p of Object.values(page.properties)) {
      if (p.type === "relation" && wanted.has(decode(p.id))) p.relation.forEach((r) => ids.add(r.id));
    }
  }
  const titles = {};
  for (const id of ids) {
    try {
      const page = await notion(`pages/${id}`);
      titles[id] = plain(Object.values(page.properties).find((p) => p.type === "title")?.title);
    } catch (err) {
      if (err.status !== 404) throw err;
      throw new NotionError("A crop links to another Notion database that isn't shared with the connection. Share that one too.", 404);
    }
  }
  return titles;
}
