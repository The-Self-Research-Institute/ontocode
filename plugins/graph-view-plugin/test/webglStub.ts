const constants = new Proxy(class {}, {
  get: (target, property) => (property in target ? Reflect.get(target, property) : 0)
});

for (const name of ['WebGL2RenderingContext', 'WebGLRenderingContext']) {
  if (!(name in globalThis)) {
    Object.defineProperty(globalThis, name, { value: constants, configurable: true });
  }
}
