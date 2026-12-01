#!/usr/bin/env node
/**
 * 一条命令跑设置页可视化验证：起隔离宿主 → ui-shot.mjs 跑 语言×主题 矩阵 → 停宿主。
 *
 *   npm run test:ui                       # 四组：zh/en × 浅色/深色，含交互回放
 *   npm run test:ui -- --cells=zh-CN:dark # 只跑某几组；其它参数透传给 ui-shot.mjs
 *
 * 需要：本机已装 dsh（DSH_BIN 可指定）、playwright（PLAYWRIGHT_MODULE 指向一份已装的，
 * 或 `npm install && npx playwright install chromium`）。
 */
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sh = (file, args) => spawnSync(file, args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

const started = sh('bash', [join(root, 'scripts/ui-host.sh'), 'start']);
if (started.status !== 0) {
	process.stderr.write(started.stderr || started.stdout);
	process.exit(started.status ?? 1);
}
const url = started.stdout.trim().split('\n').pop();
if (!/^http:\/\/127\.0\.0\.1:\d+\/\?token=/.test(url)) {
	process.stderr.write(`ui-host.sh 没有给出 URL：\n${started.stdout}\n`);
	process.exit(1);
}
console.log(`宿主就绪：${url.replace(/token=.*/, 'token=…')}`);
try {
	const shot = sh('node', [join(root, 'scripts/ui-shot.mjs'), url, join(root, 'ui-shots'), ...process.argv.slice(2)]);
	process.stdout.write(shot.stdout);
	process.stderr.write(shot.stderr);
	process.exitCode = shot.status ?? 1;
} finally {
	sh('bash', [join(root, 'scripts/ui-host.sh'), 'stop']);
}
