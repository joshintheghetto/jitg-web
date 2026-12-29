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

  const sortedStorylines = [...storylines.items].sort((a, b) => {
    if (!a.first_comic && !b.first_comic) {
      return a.id - b.id;
    }

    if (!a.first_comic) return 1;
    if (!b.first_comic) return -1;

    return (
      a.first_comic.date.localeCompare(b.first_comic.date) ||
      a.first_comic.id - b.first_comic.id
    );
  });

  return next({
    collection,
    storylines: sortedStorylines,
    pageTitle: "Archive | Josh in the Ghetto",
  });
});
