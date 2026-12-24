/** The native side of React Native's own renderer: nodes that do nothing, and a way to send raw touches into it. */
export const fabricStub: { raw: (target: unknown, type: string, event: unknown) => void; handles: unknown[] } = { raw: () => undefined, handles: [] }
const node = (tag: number) => ({ tag, children: [] as unknown[] })
Object.assign(globalThis, { nativeFabricUIManager: {
  createNode: (tag: number, _name: string, _root: number, _props: unknown, handle: unknown) => { fabricStub.handles.push(handle); return node(tag) },
  cloneNode: (n: object) => ({ ...n }), cloneNodeWithNewChildren: (n: object) => ({ ...n, children: [] }), cloneNodeWithNewProps: (n: object) => ({ ...n }), cloneNodeWithNewChildrenAndProps: (n: object) => ({ ...n, children: [] }),
  createChildSet: () => [], appendChild: () => undefined, appendChildToSet: () => undefined, completeRoot: () => undefined,
  registerEventHandler: (handler: typeof fabricStub.raw) => { fabricStub.raw = handler }, setIsJSResponder: () => undefined, measure: () => undefined, measureInWindow: () => undefined,
  unstable_DefaultEventPriority: 0x20, unstable_DiscreteEventPriority: 0x2, unstable_getCurrentEventPriority: () => 0x2,
} })
