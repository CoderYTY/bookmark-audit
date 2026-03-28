# Bookmark Audit

Bookmark Audit 是一个可以加载到 Microsoft Edge 的 Manifest V3 扩展。点击图标后会打开完整管理页面，按“最后访问时间”审查书签，帮助你识别长期闲置和从未打开过的收藏，并完成批量整理。

## 已实现能力

- 扫描全部书签位置，自动忽略文件夹节点
- 优先使用书签自带的 `dateLastUsed`，缺失时可回退到 `history.getVisits`
- 完整页面内支持 `3/6/12 个月+`、自定义天数、搜索、排序
- 多选当前结果后批量删除，删除前二次确认
- 监听书签变更和页面访问事件，尽量保持列表新鲜
- 未授予 `history` 权限时也能运行，但访问时间精度会下降

## 本地使用

1. 打开 Edge，进入 `edge://extensions/`
2. 打开右上角“开发人员模式”
3. 选择“加载解压缩的扩展”，指向 `E:\Learn\ClearWeb`
4. 安装后点击扩展图标，会直接打开 Bookmark Audit 的完整管理页面
5. 如果想获得更准确的“最后访问时间”，在管理页面里点击“启用历史权限”

## 开发与测试

- 运行测试：`node --test`
- 如果你的 PowerShell 允许执行 `npm.ps1`，也可以用：`npm test`
- 主要文件：
  - `manifest.json`
  - `service-worker.js`
  - `sidepanel.html`
  - `sidepanel.css`
  - `sidepanel.js`
  - `lib/bookmark-core.js`

## 说明

- ClearWeb 删除的是书签，不会清除 Edge 浏览历史。
- 如果某个网址从未产生历史记录，会被标记为“从未打开”。
