#!/usr/bin/env bash
# 设置页可视化验证的宿主：独立 DSH_HOME + link: 装工作树插件 + 假 provider。
#
# 为什么需要它：设置页的 bug 几乎都是「盒模型没生效」类（display:block 让 gap 失效、
# content-box 让输入框溢出栅格、引用了不存在的 token），静态检查抓不到，单元测试又
# 不渲染 CSS —— 只有真浏览器打开真宿主才看得见。0.6.1 的视觉刷新就是因为没有这一步
# 而把一个右缘被裁、开关粘在输入框上的页面发了出去。
#
# 不碰 ~/.dsh 的生产 profile：profile、插件、配置全在 UI_WORK 下。
#
# 用法：
#   scripts/ui-host.sh start        # 建宿主并后台启动，打印带 token 的 URL
#   scripts/ui-host.sh stop
#   scripts/ui-host.sh url          # 打印当前 URL（供 ui-shot.mjs 用）
# 环境变量：
#   UI_WORK  工作目录（默认 /tmp/dsh-llm-resilience-ui）
#   UI_PORT  监听端口（默认 8787）
#   DSH_BIN  dsh 可执行文件（默认 PATH 里的 dsh）
#   UI_PLUGIN_SPEC  装什么（默认工作树源码；可指向 npm pack 出的 .tgz）
set -eu
LC_ALL=C
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(dirname "$HERE")"
WORK="${UI_WORK:-/tmp/dsh-llm-resilience-ui}"
PORT="${UI_PORT:-8787}"
DSH_BIN="${DSH_BIN:-$(command -v dsh || echo "$HOME/.npm-global/lib/node_modules/@deepseek-ai/dsh/lib/bin.js")}"
# 必须叫 web：它是宿主自带的模板（含 web 应用 + 内置 provider）；自造名字的 profile
# 不会自动生成，`--dump-config` 直接报 "profile does not exist"。隔离靠 DSH_HOME，
# 不靠名字。
PROFILE=web
# 默认 link: 工作树源码（改完立刻想看）；要验证「用户装到的 tarball」，指向 npm pack 的产物：
#   UI_PLUGIN_SPEC="$PWD/magic6-dsh-llm-resilience-0.6.2.tgz" scripts/ui-host.sh start
PLUGIN_SPEC="${UI_PLUGIN_SPEC:-$REPO}"

stop() {
  if [ -f "$WORK/web.pid" ]; then
    kill "$(cat "$WORK/web.pid")" 2>/dev/null || true
    rm -f "$WORK/web.pid"
  fi
  # pid 文件可能已过期（上次 start 没走到写 pid 那步）；端口上还挂着旧宿主的话一并收掉，
  # 否则下一次 start 会 EADDRINUSE、页面一片空白而不是报错。
  local stale
  stale="$(lsof -nP -iTCP:"$PORT" -sTCP:LISTEN -t 2>/dev/null || true)"
  if [ -n "$stale" ]; then
    echo "stop: 端口 $PORT 上仍有进程 $stale，结束它" >&2
    kill $stale 2>/dev/null || true
  fi
}

start() {
  stop
  rm -rf "$WORK"
  mkdir -p "$WORK/home"
  export DSH_HOME="$WORK/home"
  # 内置 deepseek provider 缺 key 会挡住启动，与设置页无关；假 provider 认 FAKE_KEY。
  export DEEPSEEK_API_KEY=dummy FAKE_KEY=dummy

  # 先让 dsh 生成 profile 骨架，再装插件、写补丁层。
  ( cd "$WORK" && "$DSH_BIN" --profile "$PROFILE" --dump-config >/dev/null 2>&1 ) || true
  local prof="$DSH_HOME/profiles/$PROFILE"
  [ -d "$prof" ] || { echo "无法创建临时 profile: $prof" >&2; exit 1; }
  local install_log="$WORK/plugin-install.log"
  if ! ( cd "$prof" && "$DSH_BIN" plugin --profile "$PROFILE" add "$PLUGIN_SPEC" ) >"$install_log" 2>&1; then
    echo "插件安装失败（原话如下）：" >&2; cat "$install_log" >&2; exit 1
  fi

  # 夹具：三个假 provider（名字取自真实部署，便于看长名字的排版）+ 4 条全启用的目标链。
  # 故意不写 breaker 块 —— 页面显示的就是「新装用户」会拿到的 bundle 默认值。
  cat > "$prof/cordis.patch.yml" <<YAML
- id: llm-pi-ai
  name: '@deepseek-ai/dsh-llm-pi-ai'
  config:
    providers:
      zai-coding-cn:
        displayName: Z.ai (CN)
        apiKeyEnv: FAKE_KEY
        api: openai-completions
        baseURL: http://127.0.0.1:8799/v1
        models:
          - id: glm-5.4
            name: GLM-5.4
            contextWindow: 200000
            input: [text]
      opendesign:
        displayName: OpenDesign
        apiKeyEnv: FAKE_KEY
        api: openai-completions
        baseURL: http://127.0.0.1:8799/v1
        models:
          - id: deepseek-v4.1-flash-eco
            name: DeepSeek V4.1 Flash Eco
            contextWindow: 128000
            input: [text]
            reasoningEfforts:
              low: low
              high: high
          - id: deepseek-v4.1-flash
            name: DeepSeek V4.1 Flash
            contextWindow: 128000
            input: [text]
            reasoningEfforts:
              low: low
              high: high
      deepseek-cloud:
        displayName: DeepSeek Cloud
        apiKeyEnv: FAKE_KEY
        api: openai-completions
        baseURL: http://127.0.0.1:8799/v1
        models:
          - id: deepseek-flash
            name: DeepSeek Flash
            contextWindow: 128000
            input: [text]
- id: llm-fallback
  name: '@magic6/dsh-llm-resilience'
  config:
    enabled: true
    route: fallback
    targets:
      - { enabled: true, provider: zai-coding-cn, model: glm-5.4, label: glm }
      - { enabled: true, provider: opendesign, model: deepseek-v4.1-flash-eco, label: OpenDesign eco }
      - { enabled: true, provider: opendesign, model: deepseek-v4.1-flash, label: OpenDesign }
      - { enabled: true, provider: deepseek-cloud, model: deepseek-flash, label: dsc }
YAML

  # 后台进程不能继承调用方的 stdout，否则 `$(scripts/ui-host.sh start)` 这类管道捕获会一直等到
  # dsh 退出才返回。注意重定向必须落在 exec 掉的进程上：`cd X && nohup dsh … &` 让整个
  # `cd && nohup` 列表异步，那个子 shell 本身仍抓着继承来的 stdout，等 dsh 退出时才松手
  # （2026-12-02 实测：宿主早就就绪，捕获却永远不返回）。exec 之后子 shell 被 dsh 顶替，
  # 重定向覆盖掉继承的 fd，`$!` 也仍是 dsh 的 pid。
  ( cd "$WORK" && exec nohup "$DSH_BIN" --profile "$PROFILE" --no-open --host 127.0.0.1 --port "$PORT" >"$WORK/web.log" 2>&1 </dev/null ) &
  echo $! >"$WORK/web.pid"
  disown 2>/dev/null || true
  local i url=""
  for i in $(seq 1 60); do
    url="$(grep -aoE 'http://127\.0\.0\.1:[0-9]+/\?token=[A-Za-z0-9_-]+' "$WORK/web.log" 2>/dev/null | tail -1 || true)"
    [ -n "$url" ] && break
    sleep 0.5
  done
  [ -n "$url" ] || { echo "dsh web 没有在 30 秒内就绪，日志："; cat "$WORK/web.log" >&2; exit 1; }
  # 启动告警必须可见：entry 没起来时页面会是一片空白，而不是报错。
  if grep -aq 'did not activate' "$WORK/web.log"; then
    echo "⚠ 有 entry 没有激活："; grep -a -A3 'did not activate' "$WORK/web.log" >&2
  fi
  echo "$url"
}

case "${1:-}" in
  start) start ;;
  stop) stop ;;
  url) grep -aoE 'http://127\.0\.0\.1:[0-9]+/\?token=[A-Za-z0-9_-]+' "$WORK/web.log" | tail -1 ;;
  *) sed -n '2,20p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; exit 1 ;;
esac
