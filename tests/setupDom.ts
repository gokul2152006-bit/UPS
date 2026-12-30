/**
 * Minimal browser APIs React Flow needs when rendered outside a real browser.
 * Mirrors the mocks documented in the React Flow testing guide, plus a
 * ResizeObserver that reports a size immediately so node measuring completes
 * (React Flow only draws edges once its nodes have been measured).
 */

const WIDTH = 220
const HEIGHT = 68

class ResizeObserverMock {
  constructor(private readonly callback: ResizeObserverCallback) {}

  observe(target: Element) {
    const rect = { x: 0, y: 0, width: WIDTH, height: HEIGHT, top: 0, left: 0, right: WIDTH, bottom: HEIGHT }
    this.callback(
      [{ target, contentRect: rect, borderBoxSize: [], contentBoxSize: [], devicePixelContentBoxSize: [] } as unknown as ResizeObserverEntry],
      this as unknown as ResizeObserver,
    )
  }
  unobserve() {}
  disconnect() {}
}

class DOMMatrixReadOnlyMock {
  m22 = 1
  constructor(readonly transform?: string) {}
}

export function installFlowMocks() {
  const target = globalThis as unknown as Record<string, unknown>
  target.ResizeObserver = ResizeObserverMock
  target.DOMMatrixReadOnly = DOMMatrixReadOnlyMock

  Object.defineProperties(globalThis.HTMLElement.prototype, {
    offsetHeight: { get() { return HEIGHT }, configurable: true },
    offsetWidth: { get() { return WIDTH }, configurable: true },
  })

  globalThis.Element.prototype.getBoundingClientRect = function () {
    return {
      x: 0, y: 0, width: WIDTH, height: HEIGHT, top: 0, left: 0, right: WIDTH, bottom: HEIGHT,
      toJSON: () => ({}),
    } as DOMRect
  }

  ;(globalThis.SVGElement.prototype as unknown as { getBBox: () => DOMRect }).getBBox = () =>
    ({ x: 0, y: 0, width: 0, height: 0 }) as DOMRect
  if (!globalThis.HTMLElement.prototype.scrollIntoView) {
    globalThis.HTMLElement.prototype.scrollIntoView = () => {}
  }
}
