import {
  getPreviewComic,
  loadReader,
} from "../../../lib/jitg";

function protectPreview(
  response: Response,
): Response {
  const headers = new Headers(response.headers);

  headers.set(
    "Cache-Control",
    "private, no-store, max-age=0",
  );

  headers.set(
    "CDN-Cache-Control",
    "no-store",
  );

  headers.set(
    "Vercel-CDN-Cache-Control",
    "no-store",
  );

  headers.set(
    "X-Robots-Tag",
    "noindex, nofollow, noarchive",
  );

  headers.set(
    "Referrer-Policy",
    "no-referrer",
  );

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export const GET = Run.GET(async (ctx, next) => {
  const id = Number(ctx.params.id);
  const token = ctx.url.searchParams.get("token");

  if (
    !Number.isSafeInteger(id) ||
    id < 1 ||
    !token ||
    !/^[a-f0-9]{64}$/.test(token)
  ) {
    return protectPreview(
      new Response(
        "Invalid or expired preview link.",
        { status: 403 },
      ),
    );
  }

  try {
    const comic = await getPreviewComic(id, token);

    const reader = await loadReader(
      comic,
      ctx.url,
      true,
    );

    const response = await next({
      reader,
      pageTitle:
        `Preview: ${comic.title} | Josh in the Ghetto`,
    });

    return protectPreview(response);
  } catch (error) {
    if (error instanceof Response) {
      return protectPreview(error);
    }

    console.error("Unable to render comic preview.");

    return protectPreview(
      new Response("Comic preview unavailable.", {
        status: 502,
      }),
    );
  }
});
