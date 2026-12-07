# Folio

以 Markdown 文件为唯一数据源的个人笔记站：零数据库、零构建，**保存即发布**。附带一个把 B 站视频读成 Markdown 笔记的 CLI，用来把视频里的信息沉淀进笔记库。

## 特性

- **纯文件驱动**：`content/` 下的 `.md` 即笔记，左侧目录、全文检索、表格/代码渲染全部实时从文件生成。
- **内置编辑器**：网页端可直接新建/编辑/删除笔记，带 Markdown 快捷命令与实时预览。
- **视频转笔记**：`bili-reader` 抓取视频信息、字幕轨、AI 总结、热评；没有公开字幕时自动用本地 Whisper 转写。
- **零依赖**：仅需 Node.js（≥ 18，使用内置 `fetch`），ASR 为可选能力。

## 目录结构

```
content/            笔记本体（Markdown + YAML frontmatter，按分类分目录）
web/server.mjs      极简 HTTP 服务：渲染、检索、文件增删改
web/markdown.mjs    Markdown → HTML
web/public/         前端页面（原生 JS，无框架）
bili-reader/        B 站读取 CLI + 本地 ASR 脚本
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

## 视频转笔记

```bash
npm run read -- <bilibili_url_or_bvid> [--json] [--all-pages] [--page N] [--comments N] [--out file.md]
npm run read -- --search <关键词> [--limit N] [--out file.json]
```

登录态通过环境变量传入，**不要写进文件**：

```bash
BILI_SESSDATA=xxx BILI_JCT=xxx BILI_BUVID3=xxx npm run read -- BV1xx411c7mD --out note.md
```

未提供登录态时仅能读取匿名可见内容（部分字幕/AI 总结接口会受限）。

### 可选：本地语音转写

无字幕轨的视频会调用 `bili-reader/asr.py`（faster-whisper + yt-dlp）。需要自备 Python 环境：

```bash
python -m venv bili-reader/.venv-asr
bili-reader/.venv-asr/Scripts/pip install faster-whisper yt-dlp
```

`--no-asr` 可跳过转写。模型与临时文件缓存在 `bili-reader/.hf-cache`、`.tmp-asr`，均在忽略列表中。

## 免责声明

`content/` 中部分笔记整理自公开视频与社区资料，版权归原作者所有，仅作个人学习记录；`bili-reader` 仅访问 B 站公开接口，请自行控制请求频率。
