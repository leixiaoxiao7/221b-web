// 演示身份与 scripts/seed-rich-data.sh 注入的用户一一对应。
// analyst/mlro/external_client/supervisor 是数据库 roles 表里的 4 个角色。
export const PERSONAS = [
  {
    id: 'analyst_david',
    sub: 'analyst_david',
    tenant: 'bank-hk-01',
    roles: ['analyst'],
    label: 'analyst_david（analyst · bank-hk-01）',
    desc: '香港分析师 · 15 个案件，可调查、追资金、查图',
  },
  {
    id: 'mlro_frank',
    sub: 'mlro_frank',
    tenant: 'bank-hk-01',
    roles: ['mlro'],
    label: 'mlro_frank（mlro · bank-hk-01）',
    desc: 'MLRO 审批官 · analyst 权限 + 审批结案',
  },
  {
    id: 'hk_client_alice',
    sub: 'hk_client_alice',
    tenant: 'bank-hk-01',
    roles: ['external_client'],
    label: 'hk_client_alice（external_client · bank-hk-01）',
    desc: '外部客户 · 只读浏览本租户案件，无写操作',
  },
  {
    id: 'supervisor_linda',
    sub: 'supervisor_linda',
    tenant: 'bank-hk-01',
    roles: ['supervisor'],
    label: 'supervisor_linda（supervisor · 跨租户）',
    desc: '主管 · 只读查看全部 30 个案件（含泰国、新加坡）',
  },
  {
    id: 'analyst_grace',
    sub: 'analyst_grace',
    tenant: 'bank-th-01',
    roles: ['analyst'],
    label: 'analyst_grace（analyst · bank-th-01）',
    desc: '泰国分析师 · 租户隔离演示，只见 10 个案件',
  },
]

// API 接入身份：不在数据库 4 角色内。ingestor 只走告警灌入接口，
// 登录后案件列表为空是预期行为，不是 bug。
export const API_PERSONAS = [
  {
    id: 'ingest',
    sub: 'ingest',
    tenant: 'bank-hk-01',
    roles: ['ingestor'],
    label: 'Ingest（ingestor · bank-hk-01）',
    desc: '告警接入通道 · 灌入后切换 analyst_david 查看新案件',
  },
]
