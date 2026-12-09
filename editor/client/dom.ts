/** A few lines in place of a UI library: elements with their properties and children. */

type Child = Node | string | false | null | undefined;

type Props<T extends HTMLElement> = Partial<Omit<T, 'style' | 'dataset' | 'children'>> & {
  class?: string;
  style?: Partial<CSSStyleDeclaration>;
  data?: Record<string, string>;
  on?: { [E in keyof HTMLElementEventMap]?: (event: HTMLElementEventMap[E]) => void };
};

/** An element. `owner` is the document it is for: the editor's own, or the framed page's. */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Props<HTMLElementTagNameMap[K]> = {},
  children: readonly Child[] = [],
  owner: Document = document,
): HTMLElementTagNameMap[K] {
  const element = owner.createElement(tag);
  const { class: name, style, data, on, ...rest } = props;
  if (name) element.className = name;
  if (style) Object.assign(element.style, style);
  if (data) Object.assign(element.dataset, data);
  if (on) {
    for (const [type, listener] of Object.entries(on)) {
      element.addEventListener(type, listener as EventListener);
    }
  }
  Object.assign(element, rest);
  element.append(...children.filter((child): child is Node | string => Boolean(child)));
  return element;
}

/** Whether a key press belongs to something being typed into. */
export function typing(target: EventTarget | null): boolean {
  if (!target || !('tagName' in target)) return false;
  const element = target as HTMLElement;
  return (
    element.isContentEditable ||
    element.tagName === 'INPUT' ||
    element.tagName === 'TEXTAREA' ||
    element.tagName === 'SELECT'
  );
}
