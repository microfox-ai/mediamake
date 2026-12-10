'use client';

import { useStore } from 'zustand';
import { libraryApi, uploadFiles } from '@/components/cloud-library/api';
import { dropLinkKeys, readLink } from '@/lib/typokinetics/looks';
import { songLabels } from '@/lib/typokinetics/playhead';
import { foreignScore, playable, tidy } from '@/lib/typokinetics/score';
import { shelf } from '@/lib/typokinetics/shelf';
import { sameScore } from '@/lib/typokinetics/type-file';
import type { Line } from '@/lib/typokinetics/transcript';
import type { TypeScore } from '@/lib/typokinetics/types';
import type { MemberTier } from '@/lib/memberships/tiers';
import { makeLooks, type LooksState } from './looks-store';
import { baseOf, REPO_AVAILABLE, useTypokinetics, type PageLink } from './store';
import { engineVersion } from './type-save';

/*
 * The saved looks wired to the real Library (components/cloud-library/api.ts) and to the page's store,
 * and what the link brings: ?s= (a score, checked, playable at once) over ?look= (one read) over ?style=.
 */

const cards = shelf?.styles ?? [];

export const looks = makeLooks(
  {
    // who is signed in, as the app's item pages ask it (components/app-shell/item-shell.tsx): no Library call
    me: async () => {
      const response = await fetch('/api/me');
      if (response.status === 401) return null;
      if (!response.ok) throw new Error(`It failed (${response.status})`);
      const me = (await response.json()) as { clientId?: string; tier?: MemberTier };
      return me.clientId ? { clientId: me.clientId, tier: me.tier ?? 'public' } : null;
    },
    spaces: () => libraryApi.spaces(),
    newCollection: (space, template) => libraryApi.newCollection(space, template),
    list: query => libraryApi.list(query),
    upload: async (space, file, collection) => (await uploadFiles(space, [file], () => undefined, collection))[0],
    save: body => libraryApi.save(body),
    read: (space, ref, what) => libraryApi.read(space, ref, what),
  },
  {
    now: () => {
      const s = useTypokinetics.getState();
      return {
        score: tidy(s.score, cards),
        region: s.region,
        ...(s.picture.mode !== s.pictureGiven && { picture: s.picture.mode }),
      };
    },
    engine: () => engineVersion(useTypokinetics.getState().engine),
    cards,
    songSections: () => {
      const s = useTypokinetics.getState();
      return s.manifest ? [...songLabels(s.manifest.sections ?? [], s.manifest.lyrics as Line[], baseOf(s))] : [];
    },
    lay: (score, picture) => useTypokinetics.getState().layScore(score, picture),
    devOpen: REPO_AVAILABLE,
  },
);

/** What "Save as a look" fills its "Tuned on" field with: the project or the transcript file on the page; empty for anything else. */
export const tunedOn = (): string => {
  const { picked, pickSource } = useTypokinetics.getState();
  return picked.kind === 'project' && pickSource ? picked.slug : picked.kind === 'file' ? picked.name : '';
};

/** The looks' state in a component. */
export const useLooks = <T>(selector: (s: LooksState) => T): T => useStore(looks, selector);

/** What a check in the browser reads (window.__typokinetics.looks()). */
const probe = () => {
  const s = looks.getState();
  return {
    who: s.who,
    tab: s.tab,
    opened: s.opened,
    listing: s.listing,
    listed: s.listed,
    looks: s.looks.map(l => ({ name: l.name, ref: l.ref, space: l.spaceName, styles: l.styles })),
    failedSpaces: s.failedSpaces,
    listProblem: s.listProblem,
    applied: s.applied,
    linkProblem: s.linkProblem,
    linkBad: s.linkBad,
    fromShare: s.fromShare,
    pending: !!s.pending,
    lastError: s.lastError,
  };
};

let started: PageLink | null = null;
/** The score the link brought, while the page shows it. */
let brought: TypeScore | null = null;

/** Opens a ?look= (one read); once laid, it is what the link brought. */
const openLink = async (look: { space: string; entry: string }) => {
  if (await looks.getState().openLinked(look)) brought = looks.getState().applied?.score ?? null;
};

/** "Try again" after the link's look couldn't be reached. */
export const retryLink = () => {
  const look = readLink(new URLSearchParams(window.location.search)).look;
  return look ? openLink(look) : Promise.resolve();
};

/**
 * Reads the link once a page load: a ?s= score is checked and made playable (an option its style's card
 * doesn't allow is left out); a ?look= is read once. While the page shows what the link brought, the
 * address keeps it; the person's first change takes it out, so the address never claims a score the page
 * doesn't show. Also asks who is signed in (not a Library call).
 */
export function startLink(): PageLink {
  if (started) return started;
  const link = readLink(new URLSearchParams(window.location.search));
  looks.setState({ linkBad: link.bad });
  void looks.getState().ask();
  // someone else's score: only the options the shelf's cards declare, then only values they allow
  brought = link.score ? playable(foreignScore(link.score, cards), cards) : null;
  if (brought) looks.setState({ fromShare: true });
  const ready = link.look ? openLink(link.look) : Promise.resolve();
  useTypokinetics.subscribe((s, prev) => {
    if (!brought || s.score === prev.score || sameScore(tidy(s.score, cards), tidy(brought, cards))) return;
    brought = null;
    looks.setState({ fromShare: false });
    const query = dropLinkKeys(window.location.search);
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${query ? `?${query}` : ''}`);
    useTypokinetics.setState({ linkLook: null, linkScore: null });
  });
  started = { ...(link.score && brought && { score: brought }), ready, wants: !!(link.score || link.look), held: () => brought !== null, probe };
  return started;
}
