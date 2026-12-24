import { ownerOnly } from "@/lib/server/auth";
import { findByLink, listDataSources } from "@/lib/server/notion";

export const maxDuration = 60;

// GET /api/notion/sources          → databases shared with the connection
// GET /api/notion/sources?link=... → the database at a pasted Notion link
export const GET = ownerOnly(async (request) => {
  const link = new URL(request.url).searchParams.get("link");
  return Response.json({ sources: link ? await findByLink(link) : await listDataSources() });
});
