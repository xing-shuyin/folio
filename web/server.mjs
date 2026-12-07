import {
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	renameSync,
	rmSync,
	statSync,
	unlinkSync,
	writeFileSync,
} from "node:fs";
import http from "node:http";
import { basename, dirname, extname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const rootDir = join(here, "..");
const contentDir = join(rootDir, "content");
const publicDir = join(here, "public");
const PORT = Number(process.env.PORT) || 3456;

const MIME_TYPES = {
	".html": "text/html; charset=utf-8",
	".css": "text/css; charset=utf-8",
	".js": "application/javascript; charset=utf-8",
	".json": "application/json; charset=utf-8",
	".svg": "image/svg+xml",
	".png": "image/png",
};

function safeResolve(relPath) {
	const cleaned = String(relPath || "").replace(/^[/\\]+/, "");
	const full = resolve(contentDir, cleaned);
	const base = resolve(contentDir);
	if (full !== base && !full.startsWith(base + sep)) {
		throw new Error("Invalid path");
	}
	return full;
}

function sanitizeSegment(name) {
	return String(name || "")
		.trim()
		.replace(/[<>:"/\\|?*\x00-\x1f]/g, "-")
		.replace(/^\.+$/, "");
}

function scanTree() {
	if (!existsSync(contentDir)) mkdirSync(contentDir, { recursive: true });
	const folders = [];
	const rootDocs = [];

	const entries = readdirSync(contentDir).sort((a, b) => a.localeCompare(b, "zh-Hans-CN"));
	for (const entry of entries) {
		const full = join(contentDir, entry);
		const st = statSync(full);
		if (st.isDirectory()) {
			const docs = readdirSync(full)
				.filter((f) => f.endsWith(".md") && statSync(join(full, f)).isFile())
				.sort((a, b) => a.localeCompare(b, "zh-Hans-CN"))
				.map((f) => ({
					name: f.replace(/\.md$/i, ""),
					path: `${entry}/${f}`,
				}));
			folders.push({ name: entry, path: entry, docs });
		} else if (entry.endsWith(".md")) {
			rootDocs.push({ name: entry.replace(/\.md$/i, ""), path: entry });
		}
	}
	return { folders, rootDocs };
}

function sendJson(res, status, payload) {
	res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
	res.end(JSON.stringify(payload));
}

function readJsonBody(req) {
	return new Promise((resolveBody, rejectBody) => {
		let raw = "";
		req.on("data", (chunk) => {
			raw += chunk;
			if (raw.length > 5 * 1024 * 1024) {
				rejectBody(new Error("Payload too large"));
				req.destroy();
			}
		});
		req.on("end", () => {
			try {
				resolveBody(raw ? JSON.parse(raw) : {});
			} catch {
				rejectBody(new Error("Invalid JSON"));
			}
		});
		req.on("error", rejectBody);
	});
}

const server = http.createServer(async (req, res) => {
	const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
	const pathname = decodeURIComponent(url.pathname);

	try {
		if (req.method === "GET" && pathname === "/api/tree") {
			return sendJson(res, 200, scanTree());
		}

		if (req.method === "GET" && pathname === "/api/file") {
			const relPath = url.searchParams.get("path") || "";
			const full = safeResolve(relPath);
			if (!existsSync(full) || statSync(full).isDirectory()) {
				return sendJson(res, 404, { error: "文档不存在" });
			}
			const content = readFileSync(full, "utf8");
			const rel = relative(contentDir, full).split(sep).join("/");
			return sendJson(res, 200, {
				path: rel,
				name: basename(rel).replace(/\.md$/i, ""),
				content,
			});
		}

		if (req.method === "POST" && pathname === "/api/file") {
			const { path: relPath, content } = await readJsonBody(req);
			const full = safeResolve(relPath);
			mkdirSync(dirname(full), { recursive: true });
			writeFileSync(full, String(content ?? ""), "utf8");
			return sendJson(res, 200, { ok: true });
		}

		if (req.method === "POST" && pathname === "/api/folder") {
			const { name } = await readJsonBody(req);
			const clean = sanitizeSegment(name);
			if (!clean) return sendJson(res, 400, { error: "文件夹名称不能为空" });
			const full = safeResolve(clean);
			if (existsSync(full)) return sendJson(res, 409, { error: "文件夹已存在" });
			mkdirSync(full, { recursive: true });
			return sendJson(res, 200, { ok: true, name: clean, path: clean });
		}

		if (req.method === "POST" && pathname === "/api/doc") {
			const { folder, name, content } = await readJsonBody(req);
			const cleanName = sanitizeSegment(String(name || "").replace(/\.md$/i, ""));
			if (!cleanName) return sendJson(res, 400, { error: "文档名称不能为空" });
			const rel = folder ? `${folder}/${cleanName}.md` : `${cleanName}.md`;
			const full = safeResolve(rel);
			if (existsSync(full)) return sendJson(res, 409, { error: "文档已存在" });
			mkdirSync(dirname(full), { recursive: true });
			const initial = content ?? `# ${cleanName}\n`;
			writeFileSync(full, initial, "utf8");
			return sendJson(res, 200, { ok: true, name: cleanName, path: rel });
		}

		if (req.method === "POST" && pathname === "/api/rename") {
			const { type, oldPath, newName } = await readJsonBody(req);
			const clean = sanitizeSegment(
				type === "doc" ? String(newName || "").replace(/\.md$/i, "") : newName,
			);
			if (!clean) return sendJson(res, 400, { error: "名称不能为空" });
			const oldFull = safeResolve(oldPath);
			if (!existsSync(oldFull)) return sendJson(res, 404, { error: "目标不存在" });

			const parentRel = dirname(oldPath) === "." ? "" : dirname(oldPath);
			const newRel =
				type === "doc"
					? parentRel
						? `${parentRel}/${clean}.md`
						: `${clean}.md`
					: clean;
			const newFull = safeResolve(newRel);
			if (oldFull !== newFull && existsSync(newFull)) {
				return sendJson(res, 409, { error: "目标名称已存在" });
			}
			renameSync(oldFull, newFull);
			return sendJson(res, 200, { ok: true, name: clean, path: newRel });
		}

		if (req.method === "POST" && pathname === "/api/delete") {
			const { type, path: relPath } = await readJsonBody(req);
			const full = safeResolve(relPath);
			if (!existsSync(full)) return sendJson(res, 404, { error: "目标不存在" });
			if (type === "folder") {
				rmSync(full, { recursive: true, force: true });
			} else {
				unlinkSync(full);
			}
			return sendJson(res, 200, { ok: true });
		}

		// Static files
		let filePath = join(publicDir, pathname === "/" ? "index.html" : pathname);
		if (!existsSync(filePath) || statSync(filePath).isDirectory()) {
			filePath = join(publicDir, "index.html");
		}
		const ext = extname(filePath);
		res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
		res.end(readFileSync(filePath));
	} catch (err) {
		sendJson(res, 500, { error: err?.message || "Server error" });
	}
});

server.listen(PORT, "127.0.0.1", () => {
	console.log(`Minimal Docs running at http://127.0.0.1:${PORT}`);
});
