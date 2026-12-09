/**
 * dsh-llm-resilience — 宿主平面入口。
 *
 * 注册一条合成 provider route（默认 `fallback`）。该 route 对内按 `targets`
 * 顺序逐条尝试真实 provider：每个 target 独立重试预算、独立熔断锁、锁到期先
 * 探活。`targets: []` 时保持 dormant：route 存在但不提供模型，也不接收请求。
 *
 * 非法配置（重复 target、自指 route、非法数值/覆盖值）在加载期直接失败；运行时
 * 错误（全部 target 失败、全部被锁）抛给宿主，不静默吞掉。
 *
 * @module dsh-llm-resilience
 */

import { FallbackAdapter } from './adapter.js';
import { Config, resolvePluginConfig } from './config.js';
import { validateChain, validateCodeActions, enabledTargets } from './policy.js';
import { createRetryEmitter, createSessionRecorder } from './session-log.js';

export { Config };
export { FallbackAdapter } from './adapter.js';
export { plainConfig, resolvePluginConfig } from './config.js';
export {
	ACTIONS,
	AttemptBudget,
	BREAKER_STATES,
	CircuitBreaker,
	classifyFailure,
	buildRetrySchedule,
	enabledTargets,
	mergeBreakerSnapshots,
	nominalDelayMs,
	nominalSchedule,
	planAttempts,
	runtimeSnapshot,
	targetKey,
	targetLabel,
	usableAttempts,
	validateChain,
	validateCodeActions,
} from './policy.js';

/** 设置页用这个 loader entry id 取配置；与 cordis.patch.yml 的 `- id` 一致。 */
export const SETTINGS_ENTRY = 'llm-fallback';

/** 宿主 llm 服务是注册 adapter 的前提。 */
export const inject = ['llm'];

/**
 * 注册合成 route。配置非法时在加载期直接失败；链为空时保持 dormant。
 *
 * @param ctx - cordis 插件上下文。
 * @param config - 组合层配置（可能含 volatile 活单元格，适配器每次请求重新解析）。
 */
export function apply(ctx, config = {}) {
	const resolved = resolvePluginConfig(config);
	const errors = [...validateChain(resolved.route, resolved.targets), ...validateCodeActions(resolved.codeActions)];
	if (errors.length > 0) {
		throw new Error(`llm-resilience: invalid configuration: ${errors.join('; ')}`);
	}

	// `sessions` 不是本插件的 inject 依赖：直接读 ctx.sessions 会抛错并拆掉 fiber。
	// 用 ctx.get 拿可选服务，没有它时 session 记录器自动退化为空操作。
	const sessions = typeof ctx.get === 'function' ? ctx.get('sessions') : undefined;
	const adapter = new FallbackAdapter({
		route: resolved.route,
		config,
		llm: ctx.llm,
		logger: ctx.logger,
		runtimeRef: config?.runtime,
		recordSession: createSessionRecorder(sessions, ctx.logger),
		emitRetry: createRetryEmitter(sessions, ctx.logger),
	});
	ctx.llm.registerAdapter([resolved.route], adapter);
	ctx.effect?.(() => () => adapter.dispose(), 'llm-resilience: flush breaker state');

	// 可选的 HTTP 控制面：挂在宿主 connection.fetch 下，自动继承 Host/Origin 校验与认证。
	// 无 connection 的精简/测试环境自动跳过，不阻塞插件加载。
	if (typeof ctx.inject === 'function') {
		ctx.inject(['connection'], (c) => {
			if (typeof c.connection?.fetch?.register !== 'function') return;
			c.effect(() => {
				const routes = controlRoutes(adapter, c.logger);
				const disposers = routes.map((route) => c.connection.fetch.register(route));
				return () => {
					for (const dispose of disposers) dispose();
				};
			}, 'llm-resilience: control routes');
		});
	}

	if (!resolved.enabled) {
		ctx.logger?.info?.(`llm-resilience: route "${resolved.route}" registered but plugin is disabled`);
		return;
	}
	const targets = enabledTargets(resolved.targets);
	if (targets.length === 0) {
		ctx.logger?.info?.(`llm-resilience: route "${resolved.route}" dormant (no enabled targets configured)`);
		return;
	}
	// 启动时即从 stateFile 加载已有熔断锁并推给设置页，无需等到首次对话才看到运行状态。
	adapter.ensureBreaker(resolved.breaker);
	ctx.logger?.info?.(
		`llm-resilience: route "${resolved.route}" registered with ${targets.length} enabled target(s)`,
	);
}

function jsonResponse(payload, status = 200) {
	return new Response(JSON.stringify(payload), {
		status,
		headers: {
			'content-type': 'application/json; charset=utf-8',
			'cache-control': 'no-store',
		},
	});
}

async function readJsonBody(request) {
	try {
		const value = await request.json();
		return value !== null && typeof value === 'object' ? value : null;
	} catch {
		return null;
	}
}

export function controlRoutes(adapter, logger) {
	const route = (path, methods, fetch) => ({ path, methods, requestBody: 'buffered', fetch });
	return [
		route('/api/llm-resilience/status', ['GET'], async () => {
			try {
				return jsonResponse({ ok: true, runtime: adapter.liveStatus() });
			} catch (error) {
				const message = error instanceof Error ? error.message : String(error);
				logger?.warn?.(`llm-resilience: status route failed: ${message}`);
				return jsonResponse({ ok: false, error: { code: 'INTERNAL', message } }, 500);
			}
		}),
		route('/api/llm-resilience/unlock', ['POST'], async (request) => {
			const body = await readJsonBody(request);
			const key = typeof body?.key === 'string' && body.key.length > 0 ? body.key : undefined;
			const all = body?.all === true;
			if (key === undefined && !all) {
				return jsonResponse(
					{ ok: false, error: { code: 'BAD_REQUEST', message: 'key or all=true is required' } },
					400,
				);
			}
			try {
				const runtime = all ? await adapter.unlockAll() : await adapter.unlockTarget(key);
				return jsonResponse({ ok: true, runtime });
			} catch (error) {
				const message = error instanceof Error ? error.message : String(error);
				logger?.warn?.(`llm-resilience: unlock route failed: ${message}`);
				return jsonResponse({ ok: false, error: { code: 'INTERNAL', message } }, 500);
			}
		}),
		route('/api/llm-resilience/probe', ['POST'], async (request) => {
			const body = await readJsonBody(request);
			const key = typeof body?.key === 'string' && body.key.length > 0 ? body.key : undefined;
			if (key === undefined) {
				return jsonResponse({ ok: false, error: { code: 'BAD_REQUEST', message: 'key is required' } }, 400);
			}
			try {
				const result = await adapter.probeTarget(key, request.signal);
				if (result.outcome === 'not-found') {
					return jsonResponse(
						{ ok: false, error: { code: result.code, message: result.message }, runtime: result.runtime },
						404,
					);
				}
				return jsonResponse({ ok: true, result, runtime: result.runtime });
			} catch (error) {
				const message = error instanceof Error ? error.message : String(error);
				logger?.warn?.(`llm-resilience: probe route failed: ${message}`);
				return jsonResponse({ ok: false, error: { code: 'INTERNAL', message } }, 500);
			}
		}),
	];
}
