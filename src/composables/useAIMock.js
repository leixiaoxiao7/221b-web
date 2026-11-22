// Mock AI responses for P0/P1 development
// 为前端提供模拟的 AI 响应数据（AI-Agent 后端未开发，全部为前端 Mock，不请求 :7000/:8100）。
// 约定：
// 1. 数值由「输入 id 的哈希种子」确定性生成——同一案件/节点多次分析结果稳定；
// 2. 数据基于真实图谱结构派生（真实节点 id + 推断实体）；
// 3. 页面展示必须带「AI生成 · Mock · 待 M7 AI-Agent」标识。

// ---------------------------------------------------------------------------
// 确定性伪随机
// ---------------------------------------------------------------------------
function hashSeed(str) {
  let h = 2166136261
  const s = String(str)
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function makeRand(seed) {
  let s = (seed >>> 0) || 1
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 4294967296
  }
}

function pick(rand, arr) {
  return arr[Math.floor(rand() * arr.length)]
}

function pickN(rand, arr, n) {
  const pool = [...arr]
  const out = []
  while (out.length < n && pool.length) {
    out.push(pool.splice(Math.floor(rand() * pool.length), 1)[0])
  }
  return out
}

function round2(v) {
  return Math.round(v * 100) / 100
}

// 金额 minor units → 展示字符串（mock 内部使用，避免耦合 session.js）
function fmtAmountMinor(amountMinor, currency) {
  if (amountMinor == null) return ''
  const major = (Number(amountMinor) / 100).toLocaleString('zh-CN', {
    maximumFractionDigits: 0,
  })
  return currency ? `${currency} ${major}` : major
}

// ---------------------------------------------------------------------------
// AI 快速预判（案件列表入口）
// ---------------------------------------------------------------------------
const PREVIEW_CASES = [
  { amount: '185万 HKD', evidence: 9, txn: 17 },
  { amount: '245万 HKD', evidence: 15, txn: 23 },
  { amount: '320万 THB', evidence: 12, txn: 19 },
  { amount: '97万 SGD', evidence: 7, txn: 11 },
]

export function generateAIQuickPreview(caseId) {
  return new Promise((resolve) => {
    setTimeout(() => {
      const rand = makeRand(hashSeed('preview:' + caseId))
      const profile = pick(rand, PREVIEW_CASES)
      const riskScore = Math.round(62 + rand() * 33) // 62-95
      const riskLevel = riskScore >= 85 ? 'high' : riskScore >= 70 ? 'medium' : 'low'

      resolve({
        case_id: caseId,
        risk_score: riskScore,
        risk_level: riskLevel,
        primary_risk: pick(rand, [
          '疑似分层洗钱：资金经多个中间账户快速流转，最终进入离岸账户',
          '疑似归集-分散结构：多源资金归集后拆分转出，规避大额监控',
          '疑似钱骡网络：多个新开户账户短期内代收代转，无真实业务背景',
        ]),
        key_points: pickN(rand, [
          '涉及多个关联账户，其中部分为近期新开户（开户<30天）',
          `24小时内完成多笔大额转账，总计约 ${profile.amount}`,
          '交易时间异常：大部分集中在凌晨非工作时段',
          '主体账户持有人存在 PEP 嫌疑，需加强尽职调查',
          '资金跨司法辖区流动，涉及不同监管主体',
          '部分交易金额接近报告阈值，疑似刻意规避',
        ], 4),
        risk_indicators: [
          { name: '交易金额', value: profile.amount, severity: 'high' },
          { name: '交易频率', value: pick(rand, ['5笔/24h', '8笔/24h', '12笔/48h']), severity: 'medium' },
          { name: 'PEP风险', value: rand() > 0.5 ? '命中' : '待核实', severity: 'high' },
          { name: '跨境风险', value: pick(rand, ['涉及2个司法辖区', '涉及3个司法辖区', '涉及4个司法辖区']), severity: 'medium' },
        ],
        recommendation: pick(rand, [
          '建议立案调查，优先追踪资金最终流向，调取离岸账户开户资料',
          '建议升级为优先案件，先扩展关联网络再追踪归集账户去向',
          '建议暂缓结案，补充交易对手方背景调查后再研判',
        ]),
        next_actions: pickN(rand, [
          '追踪资金流向（trace_funds）',
          '扩展关联网络（expand_neighborhood）',
          '检索主体背景（radix_search）',
          '补充离岸账户受益所有人证据',
          '调取中间账户开户资料与 KYC',
        ], 3),
        evidence_count: profile.evidence,
        transaction_count: profile.txn,
        generated_at: new Date().toISOString(),
      })
    }, 700)
  })
}

// ---------------------------------------------------------------------------
// AI 知识图谱（图 tab「AI 知识图谱」视图的数据源）
// 结构：基于真实图谱（Go GetGraph）派生——真实节点按资金角色分层，
// 叠加 AI 推断实体（离岸出口 / 未识别控制人）与推断边。基础图谱不受影响。
// ---------------------------------------------------------------------------

// 按交易边拓扑给账户分层：source 源头 / relay 中转 / hub 归集 / exit 出口 / isolated 未分层
function classifyTiers(nodes, edges) {
  const tier = new Map()
  const inDeg = new Map()
  const outDeg = new Map()
  nodes.filter((n) => n.kind === 'account').forEach((n) => {
    inDeg.set(n.id, 0)
    outDeg.set(n.id, 0)
  })
  edges
    .filter((e) => e.kind === 'transacted')
    .forEach((e) => {
      if (outDeg.has(e.from)) outDeg.set(e.from, outDeg.get(e.from) + 1)
      if (inDeg.has(e.to)) inDeg.set(e.to, inDeg.get(e.to) + 1)
    })
  nodes
    .filter((n) => n.kind === 'account')
    .forEach((n) => {
      const i = inDeg.get(n.id) || 0
      const o = outDeg.get(n.id) || 0
      let t = 'isolated'
      if (i === 0 && o > 0) t = 'source'
      else if (i >= 2 && o <= 1) t = 'hub'
      else if (i > 0 && o === 0) t = 'exit'
      else if (i > 0 && o > 0) t = 'relay'
      tier.set(n.id, t)
    })
  return tier
}

// 在交易边上贪心找最长链（图很小，DFS 即可）
function longestChain(accounts, txEdges) {
  const adj = new Map()
  accounts.forEach((n) => adj.set(n.id, []))
  txEdges.forEach((e) => {
    if (adj.has(e.from)) adj.get(e.from).push(e)
  })
  let best = { nodes: [], edges: [] }
  const visit = (nodeIds, edgeObjs, nodeId) => {
    if (edgeObjs.length > best.edges.length) {
      best = { nodes: [...nodeIds], edges: [...edgeObjs] }
    }
    for (const e of adj.get(nodeId) || []) {
      if (nodeIds.includes(e.to)) continue
      nodeIds.push(e.to)
      edgeObjs.push(e)
      visit(nodeIds, edgeObjs, e.to)
      nodeIds.pop()
      edgeObjs.pop()
    }
  }
  accounts.forEach((n) => visit([n.id], [], n.id))
  return best
}

const RISK_REASON_POOL = {
  source: ['资金源头账户，短期内集中大额转出', '与多个中转账户存在直接转账', '出账金额接近大额报告阈值'],
  relay: ['资金到账后 2 小时内即转出（典型过账特征）', '无对应经营背景支撑账户流水', '与归集账户存在多跳传导关系'],
  hub: ['多笔资金在此归集后集中转出（归集模式）', '入账金额与出账金额高度匹配', '账户开户时间不足 90 天'],
  exit: ['资金在观测子图的最后一站', '收款后无后续交易，疑似最终落脚点', '开户资料与交易规模不匹配'],
  isolated: ['未参与已观测交易，需扩展网络确认角色', '与案件主体的关联方式待核实'],
  generic: ['交易时间集中在凌晨非工作时段', '与风险账户存在共同交易对手', '多笔金额拆分规避监控阈值'],
}

const SUGGESTED_ACTIONS = {
  source: 'expand_neighborhood：追查资金上游来源与共同交易对手',
  relay: 'expand_neighborhood：识别该过账账户的关联实体',
  hub: 'trace_funds：追踪归集后资金去向（建议 max_hops=5）',
  exit: '调取境外/离岸账户开户资料，必要时发起司法协助',
  isolated: 'expand_neighborhood：确认该账户与其他实体的隐性关系',
  owner: 'radix_search：补充主体 PEP / 制裁名单 / 诉讼背景',
}

export function generateAIKnowledgeGraph(baseGraph) {
  return new Promise((resolve) => {
    setTimeout(() => {
      const nodes = baseGraph?.nodes || []
      const edges = baseGraph?.edges || []
      const randCache = new Map()
      const randOf = (id) => {
        if (!randCache.has(id)) randCache.set(id, makeRand(hashSeed('kg-node:' + id)))
        return randCache.get(id)
      }

      const tier = classifyTiers(nodes, edges)
      const accounts = nodes.filter((n) => n.kind === 'account')
      const subjects = nodes.filter((n) => n.kind === 'subject')
      const others = nodes.filter((n) => n.kind !== 'account' && n.kind !== 'subject')
      const txEdges = edges.filter((e) => e.kind === 'transacted')

      const viewNodes = []
      const riskNodes = []

      accounts.forEach((n) => {
        const rand = randOf(n.id)
        const t = tier.get(n.id) || 'isolated'
        const score = Math.round(62 + rand() * 33)
        const level = score >= 85 ? 'high' : score >= 70 ? 'medium' : 'low'
        const reasons = [...pickN(rand, RISK_REASON_POOL[t], 2), pick(rand, RISK_REASON_POOL.generic)]
        const confidence = round2(0.7 + rand() * 0.25)
        const node = {
          id: n.id,
          kind: 'account',
          label: n.label || n.id,
          tier: t,
          origin: 'db',
          risk_score: score,
          risk_level: level,
          risk_reasons: reasons,
          ai_confidence: confidence,
          suggested_action: SUGGESTED_ACTIONS[t],
        }
        viewNodes.push(node)
        riskNodes.push({
          node_id: n.id,
          node_label: n.label || n.id,
          tier: t,
          risk_score: score,
          risk_level: level,
          risk_reasons: reasons,
          ai_confidence: confidence,
          suggested_action: SUGGESTED_ACTIONS[t],
        })
      })

      let pepSubject = null
      subjects.forEach((n) => {
        const rand = randOf(n.id)
        const isPep = rand() > 0.6
        const score = Math.round(isPep ? 78 + rand() * 15 : 55 + rand() * 18)
        const level = score >= 85 ? 'high' : score >= 70 ? 'medium' : 'low'
        const reasons = isPep
          ? ['主体命中 PEP 名单（政治公众人物）', '需执行加强尽职调查（EDD）']
          : ['主体背景资料完整，未见显著风险信号']
        const node = {
          id: n.id,
          kind: 'subject',
          label: n.label || n.id,
          tier: 'owner',
          origin: 'db',
          is_pep: isPep,
          risk_score: score,
          risk_level: level,
          risk_reasons: reasons,
          ai_confidence: round2(0.72 + rand() * 0.2),
          suggested_action: SUGGESTED_ACTIONS.owner,
        }
        viewNodes.push(node)
        riskNodes.push({
          node_id: n.id,
          node_label: n.label || n.id,
          tier: 'owner',
          risk_score: score,
          risk_level: level,
          risk_reasons: reasons,
          ai_confidence: node.ai_confidence,
          suggested_action: node.suggested_action,
        })
        if (isPep) pepSubject = node
      })

      others.forEach((n) => {
        viewNodes.push({
          id: n.id,
          kind: n.kind || 'other',
          label: n.label || n.id,
          tier: 'other',
          origin: 'db',
          risk_score: null,
        })
      })

      // ---- 关键链路（真实交易边上的最长链） ----
      const chain = longestChain(accounts, txEdges)
      const chainRand = makeRand(hashSeed('kg-chain:' + (chain.nodes.join('>') || 'empty')))
      const totalMinor = chain.edges.reduce(
        (sum, e) => sum + Number(e.amount_minor ?? e.amountMinor ?? 0),
        0,
      )
      const chainCurrency =
        chain.edges.map((e) => e.currency).find(Boolean) || ''
      const keyPaths = chain.edges.length
        ? [
            {
              path_id: 'ai-path-001',
              label: '主要资金链路',
              edge_ids: chain.edges.map((e) => e.id),
              node_ids: chain.nodes,
              hops: chain.edges.length,
              total_amount_minor: totalMinor,
              total_amount: fmtAmountMinor(totalMinor, chainCurrency),
              risk_reason: pick(chainRand, [
                '链路在短时间内完成全部流转，过账特征明显',
                '终点账户开户时间短，资金离岸流向概率高',
                '逐级传导后金额仍高度完整，损耗极小',
              ]),
            },
          ]
        : []

      // ---- AI 推断实体（元节点）与推断边 ----
      const metaNodes = []
      const inferredEdges = []
      const byTier = (t) => viewNodes.filter((n) => n.tier === t)
      const hubs = byTier('hub')
      const relays = byTier('relay')
      const exits = byTier('exit')

      if (exits.length || hubs.length) {
        metaNodes.push({
          id: 'ai-meta-offshore',
          kind: 'meta',
          meta_type: 'offshore_exit',
          label: '离岸出口（AI 推断）',
          tier: 'meta',
          origin: 'ai',
          risk_score: null,
          description:
            '多笔资金离开观测子图后去向未知，AI 推断存在境外/离岸出口账户。建议通过国际司法协助调取受益所有人信息。',
        })
        const anchor = exits[0] || hubs[0]
        inferredEdges.push({
          id: 'ai-edge-outflow',
          from: anchor.id,
          to: 'ai-meta-offshore',
          kind: 'inferred_flow',
          origin: 'ai',
          confidence: round2(0.72 + randOf(anchor.id)() * 0.2),
          label: '推断资金出境',
        })
      }

      if (relays.length + hubs.length >= 2) {
        metaNodes.push({
          id: 'ai-meta-controller',
          kind: 'meta',
          meta_type: 'controller',
          label: '未识别实际控制人（AI 推断）',
          tier: 'meta',
          origin: 'ai',
          risk_score: null,
          description:
            '中转/归集账户的开户节奏与交易行为高度相似，AI 推断背后存在共同实际控制人。建议调取全部中间账户 KYC 做交叉比对。',
        })
        const members = [...relays, ...hubs].slice(0, 2)
        members.forEach((m, i) => {
          inferredEdges.push({
            id: `ai-edge-ctrl-${i + 1}`,
            from: m.id,
            to: 'ai-meta-controller',
            kind: 'inferred_controller',
            origin: 'ai',
            confidence: round2(0.68 + randOf(m.id)() * 0.22),
            label: '推断同一控制人',
          })
        })
      }

      // ---- 视图边（真实边 + 推断边） ----
      const viewEdges = edges.map((e) => ({
        id: e.id,
        from: e.from,
        to: e.to,
        kind: e.kind,
        origin: 'db',
        amount_minor: e.amount_minor ?? e.amountMinor ?? null,
        currency: e.currency || '',
        txn_id: e.txn_id ?? e.txnId ?? '',
      }))
      viewEdges.push(...inferredEdges)

      // ---- 分组（集群） ----
      const groups = []
      const muleCandidates = viewNodes.filter((n) => n.tier === 'source' || n.tier === 'relay')
      if (muleCandidates.length >= 2) {
        groups.push({
          group_id: 'ai-group-mule',
          label: '疑似钱骡账户集群',
          pattern: 'layering_mules',
          color: '#ff6b6b',
          node_ids: muleCandidates.map((n) => n.id),
          description: '源头/中转账户呈现快速过账特征：到账后短期内转出，疑似代人收转资金',
        })
      }
      if (pepSubject) {
        groups.push({
          group_id: 'ai-group-pep',
          label: 'PEP 关联网络',
          pattern: 'pep_association',
          color: '#f59e0b',
          node_ids: [pepSubject.id, ...accounts.slice(0, 2).map((n) => n.id)],
          description: '主体为政治公众人物，其名下及关联账户需加强尽职调查与持续监控',
        })
      }

      // ---- 可疑模式 ----
      const patternRand = makeRand(hashSeed('kg-pattern:' + (nodes[0]?.id || 'empty')))
      const patterns = []
      if (relays.length + hubs.length >= 1 || chain.edges.length >= 2) {
        patterns.push({
          pattern_type: 'layering',
          confidence: round2(0.78 + patternRand() * 0.14),
          severity: 'high',
          description: '分层洗钱：资金经由多层中转账户流转，混淆来源与去向',
        })
      }
      if (txEdges.length >= 3) {
        patterns.push({
          pattern_type: 'structuring',
          confidence: round2(0.66 + patternRand() * 0.16),
          severity: 'medium',
          description: '化整为零：存在多笔金额接近监控阈值的交易，疑似规避大额报告',
        })
      }
      if (chain.edges.length >= 2) {
        patterns.push({
          pattern_type: 'rapid_movement',
          confidence: round2(0.74 + patternRand() * 0.16),
          severity: 'high',
          description: '快速流转：链路在短时间内完成多跳转账，资金停留时间极短',
        })
      }

      // ---- 下一步调查建议（点击可在图中定位目标节点） ----
      const nextSteps = []
      const hubTop = [...hubs, ...exits].sort((a, b) => (b.risk_score || 0) - (a.risk_score || 0))[0]
      if (hubTop) {
        nextSteps.push({
          id: 'step-trace',
          tool: 'trace_funds',
          target: hubTop.id,
          text: `对「${hubTop.label}」执行 trace_funds（max_hops=5），确认资金最终去向`,
        })
      }
      const relayTop = relays[0] || muleCandidates[0]
      if (relayTop) {
        nextSteps.push({
          id: 'step-expand',
          tool: 'expand_neighborhood',
          target: relayTop.id,
          text: `扩展「${relayTop.label}」的关联网络，识别未观测的过账账户`,
        })
      }
      if (pepSubject) {
        nextSteps.push({
          id: 'step-radix',
          tool: 'radix_search',
          target: pepSubject.id,
          text: `检索主体「${pepSubject.label}」的 PEP / 制裁名单 / 诉讼命中情况`,
        })
      }
      if (metaNodes.some((m) => m.meta_type === 'offshore_exit')) {
        nextSteps.push({
          id: 'step-offshore',
          tool: 'MLRO协作',
          target: 'ai-meta-offshore',
          text: '通过国际司法协助调取离岸账户受益所有人信息，验证 AI 出境推断',
        })
      }

      // ---- 汇总 ----
      const highRiskCount = riskNodes.filter((n) => n.risk_level === 'high').length
      const result = {
        analysis_id: `ai-kg-${Date.now()}`,
        timestamp: new Date().toISOString(),
        summary:
          `AI 基于基础图谱构建知识图谱：${viewNodes.filter((n) => n.origin === 'db').length} 个真实实体` +
          `派生为 ${viewNodes.length} 个实体（含 ${metaNodes.length} 个推断实体）、` +
          `${viewEdges.length} 条关系（含 ${inferredEdges.length} 条推断关系）；` +
          `识别到 ${patterns.length} 种可疑模式、${highRiskCount} 个高风险节点。`,
        stats: {
          entity_count: viewNodes.length,
          inferred_entity_count: metaNodes.length,
          edge_count: viewEdges.length,
          inferred_edge_count: inferredEdges.length,
          high_risk_count: highRiskCount,
          pattern_count: patterns.length,
        },
        view: { nodes: viewNodes, edges: viewEdges },
        risk_nodes: riskNodes.sort((a, b) => b.risk_score - a.risk_score),
        groups,
        key_paths: keyPaths,
        patterns,
        next_steps: nextSteps,
      }
      resolve(result)
    }, 1200)
  })
}

// ---------------------------------------------------------------------------
// AI 聊天（Copilot 对话面板）
// ---------------------------------------------------------------------------
export async function chatWithAI(caseId, question, history) {
  // 模拟思考延迟
  await new Promise((resolve) => setTimeout(resolve, 500))

  const responses = {
    '风险': `根据我对案件 ${caseId} 的分析，主要风险包括：

**1. 分层洗钱风险（高）**
资金通过多层账户流转，典型的 layering 模式。每一跳都在短时间内完成，显示出精心策划的特征。

**2. 结构化交易风险（中）**
多笔交易金额刚好低于大额报告阈值，疑似刻意规避监管。

**3. PEP 关联风险（高）**
主体账户持有人存在政治公众人物嫌疑，需要加强尽职调查。

建议行动：优先调查资金链路的第一层和最后一层账户的实际控制人。也可以打开「图」tab 的 **AI 知识图谱** 查看分层结构。`,

    '资金': `资金流向分析如下：

\`\`\`
源头账户（源头层）
  → 多笔大额转出
    ├─→ 中转层：快速过账，停留时间 < 2 小时
    └─→ 归集层：多源资金归集
         → 出口层 / 离岸出口（AI 推断）
\`\`\`

**关键发现**：
- 中间层账户多为近期新开户
- 资金在短时间窗口内完成全部流转
- 观测子图末端资金去向未知，AI 推断存在离岸出口

**下一步建议**：
使用 \`trace_funds\` 工具设置 max_hops=5 追踪归集账户的后续流向。`,

    '证据': `当前证据清单：

**已收集** ✅
- 银行交易记录（含图 tab 的 transacted 边对应的流水）
- 账户开户资料 / KYC 文件
- 主体身份信息

**待补充** ⚠️
- 离岸账户受益所有人信息
- 中间账户持有人身份证明
- 交易对手方背景调查报告
- PEP 尽职调查文件

**证据完整性评分**: 65/100

建议：使用 MCP 工具 \`radix_search\` 查询中间账户持有人的更多信息。`,

    '模式': `在这个案件中，AI 识别到以下可疑模式（详见「图」tab → AI 知识图谱）：

**1. 分层洗钱 (Layering)**
资金通过多层账户快速流转，每一跳间隔极短，目的是混淆资金来源。

**2. 化整为零 (Structuring)**
大额拆分为多笔小额交易，金额接近但低于监管阈值。

**3. 快速流转 (Rapid Movement)**
账户收到资金后立即转出，平均停留时间不足 2 小时。

这些模式组合出现，强烈提示有组织的资金转移活动。`,

    '时间': `时间线分析：

- **T+0h**：源头账户向中转账户发起转账
- **T+0.5h**：中转账户开始分散转账
- **T+6h**：资金在归集账户汇聚
- **T+12h**：推断完成跨境 / 离岸转移

**异常点**：大部分交易发生在凌晨非工作时段，不符合正常经营节奏。`,

    default: `关于"${question}"，让我为您查询相关信息...

当前为**演示模式**（Mock 数据）：AI-Agent 后端（M7）尚未接入，我暂时无法执行真实的数据库查询和图谱分析。

在完整版本中，我可以：
- 实时查询案件数据（get_case_brief）
- 执行图谱邻域扩展（expand_neighborhood）
- 追踪资金链路（trace_funds）
- 检索外部情报（radix_search）

**试试问我**：这个案件的主要**风险**、分析一下**资金**流向、可疑的交易**模式**、需要补充哪些**证据**、案件的**时间**线。`,
  }

  for (const [keyword, response] of Object.entries(responses)) {
    if (keyword !== 'default' && question.includes(keyword)) {
      return response
    }
  }
  return responses.default
}

// ---------------------------------------------------------------------------
// AI 研判报告（摘要 tab）
// ---------------------------------------------------------------------------
export function generateAIReport(caseId, reportType = 'full') {
  return new Promise((resolve) => {
    setTimeout(() => {
      const reports = {
        full: `# 案件调查报告 - ${caseId}

## ⚠️ AI生成 | 需人工复核

---

## 一、案件概要

**案件编号**: ${caseId}
**调查时间**: ${new Date().toLocaleDateString('zh-CN')}
**AI分析置信度**: 87%

### 主要发现

本案涉及**疑似分层洗钱活动**，资金通过多层账户流转，最终指向离岸出口（AI 推断）。涉及 **多个关联账户**，请结合「图」tab 的 AI 知识图谱核对链路。

---

## 二、风险评估

| 风险类型 | 等级 | 评分 | 说明 |
|---------|------|------|------|
| 洗钱风险 | 高 | 92 | 典型分层洗钱模式 *(EVID-001, EVID-003)* |
| PEP风险 | 高 | 88 | 主体存在政治公众人物嫌疑 *(EVID-009)* |
| 跨境风险 | 中 | 75 | 涉及多个司法辖区 |
| 结构化交易 | 中 | 73 | 多笔金额接近阈值 *(EVID-002, EVID-005)* |

> 跨境风险评分基于交易地域统计推断（无证据引用，需人工复核）。

---

## 三、资金链路分析

### 主要链路

**路径1**: 源头账户 → 中转层 → 归集层 → 离岸出口（AI 推断）

- **跳数**: 3 跳
- **异常特征**: 全部交易发生在凌晨时段

### 资金流动时间线

1. **T+0h**: 源头账户 → 中转层
2. **T+0.5h**: 中转层 → 归集层
3. **T+6h**: 归集层完成归集
4. **T+12h**: 推断完成跨境转移

---

## 四、证据清单

### 已收集证据

1. **EVID-001**: 银行交易记录 - 源头 → 中转
2. **EVID-002**: 银行交易记录 - 中转层拆分转账
3. **EVID-003**: 账户流水 - 归集交易
4. **EVID-009**: 账户开户申请表 - 主体身份文件

### 待补充证据 ⚠️

- 离岸账户受益所有人声明
- 中间账户持有人身份证明文件
- 交易对手方尽职调查报告

**证据完整性**: 65% *(需补充 3 类关键证据)*

---

## 五、可疑模式识别

### 1. 分层洗钱 (Layering) - 置信度: 87%

资金通过多层账户快速流转，每一跳间隔极短，目的是混淆资金来源。

**支撑证据**: EVID-001, EVID-002, EVID-003

### 2. 化整为零 (Structuring) - 置信度: 76%

大额拆分为多笔小额交易，金额接近监管阈值。

**支撑证据**: EVID-002, EVID-005

### 3. 时间异常 (Temporal Anomaly) - 置信度: 91%

大部分交易集中在凌晨非工作时段。

---

## 六、调查建议

### 立即行动 🚨

1. **冻结账户**: 建议冻结归集账户及其下游关联账户
2. **约谈调查**: 对中间层账户持有人进行约谈
3. **扩展调查**: 使用 \`expand_neighborhood\` 工具查找更多关联实体

### 国际协作 🌍

- 向相关司法辖区金融监管机构发起司法协助请求
- 查询离岸出口账户的受益所有人信息
- 调取完整的跨境转账记录

### 补充取证 📋

- 补充 PEP 尽职调查文件
- 获取所有中间账户的开户资料
- 调取交易对手方的背景调查报告

---

## 七、合规声明

⚠️ **本报告由 AI 自动生成，仅供参考。**

- 所有结论需经人工分析师复核确认
- 证据引用已标注来源（EVID-xxx）
- AI 置信度 <70% 的段落已高亮提示
- 本报告不构成最终调查结论

**生成信息**:
- AI 模型: Mock 演示数据（待 M7 AI-Agent 接入）
- 生成时间: ${new Date().toLocaleString('zh-CN')}
- 报告版本: v1.0-demo`,

        fund_trace: `# 资金链路追踪报告 - ${caseId}

## 追踪参数

- **起始账户**: 源头账户
- **目标账户**: （未指定，追踪所有下游）
- **最大跳数**: 4 跳
- **最小金额**: 10,000

---

## 发现的路径 (3条)

### 🚨 路径1: 主要资金链路 (高风险)

源头 → 中转 → 归集 → 离岸出口（AI 推断）

**路径详情**:
- **跳数**: 3 跳
- **风险等级**: 高 (92 分)

**风险理由**:
- 快速流转，每跳间隔极短
- 最终指向离岸出口
- 中间账户均为新开户

### ⚠️ 路径2: 次要分支 (中风险)

源头 → 另一中转账户 → 归集

**风险理由**:
- 金额接近报告阈值
- 账户开户时间短

### ✅ 路径3: 正常业务往来 (低风险)

源头 → 长期业务伙伴

**正常特征**:
- 有长期业务往来记录
- 交易时间正常（工作日白天）
- 金额符合业务规模

---

## 汇总统计

| 指标 | 数值 |
|------|------|
| 总路径数 | 3条 |
| 高风险路径 | 1条 |
| 可疑金额占比 | 96% |

---

*AI生成 | 需人工复核*`,

        summary: `# 案件摘要 - ${caseId}

## 一句话总结
疑似分层洗钱：资金经多跳流入推断的离岸出口。

## 关键指标
- **风险等级**: 高 (92 分)
- **关联账户**: 多个（含新开户账户）
- **可疑模式**: 分层洗钱 + 化整为零

## 建议行动
优先追踪归集账户资金去向，补充离岸账户受益所有人证据。

---
*AI生成摘要 | 需人工复核*`,
      }

      resolve(reports[reportType] || reports.full)
    }, 1500)
  })
}

// ---------------------------------------------------------------------------
// AI 风险重评估（摘要 tab）
// ---------------------------------------------------------------------------
export function reassessRisk(caseId) {
  return new Promise((resolve) => {
    setTimeout(() => {
      const rand = makeRand(hashSeed('reassess:' + caseId))
      const newScore = Math.round(70 + rand() * 25) // 70-95
      const oldScore = Math.round(58 + rand() * 18) // 58-76
      const level = newScore >= 85 ? 'high' : newScore >= 70 ? 'medium' : 'low'

      resolve({
        case_id: caseId,
        old_risk_score: oldScore,
        new_risk_score: newScore,
        risk_level: level,
        change_reason: pickN(rand, [
          '新增高风险证据（跨境交易记录）',
          '图谱分析发现新的关联实体',
          'PEP 尽职调查揭示政治背景',
          '多笔交易金额与已知风险模式匹配',
          '账户开户时间与交易爆发时间高度相关',
        ], 3),
        key_factors: [
          { factor: '分层洗钱模式', weight: 0.35, score: 95 },
          { factor: 'PEP 风险', weight: 0.25, score: 88 },
          { factor: '跨境风险', weight: 0.2, score: 75 },
          { factor: '交易时间异常', weight: 0.2, score: 82 },
        ],
        recommendation:
          level === 'high'
            ? '建议立即升级为重点案件，分配高级分析师跟进'
            : '建议继续常规调查流程，按期复核',
        assessed_at: new Date().toISOString(),
      })
    }, 1000)
  })
}

// ---------------------------------------------------------------------------
// AI 证据分析（预留给证据 tab，P1 接线）
// ---------------------------------------------------------------------------
export function analyzeEvidence(caseId, analysisType) {
  return new Promise((resolve) => {
    setTimeout(() => {
      const results = {
        summary: {
          total_evidence: 15,
          summary_by_type: {
            交易记录: '银行流水，涵盖主要资金流转路径',
            开户资料: 'KYC 文件，其中部分存在信息不完整',
            通讯记录: '暂无',
            第三方报告: '暂无',
          },
          key_findings: [
            '交易记录显示典型的分层洗钱特征',
            '部分中间账户的开户资料存在疑点',
            '缺少离岸账户的受益所有人信息',
          ],
        },
        conflict: {
          conflicts_found: 2,
          conflicts: [
            {
              evidence_ids: ['EVID-002', 'EVID-005'],
              conflict_type: '金额不一致',
              description:
                'EVID-002 记录转账金额与 EVID-005 收款记录存在差额，未解释',
              severity: 'high',
            },
            {
              evidence_ids: ['EVID-009', 'EVID-012'],
              conflict_type: '时间矛盾',
              description: '账户开户时间与首笔大额交易时间存在矛盾（开户后 1 小时即发生交易）',
              severity: 'medium',
            },
          ],
          recommendation: '需要补充调取银行原始凭证，核实金额差异',
        },
        gaps: {
          missing_evidence: [
            {
              category: '离岸账户资料',
              importance: 'critical',
              description: '缺少推断离岸出口账户的受益所有人声明和开户文件',
              how_to_obtain: '通过国际司法协助向相关辖区金融监管机构申请',
            },
            {
              category: '中间账户持有人身份',
              importance: 'high',
              description: '中间账户持有人的身份证明文件不完整',
              how_to_obtain: '向开户银行调取完整 KYC 文件',
            },
            {
              category: '交易对手方背景',
              importance: 'medium',
              description: '缺少主要交易对手方的背景调查报告',
              how_to_obtain: '使用 radix_search 工具查询，或委托第三方调查机构',
            },
          ],
          completeness_score: 65,
          recommendation: '当前证据完整性为 65%，建议优先补充离岸账户资料（关键证据）',
        },
      }

      resolve(results[analysisType] || results.summary)
    }, 1000)
  })
}
