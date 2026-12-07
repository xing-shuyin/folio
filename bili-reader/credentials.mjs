import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export const DEFAULT_UA =
	"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

export class BiliCredentialManager {
	constructor(storageDir) {
		this.dir = storageDir;
		this.filePath = join(storageDir, "bili_credential.json");
	}

	load() {
		if (process.env.BILI_SESSDATA) {
			return {
				sessdata: process.env.BILI_SESSDATA.trim(),
				bili_jct: (process.env.BILI_JCT || "").trim(),
				buvid3: (process.env.BILI_BUVID3 || "").trim(),
				dedeuserid: (process.env.BILI_DEDEUSERID || "").trim(),
			};
		}
		if (!existsSync(this.filePath)) return null;
		try {
			const json = JSON.parse(readFileSync(this.filePath, "utf8"));
			if (typeof json === "object" && json !== null) {
				return {
					sessdata: String(json.sessdata || ""),
					bili_jct: String(json.bili_jct || ""),
					buvid3: String(json.buvid3 || ""),
					dedeuserid: String(json.dedeuserid || ""),
					refresh_token: String(json.refresh_token || ""),
				};
			}
		} catch {}
		return null;
	}

	save(cred) {
		if (!existsSync(this.dir)) {
			mkdirSync(this.dir, { recursive: true });
		}
		const data = {
			sessdata: String(cred.sessdata || "").trim(),
			bili_jct: String(cred.bili_jct || "").trim(),
			buvid3: String(cred.buvid3 || "").trim(),
			dedeuserid: String(cred.dedeuserid || "").trim(),
			refresh_token: String(cred.refresh_token || "").trim(),
			updatedAt: new Date().toISOString(),
		};
		const tmp = `${this.filePath}.tmp.${Date.now()}`;
		writeFileSync(tmp, JSON.stringify(data, null, 2), "utf8");
		renameSync(tmp, this.filePath);
		return true;
	}

	getCookieString() {
		if (process.env.BILI_COOKIE) {
			return process.env.BILI_COOKIE.trim();
		}
		const cred = this.load();
		if (!cred || !cred.sessdata) {
			return cred?.buvid3 ? `buvid3=${cred.buvid3}` : "";
		}
		const parts = [`SESSDATA=${cred.sessdata}`];
		if (cred.bili_jct) parts.push(`bili_jct=${cred.bili_jct}`);
		if (cred.dedeuserid) parts.push(`DedeUserID=${cred.dedeuserid}`);
		if (cred.buvid3) parts.push(`buvid3=${cred.buvid3}`);
		return parts.join("; ");
	}

	getHeaders(extra = {}) {
		const cookie = this.getCookieString();
		const headers = {
			"User-Agent": DEFAULT_UA,
			Referer: "https://www.bilibili.com",
			...extra,
		};
		if (cookie) {
			headers["Cookie"] = cookie;
		}
		return headers;
	}
}
