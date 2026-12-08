/** Create an element, set its class, text and attributes, and append it to `parent` when there is one. */
export function el<K extends keyof HTMLElementTagNameMap>(
  parent: Element | null,
  tag: K,
  options: { cls?: string; text?: string; attrs?: Record<string, string> } = {},
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (options.cls !== undefined) {
    node.className = options.cls;
  }
  if (options.text !== undefined) {
    node.textContent = options.text;
  }
  for (const [name, value] of Object.entries(options.attrs ?? {})) {
    node.setAttribute(name, value);
  }
  parent?.append(node);
  return node;
}
