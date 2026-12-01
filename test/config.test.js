import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { parse } from 'yaml';

import { Config, plainConfig, resolvePluginConfig } from '../lib/config.js';
import { SETTINGS_ENTRY, apply } from '../lib/index.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

/** 把嵌套对象摊平成 `a.b.c: 叶子值`；空数组/空对象算叶子（patch 里 `targets: []` 就是这样写的）。 */
function leaves(value, prefix = '', out = {}) {
	if (Array.isArray(value)) {
		if (value.length === 0) out[prefix] = value;
		else value.forEach((item, index) => leaves(item, `${prefix}[${index}]`, out));
		return out;
	}
	if (value !== null && typeof value === 'object') {
		if (Object.keys(value).length === 0) out[prefix] = value;
		else for (const [key, child] of Object.entries(value)) leaves(child, prefix ? `${prefix}.${key}` : key, out);
		return out;
	}
	out[prefix] = value;
	return out;
}

function fakeCtx() {
	const logs = [];
	const registrations = [];
	return {
		logs,
		registrations,
		logger: {
			info: (message) => logs.push(message),
			warn: (message) => logs.push(message),
		},
		llm: {
			registerAdapter: (providers, adapter) => {
				registrations.push({ providers, adapter });
				return () => {};
			},
		},
	};
}

test('Config 的每个根字段都是活单元格（0.2.0 设置平面准入条件）', () => {
	const raw = Config({});
	assert.deepEqual(Object.keys(raw).sort(), [
		'breaker',
		'codeActions',
		'enabled',
		'limits',
		'route',
		'runtime',
		'targets',
		'toolCalls',
	]);
});

test('默认配置：dormant、Go 友好的重试默认值、探活默认值', () => {
	const resolved = resolvePluginConfig({});
	assert.equal(resolved.enabled, true);
	assert.equal(resolved.route, 'fallback');
	assert.deepEqual(resolved.targets, []);
	assert.equal(resolved.breaker.failureThreshold, 5);
	assert.equal(resolved.breaker.lockMs, 3600000);
	assert.equal(resolved.breaker.probe.enabled, true);
	assert.equal(resolved.breaker.probe.background, false);
	// 探活预算必须够出 content：maxTokens=1 时推理模型返回空内容，
	// 探针会永远判 target 不健康（见 CHANGELOG 0.5.6）。
	assert.equal(resolved.breaker.probe.maxTokens, 256);
	assert.equal(resolved.limits.maxTotalMs, 600000);
	assert.equal(resolved.limits.maxAttempts, 50);
	assert.deepEqual(resolved.runtime, { version: 0, updatedAt: 0, targets: [] });
	assert.equal(resolved.toolCalls.retryMalformed, true);
	assert.deepEqual(Object.keys(resolved.toolCalls), ['retryMalformed']);
	assert.deepEqual(resolved.codeActions, {});

	const plain = plainConfig(Config({}));
	assert.equal(plain.enabled, true);
	assert.equal(plain.route, 'fallback');
	assert.deepEqual(plain.targets, []);
});

test('target 缺省值会被补齐，且每个 target 独立', () => {
	const resolved = resolvePluginConfig({
		targets: [
			{ provider: 'opendesign', model: 'deepseek-v4.1-flash-eco' },
			{ provider: 'deepseek', model: 'deepseek-flash', maxRetries: 10, multiplier: 1.5 },
		],
	});

	assert.equal(resolved.targets[0].enabled, true);
	assert.equal(resolved.targets[0].reasoningEffort, 'auto');
	assert.equal(resolved.targets[1].reasoningEffort, 'auto');
	assert.equal(resolved.targets[0].maxRetries, 5);
	assert.equal(resolved.targets[0].initialDelayMs, 1500);
	assert.equal(resolved.targets[0].multiplier, 2);
	assert.equal(resolved.targets[0].maxDelayMs, 20000);
	assert.equal(resolved.targets[0].jitterRatio, 0.3);
	assert.equal(resolved.targets[1].maxRetries, 10);
	assert.equal(resolved.targets[1].multiplier, 1.5);
});

test('apply：空 targets 保持 dormant，但 route 仍然注册（设置页可实时加链）', () => {
	const ctx = fakeCtx();
	assert.doesNotThrow(() => apply(ctx, {}));
	assert.ok(ctx.logs.some((line) => /dormant/.test(line)));
	assert.equal(ctx.registrations.length, 1);
	assert.deepEqual(ctx.registrations[0].providers, ['fallback']);
});

test('apply：配置了 targets 时注册适配器并报告 target 数量', () => {
	const ctx = fakeCtx();
	assert.doesNotThrow(() =>
		apply(ctx, { targets: [{ provider: 'opendesign', model: 'deepseek-v4.1-flash-eco' }] }),
	);
	assert.equal(ctx.registrations.length, 1);
	assert.ok(ctx.logs.some((line) => /1 enabled target/.test(line)));
});

test('apply：非法链在加载期报错，且不注册适配器', () => {
	const ctx = fakeCtx();
	assert.throws(
		() => apply(ctx, { targets: [{ provider: 'fallback', model: 'x' }] }),
		/invalid configuration/,
	);
	assert.throws(
		() => apply(ctx, { targets: [{ provider: 'p', model: 'm' }], codeActions: { SERVER: 'nope' } }),
		/invalid configuration/,
	);
	assert.equal(ctx.registrations.length, 0);
});

test('设置页 entry id 与 patch 一致', () => {
	assert.equal(SETTINGS_ENTRY, 'llm-fallback');
});

test('bundle patch 里写的每个值都等于 schema 默认值（0.5.6 曾只改 schema 漏掉 patch）', () => {
	// 新装用户拿到的是「bundle patch 组合 + schema 默认值」；两处对同一个字段写不同的数，
	// 哪边赢取决于宿主怎么组合 —— 不能靠猜。探活 maxTokens 在 0.5.6 从 1 改成 256 时
	// patch 还留着 1，就是这个测试要拦的东西。
	const parsed = parse(readFileSync(join(root, 'cordis.patch.yml'), 'utf8'));
	const layers = Array.isArray(parsed) ? parsed : [parsed];
	const entry = layers.flatMap((layer) => layer.insert ?? []).find((item) => item.id === SETTINGS_ENTRY);
	assert.ok(entry, `patch 里找不到 - id: ${SETTINGS_ENTRY}`);
	const written = leaves(entry.config);
	const defaults = leaves(resolvePluginConfig({}));
	assert.notDeepEqual(Object.keys(written), []);
	for (const [path, value] of Object.entries(written)) {
		assert.ok(path in defaults, `patch 写了 schema 没有的字段: ${path}`);
		assert.deepEqual(value, defaults[path], `patch 与 schema 默认值不一致: ${path}`);
	}
	// 反向：schema 里「用户可能想覆盖」的字段，patch 至少要显式写出来，让人能在文件里看到。
	for (const path of ['breaker.probe.maxTokens', 'breaker.lockMs', 'limits.maxTotalMs']) {
		assert.ok(path in written, `patch 应显式写出 ${path}`);
	}
});
