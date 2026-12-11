import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'

vi.mock('@/services/bridge', () => ({
  inDesktop: () => false,
  readVault: async () => null,
  writeVault: async () => undefined,
  snapshotVault: async () => null,
  exportVault: async () => null,
  importVault: async () => null,
  applyDesktop: async () => undefined,
  broadcastChanged: async () => undefined,
}))

import QuickAdd from '@/components/QuickAdd.vue'
import { useTodoStore } from '@/store/todo'

let pinia: ReturnType<typeof createPinia>
let store: ReturnType<typeof useTodoStore>

beforeEach(async () => {
  localStorage.clear()
  pinia = createPinia()
  setActivePinia(pinia)
  store = useTodoStore()
  await store.initialize()
})

function mountAdd(props: Record<string, unknown> = {}) {
  return mount(QuickAdd, { props, global: { plugins: [pinia] } })
}

async function typeAndEnter(wrapper: ReturnType<typeof mountAdd>, text: string, init: Record<string, unknown> = {}) {
  const input = wrapper.find('.quick-add__field input')
  await input.setValue(text)
  await input.trigger('keydown', { key: 'Enter', ...init })
}

describe('QuickAdd', () => {
  it('files an undated task into the inbox by default', async () => {
    const wrapper = mountAdd({ source: 'main' })
    await typeAndEnter(wrapper, '买咖啡')

    expect(store.inboxTasks).toHaveLength(1)
    expect(store.todayTasks).toHaveLength(0)
    expect(wrapper.emitted('added')).toHaveLength(1)
  })

  it('puts an undated task on today when the view anchors to today', async () => {
    const wrapper = mountAdd({ source: 'floating', anchor: 'today' })
    await typeAndEnter(wrapper, '买咖啡')

    expect(store.todayTasks).toHaveLength(1)
    expect(store.todayTasks[0]).toMatchObject({ text: '买咖啡', bucket: 'plan', day: store.todayKey })
    expect(store.inboxTasks).toHaveLength(0)
  })

  it('still respects a date written in the input', async () => {
    const wrapper = mountAdd({ source: 'floating', anchor: 'today' })
    await typeAndEnter(wrapper, '明天 交稿')

    expect(store.todayTasks).toHaveLength(0)
    expect(store.openTasks[0].day).not.toBe(store.todayKey)
  })

  it('clears the input and emits cancel on Escape without adding', async () => {
    const wrapper = mountAdd({ source: 'floating', anchor: 'today' })
    const input = wrapper.find('.quick-add__field input')
    await input.setValue('算了')
    await input.trigger('keydown', { key: 'Escape' })

    expect(store.openTasks).toHaveLength(0)
    expect(wrapper.emitted('cancel')).toHaveLength(1)
  })
})
