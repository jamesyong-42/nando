/** What the editor's sidebar may ask of the editor (main.ts): its state and its commands. */
import type { ProjectDoc, Screens, Space, Stacking } from '../lib/document.ts';
import type { DataName, Standing } from '../lib/gallery.ts';
import type { Listed } from './api.ts';

export interface App {
  readonly projects: readonly Listed[];
  /** The address of the page in the frame, as the site has it: `/moonments/`. */
  readonly path: string;
  /** The case study in the frame, if it is one. */
  readonly slug: string | undefined;
  readonly doc: ProjectDoc | undefined;
  /** The data file the page in the frame is drawn from, if it is not a case study. */
  readonly data: { name: DataName; value: unknown } | undefined;
  readonly selected: number | undefined;
  readonly space: Space;
  readonly canUndo: boolean;
  readonly canRedo: boolean;

  /** Changes the document: one step back for the person editing. */
  change(
    next: unknown,
    options?: { key?: string; select?: number | undefined; now?: boolean },
  ): void;
  select(index: number | undefined): void;
  undo(): void;
  redo(): void;
  open(path: string): void;
  setSpace(space: Space): void;
  preview(): void;
  /** The page as visitors have it, with the sliders of the effects' strengths beside it. */
  effects(): void;
  /** The site's background: a group of fields for the sidebar of any page. */
  readonly background: { readonly element: HTMLElement; show(): void };
  /** The page as visitors have it, with the comments beside it: C holds a frame to mark. */
  comment(): void;
  /** How many comments are still open. */
  readonly comments: number;

  addText(): void;
  addFiles(files: readonly File[]): Promise<void>;
  /** A slideshow of pictures. */
  addSlideshow(files: readonly File[]): Promise<void>;
  /** More pictures for a slideshow. */
  addSlides(index: number, files: readonly File[]): Promise<void>;
  /** How far into its picture a panel is zoomed: 1 shows as much as its frame can. */
  zoom(index: number): number | undefined;
  setZoom(index: number, zoom: number): void;
  /** Lets the picture be dragged inside its frame. */
  cropPicture(index: number): void;
  /** A film from Vimeo: its link or its number. */
  addFilm(link: string): void;
  /** A film from a video file. */
  addFilmFile(file: File): Promise<void>;
  /** Gives a film its own video file, in place of Vimeo's or of the one it had. */
  uploadFilm(index: number, file: File): Promise<void>;
  /** Makes a clip a film, or a film a clip. */
  convert(index: number): Promise<void>;
  /** Whether a film plays from a file of its own. */
  hasFilmFile(index: number): boolean;
  replaceMedia(index: number, file: File): Promise<void>;
  replacePoster(index: number, file: File): Promise<void>;
  remove(index: number): void;
  duplicate(index: number): void;
  restack(index: number, to: Stacking): void;
  editText(index: number): void;
  /**
   * Highlights the words selected in the text that is being typed, or takes the highlight
   * off them. With none selected, `false` takes every highlight off the text.
   */
  highlight(index: number, on: boolean): void;
  /** Shows a panel on these screens; on phones it gets a place if it has none. */
  showOn(index: number, screens: Screens): void;

  /** A card in the gallery for a project, from a video file. */
  addCard(project: string, file: File): Promise<void>;
  replaceCardVideo(index: number, file: File): Promise<void>;
  replaceCardPoster(index: number, file: File): Promise<void>;
  /** A row in the gallery's list for a project, with a picture. */
  addArchiveRow(project: string, file: File): Promise<void>;

  /** Puts a project among the cards, in the list, in neither, or off the site. */
  stand(project: string, to: Standing): Promise<void>;

  /** Pictures and videos for the side works, each a work of its own. */
  addWorks(files: readonly File[]): Promise<void>;
  /** Another file for a side work. */
  replaceWork(index: number, file: File): Promise<void>;

  createPage(title: string): Promise<void>;
  removePage(slug: string): Promise<void>;
  movePage(slug: string, by: -1 | 1): Promise<void>;

  toast(message: string, bad?: boolean): void;
  /** Saves what is not yet saved, and resolves when it is. */
  settle(): Promise<void>;
}
