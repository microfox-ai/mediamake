import { createReadUrl, createUploadUrl, storedSize } from '@/lib/projectsync/storage';
import { OBJECT_CONTENT_TYPE } from '.';

/**
 * Writepad's objects in MediaMake's private storage (the bucket ProjectSync uses, under its own prefix): a file's
 * bytes, named by their sha256, once per repository. Nothing is public; signed links are handed out after the
 * repository's access check (./access).
 */
export const objectKey = (repoId: string, sha256: string) => `writepad-private/${repoId}/objects/${sha256}`;

/** The headers an upload must send: the link is signed with them. */
export const UPLOAD_HEADERS = { 'Content-Type': OBJECT_CONTENT_TYPE, 'x-amz-acl': 'private' } as const;

export const uploadUrl = (repoId: string, sha256: string) => createUploadUrl(objectKey(repoId, sha256), OBJECT_CONTENT_TYPE);

export const readUrl = (repoId: string, sha256: string) => createReadUrl(objectKey(repoId, sha256), sha256);

/** The stored object's size, or null when it was never uploaded. */
export const uploadedSize = (repoId: string, sha256: string) => storedSize(objectKey(repoId, sha256));
