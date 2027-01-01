export const GET = Run.GET(() => {
  return new Response(null, {
    status: 301,
    headers: {
      Location: "/feed",
    },
  });
});
