import { NextRequest, NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { getDatabase } from '@/lib/mongodb';
import { getClientId } from '@/lib/auth-utils';
import { getPublicUrl } from '@/lib/spaces-upload';
import { canAdminister } from '@/lib/editor/project-access';
import { projectSyncAccess } from '@/lib/projectsync/access';
import { pictureSource } from '@/lib/projects/picture';

/**
 * PUT /api/project/picture { projectId, picture }
 * Sets the picture a space is shown with (lib/projects/picture), or takes it away (`picture: null`,
 * and the brand kit's logo shows again). Its owner and admins only. The picture is the link of an
 * image the space already keeps: one of its brand kit, one of its media, or one uploaded through
 * /api/project/picture/upload. Any other link is refused.
 */
export async function PUT(request: NextRequest) {
  try {
    const clientId = getClientId(request);
    const body = (await request.json().catch(() => ({}))) as { projectId?: string; picture?: unknown };
    const db = await getDatabase();
    const access = await projectSyncAccess(db, body.projectId, clientId, 'read');
    if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
    if (!canAdminister(access.role)) return NextResponse.json({ error: 'Only the owner of a space or an admin can change its picture' }, { status: 403 });

    const projects = db.collection('projects');
    const _id = new ObjectId(body.projectId!);
    if (body.picture === null || body.picture === '') {
      await projects.updateOne({ _id }, { $unset: { picture: '' }, $set: { updatedAt: new Date() } });
      return NextResponse.json({ projectId: body.projectId, picture: null });
    }

    const project = await projects.findOne({ _id }, { projection: { 'brandKit.assets.path': 1, 'brandKit.assets.url': 1 } });
    const source = pictureSource(body.picture, { projectId: body.projectId!, kitAssets: project?.brandKit?.assets, storageBase: getPublicUrl('') });
    if (!source) return NextResponse.json({ error: "Pick an image from this space's brand kit or media, or upload one" }, { status: 400 });
    const picture = (body.picture as string).trim();
    await projects.updateOne({ _id }, { $set: { picture, updatedAt: new Date() } });
    return NextResponse.json({ projectId: body.projectId, picture, source });
  } catch (error) {
    console.error('Error saving a space picture:', error instanceof Error ? error.message : 'error');
    return NextResponse.json({ error: 'Could not save the picture' }, { status: 500 });
  }
}
