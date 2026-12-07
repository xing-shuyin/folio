const BLOCK_CMDS = [
	{ cmd: "/h1", label: "一级标题", insert: "# ", scope: "line" },
	{ cmd: "/h2", label: "二级标题", insert: "## ", scope: "line" },
	{ cmd: "/h3", label: "三级标题", insert: "### ", scope: "line" },
	{ cmd: "/list", label: "无序列表", insert: "- ", scope: "line" },
	{ cmd: "/num", label: "有序列表", insert: "1. ", scope: "line" },
	{ cmd: "/todo", label: "待办事项", insert: "- [ ] ", scope: "line" },
	{ cmd: "/quote", label: "引用块", insert: "> ", scope: "line" },
	{ cmd: "/code", label: "代码块", insert: "```text\n代码内容\n```", scope: "line" },
	{ cmd: "/hr", label: "分割线", insert: "---", scope: "line" },
	{ cmd: "/bili", label: "导入 B 站视频", action: "bili", scope: "line" },
];

const INLINE_CMDS = [
	{ cmd: "/bold", label: "加粗文本", insert: "**加粗内容**", cursorOffset: 2, selectLen: 4, scope: "inline" },
	{ cmd: "/italic", label: "斜体文本", insert: "*斜体内容*", cursorOffset: 1, selectLen: 4, scope: "inline" },
	{ cmd: "/inline", label: "行内代码", insert: "`代码`", cursorOffset: 1, selectLen: 2, scope: "inline" },
	{ cmd: "/strike", label: "删除线", insert: "~~删除内容~~", cursorOffset: 2, selectLen: 4, scope: "inline" },
	{ cmd: "/link", label: "超链接", insert: "[链接文字](https://)", cursorOffset: 1, selectLen: 4, scope: "inline" },
];

const state = {
	folders: [],
	rootDocs: [],
	openFolders: {},
	activePath: null,
	activeName: "",
	activeFolder: "",
	md: "",
	editingIdx: null,
	dirty: false,
	creatingFolder: false,
	creatingDocFor: null,
	renaming: null,
	slashOpen: false,
	slashIdx: 0,
	slashList: [],
	slashRange: null,
	pendingCursor: null,
};

const icons = {
	chevDown: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m6 9 6 6 6-6"/></svg>`,
	chevRight: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m9 18 6-6-6-6"/></svg>`,
	plus: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14M12 5v14"/></svg>`,
	edit: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>`,
	trash: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>`,
};

async function api(url, body = null) {
	const opts = body
		? {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(body),
			}
		: {};
	const res = await fetch(url, opts);
	const data = await res.json();
	if (!res.ok) throw new Error(data.error || "请求失败");
	return data;
}

function setSaveStatus(text, cls = "") {
	const dot = document.getElementById("saveDot");
	dot.textContent = text;
	dot.className = `save-dot ${cls}`.trim();
}

async function autoSave() {
	if (!state.dirty || !state.activePath) return;
	state.dirty = false;
	const targetPath = state.activePath;
	const content = state.md;
	try {
		await api("/api/file", { path: targetPath, content });
		setSaveStatus("已自动保存", "saved");
		clearTimeout(window._st);
		window._st = setTimeout(() => setSaveStatus("自动保存"), 1400);
	} catch (err) {
		state.dirty = true;
		setSaveStatus(`保存失败: ${err.message}`, "saving");
	}
}

async function loadTree(selectPath = null) {
	const data = await api("/api/tree");
	state.folders = data.folders || [];
	state.rootDocs = data.rootDocs || [];
	for (const f of state.folders) {
		if (state.openFolders[f.path] === undefined) state.openFolders[f.path] = true;
	}
	if (selectPath) {
		await openFile(selectPath);
	} else if (!state.activePath) {
		const first = state.folders[0]?.docs[0] || state.rootDocs[0];
		if (first) await openFile(first.path);
		else {
			renderTree();
			renderDoc();
		}
	} else {
		renderTree();
	}
}

async function openFile(path) {
	await autoSave();
	const data = await api(`/api/file?path=${encodeURIComponent(path)}`);
	state.activePath = data.path;
	state.activeName = data.name;
	state.activeFolder = data.path.includes("/") ? data.path.split("/")[0] : "";
	state.md = data.content;
	state.editingIdx = null;
	state.dirty = false;
	closeSlash();
	renderTree();
	renderDoc();
}

function escapeHtml(s) {
	return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function renderTree() {
	let html = state.folders
		.map((f) => {
			const isOpen = !!state.openFolders[f.path];
			const isRenamingF = state.renaming?.type === "folder" && state.renaming.path === f.path;
			return `
			<div>
				${
					isRenamingF
						? `<input class="inline-input" id="renameInput" value="${escapeHtml(f.name)}" onkeydown="handleRenameKey(event)" onblur="cancelInline()" />`
						: `<div class="folder-row" onclick="toggleF('${escapeHtml(f.path)}')" oncontextmenu="openCtx(event, 'folder', '${escapeHtml(f.path)}')">
								<div class="folder-left">${isOpen ? icons.chevDown : icons.chevRight}<span>${escapeHtml(f.name)}</span></div>
								<button class="icon-btn folder-plus" title="在此文件夹新建文档" onclick="event.stopPropagation();startNewDoc('${escapeHtml(f.path)}')">${icons.plus}</button>
							</div>`
				}
				${
					isOpen
						? `<div class="doc-list">
							${f.docs
								.map((d) => {
									const isRenamingD = state.renaming?.type === "doc" && state.renaming.path === d.path;
									return isRenamingD
										? `<input class="inline-input" id="renameInput" value="${escapeHtml(d.name)}" onkeydown="handleRenameKey(event)" onblur="cancelInline()" />`
										: `<div class="doc-row ${d.path === state.activePath ? "active" : ""}" onclick="openFile('${escapeHtml(d.path)}')" oncontextmenu="openCtx(event, 'doc', '${escapeHtml(d.path)}')"><span>${escapeHtml(d.name)}</span></div>`;
								})
								.join("")}
							${
								state.creatingDocFor === f.path
									? `<input class="inline-input" id="newDocInput" placeholder="文档名称 (回车)..." onkeydown="handleDocKey(event,'${escapeHtml(f.path)}')" onblur="cancelInline()" />`
									: ""
							}
						</div>`
						: ""
				}
			</div>`;
		})
		.join("");

	if (state.rootDocs.length > 0) {
		html += `<div class="root-docs">
			${state.rootDocs
				.map((d) => {
					const isRenamingD = state.renaming?.type === "doc" && state.renaming.path === d.path;
					return isRenamingD
						? `<input class="inline-input" id="renameInput" value="${escapeHtml(d.name)}" onkeydown="handleRenameKey(event)" onblur="cancelInline()" />`
						: `<div class="doc-row ${d.path === state.activePath ? "active" : ""}" onclick="openFile('${escapeHtml(d.path)}')" oncontextmenu="openCtx(event, 'doc', '${escapeHtml(d.path)}')"><span>${escapeHtml(d.name)}</span></div>`;
				})
				.join("")}
		</div>`;
	}

	if (state.creatingFolder) {
		html += `<input class="inline-input" id="newFolderInput" placeholder="文件夹名称 (回车)..." onkeydown="handleFolderKey(event)" onblur="cancelInline()" />`;
	}

	document.getElementById("tree").innerHTML = html;
	setTimeout(() => {
		const ri = document.getElementById("renameInput");
		if (ri) {
			ri.focus();
			ri.select();
		}
		document.getElementById("newFolderInput")?.focus();
		document.getElementById("newDocInput")?.focus();
	}, 10);
}

/* Context Menu */
function openCtx(e, type, path) {
	e.preventDefault();
	e.stopPropagation();
	const menu = document.getElementById("ctxMenu");
	if (type === "folder") {
		menu.innerHTML = `
			<button class="ctx-item" onclick="closeCtx();startNewDoc('${escapeHtml(path)}')">${icons.plus}新建文档</button>
			<button class="ctx-item" onclick="closeCtx();startRename('folder','${escapeHtml(path)}')">${icons.edit}重命名文件夹</button>
			<div class="ctx-sep"></div>
			<button class="ctx-item danger" onclick="closeCtx();deleteItem('folder','${escapeHtml(path)}')">${icons.trash}删除文件夹</button>
		`;
	} else {
		menu.innerHTML = `
			<button class="ctx-item" onclick="closeCtx();startRename('doc','${escapeHtml(path)}')">${icons.edit}重命名文档</button>
			<div class="ctx-sep"></div>
			<button class="ctx-item danger" onclick="closeCtx();deleteItem('doc','${escapeHtml(path)}')">${icons.trash}删除文档</button>
		`;
	}
	menu.style.left = `${Math.min(e.clientX, window.innerWidth - 170)}px`;
	menu.style.top = `${Math.min(e.clientY, window.innerHeight - 130)}px`;
	menu.classList.add("open");
}

function closeCtx() {
	document.getElementById("ctxMenu").classList.remove("open");
}

document.addEventListener("mousedown", (e) => {
	if (!e.target.closest("#ctxMenu")) closeCtx();
	if (!e.target.closest("#slashMenu") && !e.target.closest("#activeLineEditor")) closeSlash();
});

function startRename(type, path) {
	state.renaming = { type, path };
	state.creatingFolder = false;
	state.creatingDocFor = null;
	renderTree();
}

async function handleRenameKey(e) {
	if (e.key === "Escape") return cancelInline();
	if (e.key === "Enter" && e.target.value.trim()) {
		const { type, path } = state.renaming;
		const newName = e.target.value.trim();
		state.renaming = null;
		try {
			const res = await api("/api/rename", { type, oldPath: path, newName });
			if (type === "doc" && state.activePath === path) {
				state.activePath = res.path;
				state.activeName = res.name;
			} else if (type === "folder" && state.activeFolder === path) {
				state.activeFolder = res.name;
				if (state.activePath) {
					state.activePath = `${res.name}/${state.activePath.split("/").slice(1).join("/")}`;
				}
			}
			await loadTree();
			renderDoc();
		} catch (err) {
			alert(err.message);
			renderTree();
		}
	}
}

async function deleteItem(type, path) {
	try {
		await api("/api/delete", { type, path });
		if (type === "doc" && state.activePath === path) {
			state.activePath = null;
			state.md = "";
		} else if (type === "folder" && state.activeFolder === path) {
			state.activePath = null;
			state.md = "";
		}
		await loadTree();
	} catch (err) {
		alert(err.message);
	}
}

function inlineFormat(s) {
	return s
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" onclick="event.stopPropagation()">$1</a>')
		.replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>")
		.replace(/\*(.*?)\*/g, "<em>$1</em>")
		.replace(/~~(.*?)~~/g, "<del>$1</del>")
		.replace(/`(.*?)`/g, "<code>$1</code>");
}

function renderLinePreview(line, i) {
	const t = line.trim();
	if (!t) return '<div class="empty-line"></div>';
	if (t.startsWith("```")) {
		const code = t.replace(/^```[^\n]*\n?/, "").replace(/\n?```$/, "");
		return `<pre class="code-block">${escapeHtml(code)}</pre>`;
	}
	if (t === "---") return `<hr class="md-hr" />`;
	if (t.startsWith("# ")) return `<h1>${inlineFormat(t.slice(2))}</h1>`;
	if (t.startsWith("## ")) return `<h2>${inlineFormat(t.slice(3))}</h2>`;
	if (t.startsWith("### ")) return `<h3>${inlineFormat(t.slice(4))}</h3>`;
	if (t.startsWith("> ")) return `<blockquote>${inlineFormat(t.slice(2))}</blockquote>`;
	if (t.startsWith("- [ ] ")) {
		return `<div class="li-item"><span class="todo-box" onmousedown="event.stopPropagation();toggleTodo(${i})"></span><span>${inlineFormat(t.slice(6))}</span></div>`;
	}
	if (t.startsWith("- [x] ")) {
		return `<div class="li-item"><span class="todo-box done" onmousedown="event.stopPropagation();toggleTodo(${i})">✓</span><span class="todo-done-text">${inlineFormat(t.slice(6))}</span></div>`;
	}
	if (t.startsWith("- ")) {
		return `<div class="li-item"><span class="li-bullet">•</span><span>${inlineFormat(t.slice(2))}</span></div>`;
	}
	const num = t.match(/^(\d+)\.\s+(.*)$/);
	if (num) {
		return `<div class="li-item"><span class="li-bullet">${num[1]}.</span><span>${inlineFormat(num[2])}</span></div>`;
	}
	return `<p>${inlineFormat(t)}</p>`;
}

function toggleTodo(i) {
	const lines = state.md.split("\n");
	if (lines[i].startsWith("- [ ] ")) lines[i] = lines[i].replace("- [ ] ", "- [x] ");
	else if (lines[i].startsWith("- [x] ")) lines[i] = lines[i].replace("- [x] ", "- [ ] ");
	state.md = lines.join("\n");
	state.dirty = true;
	autoSave();
	renderDoc();
}

function renderDoc() {
	const crumb = document.getElementById("crumb");
	if (!state.activePath) {
		crumb.innerHTML = `<span class="cur">未选择文档</span>`;
		document.getElementById("docLines").innerHTML = `<p style="color:var(--text-3)">点击左侧或顶部「新建」创建文档</p>`;
		return;
	}
	crumb.innerHTML = state.activeFolder
		? `<span>${escapeHtml(state.activeFolder)}</span><span>/</span><span class="cur">${escapeHtml(state.activeName)}</span>`
		: `<span class="cur">${escapeHtml(state.activeName)}</span>`;

	const lines = state.md.split("\n");
	document.getElementById("docLines").innerHTML = lines
		.map((line, i) => {
			if (state.editingIdx === i) {
				return `<textarea class="line-editor" id="activeLineEditor" rows="1"
					oninput="onLineInput(this, ${i})"
					onkeydown="onLineKey(event, ${i})"
					onblur="onLineBlur(${i})">${line.replace(/</g, "&lt;")}</textarea>`;
			}
			return `<div class="line-block ${line.trim() ? "" : "empty-line"}" onmousedown="event.preventDefault(); event.stopPropagation(); editLine(${i})">${renderLinePreview(line, i)}</div>`;
		})
		.join("");

	if (state.editingIdx !== null) {
		const ta = document.getElementById("activeLineEditor");
		if (ta) {
			ta.style.height = "auto";
			ta.style.height = `${ta.scrollHeight}px`;
			ta.focus();
			if (state.pendingCursor) {
				ta.setSelectionRange(state.pendingCursor.start, state.pendingCursor.end);
				state.pendingCursor = null;
			} else {
				const len = ta.value.length;
				ta.setSelectionRange(len, len);
			}
			ta.scrollIntoView({ block: "nearest" });
		}
	}
}

/* Slash Menu */
function checkSlash(ta) {
	const pos = ta.selectionStart;
	const before = ta.value.slice(0, pos);
	const m = before.match(/(^|[^:/])(\/[a-zA-Z0-9]*)$/);
	if (m) {
		const slashToken = m[2];
		const start = pos - slashToken.length;
		const isLineStart = start === 0;
		const pool = isLineStart ? [...BLOCK_CMDS, ...INLINE_CMDS] : INLINE_CMDS;
		const q = slashToken.toLowerCase();
		state.slashList = pool.filter((c) => c.cmd.startsWith(q) || c.label.includes(q.slice(1)));
		if (state.slashList.length > 0) {
			state.slashOpen = true;
			state.slashRange = { start, end: pos };
			state.slashIdx = Math.min(state.slashIdx, state.slashList.length - 1);
			renderSlashMenu(ta);
			return;
		}
	}
	closeSlash();
}

function renderSlashMenu(ta) {
	const menu = document.getElementById("slashMenu");
	const rect = ta.getBoundingClientRect();
	menu.innerHTML = state.slashList
		.map(
			(item, idx) => `
		<button class="slash-item ${idx === state.slashIdx ? "active" : ""}" onmousedown="event.preventDefault(); execSlash(${idx})">
			<span class="slash-left"><span class="slash-badge">${item.cmd}</span><span>${item.label}</span></span>
		</button>`,
		)
		.join("");
	menu.style.left = `${rect.left}px`;
	menu.style.top = `${Math.min(rect.bottom + 6, window.innerHeight - 260)}px`;
	menu.classList.add("open");
	menu.querySelector(".slash-item.active")?.scrollIntoView({ block: "nearest" });
}

function closeSlash() {
	state.slashOpen = false;
	state.slashIdx = 0;
	state.slashRange = null;
	document.getElementById("slashMenu").classList.remove("open");
}

function execSlash(idx) {
	const item = state.slashList[idx];
	const i = state.editingIdx;
	const range = state.slashRange;
	if (!item || i === null) return;
	closeSlash();
	const lines = state.md.split("\n");
	const line = lines[i];

	if (item.action === "bili") {
		lines[i] = line.slice(0, range.start) + line.slice(range.end);
		state.md = lines.join("\n");
		state.editingIdx = null;
		renderDoc();
		openAi();
		return;
	}

	if (item.scope === "inline" && range) {
		const before = line.slice(0, range.start);
		const after = line.slice(range.end);
		lines[i] = before + item.insert + after;
		const selStart = before.length + item.cursorOffset;
		state.pendingCursor = { start: selStart, end: selStart + item.selectLen };
	} else {
		lines[i] = item.insert;
	}
	state.md = lines.join("\n");
	state.dirty = true;
	renderDoc();
}

function editLine(i) {
	if (state.editingIdx !== null && state.editingIdx !== i) autoSave();
	closeSlash();
	state.editingIdx = i;
	renderDoc();
}

function onLineInput(ta, i) {
	ta.style.height = "auto";
	ta.style.height = `${ta.scrollHeight}px`;
	const lines = state.md.split("\n");
	lines[i] = ta.value;
	state.md = lines.join("\n");
	state.dirty = true;
	setSaveStatus("编辑中...", "saving");
	checkSlash(ta);
}

function onLineKey(e, i) {
	if (state.slashOpen) {
		if (e.key === "ArrowDown") {
			e.preventDefault();
			state.slashIdx = (state.slashIdx + 1) % state.slashList.length;
			renderSlashMenu(e.target);
			return;
		}
		if (e.key === "ArrowUp") {
			e.preventDefault();
			state.slashIdx = (state.slashIdx - 1 + state.slashList.length) % state.slashList.length;
			renderSlashMenu(e.target);
			return;
		}
		if (e.key === "Enter" || e.key === "Tab") {
			e.preventDefault();
			execSlash(state.slashIdx);
			return;
		}
		if (e.key === "Escape") {
			e.preventDefault();
			closeSlash();
			return;
		}
	}
	const lines = state.md.split("\n");
	if (e.key === "Escape") {
		state.editingIdx = null;
		autoSave();
		renderDoc();
	} else if (e.key === "Enter" && !e.shiftKey) {
		e.preventDefault();
		lines.splice(i + 1, 0, "");
		state.md = lines.join("\n");
		state.dirty = true;
		autoSave();
		state.editingIdx = i + 1;
		renderDoc();
	} else if (e.key === "Backspace" && e.target.value === "" && lines.length > 1) {
		e.preventDefault();
		lines.splice(i, 1);
		state.md = lines.join("\n");
		state.dirty = true;
		autoSave();
		state.editingIdx = Math.max(0, i - 1);
		renderDoc();
	} else if (e.key === "ArrowUp" && i > 0) {
		e.preventDefault();
		autoSave();
		state.editingIdx = i - 1;
		renderDoc();
	} else if (e.key === "ArrowDown" && i < lines.length - 1) {
		e.preventDefault();
		autoSave();
		state.editingIdx = i + 1;
		renderDoc();
	}
}

function onLineBlur(i) {
	if (state.editingIdx === i) {
		closeSlash();
		state.editingIdx = null;
		autoSave();
		renderDoc();
	}
}

document.getElementById("canvas").addEventListener("mousedown", (e) => {
	if (e.target.closest(".line-block") || e.target.closest(".line-editor")) return;
	if (!state.activePath) return;
	if (state.editingIdx !== null) {
		closeSlash();
		state.editingIdx = null;
		autoSave();
		renderDoc();
		return;
	}
	e.preventDefault();
	const lines = state.md.split("\n");
	if (lines[lines.length - 1].trim() !== "") {
		lines.push("");
		state.md = lines.join("\n");
	}
	state.editingIdx = lines.length - 1;
	renderDoc();
});

function toggleF(path) {
	state.openFolders[path] = !state.openFolders[path];
	renderTree();
}

function startNewFolder() {
	state.creatingFolder = true;
	state.creatingDocFor = null;
	state.renaming = null;
	renderTree();
}

function startNewDoc(folderPath) {
	const targetFolder = folderPath || state.folders[0]?.path || "";
	if (targetFolder) state.openFolders[targetFolder] = true;
	state.creatingDocFor = targetFolder;
	state.creatingFolder = false;
	state.renaming = null;
	renderTree();
}

function cancelInline() {
	state.creatingFolder = false;
	state.creatingDocFor = null;
	state.renaming = null;
	renderTree();
}

async function handleFolderKey(e) {
	if (e.key === "Escape") return cancelInline();
	if (e.key === "Enter" && e.target.value.trim()) {
		const name = e.target.value.trim();
		state.creatingFolder = false;
		try {
			const res = await api("/api/folder", { name });
			state.openFolders[res.path] = true;
			await loadTree();
		} catch (err) {
			alert(err.message);
			renderTree();
		}
	}
}

async function handleDocKey(e, folder) {
	if (e.key === "Escape") return cancelInline();
	if (e.key === "Enter" && e.target.value.trim()) {
		const name = e.target.value.trim();
		state.creatingDocFor = null;
		try {
			const res = await api("/api/doc", { folder, name });
			await loadTree(res.path);
			state.editingIdx = 1;
			renderDoc();
		} catch (err) {
			alert(err.message);
			renderTree();
		}
	}
}

/* Topbar Actions */
document.getElementById("btnNewFolder").onclick = startNewFolder;
document.getElementById("btnNewDoc").onclick = () => startNewDoc(state.activeFolder);
document.getElementById("topNewDoc").onclick = () => startNewDoc(state.activeFolder);

document.getElementById("topCopy").onclick = () => {
	if (!state.activePath) return;
	navigator.clipboard?.writeText(state.md);
	setSaveStatus("已复制 MD", "saved");
	setTimeout(() => setSaveStatus("自动保存"), 1200);
};

document.getElementById("topExport").onclick = () => {
	if (!state.activePath) return;
	const blob = new Blob([state.md], { type: "text/markdown" });
	const a = document.createElement("a");
	a.href = URL.createObjectURL(blob);
	a.download = `${state.activeName}.md`;
	a.click();
};

document.getElementById("topDelete").onclick = () => {
	if (!state.activePath) return;
	deleteItem("doc", state.activePath);
};

/* AI Bilibili Modal */
function openAi() {
	document.getElementById("aiModal").classList.add("open");
	setTimeout(() => document.getElementById("bvInput").focus(), 50);
}

function closeAi() {
	document.getElementById("aiModal").classList.remove("open");
}

document.getElementById("topAi").onclick = openAi;
document.getElementById("aiModal").addEventListener("mousedown", (e) => {
	if (e.target.id === "aiModal") closeAi();
});

document.getElementById("btnRunAi").onclick = async () => {
	const target = document.getElementById("bvInput").value.trim();
	if (!target) return;
	const btn = document.getElementById("btnRunAi");
	const hint = document.getElementById("aiHint");
	const pre = document.getElementById("aiPre");
	const foot = document.getElementById("aiFoot");

	btn.disabled = true;
	btn.textContent = "解析中...";
	hint.textContent = `正在调用 bili-reader 解析 ${target} ...`;
	pre.classList.add("hidden");
	foot.classList.add("hidden");

	try {
		const res = await api("/api/bili/analyze", { target });
		hint.textContent = `解析完成：${res.title} (${res.bvid})`;
		pre.textContent = res.markdown;
		pre.classList.remove("hidden");
		foot.classList.remove("hidden");
	} catch (err) {
		hint.textContent = `解析失败：${err.message}`;
	} finally {
		btn.disabled = false;
		btn.textContent = "分析视频";
	}
};

async function applyAi(mode) {
	if (!state.activePath) {
		alert("请先在左侧选择或新建一个文档");
		return;
	}
	const txt = document.getElementById("aiPre").textContent;
	const oldLen = state.md.split("\n").length;
	state.md = mode === "replace" ? txt : `${state.md.trim()}\n${txt}`;
	state.dirty = true;
	state.editingIdx = mode === "replace" ? 0 : oldLen;
	closeAi();
	renderDoc();
	await autoSave();
}

document.getElementById("btnAiAppend").onclick = () => applyAi("append");
document.getElementById("btnAiReplace").onclick = () => applyAi("replace");

loadTree();
