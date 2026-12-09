#!/usr/bin/env node
/**
 * 设置页可视化验证：真浏览器打开隔离宿主上的本插件页，截图 + 量盒模型 + 断言。
 *
 * 它要抓的是单元测试抓不到的那一类问题（0.6.1 全部踩中）：
 *   · 横向溢出 / 右缘被裁（input content-box 比栅格宽）
 *   · gap 不生效、控件粘连（容器 display:block）
 *   · 引用了主题里不存在的 `--dsw-*` token（错误提示从未变红）
 *   · 夜间模式下轨道与卡片同色、看起来像坏掉的复选框
 *   · console.error / 页面异常
 * 外加一段真实交互：添加 → 非法态被拦 → 放弃 → 改名 → 保存 → 刷新后值仍在 → 还原。
 *
 * 用法：
 *   scripts/ui-host.sh start                      # 先起隔离宿主（见该脚本）
 *   node scripts/ui-shot.mjs "$(scripts/ui-host.sh url)" [outDir]
 *        [--cells=zh-CN:light,zh-CN:dark,en-US:light,en-US:dark] [--width=1440] [--no-interact]
 * 主题走的是用户真实的路径：设置 → 通用设置 → 外观 → 浅色/深色（并断言 data-ds-theme-source）。
 * 语言跟随浏览器 locale（DSH 的界面语言）。
 *
 * Playwright 从哪来：优先 `PLAYWRIGHT_MODULE=<node_modules/playwright 目录>`（复用别的项目
 * 已装好的那份，不往本机装东西），否则尝试普通 `import('playwright')`（devDependencies）。
 * 浏览器需已安装：`npx playwright install chromium`。
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = Object.fromEntries(
	process.argv
		.slice(2)
		.filter((a) => a.startsWith('--'))
		.map((a) => {
			const [k, v] = a.replace(/^--/, '').split('=');
			return [k, v ?? true];
		}),
);
const positional = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const url = positional[0];
if (!url) {
	console.error('用法: node scripts/ui-shot.mjs <url-with-token> [outDir] [--cells=...] [--width=1440] [--no-interact]');
	process.exit(2);
}
const outDir = resolve(positional[1] ?? join(ROOT, 'ui-shots'));
const cells = String(args.cells ?? 'zh-CN:light,zh-CN:dark,en-US:light,en-US:dark').split(',');
const width = Number(args.width ?? 1440);
mkdirSync(outDir, { recursive: true });

async function loadPlaywright() {
	const candidates = [
		process.env.PLAYWRIGHT_MODULE,
		resolve(ROOT, '../dsh-web-ui/node_modules/playwright'),
	].filter(Boolean);
	for (const dir of candidates) {
		const entry = join(resolve(dir), 'index.mjs');
		if (existsSync(entry)) return import(pathToFileURL(entry).href);
	}
	try {
		return await import('playwright');
	} catch {
		console.error(
			'找不到 playwright。二选一：\n' +
				'  1) PLAYWRIGHT_MODULE=/path/to/node_modules/playwright node scripts/ui-shot.mjs ...\n' +
				'  2) npm install && npx playwright install chromium\n',
		);
		process.exit(2);
	}
}

function findFallbackChromium() {
	const cache = join(homedir(), 'Library/Caches/ms-playwright');
	if (!existsSync(cache)) return undefined;
	for (const name of readdirSync(cache).sort().reverse()) {
		if (!name.startsWith('chromium-')) continue;
		for (const rel of [
			'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
			'chrome-mac/Chromium.app/Contents/MacOS/Chromium',
		]) {
			const bin = join(cache, name, rel);
			if (existsSync(bin)) return bin;
		}
	}
	return undefined;
}

/** 共享 kit 与本面板 CSS 里引用的全部 token；每个都必须能在 .ccWrap 上解析到值。 */
const usedTokens = [
	...new Set(
		[...readFileSync(join(ROOT, 'lib/client.js'), 'utf8').matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]),
	),
].sort();

const { chromium } = await loadPlaywright();
let browser;
try {
	browser = await chromium.launch();
} catch (err) {
	const fallback = findFallbackChromium();
	if (!fallback) throw err;
	browser = await chromium.launch({ executablePath: fallback });
}
const problems = [];
const report = { url, width, cells: [], problems };

const t = {
	'zh-CN': { plugins: /^插件$/, settings: /^设置/, models: /^模型$/, newSession: /新会话|新建对话|新对话/, account: /账号菜单/, light: /^浅色$/, dark: /^深色$/, add: /添加目标/, save: /^保存$/, discard: /放弃改动/, saved: /已保存/, close: /^关闭$/, entryBtn: /配置回退链/ },
	'en-US': { plugins: /^Plugins$/, settings: /^Settings/, models: /^Models$/, newSession: /New Session|New chat/i, account: /account/i, light: /^Light$/, dark: /^Dark$/, add: /Add target/, save: /^Save$/, discard: /^Discard/, saved: /^Saved$/, close: /^Close$/, entryBtn: /Configure chain/ },
};

async function dismissNotice(page) {
	const cont = page.getByRole('button', { name: /^(Continue|继续)$/ });
	if (await cont.count()) {
		await cont.first().click();
		await page.waitForTimeout(400);
	}
}

/** 走用户真实路径切主题：账号菜单 → 设置 → 通用设置 → 外观 → 浅色/深色；断言真的切了。 */
async function setThemeViaGui(page, theme, strings) {
	await page.getByRole('button', { name: strings.account }).first().click();
	await page.waitForTimeout(300);
	await page.getByText(strings.settings).first().click();
	await page.waitForTimeout(600);
	await page.getByRole('button', { name: theme === 'dark' ? strings.dark : strings.light }).first().click();
	await page.waitForTimeout(400);
	const source = await page.evaluate(() => document.documentElement.getAttribute('data-ds-theme-source'));
	if (source !== theme) throw new Error(`外观切到 ${theme} 后 data-ds-theme-source=${source}`);
	await page.getByRole('button', { name: strings.close }).first().click();
	await page.waitForTimeout(300);
}

/** 验证「设置 → 模型」底部导流卡片与一键切换到设置页签。 */
async function verifyModelsEntry(page, strings, tag) {
	await page.getByRole('button', { name: strings.account }).first().click();
	await page.waitForTimeout(300);
	await page.locator('[role="menu"]').getByText(strings.settings).first().click();
	await page.waitForTimeout(600);
	await page.getByRole('button', { name: strings.models }).first().click();
	await page.waitForTimeout(600);
	const entry = page.locator('.lfEntryCard').first();
	await entry.waitFor({ timeout: 10000 });
	await entry.scrollIntoViewIfNeeded();
	await page.waitForTimeout(200);
	await entry.screenshot({ path: join(outDir, `${tag}-models-entry.png`) });
	const overflow = await entry.evaluate((el) => el.scrollWidth > el.clientWidth + 1);
	if (overflow) throw new Error('模型设置页导流卡片横向溢出');
	await entry.getByRole('button', { name: strings.entryBtn }).click();
	await page.waitForTimeout(600);
	const settingsCard = page.locator('[data-shortcut-modal="settings"] .ccWrap').first();
	await settingsCard.locator('.lfTarget').first().waitFor({ timeout: 15000 });
	if (await page.locator('.lfEntryCard').isVisible()) throw new Error('点击模型设置页导流按钮后未切换到回退链页签');
	await page.waitForTimeout(600);
	const modal = page.locator('[data-shortcut-modal="settings"]').first();
	await modal.screenshot({ path: join(outDir, `${tag}-settings-tab.png`) });
	const settingsOverflow = await settingsCard.evaluate((el) => el.scrollWidth > el.clientWidth + 1);
	if (settingsOverflow) throw new Error('设置页签内回退链卡片横向溢出');
	// 关闭设置弹窗，回到后面的插件详情页继续量卡片与完整交互
	await page.getByRole('button', { name: strings.close }).first().click();
	await page.waitForTimeout(400);
	const card = page.locator('.ccWrap').first();
	await card.locator('.lfTarget').first().waitFor({ timeout: 15000 });
	return card;
}

/** 验证聊天输入框「模型选择器」下拉菜单底部导流入口与一键跳转。 */
async function verifyModelMenuEntry(page, strings, tag) {
	const trigger = page.locator('button[aria-haspopup="menu"][style*="--dsh-model-anchor"]').first();
	await trigger.waitFor({ timeout: 10000 });
	await trigger.click();
	await page.waitForTimeout(400);
	const row = page.locator('.lfMenuRow').first();
	await row.waitFor({ timeout: 10000 });
	await page.waitForTimeout(200);
	const menuBox = page.locator('[role="menu"]').first();
	await menuBox.screenshot({ path: join(outDir, `${tag}-model-menu.png`) });
	await row.click();
	await page.waitForTimeout(600);
	const card = page.locator('.ccWrap').first();
	await card.locator('.lfTarget').first().waitFor({ timeout: 15000 });
	return card;
}

async function openPluginPage(page, strings) {
	await page.getByRole('button', { name: strings.plugins }).first().click();
	await page.waitForTimeout(600);
	await page.getByText(/Model fallback chain|模型回退链/).first().click();
	const card = page.locator('.ccWrap').first();
	await card.locator('.lfTarget').first().waitFor({ timeout: 20000 });
	await page.waitForTimeout(2500); // 等模型目录 + 运行状态首次拉取
	await card.evaluate((el) => el.scrollIntoView({ block: 'start' }));
	await page.waitForTimeout(300);
	return card;
}

async function measure(card) {
	return card.evaluate((el) => {
		const r = el.getBoundingClientRect();
		const overflow = [...el.querySelectorAll('*')]
			.filter((c) => c.scrollWidth > c.clientWidth + 1)
			.map((c) => `${c.tagName.toLowerCase()}.${String(c.className).split(' ').join('.')} sw=${c.scrollWidth} cw=${c.clientWidth}`);
		const sections = [...el.querySelectorAll(':scope > *')].map((c) => ({
			cls: String(c.className).split(' ').join('.'),
			h: Math.round(c.getBoundingClientRect().height),
		}));
		return {
			card: { w: Math.round(r.width), h: Math.round(r.height), scrollW: el.scrollWidth, clientW: el.clientWidth },
			overflow,
			targets: [...el.querySelectorAll('.lfTarget')].map((c) => Math.round(c.getBoundingClientRect().height)),
			switches: [...el.querySelectorAll('.ccCheck')].map((c) => {
				const b = c.getBoundingClientRect();
				return `${Math.round(b.width)}x${Math.round(b.height)}`;
			}),
			sections,
			lang: document.documentElement.lang,
			theme: document.documentElement.getAttribute('data-ds-theme-source'),
		};
	});
}

/** 真实交互：添加被校验拦住 → 放弃 → 禁用一条 → 放弃 → 改名保存 → 刷新仍在 → 还原。 */
async function interactionTest(page, card, strings) {
	const targets = card.locator('.lfTarget');
	const n0 = await targets.count();
	const add = card.getByRole('button', { name: strings.add });
	await add.click();
	await page.waitForTimeout(200);
	if ((await targets.count()) !== n0 + 1) throw new Error(`点「添加目标」后条目数没变（${n0}）`);
	if ((await card.locator('.lfErrors').count()) !== 1) throw new Error('新目标 provider/model 为空，应出现错误清单');
	if (!(await card.locator('.lfBar .lfPrimary').isDisabled())) throw new Error('有非法字段时「保存」必须禁用');
	await card.locator('.lfBar .ccReset').click();
	await page.waitForTimeout(200);
	if ((await targets.count()) !== n0) throw new Error('「放弃改动」后条目数应还原');

	// 禁用第 2 条：卡片进入 lfTargetOff，计数胶囊的「参与」数减一
	await targets.nth(1).locator('input.ccCheck').click();
	await page.waitForTimeout(200);
	const offCount = await card.locator('.lfTargetOff').count();
	if (offCount !== 1) throw new Error(`禁用一条后应有 1 张 lfTargetOff 卡，实际 ${offCount}`);
	await card.locator('.lfBar .ccReset').click();
	await page.waitForTimeout(200);

	// 改名保存 → 刷新仍在
	const label = targets.nth(0).locator('input.lfLabelInput');
	const original = await label.inputValue();
	const changed = `${original}-ui-test`;
	await label.fill(changed);
	await page.waitForTimeout(150);
	if (await card.locator('.lfBar .lfPrimary').isDisabled()) throw new Error('合法改动后「保存」不应禁用');
	await card.locator('.lfBar .lfPrimary').click();
	await card.getByText(strings.saved, { exact: true }).waitFor({ timeout: 10000 });
	await card.locator('.lfBar').waitFor({ state: 'detached', timeout: 6000 }); // 2.5s 后自动收起
	await page.reload({ waitUntil: 'networkidle' });
	await dismissNotice(page);
	await page.getByRole('button', { name: strings.plugins }).first().click();
	await page.waitForTimeout(600);
	await page.getByText(/Model fallback chain|模型回退链/).first().click();
	const card2 = page.locator('.ccWrap').first();
	await card2.locator('.lfTarget').first().waitFor({ timeout: 20000 });
	const persisted = await card2.locator('.lfTarget').nth(0).locator('input.lfLabelInput').inputValue();
	if (persisted !== changed) throw new Error(`刷新后 label 应为 ${changed}，实际 ${persisted}`);

	// 还原夹具
	await card2.locator('.lfTarget').nth(0).locator('input.lfLabelInput').fill(original);
	await card2.locator('.lfBar .lfPrimary').click();
	await card2.getByText(strings.saved, { exact: true }).waitFor({ timeout: 10000 });
	return { persisted, restored: original };
}

for (const cell of cells) {
	const [locale, theme] = cell.split(':');
	const strings = t[locale] ?? t['en-US'];
	const tag = `${locale}-${theme}`;
	const ctx = await browser.newContext({
		viewport: { width, height: 3600 }, // 高视口：页面在内部容器滚动，矮视口下元素截图会被截掉
		deviceScaleFactor: 2,
		locale,
	});
	const page = await ctx.newPage();
	const console_ = [];
	page.on('console', (m) => {
		if (m.type() === 'error' || m.type() === 'warning') console_.push(`[${m.type()}] ${m.text().slice(0, 300)}`);
	});
	page.on('pageerror', (e) => console_.push(`[pageerror] ${e.message.slice(0, 300)}`));

	await page.goto(url, { waitUntil: 'networkidle' });
	await dismissNotice(page);
	await setThemeViaGui(page, theme, strings);
	await verifyModelMenuEntry(page, strings, tag);
	const card = await verifyModelsEntry(page, strings, tag);
	await page.waitForTimeout(2000);
	await card.evaluate((el) => el.scrollIntoView({ block: 'start' }));
	await page.waitForTimeout(300);
	const metrics = await measure(card);
	const missing = await card.evaluate(
		(el, tokens) => {
			const cs = getComputedStyle(el);
			return tokens.filter((name) => cs.getPropertyValue(name).trim() === '');
		},
		usedTokens,
	);
	await card.screenshot({ path: join(outDir, `${tag}-card.png`) });
	await page.screenshot({ path: join(outDir, `${tag}-viewport.png`), clip: { x: 0, y: 0, width, height: 900 } });
	if (locale === 'zh-CN') {
		await card.locator('.lfTarget').first().screenshot({ path: join(outDir, `${tag}-target.png`) });
	}

	const cellProblems = [];
	if (console_.length) cellProblems.push(...console_.map((e) => `console: ${e}`));
	if (metrics.card.scrollW > metrics.card.clientW) cellProblems.push(`卡片横向溢出 scrollW=${metrics.card.scrollW} > clientW=${metrics.card.clientW}`);
	for (const o of metrics.overflow) cellProblems.push(`溢出元素: ${o}`);
	if (missing.length) cellProblems.push(`不存在的主题 token: ${missing.join(', ')}`);
	for (const s of metrics.switches) if (s !== '36x20') cellProblems.push(`开关尺寸 ${s}，应为 36x20（对齐宿主）`);
	let interaction = null;
	if (cell === cells[0] && !args['no-interact']) {
		try {
			interaction = await interactionTest(page, card, strings);
		} catch (e) {
			cellProblems.push(`交互: ${e.message}`);
		}
	}
	const summary = `h=${metrics.card.h} targets=${metrics.targets.join('/')} switches=${metrics.switches.length}`;
	console.log(`${cellProblems.length ? '✗' : '✓'} ${tag}  ${summary}${interaction ? `  交互: 刷新后 label=${interaction.persisted}，已还原` : ''}`);
	for (const p of cellProblems) console.log(`    ${p}`);
	report.cells.push({ tag, metrics, missingTokens: missing, console: console_, interaction, problems: cellProblems });
	problems.push(...cellProblems.map((p) => `${tag}: ${p}`));
	await ctx.close();
}
await browser.close();
writeFileSync(join(outDir, 'report.json'), JSON.stringify(report, null, 2));
console.log(`\n截图与 report.json 在 ${outDir}`);
if (problems.length) {
	console.error(`\n${problems.length} 个问题`);
	process.exit(1);
}
console.log(`✓ ${cells.length} 组（语言 × 主题）全部通过`);
