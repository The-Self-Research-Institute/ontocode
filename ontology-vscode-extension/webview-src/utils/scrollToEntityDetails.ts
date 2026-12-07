export function scrollToEntityDetails(container: HTMLElement, details: HTMLElement): (() => void) | undefined {
  const start = container.scrollTop;
  const target = start + details.getBoundingClientRect().top
    - container.getBoundingClientRect().top - container.clientTop;
  const end = Math.max(0, Math.min(target, container.scrollHeight - container.clientHeight));
  const distance = end - start;
  if (Math.abs(distance) < 1 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    container.scrollTop = end;
    return;
  }

  const duration = Math.min(560, Math.max(320, Math.abs(distance) * 0.55));
  let startTime: number | undefined;
  let frame = 0;
  const cancel = () => {
    window.cancelAnimationFrame(frame);
    container.removeEventListener("pointerdown", cancel);
    container.removeEventListener("wheel", cancel);
  };
  const tick = (time: number) => {
    if (!details.isConnected) {
      cancel();
      return;
    }
    startTime ??= time;
    const progress = Math.min((time - startTime) / duration, 1);
    const eased = progress * progress * (3 - 2 * progress);
    container.scrollTop = start + distance * eased;
    if (progress === 1) {
      cancel();
    } else {
      frame = window.requestAnimationFrame(tick);
    }
  };
  container.addEventListener("pointerdown", cancel, { passive: true });
  container.addEventListener("wheel", cancel, { passive: true });
  frame = window.requestAnimationFrame(tick);
  return cancel;
}
