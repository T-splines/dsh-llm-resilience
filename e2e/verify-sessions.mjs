#!/usr/bin/env node
/**
 * E2E 冷读校验门禁：用本机真实 DSH 宿主的 V4 格式校验器冷读 `$DSH_HOME` 下所有落盘会话日志。
 *
 * 为什么必须冷读：DSH 追加事件时不跑链式校验，只在重开会话时跑
 * `assertV4RowAdmission` + `sessionFormatCatalog.createRestore` + `assertReleasedV4Relationships`。
 * 这支脚本直接加载本机 dsh 安装包里的同一套校验器，对 E2E 跑出的每份会话日志逐帧解码并校验。
 *
 * 用法：
 *   node e2e/verify-sessions.mjs --dsh-home <dir> --dsh-bin <path> [--min-sessions 1] [--require-event llm/retry]
 */

import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { zstdDecompressSync } from 'node:zlib';

const ZSTD_MAGIC = 0xfd2fb528;

function parseArgs(argv) {
	const args = { dshHome: '', dshBin: '', minSessions: 1, requireEvents: [] };
	for (let i = 0; i < argv.length; i += 1) {
		const flag = argv[i];
		if (flag === '--dsh-home') args.dshHome = argv[++i] ?? '';
		else if (flag === '--dsh-bin') args.dshBin = argv[++i] ?? '';
		else if (flag === '--min-sessions') args.minSessions = Number(argv[++i] ?? 1);
		else if (flag === '--require-event') args.requireEvents.push(argv[++i] ?? '');
	}
	return args;
}

function findDshNodeModules(dshBin) {
	const candidates = [];
	if (dshBin && existsSync(dshBin)) {
		let dir = dirname(realpathSync(dshBin));
		for (let depth = 0; depth < 6; depth += 1) {
			candidates.push(join(dir, 'node_modules'));
			const parent = dirname(dir);
			if (parent === dir) break;
			dir = parent;
		}
	}
	for (const candidate of candidates) {
		if (existsSync(join(candidate, '@deepseek-ai/dsh-session-format-v3-to-v4'))) {
			return candidate;
		}
	}
	throw new Error(`无法从 DSH_BIN(${dshBin}) 定位 @deepseek-ai/dsh-session-format-v3-to-v4`);
}

function walkSessionLogs(root) {
	const found = [];
	const stack = [resolve(root)];
	while (stack.length > 0) {
		const dir = stack.pop();
		let entries;
		try {
			entries = readdirSync(dir, { withFileTypes: true });
		} catch {
			continue;
		}
		for (const entry of entries) {
			const full = join(dir, entry.name);
			if (entry.isDirectory()) {
				if (entry.name === 'node_modules' || entry.name === '.git') continue;
				stack.push(full);
			} else if (entry.isFile() && (entry.name.endsWith('.jsonl') || entry.name.endsWith('.jsonl.zstd'))) {
				found.push(full);
			}
		}
	}
	return found.sort();
}

function scanZstdFrames(buffer) {
	const frames = [];
	let offset = 0;
	while (offset < buffer.length) {
		const start = offset;
		if (buffer.length - offset < 4 || buffer.readUInt32LE(offset) !== ZSTD_MAGIC) {
			throw new Error(`invalid Zstandard frame magic at byte ${offset}`);
		}
		offset += 4;
		const descriptor = buffer.readUInt8(offset++);
		if ((descriptor & 24) !== 0) throw new Error(`reserved Zstandard header bit at byte ${offset - 1}`);
		const contentSizeFlag = descriptor >>> 6;
		const singleSegment = (descriptor & 32) !== 0;
		const checksum = (descriptor & 4) !== 0;
		const dictFlag = descriptor & 3;
		const dictBytes = dictFlag === 3 ? 4 : dictFlag;
		const contentSizeBytes = contentSizeFlag === 0 ? (singleSegment ? 1 : 0) : 1 << contentSizeFlag;
		offset += (singleSegment ? 0 : 1) + dictBytes + contentSizeBytes;
		for (;;) {
			const blockHeader = buffer.readUIntLE(offset, 3);
			offset += 3;
			const lastBlock = (blockHeader & 1) !== 0;
			const blockType = (blockHeader >>> 1) & 3;
			const blockSize = blockHeader >>> 3;
			if (blockType === 3) throw new Error(`reserved Zstandard block type at byte ${offset - 3}`);
			offset += blockType === 1 ? 1 : blockSize;
			if (lastBlock) break;
		}
		if (checksum) offset += 4;
		frames.push({ start, end: offset });
	}
	return frames;
}

function readPlaintextLines(filePath) {
	const raw = readFileSync(filePath);
	let text;
	if (filePath.endsWith('.zstd')) {
		const frames = scanZstdFrames(raw);
		const chunks = frames.map(({ start, end }) => zstdDecompressSync(raw.subarray(start, end)));
		text = Buffer.concat(chunks).toString('utf8');
	} else {
		text = raw.toString('utf8');
	}
	return text.split('\n').filter((line) => line.length > 0);
}

async function main() {
	const { dshHome, dshBin, minSessions, requireEvents } = parseArgs(process.argv.slice(2));
	if (!dshHome) throw new Error('缺少 --dsh-home');

	const nm = findDshNodeModules(dshBin);
	const { assertReleasedV4Relationships, assertV4RowAdmission } = await import(
		pathToFileURL(join(nm, '@deepseek-ai/dsh-session-format-v3-to-v4/lib/index.js')).href
	);
	const { sessionFormatCatalog } = await import(
		pathToFileURL(join(nm, '@deepseek-ai/dsh-session-format-catalog/lib/index.js')).href
	);
	const { KNOWN_SESSION_EVENT_TYPES } = await import(
		pathToFileURL(join(nm, '@deepseek-ai/dsh-session/lib/index.js')).href
	);

	const files = walkSessionLogs(dshHome);
	if (files.length < minSessions) {
		throw new Error(`仅发现 ${files.length} 份会话日志（至少需要 ${minSessions} 份），路径: ${dshHome}`);
	}

	const eventCounts = new Map();
	const failures = [];
	for (const file of files) {
		try {
			const lines = readPlaintextLines(file);
			if (lines.length === 0) throw new Error('空会话日志');
			const header = JSON.parse(lines[0]);
			const restore = sessionFormatCatalog.createRestore(header, {
				recovery: 'strict',
				validation: 'transformed',
			});
			for (let i = 1; i < lines.length; i += 1) {
				const row = JSON.parse(lines[i]);
				assertV4RowAdmission(row, KNOWN_SESSION_EVENT_TYPES);
				restore.decodeRow(row);
			}
			const artifact = restore.finish();
			assertReleasedV4Relationships(artifact, KNOWN_SESSION_EVENT_TYPES);
			for (const event of artifact.events) {
				eventCounts.set(event.type, (eventCounts.get(event.type) ?? 0) + 1);
			}
		} catch (error) {
			failures.push(`${file}: ${error instanceof Error ? error.message : String(error)}`);
		}
	}

	if (failures.length > 0) {
		console.error(`冷读校验失败（${failures.length}/${files.length} 份日志损坏）：`);
		for (const f of failures) console.error(`  - ${f}`);
		process.exit(1);
	}

	for (const required of requireEvents) {
		const count = eventCounts.get(required) ?? 0;
		if (count === 0) {
			console.error(`冷读门禁未观察到必需事件 "${required}"（共校验 ${files.length} 份会话）`);
			process.exit(1);
		}
	}

	const summary = requireEvents.map((e) => `${e}=${eventCounts.get(e) ?? 0}`).join(', ');
	console.log(`冷读校验通过：${files.length} 份会话日志 0 损坏${summary ? `（${summary}）` : ''}`);
}

main().catch((error) => {
	console.error(error instanceof Error ? error.message : String(error));
	process.exit(1);
});
