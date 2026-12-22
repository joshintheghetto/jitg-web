import { comicHref, getRandomComic } from "../../../lib/jitg";

export const GET = Run.GET(async () => {
  const comic = await getRandomComic();

  return new Response(null, {
    status: 302,
    headers: {
      Location: comicHref(comic.slug),
      "Cache-Control": "no-store",
    },
  });
});
