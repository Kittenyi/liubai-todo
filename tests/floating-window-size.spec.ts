import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const monitorMock = vi.hoisted(() => ({ currentMonitor: vi.fn() }))

const nativeWindow = vi.hoisted(() => ({
  label: 'floating',
  scaleFactor: vi.fn(),
  innerSize: vi.fn(),
  outerPosition: vi.fn(),
  setSize: vi.fn(),
  setPosition: vi.fn(),
  setResizable: vi.fn(),
}))

vi.mock('@tauri-apps/api/window', () => ({
  appWindow: nativeWindow,
  currentMonitor: monitorMock.currentMonitor,
  LogicalSize: class {
    constructor(public width: number, public height: number) {}
  },
  PhysicalPosition: class {
    constructor(public x: number, public y: number) {}
  },
}))

describe('native floating window size', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.resetAllMocks()
    vi.stubGlobal('__TAURI__', {})
    nativeWindow.label = 'floating'
    nativeWindow.scaleFactor.mockResolvedValue(2)
    nativeWindow.innerSize.mockResolvedValue({ toLogical: (scale: number) => ({ width: 640 / scale, height: 860 / scale }) })
    nativeWindow.outerPosition.mockResolvedValue({ x: 200, y: 300 })
    nativeWindow.setSize.mockResolvedValue(undefined)
    nativeWindow.setPosition.mockResolvedValue(undefined)
    nativeWindow.setResizable.mockResolvedValue(undefined)
    monitorMock.currentMonitor.mockResolvedValue(null)
  })

  afterEach(() => vi.unstubAllGlobals())

  it('shrinks into an 80px orb and reports the panel size for restoring', async () => {
    const { enterFloatingOrb, FLOATING_ORB_SIZE } = await import('@/services/runtime')
    const size = await enterFloatingOrb()

    expect(FLOATING_ORB_SIZE).toBe(80)
    expect(size).toEqual({ width: 320, height: 430 })
    expect(nativeWindow.setSize).toHaveBeenLastCalledWith(expect.objectContaining({ width: 80, height: 80 }))
    expect(nativeWindow.setResizable).toHaveBeenLastCalledWith(false)
    // 面板右下角 (200+640, 300+860) 减去悬浮球的 160px
    expect(nativeWindow.setPosition).toHaveBeenLastCalledWith(expect.objectContaining({ x: 680, y: 1000 }))
  })

  it('restores the remembered panel size from the orb', async () => {
    const { exitFloatingOrb } = await import('@/services/runtime')
    await exitFloatingOrb({ width: 360, height: 500 })

    expect(nativeWindow.setSize).toHaveBeenLastCalledWith(expect.objectContaining({ width: 360, height: 500 }))
    // 以悬浮球右下角为锚点向外展开
    expect(nativeWindow.setPosition).toHaveBeenLastCalledWith(expect.objectContaining({ x: -360, y: -540 }))
    expect(nativeWindow.setResizable).toHaveBeenLastCalledWith(true)
  })

  it('leaves the browser preview and other windows untouched', async () => {
    const { enterFloatingOrb, exitFloatingOrb } = await import('@/services/runtime')
    nativeWindow.label = 'main'
    await enterFloatingOrb()
    await exitFloatingOrb({ width: 360, height: 500 })
    vi.unstubAllGlobals()
    await enterFloatingOrb()
    await exitFloatingOrb({ width: 360, height: 500 })

    expect(nativeWindow.setSize).not.toHaveBeenCalled()
    expect(nativeWindow.setResizable).not.toHaveBeenCalled()
  })
})
