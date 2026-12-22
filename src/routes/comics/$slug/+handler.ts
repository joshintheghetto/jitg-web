import {
  comicHref,
  getComic,
  loadReader,
} from "../../../lib/jitg";

export const GET = Run.GET(async (ctx, next) => {
  const comic = await getComic(ctx.params.slug);

  if (comic.slug !== ctx.params.slug) {
    return Response.redirect(
      new URL(comicHref(comic.slug) + ctx.url.search, ctx.url),
      308,
    );
  }

  const reader = await loadReader(comic, ctx.url);

  return next({
    reader,
    pageTitle: `${comic.title} | Josh in the Ghetto`,
  });
});
