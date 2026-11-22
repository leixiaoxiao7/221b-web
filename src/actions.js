import { caseStateValue } from './session.js'

function hasRole(claims, ...roles) {
  if (!claims?.roles) return false
  return roles.some((r) => claims.roles.includes(r))
}

// 可浏览案件的角色（Go 读接口门槛：analyst/mlro/external_client/supervisor）
function isReader(claims) {
  return hasRole(claims, 'analyst', 'mlro', 'external_client', 'supervisor')
}

// 有案件操作权限的角色（追资金/采纳/校验审计）
function isWorker(claims) {
  return hasRole(claims, 'analyst', 'mlro')
}

export function visibleActions(claims, caseDoc) {
  const hasCase = Boolean(caseDoc?.case_id || caseDoc?.caseId)
  const state = caseStateValue(caseDoc?.state)

  return {
    ingestDemo: hasRole(claims, 'ingestor'),
    trace: isWorker(claims) && hasCase,
    search: (isWorker(claims) || hasRole(claims, 'supervisor')) && hasCase,
    adopt: isWorker(claims) && hasCase,
    startInvestigation: hasRole(claims, 'analyst') && state === 1,
    submitReview: hasRole(claims, 'analyst') && state === 4,
    approveReview: hasRole(claims, 'mlro') && state === 5,
    verifyAudit: isWorker(claims) && hasCase,
  }
}
