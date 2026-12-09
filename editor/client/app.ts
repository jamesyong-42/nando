/** What the editor's sidebar may ask of the editor (main.ts): its state and its commands. */
import type { ProjectDoc, Space, Stacking } from '../lib/document.ts';
import type { Listed } from './api.ts';

export interface App {
  readonly projects: readonly Listed[];
  /** The address of the page in the frame, as the site has it: `/moonments/`. */
  readonly path: string;
  /** The case study in the frame, if it is one. */
  readonly slug: string | undefined;
  readonly doc: ProjectDoc | undefined;
  readonly selected: number | undefined;
  readonly space: Space;
  readonly canUndo: boolean;
  readonly canRedo: boolean;

  /** Changes the document: one step back for the person editing. */
  change(
    next: ProjectDoc,
    options?: { key?: string; select?: number | undefined; now?: boolean },
  ): void;
  select(index: number | undefined): void;
  undo(): void;
  redo(): void;
  open(path: string): void;
  setSpace(space: Space): void;
  preview(): void;

  addText(): void;
  addFiles(files: readonly File[]): Promise<void>;
  addFilm(link: string): void;
  replaceMedia(index: number, file: File): Promise<void>;
  replacePoster(index: number, file: File): Promise<void>;
  remove(index: number): void;
  duplicate(index: number): void;
  restack(index: number, to: Stacking): void;
  editText(index: number): void;

  createPage(title: string): Promise<void>;
  removePage(slug: string): Promise<void>;
  movePage(slug: string, by: -1 | 1): Promise<void>;

  toast(message: string, bad?: boolean): void;
  /** Saves what is not yet saved, and resolves when it is. */
  settle(): Promise<void>;
}
