'use client';

import * as React from 'react';
import Link from 'next/link';
import { BookOpenIcon, FileTextIcon, FolderIcon, GitBranchIcon, HistoryIcon, ImageIcon } from 'lucide-react';
import { README_PROSE } from '@/components/catalog/item-listing';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { documentName, draftName, folderRows, type DocumentView, type RevisionView } from '@/lib/writepad/view';
import { writepadApi } from './api';
import { EditInWritepad, Empty, Loading, Problem, useLoad, When } from './parts';
import type { TabProps } from './project-page';

const isReadme = (path: string) => /^(.*\/)?readme\.md$/i.test(path);
const isImage = (path: string) => /\.(png|jpe?g|gif|webp)$/i.test(path);

/** A draft's files: its folders like on GitHub, a document to read, and "Edit in Writepad" to write in it. */
export function FilesTab({ project, place, go, href }: TabProps) {
  const draft = place.draft ?? project.defaultBranch;
  const { data, error, reload } = useLoad(() => writepadApi.files(project.id, place.draft), [project.id, place.draft]);
  const dir = place.dir ?? '';
  const rows = data ? folderRows(data.files, dir) : [];
  const readme = data?.files.find(f => isReadme(f.path) && f.path.slice(0, -'readme.md'.length).replace(/\/$/, '') === dir)?.path;
  // a project whose draft nobody pushed yet still lists the main one
  const names = project.branches.some(b => b.name === draft) ? project.branches.map(b => b.name) : [draft, ...project.branches.map(b => b.name)];
  const keep = place.draft ? { draft: place.draft } : {};
  const crumbs = (place.path ?? dir).split('/').filter(Boolean);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Select value={draft} onValueChange={name => go({ draft: name === project.defaultBranch ? undefined : name, dir: place.dir, path: place.path })}>
          <SelectTrigger size="sm" className="max-w-64" aria-label="Draft">
            <GitBranchIcon className="size-4 text-muted-foreground" />
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {[...names]
              .sort((a, b) => Number(b === project.defaultBranch) - Number(a === project.defaultBranch) || a.localeCompare(b))
              .map(name => (
                <SelectItem key={name} value={name}>
                  {draftName(name)}
                </SelectItem>
              ))}
          </SelectContent>
        </Select>
        {crumbs.length > 0 && (
          <nav aria-label="Folders" className="flex min-w-0 flex-wrap items-center gap-1 text-sm">
            <Link href={href(keep)} className="text-muted-foreground hover:text-foreground hover:underline">
              {project.name}
            </Link>
            {crumbs.map((name, i) => {
              const last = i === crumbs.length - 1;
              return (
                <React.Fragment key={i}>
                  <span className="text-muted-foreground">/</span>
                  {last ? (
                    <span className="break-words font-medium">{place.path ? documentName(name) : name}</span>
                  ) : (
                    <Link href={href({ ...keep, dir: crumbs.slice(0, i + 1).join('/') })} className="text-muted-foreground hover:text-foreground hover:underline">
                      {name}
                    </Link>
                  )}
                </React.Fragment>
              );
            })}
          </nav>
        )}
      </div>

      {place.path ? (
        <Document projectId={project.id} draft={place.draft} path={place.path} changed={data?.files.find(f => f.path === place.path)?.changed} />
      ) : (
        <>
          {error && <Problem onRetry={reload}>{error}</Problem>}
          {!data && !error && <Loading rows={6} />}
          {data && !data.files.length && (
            <Empty title="Nothing here yet">Open the project in the Writepad app and press Sync: what you wrote shows up here.</Empty>
          )}
          {data && data.files.length > 0 && !rows.length && <Empty title="This folder is not in this draft" />}
          {rows.length > 0 && (
            <div className="overflow-hidden rounded-xl border bg-card">
              {data?.head && <LastRevision revision={data.head} />}
              <table className="w-full table-fixed text-sm">
                <thead className="sr-only">
                  <tr>
                    <th>Name</th>
                    <th>Last revision</th>
                    <th>When</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {rows.map(row => (
                    <tr key={`${row.folder}${row.path}`} className="hover:bg-muted/50">
                      <td className="w-1/2 sm:w-2/5">
                        <Link href={href({ ...keep, [row.folder ? 'dir' : 'path']: row.path })} className="flex items-center gap-2 px-4 py-2.5 hover:underline">
                          {row.folder ? (
                            <FolderIcon className="size-4 shrink-0 fill-sky-500/20 text-sky-600 dark:text-sky-400" />
                          ) : isImage(row.path) ? (
                            <ImageIcon className="size-4 shrink-0 text-muted-foreground" />
                          ) : (
                            <FileTextIcon className="size-4 shrink-0 text-muted-foreground" />
                          )}
                          <span className="truncate">{row.folder ? row.name : documentName(row.name)}</span>
                        </Link>
                      </td>
                      <td className="hidden truncate px-2 py-2.5 text-muted-foreground sm:table-cell">{row.changed?.message.split('\n')[0]}</td>
                      <td className="w-32 px-4 py-2.5 text-right text-muted-foreground">{row.changed && <When at={row.changed.time} />}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {readme && <Readme projectId={project.id} draft={place.draft} path={readme} />}
        </>
      )}
    </div>
  );
}

function LastRevision({ revision }: { revision: RevisionView }) {
  return (
    <p className="flex flex-wrap items-center gap-x-2 border-b bg-muted/50 px-4 py-2.5 text-sm">
      <span className="font-medium">{revision.author.name}</span>
      <span className="min-w-0 flex-1 truncate text-muted-foreground">{revision.message.split('\n')[0]}</span>
      <span className="inline-flex items-center gap-1 text-muted-foreground">
        <HistoryIcon className="size-3.5" />
        <When at={revision.time} />
      </span>
    </p>
  );
}

function Readme({ projectId, draft, path }: { projectId: string; draft?: string; path: string }) {
  const { data } = useLoad(() => writepadApi.document(projectId, path, draft), [projectId, draft, path]);
  if (!data?.html) return null;
  return (
    <section aria-label="README" className="overflow-hidden rounded-xl border bg-card">
      <p className="flex items-center gap-2 border-b bg-muted/50 px-4 py-2.5 text-sm font-medium">
        <BookOpenIcon className="size-4 text-muted-foreground" />
        README
      </p>
      <Prose doc={data} />
    </section>
  );
}

/** Made safe on the server (lib/writepad/browse). */
const Prose = ({ doc }: { doc: DocumentView }) => <article className={cn(README_PROSE, 'px-5 py-5 sm:px-8')} dangerouslySetInnerHTML={{ __html: doc.html ?? '' }} />;

function Document({ projectId, draft, path, changed }: { projectId: string; draft?: string; path: string; changed?: RevisionView }) {
  const { data, error, reload } = useLoad(() => writepadApi.document(projectId, path, draft), [projectId, draft, path]);
  const [source, setSource] = React.useState(false);
  if (error) return <Problem onRetry={reload}>{error}</Problem>;
  if (!data) return <Loading rows={8} />;
  const mark = (on: boolean) => cn('rounded-md px-2.5 py-1 text-sm font-medium', on ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground');
  return (
    <section aria-label={documentName(path)} className="overflow-hidden rounded-xl border bg-card">
      <div className="flex flex-wrap items-center gap-3 border-b bg-muted/50 px-4 py-2">
        {data.kind === 'markdown' && (
          <div role="group" aria-label="View" className="inline-flex gap-1 rounded-lg bg-muted p-0.5">
            <button type="button" aria-pressed={!source} onClick={() => setSource(false)} className={mark(!source)}>
              Read
            </button>
            <button type="button" aria-pressed={source} onClick={() => setSource(true)} className={mark(source)}>
              Markdown
            </button>
          </div>
        )}
        <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
          {data.words !== undefined && `${data.words.toLocaleString('en-US')} ${data.words === 1 ? 'word' : 'words'}`}
          {changed && (
            <>
              {data.words !== undefined && ' · '}
              {changed.author.name}, <When at={changed.time} />
            </>
          )}
        </span>
        <EditInWritepad project={projectId} draft={draft} path={path} />
      </div>
      {data.kind === 'markdown' && !source && <Prose doc={data} />}
      {(data.kind === 'text' || (data.kind === 'markdown' && source)) && (
        <pre className="overflow-x-auto whitespace-pre-wrap break-words px-5 py-5 font-mono text-sm sm:px-8">{data.text}</pre>
      )}
      {/* a signed link to private storage: next/image has nothing to add */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {data.kind === 'image' && <img src={data.url} alt={documentName(path)} className="mx-auto max-h-[70vh] p-6" />}
      {data.kind === 'other' && <p className="px-5 py-10 text-center text-sm text-muted-foreground">This file can&apos;t be shown here. Open it in Writepad.</p>}
    </section>
  );
}
