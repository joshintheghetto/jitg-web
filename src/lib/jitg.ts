import { loadComicComments } from "./comments";

const API = "https://cms.jitg.net/wp-json/jitg/v1";

export interface ComicReference {
  id: number;
  comic_number: number | null;
  slug: string;
  title: string;
  date: string;
}

export interface Storyline {
  id: number;
  name: string;
  slug: string;
  description: string;
  first_comic: ComicReference | null;
}

export interface Comic extends ComicReference {
  description: string;
  status: "publish" | "future" | "draft" | "pending" | "private";
  image: {
    id: number;
    url: string;
    width: number | null;
    height: number | null;
    alt_text: string;
  } | null;
  author: {
    id: number;
    name: string;
  } | null;
  storyline: Storyline | null;
  navigation: {
    first: ComicReference | null;
    previous: ComicReference | null;
    next: ComicReference | null;
    latest: ComicReference | null;
  };
}

interface CalendarItem {
  day: number;
  comic_number: number;
  title: string;
  slug: string;
}

interface CalendarResponse {
  year: number;
  month: number;
  items: CalendarItem[];
}

export interface Collection<T> {
  items: T[];
  pagination: {
    page: number;
    per_page: number;
    total: number;
    total_pages: number;
  };
}

export async function request<T>(path: string): Promise<T> {
  let response: Response;

  try {
    response = await fetch(`${API}${path}`, {
      headers: {
        Accept: "application/json",
      },
      cache: "no-store",
    });
  } catch {
    throw new Response("CMS unavailable", { status: 502 });
  }

  if (!response.ok) {
    throw new Response(
      response.status === 404 ? "Not found" : "CMS unavailable",
      {
        status: response.status === 404 ? 404 : 502,
      },
    );
  }

  return response.json() as Promise<T>;
}

export async function getPreviewComic(
  id: number,
  token: string,
): Promise<Comic> {
  let response: Response;

  try {
    response = await fetch(
      `${API}/comics/${id}/preview`,
      {
        method: "POST",
        headers: {
          Accept: "application/json",
          "X-JITG-Preview-Token": token,
        },
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(5000),
      },
    );
  } catch {
    throw new Response("CMS unavailable", {
      status: 502,
    });
  }

  if (!response.ok) {
    const forbidden =
      response.status === 401 ||
      response.status === 403 ||
      response.status === 404;

    throw new Response(
      forbidden
        ? "Invalid or expired preview link."
        : "CMS unavailable",
      {
        status: forbidden ? 403 : 502,
      },
    );
  }

  return response.json() as Promise<Comic>;
}

export const comicHref = (slug: string) =>
  `/comics/${encodeURIComponent(slug)}`;

export const storylineHref = (slug: string) =>
  `/storylines/${encodeURIComponent(slug)}`;

export const getLatestComic = () =>
  request<Comic>("/comics/latest");

export const getRandomComic = () =>
  request<Comic>("/comics/random");

export const getComic = (slug: string) =>
  request<Comic>(`/comics/by-slug/${encodeURIComponent(slug)}`);

export const getComics = (page = 1) =>
  request<Collection<Comic>>(
    `/comics?page=${page}&per_page=40`,
  );

export const getStorylines = () =>
  request<Collection<Storyline>>("/storylines?per_page=100");

export const getStoryline = (slug: string, page = 1) =>
  request<Collection<Comic> & { storyline: Storyline }>(
    `/storylines/${encodeURIComponent(slug)}?page=${page}&per_page=40`,
  );

export function formatDate(date: string) {
  return new Intl.DateTimeFormat("en-CA", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));
}

export function pageNumber(url: URL) {
  const value = Number(url.searchParams.get("page") || 1);

  return Number.isSafeInteger(value) && value > 0
    ? value
    : 1;
}

export const monthNames = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function monthIndex(date: string) {
  const [year, month] = date.split("-").map(Number);

  return year * 12 + month - 1;
}

function period(index: number) {
  return {
    year: Math.floor(index / 12),
    month: index % 12 + 1,
  };
}

export async function loadReader(
  comic: Comic,
  url: URL,
  preview = false,
) {
  const discussionPromise = preview
    ? Promise.resolve(null)
    : loadComicComments(
        comic.id,
        url,
        comicHref(comic.slug),
      );

  const current = monthIndex(comic.date);

  const earliest = monthIndex(
    comic.navigation.first?.date ?? comic.date,
  );

  const latest = monthIndex(
    comic.navigation.latest?.date ?? comic.date,
  );

  const selectedYear = Number(
    url.searchParams.get("year"),
  );

  const selectedMonth = Number(
    url.searchParams.get("month"),
  );

  const requested =
    Number.isInteger(selectedYear) &&
    selectedYear >= 1000 &&
    Number.isInteger(selectedMonth) &&
    selectedMonth >= 1 &&
    selectedMonth <= 12
      ? selectedYear * 12 + selectedMonth - 1
      : current;

  // Preview the comic's actual publication month,
  // even if it falls outside the published archive.
  const index = preview
    ? current
    : Math.min(latest, Math.max(earliest, requested));

  const { year, month } = period(index);
  const base = comicHref(comic.slug);

  const calendarHref = (target: number) => {
    const { year, month } = period(target);

    return `${base}?year=${year}&month=${month}#comic-calendar`;
  };

  let calendar: CalendarResponse | null = null;

  try {
    calendar = await request<CalendarResponse>(
      `/calendar/${year}/${month}`,
    );
  } catch {
    // A failed calendar should not prevent reading the comic.
  }

  const firstWeekday = new Date(
    Date.UTC(year, month - 1, 1),
  ).getUTCDay();

  const daysInMonth = new Date(
    Date.UTC(year, month, 0),
  ).getUTCDate();

  const days = Array.from(
    {
      length:
        Math.ceil((firstWeekday + daysInMonth) / 7) * 7,
    },
    (_, position) => {
      const day = position - firstWeekday + 1;

      if (day < 1 || day > daysInMonth) {
        return null;
      }

      return {
        day,
        items:
          calendar?.items.filter(
            (item) => item.day === day,
          ) ?? [],
        selected:
          index === current &&
          day === Number(comic.date.slice(8, 10)),
      };
    },
  );

  const { navigation } = comic;

  const referenceHref = (
    reference: ComicReference | null,
  ) =>
    reference && reference.slug !== comic.slug
      ? comicHref(reference.slug)
      : null;

  return {
    comic,
    preview,
    discussion: await discussionPromise,
    dateLabel: formatDate(comic.date),

    nav: [
      {
        label: "First",
        icon: "⏮",
        href: referenceHref(navigation.first),
      },
      {
        label: "Prev",
        icon: "◀",
        href: referenceHref(navigation.previous),
      },
      {
        label: "Random",
        icon: "↻",
        href: "/comics/random",
      },
      {
        label: "Next",
        icon: "▶",
        href: referenceHref(navigation.next),
      },
      {
        label: "Latest",
        icon: "⏭",
        href: referenceHref(navigation.latest),
      },
    ],

    calendar: {
      year,
      month,
      heading: `${monthNames[month - 1]} ${year}`,
      available: calendar !== null,

      previousHref:
        !preview && index > earliest
          ? calendarHref(index - 1)
          : null,

      nextHref:
        !preview && index < latest
          ? calendarHref(index + 1)
          : null,

      years: Array.from(
        {
          length:
            period(latest).year -
            period(earliest).year +
            1,
        },
        (_, i) => period(earliest).year + i,
      ),

      days,
    },
  };
}

export type ReaderData = Awaited<
  ReturnType<typeof loadReader>
>;
