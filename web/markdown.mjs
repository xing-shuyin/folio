function escapeHtml(str) {
	return String(str)
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;");
}

export function parseFrontmatter(raw) {
	const text = String(raw || "").replace(/\r\n/g, "\n");
	if (!text.startsWith("---\n")) {
		return { data: {}, body: text };
	}
	const endIdx = text.indexOf("\n---\n", 4);
	if (endIdx === -1) {
		return { data: {}, body: text };
	}
	const yamlBlock = text.slice(4, endIdx);
	const body = text.slice(endIdx + 5);
	const data = {};

	for (const line of yamlBlock.split("\n")) {
		const trimmed = line.trim();
		if (!trimmed || trimmed.startsWith("#")) continue;
		const colon = trimmed.indexOf(":");
		if (colon === -1) continue;
		const key = trimmed.slice(0, colon).trim();
		let val = trimmed.slice(colon + 1).trim();
		if (val.startsWith("[") && val.endsWith("]")) {
			data[key] = val
				.slice(1, -1)
				.split(",")
				.map((s) => s.trim().replace(/^["']|["']$/g, ""))
				.filter(Boolean);
		} else if (/^-?\d+(\.\d+)?$/.test(val)) {
			data[key] = Number(val);
		} else {
			data[key] = val.replace(/^["']|["']$/g, "");
		}
	}
	return { data, body };
}

function renderInline(text, { allowBr = false } = {}) {
	let s = String(text || "");
	const codeTokens = [];
	s = s.replace(/`([^`]+)`/g, (_, code) => {
		const id = `\u0000CODE${codeTokens.length}\u0000`;
		codeTokens.push(`<code>${escapeHtml(code)}</code>`);
		return id;
	});

	if (allowBr) {
		s = s.replace(/<br\s*\/?>/gi, "\u0000BR\u0000");
	}

	s = escapeHtml(s);

	// Links [label](url)
	s = s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, url) => {
		const cleanUrl = url.trim();
		const isExternal = /^https?:\/\//i.test(cleanUrl);
		const attrs = isExternal ? ` target="_blank" rel="noopener noreferrer"` : ` data-doc-link="true"`;
		return `<a href="${cleanUrl}"${attrs}>${label}</a>`;
	});

	// Bold & italic
	s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
	s = s.replace(/\*([^*]+)\*/g, "<em>$1</em>");

	if (allowBr) {
		s = s.replace(/\u0000BR\u0000/g, "<br>");
	}
	for (let i = 0; i < codeTokens.length; i++) {
		s = s.replace(`\u0000CODE${i}\u0000`, codeTokens[i]);
	}
	return s;
}

function slugifyHeading(text, usedIds) {
	let base = text
		.toLowerCase()
		.replace(/[^\p{L}\p{N}\s-]/gu, "")
		.trim()
		.replace(/\s+/g, "-");
	if (!base) base = "section";
	let id = base;
	let n = 2;
	while (usedIds.has(id)) {
		id = `${base}-${n++}`;
	}
	usedIds.add(id);
	return id;
}

export function renderMarkdown(markdown) {
	const lines = String(markdown || "").replace(/\r\n/g, "\n").split("\n");
	const html = [];
	const toc = [];
	const usedIds = new Set();

	let i = 0;
	while (i < lines.length) {
		const line = lines[i];

		// Blank line
		if (!line.trim()) {
			i++;
			continue;
		}

		// Fenced code block
		if (line.trim().startsWith("```")) {
			const lang = line.trim().slice(3).trim();
			const codeLines = [];
			i++;
			while (i < lines.length && !lines[i].trim().startsWith("```")) {
				codeLines.push(lines[i]);
				i++;
			}
			i++; // skip closing ```
			html.push(
				`<pre><code class="language-${escapeHtml(lang || "text")}">${escapeHtml(codeLines.join("\n"))}</code></pre>`,
			);
			continue;
		}

		// Horizontal rule
		if (/^(\s*[-*_]\s*){3,}$/.test(line)) {
			html.push("<hr>");
			i++;
			continue;
		}

		// Heading
		const headingMatch = line.match(/^(#{1,4})\s+(.+)$/);
		if (headingMatch) {
			const level = headingMatch[1].length;
			const rawText = headingMatch[2].trim();
			const id = slugifyHeading(rawText, usedIds);
			toc.push({ level, id, text: rawText });
			html.push(`<h${level} id="${id}">${renderInline(rawText)}</h${level}>`);
			i++;
			continue;
		}

		// Table
		if (
			line.includes("|") &&
			i + 1 < lines.length &&
			/^\s*\|?(\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?\s*$/.test(lines[i + 1])
		) {
			const splitRow = (row) =>
				row
					.trim()
					.replace(/^\|/, "")
					.replace(/\|$/, "")
					.split("|")
					.map((c) => c.trim());

			const headers = splitRow(line);
			const aligns = splitRow(lines[i + 1]).map((sep) => {
				if (sep.startsWith(":") && sep.endsWith(":")) return "center";
				if (sep.endsWith(":")) return "right";
				return "left";
			});
			i += 2;
			const rows = [];
			while (i < lines.length && lines[i].includes("|") && lines[i].trim()) {
				rows.push(splitRow(lines[i]));
				i++;
			}
			const ths = headers
				.map((h, idx) => `<th style="text-align:${aligns[idx] || "left"}">${renderInline(h, { allowBr: true })}</th>`)
				.join("");
			const trs = rows
				.map(
					(r) =>
						`<tr>${headers
							.map(
								(_, idx) =>
									`<td style="text-align:${aligns[idx] || "left"}">${renderInline(r[idx] || "", { allowBr: true })}</td>`,
							)
							.join("")}</tr>`,
				)
				.join("");
			html.push(`<div class="table-wrap"><table><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table></div>`);
			continue;
		}

		// Blockquote
		if (line.trim().startsWith(">")) {
			const quoteLines = [];
			while (i < lines.length && lines[i].trim().startsWith(">")) {
				quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
				i++;
			}
			html.push(`<blockquote>${quoteLines.map((q) => `<p>${renderInline(q)}</p>`).join("")}</blockquote>`);
			continue;
		}

		// List (unordered or ordered)
		const listMatch = line.match(/^(\s*)([-*]|\d+\.)\s+(.+)$/);
		if (listMatch) {
			const isOrdered = /^\d+\./.test(listMatch[2]);
			const tag = isOrdered ? "ol" : "ul";
			const items = [];
			while (i < lines.length) {
				const m = lines[i].match(/^(\s*)([-*]|\d+\.)\s+(.+)$/);
				if (!m) break;
				items.push(`<li>${renderInline(m[3])}</li>`);
				i++;
			}
			html.push(`<${tag}>${items.join("")}</${tag}>`);
			continue;
		}

		// Paragraph
		const paraLines = [];
		while (
			i < lines.length &&
			lines[i].trim() &&
			!lines[i].trim().startsWith("```") &&
			!/^(#{1,4})\s+/.test(lines[i]) &&
			!lines[i].trim().startsWith(">") &&
			!/^(\s*[-*_]\s*){3,}$/.test(lines[i]) &&
			!/^(\s*)([-*]|\d+\.)\s+/.test(lines[i])
		) {
			paraLines.push(lines[i].trim());
			i++;
		}
		html.push(`<p>${renderInline(paraLines.join(" "))}</p>`);
	}

	return { html: html.join("\n"), toc };
}
