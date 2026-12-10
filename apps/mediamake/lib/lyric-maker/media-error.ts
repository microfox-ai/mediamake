/**
 * A player error while a Cloud Library song plays. Its sound and picture are signed links that last an
 * hour, and a media error names its source: so no text of an error is shown or kept with an address in it,
 * and a failure to load the song's own files is told apart from a style's own code throwing.
 */

const ADDRESS = /https?:\/\/[^\s"'`<>()]+/g;

/** The message with every web address taken out (a full stop or comma after one stays). */
export const withoutLinks = (message: string): string => message.replace(ADDRESS, found => `(a link)${/[.,;:!?]+$/.exec(found)?.[0] ?? ''}`);

/** The load errors of the player's media (@remotion/media, Remotion's images), whatever their source. */
const MEDIA = /Cannot (render|decode) (audio|video)?|Network error (while )?fetch|Unknown container format|No video or audio tracks|could not be decoded|Error loading image/i;

/** A failure to load media: the message names one of the song's links, or is one of the media load errors. */
export const isMediaFailure = (message: string, links: (string | null | undefined)[]): boolean =>
  !!message && (links.some(link => !!link && message.includes(link)) || MEDIA.test(message));
