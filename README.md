# Folio

以 Markdown 文件为唯一数据源的个人笔记站：零数据库、零依赖、零构建，**保存即发布**。

## 特性

- **纯文件驱动**：`content/` 下的 `.md` 即笔记，左侧目录、全文检索、表格/代码渲染全部实时从文件生成。
- **网页端编辑**：直接新建/编辑/删除笔记，支持斜杠命令（`/h1`、`/bold`、`/code` 等）与逐行实时预览。
- **零依赖**：仅需 Node.js（≥ 18），不使用任何前端框架和构建工具。

## 目录结构

```
content/            笔记本体（Markdown + YAML frontmatter，按分类分目录）
web/server.mjs      极简 HTTP 服务：渲染、检索、文件增删改
web/markdown.mjs    Markdown → HTML
web/public/         前端页面（原生 JS，无框架）
```

## 快速开始

```bash
npm run dev          # 打开 http://127.0.0.1:3456
```

笔记的 frontmatter 约定：

```yaml
---
title: 词条标题
category: 分类名称
tags: [标签1, 标签2]
order: 1
updated: 2026-01-01
summary: 一句话摘要
---
```

新建笔记：在 `content/<分类目录>/` 下新增 `.md` 文件并写入上述 frontmatter，刷新页面后目录与搜索会自动收录；也可以在网页里直接新建。

## 免责声明

`content/` 中部分笔记整理自公开资料，版权归原作者所有，仅作个人学习记录。
