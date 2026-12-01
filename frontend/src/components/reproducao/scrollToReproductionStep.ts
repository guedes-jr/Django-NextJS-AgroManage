export function scrollToReproductionStep(element: HTMLElement | null, block: ScrollLogicalPosition = "start") {
  if (!element) return;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  element.scrollIntoView({ behavior: reduceMotion ? "instant" : "smooth", block });
}
