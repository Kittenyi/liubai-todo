import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import FloatingView from '@/views/FloatingView.vue'
import MainView from '@/views/MainView.vue'
import QuickCaptureView from '@/views/QuickCaptureView.vue'
import { useTodoStore } from '@/stores/todo'
import { enterFloatingOrb, exitFloatingOrb, listenCurrentWindowFocus, startCurrentWindowDragging } from '@/services/runtime'

vi.mock('@/services/runtime', () => ({
  configureDesktop: vi.fn().mockResolvedValue(undefined),
  createBackup: vi.fn(),
  emitTaskChanged: vi.fn().mockResolvedValue(undefined),
  enterFloatingOrb: vi.fn().mockResolvedValue({ width: 320, height: 430 }),
  exitFloatingOrb: vi.fn().mockResolvedValue(undefined),
  exportAppData: vi.fn(),
  hideCurrentWindow: vi.fn(),
  importAppData: vi.fn(),
  isTauri: () => false,
  listenCurrentWindowFocus: vi.fn().mockResolvedValue(() => undefined),
  listenTaskChanged: vi.fn().mockResolvedValue(() => undefined),
  loadAppData: vi.fn(),
  saveAppData: vi.fn(),
  setFloatingClickThrough: vi.fn().mockResolvedValue(undefined),
  showWindow: vi.fn().mockResolvedValue(undefined),
  startCurrentWindowDragging: vi.fn().mockResolvedValue(undefined),
}))

function navTab(wrapper: ReturnType<typeof mount>, label: string) {
  return wrapper.findAll('.nav-tab').find((button) => button.text().includes(label))
}

async function expandFloating(wrapper: ReturnType<typeof mount>) {
  await wrapper.get('.floating-orb').trigger('click')
  await flushPromises()
  await nextTick()
}

describe('window controls', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    vi.mocked(enterFloatingOrb).mockResolvedValue({ width: 320, height: 430 })
  })

  it('filters and sorts tasks from the main window controls', async () => {
    const store = useTodoStore()
    store.addTask('今天 普通任务')
    store.addTask('!!! 今天 紧急任务')
    const wrapper = mount(MainView)

    await wrapper.get('.page-heading__actions .ghost-button').trigger('click')
    expect(wrapper.find('.heading-popover').exists()).toBe(true)
    expect(wrapper.text()).toContain('仅已完成')
    const urgentFilter = wrapper.findAll('.heading-popover button').find((button) => button.text().includes('P3 紧急'))
    await urgentFilter?.trigger('click')
    expect(wrapper.findAll('.task-row__title').map((item) => item.text())).toEqual(['紧急任务'])

    const clearFilter = wrapper.findAll('.heading-popover button').find((button) => button.text().includes('清除筛选'))
    await clearFilter?.trigger('click')
    expect(wrapper.findAll('.task-row__title').map((item) => item.text())).toContain('普通任务')

    await wrapper.get('.icon-ghost').trigger('click')
    expect(wrapper.find('.sort-popover').exists()).toBe(true)
    expect(wrapper.text()).toContain('最近创建')
    const titleSort = wrapper.findAll('.sort-popover button').find((button) => button.text().includes('任务名称'))
    await titleSort?.trigger('click')
    expect(wrapper.findAll('.task-row__title').map((item) => item.text())).toEqual(['紧急任务', '普通任务'])
  })

  it('hides the task search field on the settings page', async () => {
    const wrapper = mount(MainView)
    expect(wrapper.find('.search-box').exists()).toBe(true)

    await wrapper.get('[aria-label="设置"]').trigger('click')

    expect(wrapper.find('.search-box').exists()).toBe(false)
    expect(wrapper.find('.app-header').exists()).toBe(true)
  })

  it('requires confirmation before permanently clearing the trash', async () => {
    const store = useTodoStore()
    const task = store.addTask('待删除任务')
    store.deleteTask(task!.id)
    const wrapper = mount(MainView)

    await navTab(wrapper, '回收站')?.trigger('click')
    await wrapper.get('.danger-button').trigger('click')

    expect(wrapper.get('[role="dialog"]').text()).toContain('无法找回')
    expect(store.deletedTasks).toHaveLength(1)

    const cancel = wrapper.findAll('.confirm-dialog__actions button').find((button) => button.text() === '取消')
    await cancel?.trigger('click')
    expect(store.deletedTasks).toHaveLength(1)
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)

    await wrapper.get('.danger-button').trigger('click')
    await wrapper.get('.confirm-dialog__danger').trigger('click')
    await flushPromises()

    expect(store.deletedTasks).toHaveLength(0)
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
  })

  it('moves tasks between the inbox and today from the task menu', async () => {
    const store = useTodoStore()
    const task = store.addTask('稍后整理资料')!
    const wrapper = mount(MainView)

    await navTab(wrapper, '收集箱')?.trigger('click')
    expect(wrapper.text()).toContain('稍后整理资料')

    await wrapper.get('.task-menu .icon-button').trigger('click')
    const moveToToday = wrapper.findAll('.task-menu__popover button').find((button) => button.text().includes('移到今天'))
    await moveToToday?.trigger('click')
    expect(task.status).toBe('active')
    expect(task.scheduledDate).not.toBeNull()
    expect(wrapper.text()).not.toContain('稍后整理资料')

    await navTab(wrapper, '今天')?.trigger('click')
    await wrapper.get('.task-menu .icon-button').trigger('click')
    const moveToInbox = wrapper.findAll('.task-menu__popover button').find((button) => button.text().includes('移到收集箱'))
    await moveToInbox?.trigger('click')

    expect(task.status).toBe('inbox')
    expect(task.scheduledDate).toBeNull()
  })

  it('starts dragging from the panel background only while unlocked', async () => {
    const store = useTodoStore()
    const wrapper = mount(FloatingView)
    await expandFloating(wrapper)

    await wrapper.get('.floating-date').trigger('pointerdown', { button: 0 })
    expect(startCurrentWindowDragging).toHaveBeenCalledTimes(1)

    store.updateSettings({ floatingLocked: true })
    await wrapper.vm.$nextTick()
    await wrapper.get('.floating-date').trigger('pointerdown', { button: 0 })
    expect(startCurrentWindowDragging).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it('drags from a task row only after a short press', async () => {
    const store = useTodoStore()
    store.addTask('今天 按住才拖动')
    const wrapper = mount(FloatingView)
    await expandFloating(wrapper)

    const row = wrapper.get('.floating-list .task-row')
    await row.trigger('pointerdown', { button: 0 })
    await row.trigger('pointerup')
    expect(startCurrentWindowDragging).not.toHaveBeenCalled()

    vi.useFakeTimers()
    await row.trigger('pointerdown', { button: 0 })
    vi.advanceTimersByTime(200)
    expect(startCurrentWindowDragging).toHaveBeenCalledTimes(1)
    vi.useRealTimers()
    wrapper.unmount()
  })

  it('collapses into an orb and expands back into the task list', async () => {
    const store = useTodoStore()
    store.addTask('今天 悬浮球测试')
    const wrapper = mount(FloatingView)

    expect(wrapper.find('.floating-orb').exists()).toBe(true)
    expect(wrapper.find('.floating-list').exists()).toBe(false)

    await expandFloating(wrapper)
    expect(exitFloatingOrb).toHaveBeenCalledWith({ width: 320, height: 430 })
    expect(wrapper.findAll('.floating-list .task-row')).toHaveLength(1)

    await wrapper.get('[aria-label="收起为悬浮球"]').trigger('click')
    await flushPromises()
    expect(enterFloatingOrb).toHaveBeenCalledTimes(1)
    expect(wrapper.find('.floating-orb').exists()).toBe(true)
    expect(wrapper.find('.floating-list').exists()).toBe(false)
    expect(wrapper.get('.floating-orb').attributes('title')).toContain('1 项待办')
    wrapper.unmount()
  })

  it('shows the inline quick add in the top area in place of the date block', async () => {
    const store = useTodoStore()
    const wrapper = mount(FloatingView)
    await expandFloating(wrapper)

    expect(wrapper.find('.floating-empty').exists()).toBe(true)
    expect(wrapper.text()).not.toContain('今天的任务都完成了')

    await wrapper.get('.floating-add').trigger('click')

    expect(wrapper.find('.floating-empty').exists()).toBe(false)
    expect(wrapper.find('.floating-date').exists()).toBe(false)
    const inline = wrapper.get('.floating-shell > .quick-add')
    // 输入框在头部之下、列表之前，属于「上方的框」
    expect(inline.element.nextElementSibling?.className).toContain('floating-list')
    await inline.get('input').setValue('今天 写一件小事')
    await inline.get('input').trigger('keydown', { key: 'Enter' })
    await flushPromises()

    expect(store.todayTasks).toHaveLength(1)
    expect(wrapper.find('.quick-add').exists()).toBe(false)
    expect(wrapper.find('.floating-date').exists()).toBe(true)
    expect(wrapper.findAll('.floating-list .task-row')).toHaveLength(1)
    wrapper.unmount()
  })

  it('shows every active task for today in compact mode', async () => {
    const store = useTodoStore()
    store.updateSettings({ floatingCompact: true })
    for (let index = 1; index <= 4; index += 1) store.addTask(`今天 今日任务 ${index}`)

    const wrapper = mount(FloatingView)
    await expandFloating(wrapper)

    expect(wrapper.findAll('.floating-list .task-row')).toHaveLength(4)
  })

  it('focuses the quick capture input whenever its window gains focus', async () => {
    const wrapper = mount(QuickCaptureView, { attachTo: document.body })
    await flushPromises()

    const input = wrapper.get('input').element as HTMLInputElement
    input.blur()
    const focusHandler = vi.mocked(listenCurrentWindowFocus).mock.calls.at(-1)?.[0]
    focusHandler?.(true)
    await nextTick()

    expect(document.activeElement).toBe(input)
    wrapper.unmount()
  })
})
