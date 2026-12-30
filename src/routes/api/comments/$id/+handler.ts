import "dotenv/config";

import { isIP } from "node:net";
import { env } from "node:process";

import {
  commentMessages,
  type CommentResult,
} from "../../../../lib/comments";

const API = "https://cms.jitg.net/wp-json/jitg/v1";
const MAX_BODY_SIZE = 32768;

function getVisitorIP(
  request: Request,
): string | null {
  if (env.VERCEL !== "1") {
    return "127.0.0.1";
  }

  const value =
    request.headers
      .get("x-vercel-forwarded-for")
      ?.trim() ?? "";

  return isIP(value) ? value : null;
}

function safeReturnURL(
  value: string,
  origin: string,
): URL {
  const fallback = new URL("/", origin);

  try {
    const target = new URL(value, origin);

    if (
      target.origin !== origin ||
      !(
        target.pathname === "/" ||
        /^\/comics\/[^/]+\/?$/.test(target.pathname)
      )
    ) {
      return fallback;
    }

    const search = new URLSearchParams();

    for (const key of [
      "year",
      "month",
      "comments_page",
    ]) {
      const value = target.searchParams.get(key);

      if (value && /^\d+$/.test(value)) {
        search.set(key, value);
      }
    }

    target.search = search.toString();

    return target;
  } catch {
    return fallback;
  }
}

async function readForm(
  request: Request,
): Promise<URLSearchParams> {
  const contentType =
    request.headers.get("content-type") ?? "";

  if (
    !contentType
      .toLowerCase()
      .startsWith(
        "application/x-www-form-urlencoded",
      )
  ) {
    throw new Error("Invalid content type");
  }

  const length = Number(
    request.headers.get("content-length") ?? "0",
  );

  if (length > MAX_BODY_SIZE) {
    throw new Error("Request too large");
  }

  const reader = request.body?.getReader();

  if (!reader) {
    throw new Error("Missing request body");
  }

  const decoder = new TextDecoder();
  let bytes = 0;
  let body = "";

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) {
        break;
      }

      bytes += value.byteLength;

      if (bytes > MAX_BODY_SIZE) {
        await reader.cancel();

        throw new Error("Request too large");
      }

      body += decoder.decode(value, {
        stream: true,
      });
    }

    body += decoder.decode();

    return new URLSearchParams(body);
  } finally {
    reader.releaseLock();
  }
}

export const POST = Run.POST(async (ctx) => {
  const { request, params, url } = ctx;

  const origin = request.headers.get("origin");
  const fetchSite =
    request.headers.get("sec-fetch-site");

  if (
    origin !== url.origin ||
    (fetchSite && fetchSite !== "same-origin")
  ) {
    return new Response("Forbidden", {
      status: 403,
      headers: {
        "Cache-Control": "no-store",
      },
    });
  }

  const id = Number(params.id);

  let form: URLSearchParams;

  try {
    form = await readForm(request);
  } catch {
    return Response.json(
      {
        ok: false,
        message: commentMessages.invalid,
      },
      {
        status: 400,
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  }

  const respond = (
    result: CommentResult,
    status: number,
  ) => {
    const acceptsJson = (
      request.headers.get("accept") ?? ""
    ).includes("application/json");

    if (acceptsJson) {
      return Response.json(
        {
          ok: result === "sent",
          message: commentMessages[result],
        },
        {
          status,
          headers: {
            "Cache-Control": "no-store",
          },
        },
      );
    }

    const target = safeReturnURL(
      form.get("return_to") ?? "/",
      url.origin,
    );

    target.searchParams.set(
      "comment_result",
      result,
    );

    target.hash = "#comments";

    return new Response(null, {
      status: 303,
      headers: {
        Location: target.toString(),
        "Cache-Control": "no-store",
      },
    });
  };

  if (!Number.isSafeInteger(id) || id < 1) {
    return respond("invalid", 400);
  }

  const secret = env.JITG_COMMENTS_KEY;

  if (!secret || secret.length < 32) {
    return respond("unavailable", 503);
  }

  const ip = getVisitorIP(request);

  if (!ip) {
    return respond("unavailable", 503);
  }

  const name = form.get("name")?.trim() ?? "";
  const email = form.get("email")?.trim() ?? "";
  const body = form.get("body")?.trim() ?? "";
  const website = form.get("website") ?? "";

  const parentId = Number(
    form.get("parent_id") ?? "0",
  );

  if (
    !name ||
    name.length > 80 ||
    !body ||
    body.length > 2000 ||
    Buffer.byteLength(email, "utf8") > 100 ||
    !Number.isSafeInteger(parentId) ||
    parentId < 0
  ) {
    return respond("invalid", 400);
  }

  try {
    const response = await fetch(
      `${API}/comics/${id}/comments`,
      {
        method: "POST",

        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          "X-JITG-Comments-Key": secret,
        },

        body: JSON.stringify({
          name,
          email,
          body,
          website,
          parent_id: parentId,
          ip,
        }),

        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(8000),
      },
    );

    switch (response.status) {
      case 202:
        return respond("sent", 202);

      case 400:
      case 422:
        return respond("invalid", 400);

      case 403:
      case 404:
        return respond("closed", response.status);

      case 409:
        return respond("duplicate", 409);

      case 429:
        return respond("rate", 429);

      default:
        return respond("unavailable", 503);
    }
  } catch {
    return respond("unavailable", 503);
  }
});
