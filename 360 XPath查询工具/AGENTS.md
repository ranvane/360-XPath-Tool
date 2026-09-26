# AGENTS.md —— 维护者手册

> 面向**改代码的人**。想知道**怎么用**请看 [README.md](./README.md)。
> 讨论需求时本文档的术语表就是标准叫法，不要另造名词。

---

## 一、项目概述

Chrome 开发者工具扩展（Manifest V3），在 DevTools 面板里提取、编辑、分析 XPath。

- 形态：DevTools 扩展（非网页扩展），面板标题 `xPath Finder`
- 运行时：面板页（`panel.js`）↔ background service worker（`background.js`）↔ 页面 content script（`content/content.js`）
- 语言：原生 JavaScript，无构建步骤、无依赖，改完刷新扩展即可

---

## 二、术语表（沟通与注释统一用这套词）

| 术语 | DOM id | 代码变量 | 说明 |
|---|---|---|---|
| **路径框** | `#query` | `queryEl` | 左侧 textarea，装 XPath 表达式，**可编辑** |
| **模式按钮** | `#toggle-btn` | — | `智能` / `原始` 切换按钮 |
| **恢复右键链接** | `#enablecon` | `enableEl` | 重新注入右键菜单 |
| **结果框** | `#results` | `resultsEl` | 右侧 `readonly` textarea，显示求值结果文本 |
| **节点计数** | `#node-count` | `nodeCountEl` / `nodeCountText` | `结果 (N):` 里的 N |
| **右键菜单项 Get xPath** | — | `MENU_ID` | 右键获取命中元素表达式 |

---

## 三、四职责契约（最重要，改动不得破坏）

这是整个插件的架构核心。任何改动都必须维持这四条边界：

| 单元 | 只做什么 | 明确**不**做什么 |
|---|---|---|
| **路径框** | 显示 XPath 表达式；用户可直接编辑 | 不自己发起任何动作，只被动接收写入 |
| **模式按钮** | 只处理**路径框当前里的**表达式 | 不碰右键缓存、不直接写结果框 |
| **结果框** | 实时显示路径框表达式的求值结果 + 节点计数 | 不发起求值，纯被动显示 |
| **右键 Get xPath** | 取命中元素的表达式，**覆盖**写入路径框（已有值先清掉，只留最新一条） | 不直接写结果框 |

### 数据流（单向，无环）

```
右键 Get xPath ──覆盖──┐
用户编辑路径框 ─────────┼──> 路径框 ──求值──> 页面 ──results──> 结果框 + 节点计数
模式按钮 ──处理当前表达式──┘
```

**唯一的收敛点**是 `content/content.js` 的 `xh.report_()`：所有求值与高亮都发生在页面侧，
所有回传都从这一个函数出去，`query` 字段决定面板要不要覆盖路径框。

### 职责越界的三种典型错误（历史上都犯过）

1. ❌ 在 `panel.js` 里缓存右键结果、在模式按钮上来回切快照
   → 已废除。按钮必须对**路径框当前内容**现算（`transform` 命令）。
2. ❌ 让 `panel.js` 的 `render()` 在写完路径框后再发一次 `evaluate`
   → 会多一次往返，并导致页面高亮被清掉再重绘一次（肉眼可见闪烁）。
   `update` 消息自带 `results`，写完就够了。
3. ❌ 绕过 `xh.report_()` 直接 `chrome.runtime.sendMessage`
   → 会漏掉 `clearHighlights()`，页面高亮类被反复叠加。

---

## 四、消息协议

### 面板 → background（`chrome.runtime.connect({name:'xpathFinder'})`）

| command | 字段 | 作用 |
|---|---|---|
| `init` | `tabId` | 登记端口，把面板与被检查页绑定 |
| `evaluate` | `query`, `tabId` | 请求页面对表达式求值 |
| `transform` | `query`, `mode`, `tabId` | 请求页面按模式现算并覆盖路径框，`mode` ∈ `smart` \| `original` |
| `enablecon` | `tabId` | 注入 `enable.js`（MAIN world） |

### background → 页面（`chrome.tabs.sendMessage`）

| command | 字段 | 处理函数 |
|---|---|---|
| `evaluate` | `query` | `xh.query_ = query` → `xh.report_(null)` |
| `transform` | `query`, `mode` | `xh.transformQuery_(query, mode)` |
| `getXPath` | — | `xh.report_(clickedEl ? makeQueryForElement(clickedEl) : null)` |
| `clearHighlights` | — | `xh.clearHighlights()` |

### 页面 → background → 面板（`chrome.runtime.sendMessage`）

| command | 字段 | 面板处理 |
|---|---|---|
| `update` | `query`（`string` \| `null`）, `results`（`[文本, 计数]`） | `query != null` → 覆盖路径框；`results` → 写结果框与计数 |

**`query` 字段是三态契约，写错就是隐蔽 bug：**

- `query` 为具体字符串 → 覆盖路径框
- `query` 为 `null` → **绝不碰路径框**，只刷新结果
- `query` 为 `''` → 清空路径框

### background → 面板

| command | 作用 |
|---|---|
| `activatePanel` | 右键后自动切到 XPath 面板 |

---

## 五、文件职责与改动指引

| 文件 | 职责 | 改什么动它 |
|---|---|---|
| `panel.js` | 面板 UI：路径框输入、模式按钮、结果框渲染、路径框撤销栈 | 交互、防抖、撤销/重做、按钮文字、面板布局 |
| `content/content.js` | 页面侧：XPath 生成、求值、高亮、回传 | XPath 生成算法、缩写策略、高亮样式 |
| `background.js` | 右键菜单、消息路由、端口表 | 新增命令的路由、菜单项 |
| `devtools.js` | 面板创建、端口连接与断线重连 | 面板注册、生命周期 |
| `enable.js` | 占位脚本，保留注入钩子 | 目前无逻辑，勿加监听器 |
| `i18n/*/xpath.html` | 三种语言的面板骨架与样式 | 文案、样式。**三份必须同步** |

### 新增一条面板→页面的指令时

1. `panel.js` 发消息（记得在 `background.js` 的 `extensionListener` 里加分支，否则消息会被 `else` 原样回显到面板）
2. `background.js` 转发
3. `content/content.js` 的 `switch` 加 `case`
4. 页面侧统一用 `xh.report_()` 回传，不要另起 sendMessage

---

## 六、已知的坑（别踩）

1. **防抖不能删**。`panel.js` 的 `onQueryInput` 有 200ms 防抖。去掉后每敲一个字符都会触发
   `clearHighlights()` + 全量 `document.evaluate()`，页面高亮疯狂闪烁。
2. **`render()` 里要清挂起的定时器**。用户正在打字时右键，会同时存在一个待触发的编辑求值；
   不清的话旧输入会在新表达式之后被求值并把结果覆盖回去。
3. **`xh.report_()` 里的 `clearHighlights()` 不能外提**。放外面的话将来新增调用点一定会漏。
4. **`xh.query_` 与路径框必须始终一致**。页面侧 `xh.query_` 是"当前生效表达式"，
   面板侧路径框是"显示内容"，两者由 `report_(displayQuery)` 保证同步。
5. **MV3 service worker 会被回收**。`background.js` 的 `ports` 表是内存态，
   丢了就靠 `devtools.js` 的 `scheduleReconnect()` + 重新 `init` 自愈，不要引入持久化。
6. **表达式解析不出元素节点时不能改写路径框**。`transformQuery_` 遇到属性/文本节点或非法表达式时
   保持路径框原样，只刷新结果框显示 `[INVALID XPATH EXPRESSION]`。
   注意 `makeQueryForElement` 对 `img` 会追加 `/@src`，此时点「原始」得到的是属性节点，点「智能」会走这条降级路径。
7. **`panel.js` 的 `historyStack` 不能删**。浏览器的原生撤销栈帮不上忙：
   右键获取与模式按钮都会 `queryEl.value = ...`，而程序化赋值会把 textarea 的
   原生撤销栈整个清空，且 JS 侧没有任何 API 能把它重建（实测 `Ctrl+Z` 与
   `document.execCommand('undo')` 均为空操作）。所以只能自管历史栈。
   同理，`applyHistory()` 里 `recordHistory()` **必须在越界检查之前**调用 ——
   否则「刚敲完 0.2 秒内就按 Ctrl+Z」会因为那笔输入还没进栈而越界落空。

---

## 七、代码规范

- **注释与文档字符串一律中文**，函数需写明输入、输出、业务功能（项目硬性要求）
- 使用 `var` 声明，保持 ES5 风格（content script 运行在页面上下文，兼容性优先）
- 关键逻辑流（分支、异常、循环）要有逐行中文注释
- 提交前跑 `node --check <文件>` 确认语法
- **只提交源码**。智能体运行期文件（`.omo/` 会话续跑记录、`.codegraph` 索引软链）与 `node_modules/`、`*.log`
  一律由**仓库根目录**的 `.gitignore` 拦截。根级规则的 `路径/` 形式对所有层级生效，
  所以**不要**再往子目录里加 `.gitignore` 副本，否则会出现两处规则各自漂移
- 提交前用 `git status --porcelain` 扫一眼，确认没有 `.omo/`、`.codegraph` 混进暂存区

---

## 八、更新日志

| 日期 | 变更 |
|---|---|
| 2026-09-26 | 按「四职责契约」重构：路径框改为纯可编辑 + 200ms 防抖实时求值；模式按钮改为对路径框当前表达式现算（新增 `transform` 指令、`xh.resolveNode_`）；content script 用 `xh.report_()` 统一回传出口，删除 `smartQuery_`/`originalQuery` 快照与 `updateBar_`/`updateQueryAndBar_`；`panel.js` 移除 `keyup`/`mouseup` 盲发求值 |
| 2026-09-26 | **修复高亮污染 bug**，CSS 版的同类问题（见 `Css-Selector-Tool`）。新增 `xh.getClassList()`（走 `getAttribute('class')`，剔除 `HIGHLIGHT_CLASS`），`elementsShareFamily` / `getElementIndex` / `makeQueryForElement` / `makeSmartQueryForElement` 统一走它；新增 `xh.literal_()` 做 XPath 字面量转义、`xh.classPredicate_()` 生成"按 class 名匹配"谓词、`xh.countMatches_()` 用 `document.evaluate` 做唯一性校验。`highlightNodes` 改用 `classList.add` 并只处理 `Node.ELEMENT_NODE`（XPath 会返回属性/文本节点，它们没有 `classList`），`clearHighlights` 改用 `classList.remove` + 静态快照。新增 `tests/highlight-verify.mjs`（94 项断言，全通过） |
| 2026-09-26 | **仓库 git 卫生**。此前误把智能体运行期文件提交进仓库：`.omo/run-continuation/*.json`（会话续跑记录，5 个）与 `.codegraph`（指向 `~/.omo/codegraph` 的本机缓存软链，1 个）。处理：(1) `.gitignore` 提升到**仓库根目录**（原先只放在 `360 XPath查询工具/` 里，`.gitignore` 只对所在层级生效，根目录生成的文件仍会被提交），删除子目录那份重复规则，保证单一来源；(2) `git filter-repo --invert-paths` 从全部 6 个历史提交中抹除这 6 个路径，重写所有提交 SHA，`1.0` 标签重指向改写后的等价提交；(3) 远端需 `--force-with-lease` 强推，已克隆过的人必须重新 clone 或 `git fetch && git reset --hard origin/main` |
| 2026-09-27 | **路径框新增撤销 / 重做**（`Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y`）。根因：右键获取与模式按钮都会写 `queryEl.value`，程序化赋值会清空 textarea 原生撤销栈（实测原生 `Ctrl+Z` 与 `execCommand('undo')` 均失效），而该栈无法从 JS 重建。新增 `historyStack` / `historyIndex` / `recordHistory()` / `applyHistory()` / `onQueryKeydown()`，把用户编辑与程序化覆盖一并记入历史；连续敲击在防抖落定时合并为一个撤销单位。新增 `tests/panel-undo-verify.mjs`（20 项断言，两个项目通用，自动识别 XPath / CSS 变体） |
