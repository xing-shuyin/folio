import crypto from "node:crypto";
import { DEFAULT_UA } from "./credentials.mjs";

const MIXIN_KEY_ENC_TAB = [
	46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35, 27, 43, 5, 49, 33, 9, 42, 19, 29, 28, 14, 39, 12, 38, 41,
	13, 37, 48, 7, 16, 24, 55, 40, 61, 26, 17, 0, 1, 60, 51, 30, 4, 22, 25, 54, 21, 56, 59, 6, 63, 57, 62, 11, 36, 20, 34,
	44, 52,
];

function getMixinKey(orig) {
	let s = "";
	for (const n of MIXIN_KEY_ENC_TAB) {
		if (orig[n]) s += orig[n];
	}
	return s.slice(0, 32);
}

export function encWbi(params, imgKey, subKey) {
	const mixinKey = getMixinKey(imgKey + subKey);
	const currTime = Math.round(Date.now() / 1000);
	const newParams = { ...params, wts: currTime };
	const sortedKeys = Object.keys(newParams).sort();
	const query = [];
	for (const k of sortedKeys) {
		const val = String(newParams[k] ?? "").replace(/[!'()*]/g, "");
		query.push(`${encodeURIComponent(k)}=${encodeURIComponent(val)}`);
	}
	const queryString = query.join("&");
	const wbiSign = crypto
		.createHash("md5")
		.update(queryString + mixinKey)
		.digest("hex");
	return `${queryString}&w_rid=${wbiSign}`;
}

export function extractBvid(input) {
	const match = String(input || "").match(/BV[0-9A-Za-z]{10}/);
	return match ? match[0] : "";
}

export function formatDuration(seconds) {
	if (typeof seconds === "string" && seconds.includes(":")) return seconds;
	const sec = Math.max(0, Number(seconds) || 0);
	const h = Math.floor(sec / 3600);
	const m = Math.floor((sec % 3600) / 60);
	const s = Math.floor(sec % 60);
	if (h > 0) {
		return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
	}
	return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function formatTime(sec) {
	return formatDuration(sec);
}

function cleanHtmlTags(str) {
	if (!str) return "";
	return String(str)
		.replace(/<em class="keyword">/g, "")
		.replace(/<\/em>/g, "")
		.replace(/<[^>]+>/g, "")
		.trim();
}

export class BilibiliApiClient {
	constructor(credentialManager) {
		this.cred = credentialManager;
		this.wbiCache = null;
		this.wbiExpiry = 0;
		this.anonBuvid3 = null;
	}

	async _fetch(url, opts = {}) {
		return fetch(url, { ...opts, signal: opts.signal ?? AbortSignal.timeout(15_000) });
	}

	async _getHeaders(extra = {}) {
		const headers = this.cred.getHeaders(extra);
		if (!headers.Cookie) {
			if (!this.anonBuvid3) {
				try {
					const res = await this._fetch("https://api.bilibili.com/x/frontend/finger/spi", {
						headers: { "User-Agent": DEFAULT_UA, Referer: "https://www.bilibili.com" },
					});
					const json = await res.json();
					if (json.data?.b_3) this.anonBuvid3 = json.data.b_3;
				} catch {}
			}
			if (this.anonBuvid3) {
				headers.Cookie = `buvid3=${this.anonBuvid3}`;
			}
		}
		return headers;
	}

	async getWbiKeys() {
		const now = Date.now();
		if (this.wbiCache && now < this.wbiExpiry) {
			return this.wbiCache;
		}
		try {
			const res = await this._fetch("https://api.bilibili.com/x/web-interface/nav", {
				headers: await this._getHeaders(),
			});
			const json = await res.json();
			const imgUrl = json.data?.wbi_img?.img_url || "";
			const subUrl = json.data?.wbi_img?.sub_url || "";
			const imgKey = imgUrl.slice(imgUrl.lastIndexOf("/") + 1, imgUrl.lastIndexOf("."));
			const subKey = subUrl.slice(subUrl.lastIndexOf("/") + 1, subUrl.lastIndexOf("."));
			if (imgKey && subKey) {
				this.wbiCache = { imgKey, subKey };
				this.wbiExpiry = now + 12 * 3600 * 1000;
				return this.wbiCache;
			}
		} catch {}
		return {
			imgKey: "7cd084941338484aae1ad9425b84077c",
			subKey: "4932caff0ff746eab6f01bf08b70ac45",
		};
	}

	async getVideoInfo(bvid) {
		const url = `https://api.bilibili.com/x/web-interface/view?bvid=${encodeURIComponent(bvid)}`;
		let res = await this._fetch(url, { headers: await this._getHeaders() }).catch(() => null);
		let json = res ? await res.json().catch(() => ({ code: -1 })) : { code: -1 };
		if (json.code !== 0) {
			const cleanHeaders = { "User-Agent": DEFAULT_UA, Referer: "https://www.bilibili.com" };
			res = await this._fetch(url, { headers: cleanHeaders }).catch(() => null);
			json = res ? await res.json().catch(() => ({ code: -1 })) : { code: -1 };
		}
		if (json.code !== 0) {
			throw new Error(json.message || `获取视频详情失败 (code: ${json.code})`);
		}
		const d = json.data;
		return {
			bvid: d.bvid,
			aid: d.aid,
			cid: d.cid,
			title: d.title,
			desc: d.desc,
			tname: d.tname,
			pic: d.pic,
			pubdate: d.pubdate,
			pubdateStr: d.pubdate ? new Date(d.pubdate * 1000).toLocaleString() : "",
			duration: d.duration,
			durationStr: formatDuration(d.duration),
			owner: {
				mid: d.owner?.mid,
				name: d.owner?.name,
				face: d.owner?.face,
			},
			stat: {
				view: d.stat?.view,
				danmaku: d.stat?.danmaku,
				reply: d.stat?.reply,
				favorite: d.stat?.favorite,
				coin: d.stat?.coin,
				share: d.stat?.share,
				like: d.stat?.like,
			},
			pages: (d.pages || []).map((p) => ({
				cid: p.cid,
				page: p.page,
				part: p.part,
				duration: p.duration,
				durationStr: formatDuration(p.duration),
			})),
			url: `https://www.bilibili.com/video/${d.bvid}`,
		};
	}

	async getVideoSubtitle(bvid, cidParam = 0, infoParam = null) {
		const info = infoParam || (await this.getVideoInfo(bvid));
		const aid = info.aid;
		const cid = Number(cidParam) || info.cid || info.pages?.[0]?.cid || 0;

		if (!cid) {
			return { ok: false, bvid, error: "未找到有效的 cid" };
		}

		const headers = await this._getHeaders();
		const { imgKey, subKey } = await this.getWbiKeys();

		// 1. Try subtitle track from /x/player/wbi/v2
		try {
			const query = encWbi({ aid, cid, bvid }, imgKey, subKey);
			const pRes = await this._fetch(`https://api.bilibili.com/x/player/wbi/v2?${query}`, { headers });
			const pJson = await pRes.json();
			const subtitles = pJson.data?.subtitle?.subtitles || [];

			if (subtitles.length > 0) {
				let target = subtitles.find(
					(s) => s.lan === "ai-zh" || s.lan === "zh-CN" || s.lan === "zh" || s.lan?.startsWith("zh"),
				);
				if (!target) target = subtitles[0];

				let subUrl = target.subtitle_url || "";
				if (subUrl.startsWith("//")) subUrl = `https:${subUrl}`;

				const subDataRes = await this._fetch(subUrl, { headers });
				const subData = await subDataRes.json();
				const body = subData.body || [];

				const lines = [];
				const rawTexts = [];
				for (const item of body) {
					const text = String(item.content || "").trim();
					if (!text) continue;
					const start = formatTime(item.from || 0);
					lines.push(`[${start}] ${text}`);
					rawTexts.push(text);
				}

				if (lines.length > 0) {
					return {
						ok: true,
						bvid,
						aid,
						cid,
						title: info.title,
						ownerName: info.owner?.name,
						hasSubtitle: true,
						source: "subtitle_track",
						language: target.lan_doc || target.lan,
						segmentsCount: lines.length,
						timestampedText: lines.join("\n"),
						fullText: rawTexts.join(" "),
					};
				}
			}
		} catch {}

		// 2. Try Bilibili AI conclusion
		try {
			const cQuery = encWbi({ bvid, cid, up_mid: info.owner?.mid || 0 }, imgKey, subKey);
			const cUrl = `https://api.bilibili.com/x/web-interface/view/conclusion/get?${cQuery}`;
			const cRes = await this._fetch(cUrl, { headers });
			const cJson = await cRes.json();
			if (cJson.code === 0 && cJson.data?.model_result) {
				const mr = cJson.data.model_result;
				const summary = mr.summary || "";
				const outline = (mr.outline || [])
					.map((part) => {
						const points = (part.part_outline || [])
							.map((p) => `  - [${formatTime(p.timestamp)}] ${p.content}`)
							.join("\n");
						return `### ${part.title}\n${points}`;
					})
					.join("\n\n");

				if (summary || outline) {
					return {
						ok: true,
						bvid,
						aid,
						cid,
						title: info.title,
						ownerName: info.owner?.name,
						hasSubtitle: false,
						source: "ai_conclusion",
						summary,
						outline,
						fullText: `【AI智能总结】\n${summary}\n\n【核心大纲】\n${outline}`,
					};
				}
			}
		} catch {}

		// 3. Fallback to description
		return {
			ok: true,
			bvid,
			aid,
			cid,
			title: info.title,
			ownerName: info.owner?.name,
			hasSubtitle: false,
			source: "description_fallback",
			fullText: info.desc ? `【视频简介】\n${info.desc}` : "该视频暂无字幕与详细简介",
			hint: "该视频无公开字幕（部分 AI 字幕需要登录 SESSDATA 才能获取），已回退为视频简介",
		};
	}

	async getVideoComments(bvid, { page = 1, pageSize = 20, sort = 1, aid = 0 } = {}) {
		const targetAid = aid || (await this.getVideoInfo(bvid)).aid;
		const url = `https://api.bilibili.com/x/v2/reply?type=1&oid=${targetAid}&sort=${Number(sort) || 1}&pn=${Math.max(1, Number(page) || 1)}&ps=${Math.max(1, Math.min(Number(pageSize) || 20, 50))}`;
		const res = await this._fetch(url, { headers: await this._getHeaders() });
		const json = await res.json();
		if (json.code !== 0) throw new Error(json.message || `获取评论失败 (code: ${json.code})`);

		const replies = json.data?.replies || [];
		return replies.map((r) => ({
			rpid: r.rpid,
			uname: r.member?.uname,
			like: r.like,
			content: r.content?.message || "",
			ctimeStr: r.ctime ? new Date(r.ctime * 1000).toLocaleString() : "",
			rcount: r.rcount || 0,
		}));
	}

	async searchVideos(keyword, { page = 1, pageSize = 10, order = "totalrank" } = {}) {
		const { imgKey, subKey } = await this.getWbiKeys();
		const params = {
			keyword: String(keyword || "").trim(),
			search_type: "video",
			page: Math.max(1, Number(page) || 1),
			page_size: Math.max(1, Math.min(Number(pageSize) || 10, 50)),
			order: String(order || "totalrank"),
		};
		const query = encWbi(params, imgKey, subKey);
		const url = `https://api.bilibili.com/x/web-interface/wbi/search/type?${query}`;
		const res = await this._fetch(url, { headers: await this._getHeaders() });
		const json = await res.json();
		if (json.code !== 0) {
			throw new Error(json.message || `搜索失败 (code: ${json.code})`);
		}
		const list = json.data?.result || [];
		return list.map((item) => ({
			bvid: item.bvid,
			aid: item.aid,
			title: cleanHtmlTags(item.title),
			author: item.author,
			play: item.play,
			pubdateStr: item.pubdate ? new Date(item.pubdate * 1000).toLocaleDateString() : "",
			duration: formatDuration(item.duration),
			description: cleanHtmlTags(item.description),
			url: `https://www.bilibili.com/video/${item.bvid}`,
		}));
	}
}
