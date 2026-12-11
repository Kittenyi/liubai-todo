import type { AppData, AppSettings, Task } from '@/domain/task'

export const isTauri = (): boolean => '__TAURI__' in window

async function invoke<T>(command: string, payload?: Record<string, unknown>): Promise<T> {
  const { invoke: tauriInvoke } = await import('@tauri-apps/api/tauri')
  return tauriInvoke<T>(command, payload)
}

export async function loadAppData(): Promise<AppData | null> {
  if (!isTauri()) return null
  return invoke<AppData>('load_app_data')
}

export async function saveAppData(data: AppData): Promise<void> {
  if (!isTauri()) return
  await invoke('save_app_data', { data })
}

export async function exportAppData(data: AppData): Promise<string | null> {
  if (!isTauri()) {
    const filename = `浮光Todo-${new Date().toISOString().slice(0, 10)}.json`
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const anchor = document.createElement('a')
    anchor.href = URL.createObjectURL(blob)
    anchor.download = filename
    anchor.click()
    URL.revokeObjectURL(anchor.href)
    return filename
  }
  const { save } = await import('@tauri-apps/api/dialog')
  const path = await save({
    defaultPath: `浮光Todo-${new Date().toISOString().slice(0, 10)}.json`,
    filters: [{ name: 'JSON', extensions: ['json'] }],
  })
  if (!path) return null
  return invoke<string>('export_app_data', { data, path })
}

export async function importAppData(): Promise<AppData | null> {
  if (!isTauri()) return null
  const { open } = await import('@tauri-apps/api/dialog')
  const path = await open({
    multiple: false,
    filters: [{ name: 'JSON', extensions: ['json'] }],
  })
  if (typeof path !== 'string') return null
  return invoke<AppData>('import_app_data', { path })
}

export async function createBackup(data: AppData): Promise<string | null> {
  if (!isTauri()) return null
  return invoke<string>('create_backup', { data })
}

export async function configureDesktop(settings: AppSettings): Promise<void> {
  if (!isTauri()) return
  await invoke('configure_desktop', { settings })
}

export async function showWindow(label: 'main' | 'quick-capture' | 'floating'): Promise<void> {
  if (!isTauri()) return
  await invoke('show_window', { label })
}

export async function hideCurrentWindow(): Promise<void> {
  if (!isTauri()) return
  const { appWindow } = await import('@tauri-apps/api/window')
  await invoke('hide_window', { label: appWindow.label })
}

export async function startCurrentWindowDragging(): Promise<void> {
  if (!isTauri()) return
  const { appWindow } = await import('@tauri-apps/api/window')
  await appWindow.startDragging()
}

export const FLOATING_ORB_SIZE = 80

function clampToMonitor(
  monitor: { position: { x: number; y: number }; size: { width: number; height: number } } | null,
  x: number,
  y: number,
  width: number,
  height: number,
): { x: number; y: number } {
  if (!monitor) return { x, y }
  const pad = 8
  const minX = monitor.position.x + pad
  const minY = monitor.position.y + pad
  const maxX = monitor.position.x + monitor.size.width - width - pad
  const maxY = monitor.position.y + monitor.size.height - height - pad
  return { x: Math.min(Math.max(x, minX), Math.max(minX, maxX)), y: Math.min(Math.max(y, minY), Math.max(minY, maxY)) }
}

/**
 * 收起为悬浮球：窗口缩成 80×80，并锚定面板右下角，避免球跳到屏幕另一侧。
 * 返回收起前的面板尺寸，供展开时还原。
 */
export async function enterFloatingOrb(): Promise<{ width: number; height: number }> {
  const fallback = { width: 320, height: 430 }
  if (!isTauri()) return fallback
  const { appWindow, LogicalSize, PhysicalPosition } = await import('@tauri-apps/api/window')
  if (appWindow.label !== 'floating') return fallback

  const scale = await appWindow.scaleFactor()
  const size = (await appWindow.innerSize()).toLogical(scale)
  const position = await appWindow.outerPosition()
  const orbPhysical = Math.round(FLOATING_ORB_SIZE * scale)
  const right = position.x + Math.round(size.width * scale)
  const bottom = position.y + Math.round(size.height * scale)

  // 先缩尺寸再锁缩放：macOS 会忽略「不可缩放」窗口的 setSize。
  await appWindow.setSize(new LogicalSize(FLOATING_ORB_SIZE, FLOATING_ORB_SIZE))
  await appWindow.setPosition(new PhysicalPosition(right - orbPhysical, bottom - orbPhysical))
  await appWindow.setResizable(false).catch(() => undefined)
  return { width: size.width, height: size.height }
}

/** 从悬浮球展开为面板：窗口还原尺寸，仍以右下角为锚点，并保证落在屏幕内。 */
export async function exitFloatingOrb(size: { width: number; height: number }): Promise<void> {
  if (!isTauri()) return
  const { appWindow, LogicalSize, PhysicalPosition, currentMonitor } = await import('@tauri-apps/api/window')
  if (appWindow.label !== 'floating') return

  const scale = await appWindow.scaleFactor()
  const position = await appWindow.outerPosition()
  const monitor = await currentMonitor().catch(() => null)
  const orbPhysical = Math.round(FLOATING_ORB_SIZE * scale)
  const widthPhysical = Math.round(size.width * scale)
  const heightPhysical = Math.round(size.height * scale)
  const target = clampToMonitor(
    monitor,
    position.x + orbPhysical - widthPhysical,
    position.y + orbPhysical - heightPhysical,
    widthPhysical,
    heightPhysical,
  )

  // 恢复可缩放后再改尺寸，否则系统不会接受新的窗口大小。
  await appWindow.setResizable(true).catch(() => undefined)
  await appWindow.setSize(new LogicalSize(size.width, size.height))
  await appWindow.setPosition(new PhysicalPosition(target.x, target.y))
}

export async function closeCurrentWindow(): Promise<void> {
  if (!isTauri()) return
  const { appWindow } = await import('@tauri-apps/api/window')
  await appWindow.close()
}

export async function setFloatingClickThrough(enabled: boolean): Promise<void> {
  if (!isTauri()) return
  await invoke('set_floating_click_through', { enabled })
}

export async function setFloatingAlwaysOnTop(enabled: boolean): Promise<void> {
  if (!isTauri()) return
  await invoke('set_floating_always_on_top', { enabled })
}

export async function emitTaskChanged(tasks: Task[]): Promise<void> {
  if (!isTauri()) return
  const { emit } = await import('@tauri-apps/api/event')
  await emit('tasks://changed', { revision: Date.now(), count: tasks.length })
}

export async function listenTaskChanged(callback: () => void): Promise<() => void> {
  if (!isTauri()) return () => undefined
  const { listen } = await import('@tauri-apps/api/event')
  return listen('tasks://changed', callback)
}

export async function listenCurrentWindowFocus(callback: (focused: boolean) => void): Promise<() => void> {
  if (!isTauri()) return () => undefined
  const { appWindow } = await import('@tauri-apps/api/window')
  return appWindow.onFocusChanged(({ payload }) => callback(payload))
}

export async function currentWindowLabel(): Promise<string> {
  if (!isTauri()) return new URLSearchParams(location.search).get('window') ?? 'main'
  const { appWindow } = await import('@tauri-apps/api/window')
  return appWindow.label
}
