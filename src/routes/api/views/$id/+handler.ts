import "dotenv/config";

import { createHmac, randomBytes } from "node:crypto";
import { isIP } from "node:net";
import { env } from "node:process";

const API = "https://cms.jitg.net/wp-json/jitg/v1";
const COOKIE_NAME = "jitg_visitor";
const COOKIE_LIFETIME = 1800;

function hash(key: string, value: string) {
  return createHmac("sha256", key)
    .update(value)
    .digest("hex");
}

function getVisitorToken(request: Request) {
  const cookie = request.headers
    .get("cookie")
    ?.split(";")
    .map((value) => value.trim())
    .find((value) => value.startsWith(`${COOKIE_NAME}=`));

  const token = cookie?.slice(COOKIE_NAME.length + 1);

  return token && /^[a-f0-9]{64}$/.test(token)
    ? token
    : randomBytes(32).toString("hex");
}

function getNetwork(request: Request): string | null {
  if (env.VERCEL !== "1") {
    return "local-development";
  }

  const ip = (
    request.headers.get("x-vercel-forwarded-for") ??
    request.headers.get("x-forwarded-for") ??
    ""
  )
    .split(",")[0]
    .trim();

  return isIP(ip) ? ip : null;
}

function json(
  body: unknown,
  status = 200,
  headers?: HeadersInit,
) {
  const responseHeaders = new Headers(headers);

  responseHeaders.set("Cache-Control", "no-store");

  return Response.json(body, {
    status,
    headers: responseHeaders,
  });
}

export const POST = Run.POST(async (ctx) => {
  const { request, params, url } = ctx;

  if (env.JITG_RECORD_VIEWS !== "1") {
    return json({
      counted: false,
      reason: "disabled",
    });
  }

  const secret = env.JITG_VIEWS_KEY;

  if (!secret || secret.length < 32) {
    return json({ error: "View counting unavailable" }, 503);
  }

  const origin = request.headers.get("origin");
  const fetchSite = request.headers.get("sec-fetch-site");

  if (
    origin !== url.origin ||
    (fetchSite && fetchSite !== "same-origin")
  ) {
    return json({ error: "Forbidden" }, 403);
  }

  const id = Number(params.id);

  if (!Number.isSafeInteger(id) || id < 1) {
    return json({ error: "Invalid comic ID" }, 400);
  }

  const source = request.headers.get("X-JITG-View-Source");

  if (source !== "homepage" && source !== "archive") {
    return json({ error: "Invalid view source" }, 400);
  }

  const network = getNetwork(request);

  if (!network) {
    return json({ error: "Network identification unavailable" }, 503);
  }

  const visitorToken = getVisitorToken(request);

  const cookie = [
    `${COOKIE_NAME}=${visitorToken}`,
    `Max-Age=${COOKIE_LIFETIME}`,
    "Path=/api/views",
    "HttpOnly",
    "SameSite=Lax",
    ...(url.protocol === "https:" || env.VERCEL === "1"
      ? ["Secure"]
      : []),
  ].join("; ");

  const headers = new Headers({
    "Set-Cookie": cookie,
  });

  try {
    const response = await fetch(`${API}/comics/${id}/view`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json",
        "X-JITG-Views-Key": secret,
      },
      body: JSON.stringify({
        source,
        visitor: hash(secret, `visitor:${visitorToken}`),
        network: hash(secret, `network:${network}`),
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });

    if (response.status === 429) {
      const retryAfter = response.headers.get("Retry-After");

      if (retryAfter) {
        headers.set("Retry-After", retryAfter);
      }

      return json(
        { error: "Rate limit exceeded" },
        429,
        headers,
      );
    }

    if (response.status === 404) {
      return json({ error: "Comic not found" }, 404, headers);
    }

    if (!response.ok) {
      return json(
        { error: "Unable to record view" },
        502,
        headers,
      );
    }

    const result = await response.json();

    return json(result, 200, headers);
  } catch {
    return json(
      { error: "View counting unavailable" },
      502,
      headers,
    );
  }
});
