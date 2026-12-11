import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

interface WindowConfig {
  label: string
  visible?: boolean
  hiddenTitle?: boolean
  width?: number
  height?: number
}

const config = JSON.parse(readFileSync(resolve(process.cwd(), 'src-tauri/tauri.conf.json'), 'utf8'))
const rustSource = readFileSync(resolve(process.cwd(), 'src-tauri/src/main.rs'), 'utf8')

function windowConfig(label: string): WindowConfig | undefined {
  return (config.tauri.windows as WindowConfig[]).find((item) => item.label === label)
}

describe('startup window contract', () => {
  it('opens the main window and the floating window on launch', () => {
    expect(windowConfig('main')?.visible).toBe(true)
    expect(windowConfig('quick-capture')?.visible).toBe(false)
    expect(windowConfig('floating')?.visible).toBe(true)
  })

  it('starts the floating window as an 80px orb pinned to the bottom-right', () => {
    expect(windowConfig('floating')?.width).toBe(80)
    expect(windowConfig('floating')?.height).toBe(80)
    expect(rustSource).toContain('const FLOATING_ORB_SIZE: f64 = 80.0;')
    expect(rustSource).toContain('fn place_floating_bottom_right')
  })

  it('keeps the main window free of a duplicated native title', () => {
    expect(windowConfig('main')?.hiddenTitle).toBe(true)
  })
})
