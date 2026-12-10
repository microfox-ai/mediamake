/**
 * A player error while a Cloud Library song plays. Its sound and picture are signed links that last an
 * hour, and a media error names its source: so no text of an error is shown or kept with an address in it,
 * and a failure to load the song's own files is told apart from a style's own code throwing.
 */

const ADDRESS = /https?:\/\/[^\s"'`<>()]+/g;

/** The message with every web address taken out (a full stop or comma after one stays). */
export const withoutLinks = (message: string): string => message.replace(ADDRESS, found => `(a link)${/[.,;:!?]+$/.exec(found)?.[0] ?? ''}`);

/**
 * The player's sound and video load errors (@remotion/media), which name the audio or the video: a style's
 * own broken picture ("Error loading image") or a style's error that starts "Cannot render …" never matches.
 */
const MEDIA = /Cannot (render|decode) (audio|video)\b|Network error while fetching the (audio|video)|The (audio|video) could not be decoded|No video or audio tracks/i;

/** The song's own sound or picture failed: the message names one of its links, or is one of the player's sound or video load errors. */
export const isMediaFailure = (message: string, links: (string | null | undefined)[]): boolean =>
  !!message && (links.some(link => !!link && message.includes(link)) || MEDIA.test(message));
