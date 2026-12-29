'use client';

import { Fragment, useMemo } from 'react';
import { FolderIcon } from 'lucide-react';
import { Breadcrumb, BreadcrumbEllipsis, BreadcrumbItem, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from '@/components/ui/breadcrumb';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Hint } from '@/components/revisions/keyboard';
import { crumbsOf, crumbsThatFit, foldCrumbs, type Crumb } from '@/lib/stem-player/trail';
import { folderKeyOf, selectCurrent, useStemStore } from './store';

/*
 * Where you are: the folders from the source (the highest folder given to the page that holds this
 * one) down to the folder of the focused track. The tree's root is only the folder that was asked
 * for, so the way back up is here: a folder above the root becomes the root, unfolded down to where
 * you were with the same tracks still playing; a folder of the tree is unfolded and brought into view.
 */

const crumbButton = 'max-w-32 truncate rounded px-1 py-0.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground';

/** `room`: the width there is for it (px); the middle of a trail that does not fit goes behind a menu. */
export function Trail({ room }: { room: number }) {
  const folder = useStemStore(selectCurrent);
  const root = useStemStore(s => (folder ? s.roots.find(r => r.id === folder.root) : undefined));
  const goUp = useStemStore(s => s.goUp);
  const showFolder = useStemStore(s => s.showFolder);
  const crumbs = useMemo(() => (folder && root ? crumbsOf(root.trail, folder.path) : []), [folder, root]);
  if (!folder || !root || !crumbs.length) return null;
  const { shown, hidden } = foldCrumbs(crumbs, crumbsThatFit(room));
  const go = (c: Crumb) => void (c.up ? goUp(root.id, c.up) : showFolder(folderKeyOf(root.id, c.path)));
  const hint = (c: Crumb) => (c.up ? `Go up to ${c.name}: it opens in the sidebar with everything in it` : `Show ${c.name} in the sidebar`);
  return (
    <Breadcrumb className="min-w-0" aria-label="Where this folder is">
      <BreadcrumbList className="flex-nowrap gap-0 text-xs sm:gap-0">
        <li aria-hidden className="mr-0.5 flex shrink-0 items-center text-muted-foreground">
          <FolderIcon className="size-3.5" />
        </li>
        {shown.map((c, i) => (
          <Fragment key={c === 'gap' ? 'gap' : `${c.up}:${c.path}:${c.name}`}>
            {i > 0 && <BreadcrumbSeparator className="shrink-0 text-muted-foreground/60 [&>svg]:size-3" />}
            <BreadcrumbItem className={c !== 'gap' && c.current ? 'min-w-0' : 'shrink-0'}>
              {c === 'gap' ? (
                <DropdownMenu>
                  <Hint label="The folders in between" side="bottom">
                    <DropdownMenuTrigger className="rounded text-muted-foreground hover:bg-muted hover:text-foreground">
                      <BreadcrumbEllipsis className="size-5" />
                    </DropdownMenuTrigger>
                  </Hint>
                  <DropdownMenuContent align="start">
                    {hidden.map(h => (
                      <DropdownMenuItem key={`${h.up}:${h.path}:${h.name}`} className="gap-2 text-xs" onSelect={() => go(h)}>
                        <FolderIcon className="size-3.5 text-muted-foreground" /> {h.name}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : c.current ? (
                <BreadcrumbPage className="max-w-48 truncate px-1 font-medium" title={c.name}>
                  {c.name}
                </BreadcrumbPage>
              ) : (
                <Hint label={hint(c)} side="bottom">
                  <button type="button" className={crumbButton} onClick={() => go(c)}>
                    {c.name}
                  </button>
                </Hint>
              )}
            </BreadcrumbItem>
          </Fragment>
        ))}
      </BreadcrumbList>
    </Breadcrumb>
  );
}
