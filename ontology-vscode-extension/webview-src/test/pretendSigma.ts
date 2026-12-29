export const stage = { width: 800, height: 600, live: null as any, drawn: 0, names: [] as string[], refreshed: null as any };

export async function pretendSigma(original: () => Promise<typeof import("sigma")>) {
  (globalThis as any).WebGL2RenderingContext ??= { FLOAT: 5126, UNSIGNED_BYTE: 5121, UNSIGNED_INT: 5125 };
  const real = await original();
  class PretendSigma {
    camera = new real.Camera();
    listeners = new Map<string, Set<(payload?: any) => void>>();
    box = { x: [0, 1], y: [0, 1] };
    mouse = { isMoving: false, isMouseDown: false, isPanningStage: false, lastMouseX: null, lastMouseY: null, draggedEvents: 0, settings: { draggedEventsTolerance: 3 } };
    touch = { isMoving: false };
    constructor(readonly graph: any, readonly container: any, readonly options: any) { stage.live = this; stage.drawn++; }
    on(name: string, run: any) { this.listeners.set(name, (this.listeners.get(name) ?? new Set()).add(run)); return this; }
    off(name: string, run: any) { this.listeners.get(name)?.delete(run); return this; }
    emit(name: string, payload?: any) { [...(this.listeners.get(name) ?? [])].forEach((run) => run(payload)); }
    getCamera() { return this.camera; }
    getGraph() { return this.graph; }
    getDimensions() { return { width: stage.width, height: stage.height }; }
    getMouseCaptor() { return this.mouse; }
    getTouchCaptor() { return this.touch; }
    getSetting() { return 100; }
    setSettings() { return this; }
    setCustomBBox(box: any) { this.box = box; return this; }
    getNodeDisplayedLabels() { return new Set(stage.names.filter((id) => this.options.nodeReducer(id, { label: id }).labelVisibility !== "hidden")); }
    getNodeDisplayData(id: string) { return this.graph.hasNode(id) ? { ...this.framed(this.graph.getNodeAttributes(id)), size: 5, label: id } : undefined; }
    scaleSize(size: number) { return size; }
    refresh(options?: any) { stage.refreshed = options; this.emit("afterRender"); return this; }
    kill() { this.camera.cancelAnimation(); this.listeners.clear(); }
    framed({ x, y }: any) { return { x: (x - this.box.x[0]) / (this.box.x[1] - this.box.x[0]), y: (y - this.box.y[0]) / (this.box.y[1] - this.box.y[0]) }; }
    framedGraphToViewport({ x, y }: any, { cameraState = this.camera.getState() }: any = {}) {
      const across = Math.min(stage.width, stage.height) - 60;
      return { x: stage.width / 2 + ((x - cameraState.x) / cameraState.ratio) * across, y: stage.height / 2 - ((y - cameraState.y) / cameraState.ratio) * across };
    }
    graphToViewport(point: any, options?: any) { return this.framedGraphToViewport(this.framed(point), options); }
    viewportToGraph({ x, y }: any, { cameraState = this.camera.getState() }: any = {}) {
      const across = Math.min(stage.width, stage.height) - 60;
      const framed = { x: cameraState.x + ((x - stage.width / 2) * cameraState.ratio) / across, y: cameraState.y - ((y - stage.height / 2) * cameraState.ratio) / across };
      return { x: this.box.x[0] + framed.x * (this.box.x[1] - this.box.x[0]), y: this.box.y[0] + framed.y * (this.box.y[1] - this.box.y[0]) };
    }
  }
  return { ...real, default: PretendSigma, Sigma: PretendSigma };
}
