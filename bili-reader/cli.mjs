#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { BilibiliApiClient, extractBvid } from "./bilibili-api.mjs";
import { BiliCredentialManager } from "./credentials.mjs";

const here = dirname(fileURLToPath(import.meta.url));

function runAsr(bvid, page = 1, model = "small") {
	const pythonExe = join(here, ".venv-asr", "Scripts", "python.exe");
	const asrScript = join(here, "asr.py");
	if (!existsSync(pythonExe) || !existsSync(asrScript)) {
		return { ok: false, error: "未找到本地 ASR 环境 (.venv-asr/Scripts/python.exe)" };
	}
	const res = spawnSync(pythonExe, [asrScript, bvid, "--page", String(page), "--model", model], {
		encoding: "utf8",
		maxBuffer: 20 * 1024 * 1024,
		stdio: ["ignore", "pipe", "inherit"],
	});
	if (res.status !== 0) {
		return { ok: false, error: `ASR 转写失败 (exit ${res.status})` };
	}
	const text = String(res.stdout || "").trim();
	if (!text) {
		return { ok: false, error: "ASR 转写结果为空" };
	}
	return {
		ok: true,
		source: `local_whisper_asr (${model})`,
		hasSubtitle: true,
		timestampedText: text,
		fullText: text,
	};
}

function parseArgs(argv) {
	const args = {
		target: "",
		search: "",
		limit: 8,
		json: false,
		comments: 0,
		page: 0,
		allPages: false,
		noAsr: false,
		asrModel: "small",
		out: "",
	};
	for (let i = 0; i < argv.length; i++) {
		const a = argv[i];
		if (a === "--json") args.json = true;
		else if (a === "--all-pages") args.allPages = true;
		else if (a === "--no-asr") args.noAsr = true;
		else if (a === "--asr-model" && argv[i + 1]) args.asrModel = argv[++i];
		else if (a === "--search" && argv[i + 1]) args.search = argv[++i];
		else if (a === "--limit" && argv[i + 1]) args.limit = Number(argv[++i]) || 8;
		else if (a === "--comments" && argv[i + 1]) args.comments = Number(argv[++i]) || 0;
		else if (a === "--page" && argv[i + 1]) args.page = Number(argv[++i]) || 0;
		else if (a === "--out" && argv[i + 1]) args.out = argv[++i];
		else if (!a.startsWith("-") && !args.target) args.target = a;
	}
	return args;
}

async function main() {
	const args = parseArgs(process.argv.slice(2));
	const cred = new BiliCredentialManager(join(here, ".data"));
	const api = new BilibiliApiClient(cred);

	if (args.search) {
		const items = await api.searchVideos(args.search, { pageSize: args.limit });
		const outText = args.json
			? JSON.stringify(items, null, 2)
			: items
					.map(
						(v, idx) =>
							`${idx + 1}. [${v.bvid}] ${v.title} | UP:${v.author} | 播放:${v.play} | 时长:${v.duration} | ${v.pubdateStr}\n   ${v.description.slice(0, 120)}`,
					)
					.join("\n");
		if (args.out) writeFileSync(args.out, outText, "utf8");
		else console.log(outText);
		return;
	}

	const bvid = extractBvid(args.target);
	if (!bvid) {
		console.error("Usage: node bili-reader/cli.mjs <bilibili_url_or_bvid> [--json] [--all-pages] [--page N] [--comments N] [--out file]");
		console.error("       node bili-reader/cli.mjs --search <keyword> [--limit N] [--json] [--out file]");
		process.exit(1);
	}

	const info = await api.getVideoInfo(bvid);
	const pagesToRead = args.allPages
		? info.pages
		: args.page > 0
			? info.pages.filter((p) => p.page === args.page)
			: [info.pages[0] || { cid: info.cid, page: 1, part: info.title }];

	const transcripts = [];
	for (const p of pagesToRead) {
		let sub = await api.getVideoSubtitle(bvid, p.cid, info);
		if (sub.source !== "subtitle_track" && !args.noAsr) {
			const asr = runAsr(bvid, p.page || 1, args.asrModel);
			if (asr.ok) {
				sub = { ...sub, ...asr, hint: "无公开字幕轨，已自动通过本地 Whisper 完成全视频语音转文字" };
			} else {
				sub.hint = `${sub.hint || ""}（ASR 尝试失败: ${asr.error}）`;
			}
		}
		transcripts.push({
			page: p.page,
			part: p.part,
			cid: p.cid,
			durationStr: p.durationStr,
			...sub,
		});
	}

	let comments = [];
	if (args.comments > 0) {
		try {
			comments = await api.getVideoComments(bvid, { pageSize: args.comments, aid: info.aid });
		} catch (err) {
			comments = [{ error: err.message }];
		}
	}

	const result = { info, transcripts, comments };

	if (args.json) {
		const text = JSON.stringify(result, null, 2);
		if (args.out) writeFileSync(args.out, text, "utf8");
		else console.log(text);
		return;
	}

	const lines = [];
	lines.push(`# ${info.title}`);
	lines.push(`- BV号: ${info.bvid} | UP主: ${info.owner.name} | 时长: ${info.durationStr} | 发布: ${info.pubdateStr}`);
	lines.push(`- 播放: ${info.stat.view} | 点赞: ${info.stat.like} | 投币: ${info.stat.coin} | 收藏: ${info.stat.favorite} | 评论: ${info.stat.reply}`);
	lines.push(`- 链接: ${info.url}`);
	if (info.pages.length > 1) {
		lines.push(`- 分P (${info.pages.length}): ${info.pages.map((p) => `P${p.page}:${p.part}(${p.durationStr})`).join(" | ")}`);
	}
	lines.push("");
	lines.push("## 视频简介");
	lines.push(info.desc || "(无简介)");
	lines.push("");

	for (const t of transcripts) {
		lines.push(`## 内容读取 (P${t.page}: ${t.part || info.title}) [来源: ${t.source}]`);
		if (t.hint) lines.push(`> 提示: ${t.hint}`);
		if (t.timestampedText) {
			lines.push(t.timestampedText);
		} else {
			lines.push(t.fullText || "(无内容)");
		}
		lines.push("");
	}

	if (comments.length > 0) {
		lines.push("## 热门评论");
		for (const c of comments) {
			if (c.error) {
				lines.push(`- (获取评论失败: ${c.error})`);
			} else {
				lines.push(`- **${c.uname}** (赞 ${c.like}): ${c.content.replace(/\r?\n/g, " ")}`);
			}
		}
	}

	const output = lines.join("\n");
	if (args.out) {
		writeFileSync(args.out, output, "utf8");
		console.log(`Saved to ${args.out}`);
	} else {
		console.log(output);
	}
}

main().catch((err) => {
	console.error("Error:", err.message || err);
	process.exit(1);
});
