const DOUBLE_CLICK_MS = 300;

export function laterClick() {
  let waiting: ReturnType<typeof setTimeout> | undefined;
  const cancel = () => clearTimeout(waiting);
  return {
    cancel,
    single(run: () => void) {
      cancel();
      waiting = setTimeout(run, DOUBLE_CLICK_MS);
    }
  };
}
