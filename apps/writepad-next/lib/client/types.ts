export interface NodeType { id: string; label: string }
export interface ContextRole { id: string; label: string; description?: string; always?: boolean }
export interface ProjectSettings { nodeTypes: NodeType[]; contextRoles: ContextRole[]; aiGuidance?: string }
export interface Project { id: string; name: string; description: string; template: string; settings: ProjectSettings; createdAt: string; updatedAt: string }
export interface NodeMeta { id: string; path: string; kind: 'folder' | 'doc'; type: string | null; contextRole: string | null; final?: boolean; hash: string; version: number; createdAt: string; updatedAt: string }
export interface NodeFull extends NodeMeta { content: string }
export interface Rev { id: string; nodeId: string; path: string; version: number; hash: string; author: { kind: 'human' | 'ai' | 'agent'; name: string }; note: string; label: string | null; auto: boolean; createdAt: string }
