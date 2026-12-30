const API = "https://cms.jitg.net/wp-json/jitg/v1";

export interface CommentEntry {
  id: number;
  author: string;
  body: string;
  date: string;
}

export interface CommentThread extends CommentEntry {
  replies: CommentEntry[];
}

interface CommentsResponse {
  open: boolean;
  threads: CommentThread[];
  page: number;
  total_pages: number;
  total_threads: number;
}

export const commentMessages = {
  sent: "Your comment has been submitted for moderation.",
  invalid: "Please check your name, email, and comment.",
  duplicate: "You have already submitted this comment.",
  rate: "Please wait before submitting another comment.",
  closed: "Comments are unavailable for this comic.",
  unavailable: "Comments are temporarily unavailable. Please try again later.",
} as const;

export type CommentResult = keyof typeof commentMessages;

export type CommentDiscussion = CommentsResponse & {
  threads: (CommentThread & {
    replyHref: string;
  })[];

  previousHref: string | null;
  nextHref: string | null;
  cancelReplyHref: string;
  replyTo: CommentThread | null;
  returnTo: string;
  notice: string | null;
};

export async function loadComicComments(
  comicId: number,
  url: URL,
  canonicalPath: string,
): Promise<CommentDiscussion | null> {
  const requestedPage = Number(
    url.searchParams.get("comments_page") ?? "1",
  );

  const page =
    Number.isSafeInteger(requestedPage) &&
    requestedPage > 0
      ? requestedPage
      : 1;

  try {
    const response = await fetch(
      `${API}/comics/${comicId}/comments?page=${page}`,
      {
        headers: {
          Accept: "application/json",
        },
        cache: "no-store",
        signal: AbortSignal.timeout(5000),
      },
    );

    if (!response.ok) {
      return null;
    }

    const discussion =
      (await response.json()) as CommentsResponse;

    const params = new URLSearchParams(url.search);

    params.delete("comment_result");
    params.delete("reply_to");

    const makeHref = (
      targetPage: number,
      replyTo?: number,
      path = url.pathname,
    ) => {
      const query = new URLSearchParams(params);

      if (targetPage > 1) {
        query.set("comments_page", String(targetPage));
      } else {
        query.delete("comments_page");
      }

      if (replyTo) {
        query.set("reply_to", String(replyTo));
      }

      const search = query.toString();

      return (
        path +
        (search ? `?${search}` : "") +
        (replyTo ? "#comment-form" : "#comments")
      );
    };

    const replyId = Number(
      url.searchParams.get("reply_to"),
    );

    const replyTo =
      discussion.threads.find(
        (thread) => thread.id === replyId,
      ) ?? null;

    const result = url.searchParams.get("comment_result");

    const notice =
      result &&
      Object.prototype.hasOwnProperty.call(
        commentMessages,
        result,
      )
        ? commentMessages[result as CommentResult]
        : null;

    return {
      ...discussion,

      threads: discussion.threads.map((thread) => ({
        ...thread,
        replyHref: makeHref(discussion.page, thread.id),
      })),

      previousHref:
        discussion.page > 1
          ? makeHref(discussion.page - 1)
          : null,

      nextHref:
        discussion.page < discussion.total_pages
          ? makeHref(discussion.page + 1)
          : null,

      cancelReplyHref: makeHref(discussion.page),

      replyTo,

      returnTo: makeHref(
        discussion.page,
        undefined,
        canonicalPath,
      ),

      notice,
    };
  } catch {
    return null;
  }
}

export function formatCommentDate(
  date: string,
): string {
  const parsed = new Date(date);

  if (Number.isNaN(parsed.getTime())) {
    return "";
  }

  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(parsed);
}
