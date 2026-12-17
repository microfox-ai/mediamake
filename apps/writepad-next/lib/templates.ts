import type { ContextRole, NodeType } from './server/types';

/** Templates are DATA: they seed folders and settings. Adding one adds no code. */
export interface SeedNode { path: string; kind: 'folder' | 'doc'; type?: string; contextRole?: string; content?: string }
export interface Template { id: string; label: string; description: string; nodeTypes: NodeType[]; contextRoles: ContextRole[]; /** Starting instructions for the AI; the writer edits them in Project settings. */ aiGuidance: string; seed: SeedNode[] }

const f = (path: string, type?: string, contextRole?: string): SeedNode => ({ path, kind: 'folder', type, contextRole });
const d = (path: string, content: string, type?: string, contextRole?: string): SeedNode => ({ path, kind: 'doc', type, content, contextRole });

export const TEMPLATES: Template[] = [
  {
    id: 'blank', label: 'Blank', description: 'An empty project. Build any structure you like.',
    nodeTypes: [{ id: 'folder', label: 'Folder' }, { id: 'note', label: 'Note' }],
    contextRoles: [{ id: 'reference', label: 'Reference', description: 'Background the AI may use.' }, { id: 'style', label: 'Style', description: 'How the writing should sound.', always: true }],
    aiGuidance: 'Continue in the writer\'s own voice. Keep the tense, point of view and vocabulary already in use. Prefer concrete detail over summary.',
    seed: [d('README.md', '# Welcome\n\nStart writing, or create folders and documents from the explorer.\n')],
  },
  {
    id: 'novel', label: 'Novel', description: 'Books, arcs and chapters, with world and prose guides the AI can read.',
    nodeTypes: [{ id: 'books', label: 'Books' }, { id: 'book', label: 'Book' }, { id: 'arc', label: 'Arc' }, { id: 'chapter', label: 'Chapter' }, { id: 'folder', label: 'Folder' }, { id: 'character', label: 'Character' }, { id: 'location', label: 'Location' }],
    contextRoles: [
      { id: 'world', label: 'World', description: 'Characters, places and rules of the story.' },
      { id: 'prose', label: 'Prose style', description: 'Voice, tone and vocabulary.', always: true },
    ],
    aiGuidance: 'This is fiction prose. Continue the scene in the established point of view and tense, with the same sentence rhythm. Stay consistent with the characters, places and rules in the project context (names, traits, established facts). Favour concrete sensory detail and subtext over summary; never resolve plot the writer has not written. Keep dialogue in each character\'s voice.',
    seed: [
      f('Books', 'books'), f('Books/Book 1', 'book'), f('Books/Book 1/Arcs', 'folder'), f('Books/Book 1/Arcs/Arc 1', 'arc'),
      d('Books/Book 1/Arcs/Arc 1/Chapter 1.md', '# Chapter 1\n\n', 'chapter'),
      d('Books/Book 1/Arcs/Arc 1/Chapter 2.md', '# Chapter 2\n\n', 'chapter'),
      f('World', 'folder', 'world'), f('World/Characters', 'folder'), f('World/Locations', 'folder'), f('World/Rules', 'folder'),
      d('World/Characters/Protagonist.md', '# Protagonist\n\nWho they are, what they want, what stands in their way.\n', 'character'),
      f('Prose', 'folder', 'prose'),
      d('Prose/Style.md', '# Style\n\nPoint of view, tense, sentence rhythm.\n'),
      d('Prose/Tone.md', '# Tone\n\nThe mood the writing should keep.\n'),
      d('Prose/Vocabulary.md', '# Vocabulary\n\nWords to favour and words to avoid.\n'),
    ],
  },
  {
    id: 'album', label: 'Album / lyrics', description: 'Albums, songs and variations, with rhythm, rhyme and theme references.',
    nodeTypes: [{ id: 'albums', label: 'Albums' }, { id: 'album', label: 'Album' }, { id: 'songs', label: 'Songs' }, { id: 'song', label: 'Song' }, { id: 'variation', label: 'Variation' }, { id: 'final', label: 'Final' }, { id: 'folder', label: 'Folder' }],
    contextRoles: [
      { id: 'reference', label: 'Reference', description: 'Songs and lyrics that inspire this work.' },
      { id: 'rhythm', label: 'Rhythm', description: 'Meter and syllable patterns.', always: true },
      { id: 'rhyme', label: 'Rhyme', description: 'Rhyme schemes and word banks.' },
      { id: 'theme', label: 'Themes', description: 'What the songs are about.' },
    ],
    aiGuidance: 'These are song lyrics, written as short lines, not paragraphs. Continue with the next one or two lines only, keeping the line length and syllable count close to the lines just above (match the meter and stress pattern). Follow the rhyme scheme already in use: if the pattern is AABB or ABAB, give the line that completes it, and prefer fresh rhymes over clich\u00e9d ones. Stay on the song\'s theme, imagery and mood, and respect any rhythm, rhyme or theme notes in the project context. Keep repeated hooks and choruses exactly as written. In a verse, advance the story; do not restate the chorus. Do not add section labels or explanations.',
    seed: [
      f('Albums', 'albums'), f('Albums/Album 1', 'album'), f('Albums/Album 1/Songs', 'songs'), f('Albums/Album 1/Songs/Song 1', 'song'),
      d('Albums/Album 1/Songs/Song 1/Variation 1.md', '# Song 1 (variation 1)\n\n', 'variation'),
      d('Albums/Album 1/Songs/Song 1/Variation 2.md', '# Song 1 (variation 2)\n\n', 'variation'),
      d('Albums/Album 1/Songs/Song 1/Final.md', '# Song 1 (final)\n\n', 'final'),
      f('Albums/Album 1/Songs/Song 2', 'song'),
      f('Context', 'folder'),
      f('Context/References', 'folder', 'reference'), f('Context/Rhythm', 'folder', 'rhythm'), f('Context/Rhyme', 'folder', 'rhyme'), f('Context/Themes', 'folder', 'theme'),
    ],
  },
];
export const templateById = (id: string) => TEMPLATES.find((t) => t.id === id);
