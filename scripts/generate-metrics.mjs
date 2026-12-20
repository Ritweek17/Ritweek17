import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const login = "Ritweek17";
const headers = {
	Accept: "application/vnd.github+json",
	"User-Agent": "ritweek-profile-metrics",
};
const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
if (token) headers.Authorization = `Bearer ${token}`;

async function api(path) {
	const response = await fetch(`https://api.github.com${path}`, { headers });
	if (!response.ok) throw new Error(`GitHub API ${response.status} for ${path}`);
	return response.json();
}

const escapeXml = (value) =>
	String(value)
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;");

const languageColors = {
	JavaScript: "#f1e05a",
	TypeScript: "#3178c6",
	Python: "#3572A5",
	"C++": "#f34b7d",
	C: "#555555",
	HTML: "#e34c26",
	CSS: "#563d7c",
	Java: "#b07219",
	Shell: "#89e051",
	Jupyter: "#DA5B0B",
	Other: "#8b949e",
};

const [user, repos, events] = await Promise.all([
	api(`/users/${login}`),
	api(`/users/${login}/repos?type=owner&sort=updated&per_page=100`),
	api(`/users/${login}/events/public?per_page=100`),
]);

const ownedRepos = repos.filter((repo) => !repo.fork);
const stars = ownedRepos.reduce((total, repo) => total + repo.stargazers_count, 0);
const forks = ownedRepos.reduce((total, repo) => total + repo.forks_count, 0);

const languageBytes = new Map();
for (const repo of ownedRepos) {
	if (!repo.languages_url) continue;
	try {
		const languages = await api(new URL(repo.languages_url).pathname);
		for (const [language, bytes] of Object.entries(languages)) {
			languageBytes.set(language, (languageBytes.get(language) ?? 0) + bytes);
		}
	} catch {
		// Ignore repositories whose language data is unavailable.
	}
}

const totalBytes = [...languageBytes.values()].reduce((total, bytes) => total + bytes, 0);
const topLanguages = [...languageBytes.entries()]
	.sort((a, b) => b[1] - a[1])
	.slice(0, 7);
const recentlyActive = events.filter((event) => {
	const date = new Date(event.created_at);
	return Date.now() - date.getTime() <= 30 * 24 * 60 * 60 * 1000;
}).length;

const stats = [
	["Public repos", ownedRepos.length],
	["Stars earned", stars],
	["Forks", forks],
	["Followers", user.followers],
];

const rows = topLanguages
	.map(([language, bytes], index) => {
		const percentage = totalBytes ? (bytes / totalBytes) * 100 : 0;
		const width = Math.max(6, Math.round((percentage / 100) * 300));
		const color = languageColors[language] ?? languageColors.Other;
		const y = 264 + index * 30;
		return `<g>
			<text x="445" y="${y}" fill="#c9d1d9" font-size="13">${escapeXml(language)}</text>
			<text x="808" y="${y}" fill="#8b949e" font-size="12" text-anchor="end">${percentage.toFixed(1)}%</text>
			<rect x="445" y="${y + 6}" width="300" height="8" rx="4" fill="#21262d"/>
			<rect x="445" y="${y + 6}" width="${width}" height="8" rx="4" fill="${color}"/>
		</g>`;
	})
	.join("\n");

const statCards = stats
	.map(([label, value], index) => {
		const x = 40 + index * 95;
		return `<g>
			<rect x="${x}" y="182" width="84" height="66" rx="10" fill="#161b22" stroke="#30363d"/>
			<text x="${x + 42}" y="213" fill="#f0f6fc" font-size="21" font-weight="700" text-anchor="middle">${value}</text>
			<text x="${x + 42}" y="233" fill="#8b949e" font-size="10" text-anchor="middle">${escapeXml(label)}</text>
		</g>`;
	})
	.join("\n");

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="840" height="500" viewBox="0 0 840 500" role="img" aria-labelledby="title desc">
	<title id="title">${escapeXml(login)} GitHub metrics</title>
	<desc id="desc">GitHub profile summary and most used programming languages for ${escapeXml(login)}.</desc>
	<rect width="840" height="500" rx="18" fill="#0d1117" stroke="#30363d"/>
	<text x="40" y="52" fill="#f0f6fc" font-size="24" font-weight="700">${escapeXml(user.name || login)}</text>
	<text x="40" y="76" fill="#8b949e" font-size="14">@${escapeXml(login)} · ${escapeXml(user.bio || "GitHub profile metrics")}</text>
	<rect x="40" y="100" width="370" height="62" rx="10" fill="#161b22" stroke="#30363d"/>
	<text x="56" y="124" fill="#8b949e" font-size="11">PUBLIC ACTIVITY · LAST 30 DAYS</text>
	<text x="56" y="148" fill="#3fb950" font-size="18" font-weight="700">${recentlyActive} public events</text>
	${statCards}
	<text x="40" y="270" fill="#8b949e" font-size="12">Updated ${escapeXml(new Date().toISOString().slice(0, 10))}</text>
	<text x="40" y="300" fill="#8b949e" font-size="12">${ownedRepos.length} original repositories</text>
	<text x="445" y="124" fill="#8b949e" font-size="12" font-weight="700">MOST USED LANGUAGES</text>
	<text x="445" y="146" fill="#c9d1d9" font-size="12">${totalBytes ? `${(totalBytes / 1024 / 1024).toFixed(1)} MB of code` : "Language data unavailable"}</text>
	${rows}
</svg>
`;

const output = resolve(dirname(fileURLToPath(import.meta.url)), "../assets/metrics.svg");
await mkdir(dirname(output), { recursive: true });
await writeFile(output, svg, "utf8");
console.log(`Wrote ${output}`);
