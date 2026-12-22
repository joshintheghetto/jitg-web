import { getLatestComic, loadReader } from "../lib/jitg";

export const GET = Run.GET(async (ctx, next) => {
  const comic = await getLatestComic();
  const reader = await loadReader(comic, ctx.url);

  const response = await next({
    reader,
    pageTitle: `${comic.title} | Josh in the Ghetto`,
  });

  response.headers.set("Cache-Control", "no-store");

  return response;
});
