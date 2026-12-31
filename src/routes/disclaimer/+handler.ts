export const GET = Run.GET((_ctx, next) => {
  return next({
    pageTitle: "Disclaimer | Josh in the Ghetto",
  });
});
