# 留白 Todo

[![release](https://img.shields.io/github/v/release/Kittenyi/liubai-todo?label=release&color=b5432a)](https://github.com/Kittenyi/liubai-todo/releases/latest)
[![CI](https://github.com/Kittenyi/liubai-todo/actions/workflows/ci.yml/badge.svg)](https://github.com/Kittenyi/liubai-todo/actions/workflows/ci.yml)
[![platform](https://img.shields.io/badge/platform-macOS%20arm64-6b6257)](https://github.com/Kittenyi/liubai-todo/releases/latest)

一枚停在桌面右下角的日期球。点开，才看见今天要做的事；合上，屏幕重新安静下来。

macOS 桌面应用，本地优先：不登录、不联网、不上传，数据只写在这台机器的应用数据目录里。

## 下载

从 [Releases](https://github.com/Kittenyi/liubai-todo/releases/latest) 取 `liubai-todo_x.y.z_arm64.dmg`，打开后把「留白 Todo」拖进 Applications。

本地 ad-hoc 签名、未做 Apple 公证，首次打开会被 Gatekeeper 拦一下：Finder 里右键 → 打开，或执行
`xattr -dr com.apple.quarantine /Applications/留白\ Todo.app`。仅支持 Apple Silicon。

## 它长什么样

- **悬浮球**：启动即 80×80 的圆球，显示今天的日期和未完成数量。单击展开成 320×430 的面板，
  面板头部的小圆点再收回球体。展开和收起都以球的右下角为锚点，不会跳到屏幕另一侧。
- **主窗口**：顶部标签导航（今天 / 收集箱 / 全部 / 已完成 / 归档 / 回收站），单栏编辑式排版，
  暖纸底色、宋体标题、朱砂强调色，用发丝线代替卡片和投影。
- **快速记录**：`⌥⇧Space` 从任何应用唤起一条输入框，回车即存，`⇧⏎` 连续记录。

## 怎么用

一句话录入，标记写在自然语言里：

| 写法 | 含义 |
| --- | --- |
| `明天 交设计稿` | 排到明天 |
| `周五 复盘` | 下一个周五 |
| `15:00 打电话` | 今天 15:00 |
| `#工作 #设计` | 打两个标签 |
| `!` / `!!` / `!!!` | 优先级 P1 / P2 / P3 |

快捷键（可在设置页改）：

| 组合 | 作用 |
| --- | --- |
| `⌥⇧Space` | 快速记录 |
| `⌥⇧T` | 显示 / 隐藏悬浮球 |
| `⌥⇧O` | 打开主窗口 |
| `⌥⇧L` | 关闭点击穿透 |

其他：双击任务行就地编辑，拖动排序，置顶，归档，软删除进回收站，JSON 备份导出导入。

## 代码结构

```
src/
  core/            纯函数层，不依赖 Vue
    schema.ts      记录与存档的字段契约
    clock.ts       日期键 / 日序号 / 当天分钟数
    parse.ts       一句话录入的切词解析
    reduce.ts      命令 → 新存档的唯一入口
    select.ts      读取侧的派生列表
    vault.ts       落盘格式、旧数据迁移、自动归档
    clip.ts        剪贴板内容清洗
  store/           Pinia，只做缓存、去抖落盘、投影
  services/        Tauri 边界、剪贴板读写、IndexedDB
  views/           三个窗口的界面
src-tauri/         窗口、快捷键、文件写入
```

设计上的两个约定：

1. **状态只从 `reduce(vault, command)` 走**。视图不直接改记录，新增行为就加一个 command，
   在 reducer 里写清楚它动了哪些字段。reducer 返回新对象，旧引用不变，方便回滚和测试。
2. **不存派生状态**。是否逾期、今天还剩几件，全部在 `select.ts` 里按当前时间算出来，
   存档里没有会过期的字段。

存档格式（`vault.json`）：

```json
{
  "schema": "liubai.todo/2",
  "savedAt": "2026-12-11T13:00:00.000Z",
  "tasks": [
    {
      "id": "…",
      "text": "交设计稿",
      "detail": "",
      "bucket": "plan",
      "weight": 2,
      "labels": ["工作"],
      "plan": { "day": "2026-12-12", "minute": 600 },
      "rank": 1765000000000,
      "pinned": false,
      "origin": "main",
      "rev": 3,
      "trail": { "created": "…", "touched": "…", "done": null, "shelved": null, "dropped": null }
    }
  ],
  "lists": [],
  "prefs": {}
}
```

`bucket` 五个取值：`inbox` 收集箱、`plan` 已排期、`done` 已完成、`shelf` 归档、`trash` 回收站。
旧版本（`version: 1`）的存档在读取时自动翻译成上面的结构，不需要手动处理。

## 开发

```bash
pnpm install
npx vite              # 浏览器预览（localhost:1420）
npx tauri dev         # 桌面调试
pnpm test             # 单元测试
pnpm typecheck        # 类型检查
```

提交到 `main` 或开 PR 会触发 CI，跑 `vue-tsc` 与 `vitest`（`.github/workflows/ci.yml`）。

## 构建

```bash
npx vite build
npx tauri build
```

产物：`src-tauri/target/release/bundle/macos/留白 Todo.app`

本地 ad-hoc 签名，未做 Apple 公证，首次打开需要在 Finder 里右键 → 打开。

## 数据位置

```
~/Library/Application Support/com.local.liubaitodo/
  vault.json      当前存档（原子写入）
  snapshots/      手动备份，保留最近 30 份
```

剪贴板条目存在 WebView 的 IndexedDB（`liubai-clipboard`），因为图片是 base64，不适合塞进 JSON。
