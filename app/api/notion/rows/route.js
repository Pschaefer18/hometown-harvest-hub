import { FIELDS, parseRow } from "@/lib/plan/notionValues";
import { ownerOnly } from "@/lib/server/auth";
import { NotionError, readRows, relationTitles } from "@/lib/server/notion";

export const maxDuration = 60;

// POST { source } → { rows, complete }. Reads Notion only; saves nothing.
export const POST = ownerOnly(async (request) => {
  const { source } = await request.json().catch(() => ({}));
  if (!/^[0-9a-f-]{32,36}$/i.test(source?.id || "")) throw new NotionError("Unknown database.", 400);
  const fields = {};
  for (const { id } of FIELDS) if (typeof source.fields?.[id] === "string" && source.fields[id]) fields[id] = source.fields[id];
  if (!fields.crop || !fields.quantity) throw new NotionError("Choose the crop and quantity columns first.", 400);

  const ids = Object.values(fields);
  const { pages, complete } = await readRows(source.id, ids);
  const titles = await relationTitles(pages, ids);
  const config = { fields, basis: source.basis === "week" ? "week" : "season", defaultUnit: String(source.defaultUnit || "") };
  return Response.json({ rows: pages.map((p) => parseRow(p, config, titles)), complete });
});
