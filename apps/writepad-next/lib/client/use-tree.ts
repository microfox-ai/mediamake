'use client';
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from './api';
import type { NodeMeta, Project } from './types';

export function useTree(projectId: string) {
  const [project, setProject] = useState<Project | null>(null);
  const [nodes, setNodes] = useState<NodeMeta[]>([]);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(true);
  const reload = useCallback(async () => {
    try {
      const d = await api<{ project: Project; nodes: NodeMeta[] }>('GET', `/api/projects/${projectId}/tree`);
      setProject(d.project); setNodes(d.nodes); setError(null);
    } catch (e) { setError(e as ApiError); }
    setLoading(false);
  }, [projectId]);
  useEffect(() => { reload(); }, [reload]);
  return { project, nodes, error, loading, reload, setProject };
}

export const childrenOf = (nodes: NodeMeta[], dir: string) =>
  nodes.filter((n) => (dir === '' ? !n.path.includes('/') : n.path.startsWith(dir + '/') && !n.path.slice(dir.length + 1).includes('/')))
    .sort((a, b) => (a.kind === b.kind ? a.path.localeCompare(b.path, undefined, { numeric: true, sensitivity: 'base' }) : a.kind === 'folder' ? -1 : 1));

/** The context role that applies to a node: its own, else the nearest ancestor's. */
export function effectiveRole(nodes: NodeMeta[], path: string): string | null {
  const byPath = new Map(nodes.map((n) => [n.path, n]));
  const parts = path.split('/');
  for (let i = parts.length; i > 0; i--) {
    const r = byPath.get(parts.slice(0, i).join('/'))?.contextRole;
    if (r) return r;
  }
  return null;
}
