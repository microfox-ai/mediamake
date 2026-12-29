import { NextRequest, NextResponse } from 'next/server';
import { getDatabase } from '@/lib/mongodb';
import { getClientId } from '@/lib/auth-utils';
import { createPresignedUpload } from '@/lib/spaces-upload';
import { canAdminister } from '@/lib/editor/project-access';
import { projectSyncAccess } from '@/lib/projectsync/access';
import { PICTURE_TYPES, pictureFileProblem } from '@/lib/projects/picture';

/**
 * POST /api/project/picture/upload { projectId, contentType, size }
 * A presigned PUT link for a picture uploaded for the space (PNG, JPG, WebP or GIF, 5 MB at most),
 * under mediamake/<client>/projects/<projectId>/picture/. PUT the file with the headers given, then
 * set it with PUT /api/project/picture. The space's owner and admins only.
 */
export async function POST(request: NextRequest) {
  try {
    const clientId = getClientId(request);
    const body = (await request.json().catch(() => ({}))) as { projectId?: string; contentType?: string; size?: number };
    const db = await getDatabase();
    const access = await projectSyncAccess(db, body.projectId, clientId, 'read');
    if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
    if (!canAdminister(access.role)) return NextResponse.json({ error: 'Only the owner of a space or an admin can change its picture' }, { status: 403 });
    const problem = pictureFileProblem({ type: body.contentType, size: body.size });
    if (problem) return NextResponse.json({ error: problem }, { status: 400 });

    const contentType = body.contentType!;
    const presigned = await createPresignedUpload({ clientId: clientId!, filename: `picture.${PICTURE_TYPES[contentType]}`, contentType, subPath: `projects/${body.projectId}/picture` });
    // the link is signed with these headers: send them exactly
    return NextResponse.json({ projectId: body.projectId, uploadUrl: presigned.uploadUrl, headers: { 'Content-Type': contentType, 'x-amz-acl': 'public-read' }, url: presigned.publicUrl });
  } catch (error) {
    console.error('Error creating a space picture upload:', error instanceof Error ? error.message : 'error');
    return NextResponse.json({ error: 'Could not start the upload' }, { status: 500 });
  }
}
