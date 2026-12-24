// Checks that an API request comes from a signed-in, allowed Google account.
import { createRemoteJWKSet, decodeJwt, jwtVerify } from "jose";
import { ALLOWED_EMAILS } from "@/lib/config";

const PROJECT_ID = "csa-registration-1ed70";
const KEYS = createRemoteJWKSet(new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"));
const EMULATOR = process.env.NEXT_PUBLIC_EMULATOR === "1" && process.env.NODE_ENV !== "production";

async function readClaims(token) {
  if (EMULATOR) return decodeJwt(token); // emulator tokens are unsigned
  const { payload } = await jwtVerify(token, KEYS, {
    algorithms: ["RS256"],
    issuer: `https://securetoken.google.com/${PROJECT_ID}`,
    audience: PROJECT_ID,
  });
  return payload;
}

// Wraps a route handler: 401 without a valid sign-in, 403 for other accounts.
export function ownerOnly(handler) {
  return async (request) => {
    const token = /^Bearer (.+)$/.exec(request.headers.get("authorization") || "")?.[1];
    let claims;
    try {
      claims = await readClaims(token || "");
    } catch {
      return Response.json({ error: "Please sign in again." }, { status: 401 });
    }
    if (!claims.email_verified || !ALLOWED_EMAILS.includes(String(claims.email).toLowerCase())) {
      return Response.json({ error: "This account isn't allowed." }, { status: 403 });
    }
    try {
      return await handler(request);
    } catch (err) {
      if (!err.userMessage) console.error(err);
      return Response.json({ error: err.userMessage || "Something went wrong talking to Notion." }, { status: err.status || 500 });
    }
  };
}
