import { getStoryline, pageNumber } from "../../../lib/jitg";

export const GET = Run.GET(async (ctx, next) => {
  const collection = await getStoryline(
    ctx.params.slug,
    pageNumber(ctx.url),
  );

  return next({
    collection,
    storyline: collection.storyline,
    pageTitle: `${collection.storyline.name} | Josh in the Ghetto`,
  });
});
