import {
  comicHref,
  request,
  type Comic,
  type Collection,
} from "../../lib/jitg";

const SITE_URL = "https://jitg.net";
const FEED_URL = `${SITE_URL}/feed`;
const FEED_SIZE = 20;

type FeedComic = Comic & {
  published_at: string | null;
  updated_at: string | null;
};

function escapeXml(value: unknown): string {
  return String(value ?? "")
    .replace(
      /[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu,
      "",
    )
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function rssDate(value: string | null): string | null {
  if (!value) return null;

  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? null
    : date.toUTCString();
}

function renderItem(comic: FeedComic): string {
  const url = `${SITE_URL}${comicHref(comic.slug)}`;

  const title = comic.comic_number
    ? `#${comic.comic_number}: ${comic.title}`
    : comic.title;

  const image = comic.image
    ? `<p>
        <a href="${escapeXml(url)}">
          <img
            src="${escapeXml(comic.image.url)}"
            alt="${escapeXml(comic.image.alt_text || comic.title)}"
          />
        </a>
      </p>`
    : "";

  const description = [
    image,
    comic.description || "",
    `<p><a href="${escapeXml(url)}">Read and discuss this comic</a>.</p>`,
  ].join("\n");

  const published = rssDate(comic.published_at);

  return `
    <item>
      <title>${escapeXml(title)}</title>
      <link>${escapeXml(url)}</link>
      <guid isPermaLink="false">urn:jitg:comic:${comic.id}</guid>
      ${published ? `<pubDate>${published}</pubDate>` : ""}
      ${
        comic.storyline
          ? `<category>${escapeXml(comic.storyline.name)}</category>`
          : ""
      }
      <description>${escapeXml(description)}</description>
    </item>`;
}

export const GET = Run.GET(async () => {
  const collection = await request<Collection<FeedComic>>(
    `/comics?page=1&per_page=${FEED_SIZE}&order=DESC`,
  );

  const comics = collection.items.filter(
    (comic) => comic.status === "publish",
  );

  const copyrightYear = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto",
    year: "numeric",
  }).format(new Date());

  const latestPublication = rssDate(
    comics[0]?.published_at ?? null,
  );

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"
  xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Josh in the Ghetto</title>
    <link>${SITE_URL}</link>
    <description>A sprite-based webcomic by Catie Lanier.</description>
    <language>en</language>
    <copyright>${escapeXml(
      `All material except that belonging to respective copyright holders, © Catie Lanier, 2005–${copyrightYear}.`,
    )}</copyright>

    <atom:link
      href="${FEED_URL}"
      rel="self"
      type="application/rss+xml"
    />

    ${
      latestPublication
        ? `<lastBuildDate>${latestPublication}</lastBuildDate>`
        : ""
    }

    <image>
      <url>${SITE_URL}/images/favicon.png</url>
      <title>Josh in the Ghetto</title>
      <link>${SITE_URL}</link>
    </image>

    ${comics.map(renderItem).join("\n")}
  </channel>
</rss>`;

  return new Response(xml, {
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
});
