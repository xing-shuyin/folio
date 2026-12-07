---
title: 流放之路 1 数据库首页
category: 总览
tags: [PoE1, 数据库, 指南]
order: 0
updated: 2026-11-29
summary: 以 Markdown 文件为驱动的《流放之路1》个人知识库，支持分类导航、全文检索与表格渲染。
---

# 流放之路 1 个人数据库

欢迎来到本地 Markdown 驱动的 **《流放之路 1》知识库**。本站点直接读取 `content/` 目录下的 `.md` 文件并实时渲染，无需数据库服务或复杂构建流程。

## 当前已收录板块

- **装备与链接**：[六连（6-Link）获取方法大全](/doc/01-装备与链接/six-link-methods)
- **独狼开荒（SSF）**：
  - [SSF 独狼开荒指南：从零到 16 阶地图](/doc/02-独狼开荒/ssf-zero-to-t16)
  - [SSF 独狼开荒策略与异界天赋路线](/doc/02-独狼开荒/ssf-atlas-strategies)
  - [守护者（Guardian）前期开荒最强 BD 与最舒服技能指南](/doc/02-独狼开荒/guardian-league-starter)
- **异界策略**：[S31 / 3.30 异界策略与版本改动要点](/doc/03-异界策略/s31-atlas-strategies)

## 如何新增词条

1. 在 `d:\MyPoe\content\<分类文件夹>\` 下新建一个 `.md` 文件（例如 `content/03-异界策略/expedition.md`）。
2. 在文件顶部添加 YAML Frontmatter：

```yaml
---
title: 词条标题
category: 分类名称
tags: [标签1, 标签2]
order: 1
updated: 2026-11-29
summary: 一句话摘要
---
```

3. 保存文件后刷新网页，左侧目录与全局搜索会自动识别并更新。

> 配合内置的 `bili-reader` 工具，还可以将 B 站攻略视频直接读取为 Markdown 笔记并放入 `content/` 目录中归档。
