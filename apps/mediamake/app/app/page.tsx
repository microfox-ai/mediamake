import { AppPage } from '@/components/app-shell/app-page';
import { HomeView, type HomeMySpace, type HomeProject } from '@/components/app-shell/home';
import { homeColumns, homeShelf, storeList, storefront } from '@/lib/app-shell/member';
import { categoryInfo, getAppItems, getMemberActivity, getSpaces } from '@/lib/app-shell/member-data';
import { SPACES_HREF, pageOpens } from '@/lib/app-shell/nav';
import { getAppViewer } from '@/lib/app-shell/viewer';
import { registry } from '@/lib/skills/registry';

export const metadata = { title: 'Home · MediaMake' };

/**
 * /app: Home, in two columns (components/app-shell/home). The wide one: what is new on the
 * store, then the whole store as a list that grows as it is scrolled, searched from the box
 * under its heading (`?q=`), whose tabs also search the member's own space and projects
 * (`?in=`, where Spaces open). The narrow one: the member's skills as pictures, their projects and
 * own space as marks, where Spaces open for them (the cohort and admins, for now), and their
 * MCPs and apps as icons (most used, then installed lately). Internal skills are in none of it.
 */
export default async function AppHomePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { clientId, tier } = await getAppViewer();
  // the layout sends signed-out visitors to sign in before any page renders
  if (!clientId) return null;
  const spacesOpen = pageOpens(tier, SPACES_HREF);
  const [items, activity, spaces] = await Promise.all([getAppItems(clientId), getMemberActivity(clientId), spacesOpen ? getSpaces(clientId) : null]);

  const params = await searchParams;
  const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? '';
  const q = first(params.q);
  const tab = first(params.in);

  const columns = homeColumns(items, activity, registry?.skills ?? [], 12);
  const fresh = storefront(items, categoryInfo(), { rowSize: 6 }).fresh;
  const projects: HomeProject[] | null = spacesOpen
    ? [
        ...(spaces?.personalProjectId ? [{ href: `/app/spaces/${spaces.personalProjectId}`, name: 'Your space', brand: spaces.personalBrand, note: 'Only you', spaceId: spaces.mine?.id, items: spaces.mine?.items ?? [] }] : []),
        ...(spaces?.projects ?? []).map(project => ({
          href: `/app/spaces/${project.projectId}`,
          name: project.name,
          brand: project.brand,
          note: project.people > 1 ? `${project.people} people` : 'Only you',
          spaceId: project.space?.id,
          items: project.space?.items ?? [],
        })),
      ]
    : null;
  const mySpace: HomeMySpace | null = spacesOpen
    ? { href: spaces?.personalProjectId ? `/app/spaces/${spaces.personalProjectId}` : SPACES_HREF, spaceId: spaces?.mine?.id, items: spaces?.mine?.items ?? [] }
    : null;

  return (
    <AppPage title="Home">
      <HomeView fresh={fresh} store={storeList(items)} q={q} tab={tab} mySpace={mySpace} projects={projects} skills={homeShelf(columns, ['skill'], 8)} tools={homeShelf(columns, ['mcp', 'app'], 15)} />
    </AppPage>
  );
}
