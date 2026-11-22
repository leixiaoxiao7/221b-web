# 221b 调查白板

Vite + Vue 3 薄客户端，只对接 `221b-go` HTTP `:8000`。规范：`../221b调查白板前端.md`（v1，机制）与 `../221b调查白板前端-v2.md`（v2，当前状态与 F0–F3 阶段）。

## 当前后端能力（2026-11-22 实测）

Go 生产二进制是 **PG-only 半接线状态**（内存实现已退为 `221b-go/internal/testkit/` 测试专用）：

| 接口 | 状态 |
|---|---|
| `GET /healthz`、`POST /dev/login` | ✅ 正常 |
| `GET /v1/cases`（分页 + 状态过滤）、`GET /v1/cases/{id}`（7 字段瘦身） | ✅ 走 PostgreSQL |
| graph / trace / radix search / adopt / ingest / review / audit | ⚠️ 500 `INTERNAL`（handler 未接 PG usecase，运行中接线） |
| `POST .../investigate`、SSE `GET .../events` | ⚠️ 501（service 未实现，界面显示「待 Go 就绪」） |
| `GET .../alerts`、`GET .../evidences` | ⚠️ 404（proto 已冻结，等 `make api` 重新生成） |

前端按 v2 规范 §3 做了降级渲染：500 出错误条、501 显示「待 Go 就绪」、瘦身 payload 的缺失字段显示「待 Go 补全」，**不在浏览器编造数据**。

## 本地运行

```bash
# 终端 1 — 基础设施（221b-go 仓库的 compose：PG + Redis + Redpanda）
cd 221b-go
make demo-infra

# 终端 2 — API（PG 必起；kafka 默认开，需要 compose 的 Redis/Redpanda）
cd 221b-go
export B221_DEV_JWT_SECRET=dev B221_DEV_LOGIN=1
go run ./cmd/b221 -conf ./configs

# 终端 3 — 灌一案（当前唯一灌数主路径是 Kafka）
cd 221b-go
go run ./cmd/alert-sim --tenant bank-hk-01 --case-key mule-001

# 终端 4 — 前端
cd 221b-web
npm install
npm run dev
# 打开 http://127.0.0.1:5173
```

纯前端开发捷径：把 `221b-go/configs/config.yaml` 的 `kafka.enabled` 改成 `false`（本地改，不提交）可以不起 Redis/Redpanda，只留 PG——但此时**没有任何灌数路径**，列表恒为空，需要 psql 手插 `cases` 一行做 UI 烟测。

`VITE_API_BASE` 默认 `http://127.0.0.1:8000`。

## 登录

登录页四个演示身份（`src/personas.js`）走 `POST /dev/login`（需 `B221_DEV_LOGIN=1`）；也可粘贴 JWT 兜底：

```bash
cd 221b-go
go run ./cmd/devtoken -type jwt -user alice -tenant bank-hk-01 -roles analyst,mlro -secret dev
```

注意 devtoken 的 flag 是 `-type/-user/-tenant/-roles/-secret`（旧的 `-sub` 已废弃），`-secret` 必须与 `B221_DEV_JWT_SECRET` 一致。

## 界面结构

单页三栏：左「案件列表」（状态过滤 + 上一页/下一页，`page_token` 是数字 offset）、中「案件工作台」五 tab（摘要 / 证据 / 图 / 资金 / 时间线）、右「Copilot / 事件流」。底部动作条按 roles + case state 显隐（`src/actions.js`），复核提交/批准带可选 `note`。

## F0 验收（B1–B6，对当前二进制）

| # | 操作 | 预期 |
|---|---|---|
| B1 | 起栈灌一案（如上）后 alice 登录 | 登录成功；列表出现该案，分页控件在 |
| B2 | alice 打开一案 | 摘要 tab 显示 7 个瘦身字段 + 立案/更新时间；证据 tab 显示「待 Go 补全」空状态 |
| B3 | alice 点「追踪资金」/「Search」 | 错误条「服务暂不可用（Go 接线中）」，界面不崩，可继续切案 |
| B4 | alice 订阅 events / 点「开始调查」 | 「事件流待 Go 就绪」，不是红色错误 |
| B5 | ingest 用户点「灌一条演示告警」 | `INTERNAL` 错误条（当前灌数主路径是 alert-sim + Kafka） |
| B6 | 切到 carol（bank-other） | 列表为空或仅本租户案件；无 alice 的列表/图/错误残留 |

## 待 Go 侧解锁（v2 规范 §6）

- §6.1 接线清单（buf → `make api` → alerts/evidences 解注释 → PG usecase → WatchCase → MCP :8100）落地后，图/资金/复核按钮恢复真实行为，A1–A9 全量验收。
- VERIFY：dev-login 角色集 vs DB roles；JWT claim `tenant` vs `tenant_id`；复核表名 `review_requests` vs `case_reviews`；`done` 状态被映射成 `CLOSED_FP` 的怪癖。
- 时间线 / 告警 / 复核链 tab 目前是占位，**不向未注册路由发请求**，Go 暴露后接线。

## 不做

不连 LLM、不访问 `:8100` / `:7000`、不加 Pinia / UI 库 / Cytoscape（P2）、不实现 chatbot（需 Go BFF）。
