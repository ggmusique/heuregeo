export function resizeTextarea(element: HTMLTextAreaElement): void {
  element.style.height = "auto";
  element.style.height = `${element.scrollHeight}px`;
}

export function keepFieldVisible(element: HTMLElement, gap = 20): void {
  const viewport = window.visualViewport;
  const viewTop = viewport?.offsetTop ?? 0;
  const viewHeight = viewport?.height ?? window.innerHeight;
  const viewBottom = viewTop + viewHeight;
  const rect = element.getBoundingClientRect();

  if (rect.bottom > viewBottom - gap) {
    window.scrollBy?.(0, rect.bottom - viewBottom + gap);
    return;
  }

  if (rect.top < viewTop + gap) {
    window.scrollBy?.(0, rect.top - viewTop - gap);
  }
}

export function revealField(element: HTMLTextAreaElement): void {
  resizeTextarea(element);
  keepFieldVisible(element);
}
