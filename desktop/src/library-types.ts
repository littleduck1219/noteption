export type DocKey = { kind: string; projectId: string | null; relative: string };
export type Project = { id: string; name: string; slug: string; projectPath: string; wikiRoot: string; storageRoot: string };
export type Entry = { key: DocKey; title: string; path: string; projectName: string | null; projectIds: string[] };
export type Catalog = { documents: Entry[]; projects: Project[]; warnings: string[]; contextToken: string };
export type Note = { key: DocKey; title: string; path: string; content: string; token: string | null; contextToken: string };
export type Links = { projectIds: string[]; token: string; contextToken: string };
