import {
  getComics,
  getStorylines,
  pageNumber,
} from "../../lib/jitg";

export const GET = Run.GET(async (ctx, next) => {
  const [collection, storylines] = await Promise.all([
    getComics(pageNumber(ctx.url)),
    getStorylines(),
  ]);

  return next({
    collection,
    storylines: storylines.items,
    pageTitle: "Archive | Josh in the Ghetto",
  });
});
