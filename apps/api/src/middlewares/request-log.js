import { enqueueRequestLog, isReportingEnabled } from "../lib/admin-board-reporter.js";

// 관제에 보낼 필요가 없는 경로: 헬스 체크(keep-alive 포함)와 관제 자신이 부르는 관리자 API
const SKIP_PATTERNS = [/^\/api\/v1\/health(\/|$)/, /^\/api\/v1\/admin(\/|$)/];
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_ROUTE_LENGTH = 200;

// /api/v1/sales/3f2a…/purchase → /api/v1/sales/:id/purchase
// 같은 API를 하나로 묶어 집계할 수 있고, 쿼리 문자열(검색어 등)은 처음부터 남기지 않는다
function normalizeRoute(path) {
  return path
    .split("/")
    .map((segment) => (UUID_PATTERN.test(segment) || /^\d+$/.test(segment) ? ":id" : segment))
    .join("/")
    .slice(0, MAX_ROUTE_LENGTH);
}

// 요청마다 메서드, 경로, 상태 코드, 오류 코드, 처리 시간을 기록한다 (사용자 정보와 본문은 남기지 않는다)
export function requestLog(req, res, next) {
  if (
    !isReportingEnabled() ||
    req.method === "OPTIONS" ||
    !req.path.startsWith("/api/") ||
    SKIP_PATTERNS.some((pattern) => pattern.test(req.path))
  ) {
    next();
    return;
  }

  const startedAt = process.hrtime.bigint();
  const route = normalizeRoute(req.path);
  let errorCode = null;

  // 실패 응답은 모두 { code, message } 형식이므로 code만 읽어 둔다 (error-handler, rate-limit, 404 공통)
  const json = res.json.bind(res);
  res.json = (body) => {
    if (res.statusCode >= 400 && typeof body?.code === "string") errorCode = body.code.slice(0, 64);
    return json(body);
  };

  res.on("finish", () => {
    enqueueRequestLog({
      method: req.method,
      route,
      status: res.statusCode,
      errorCode,
      durationMs: Number((process.hrtime.bigint() - startedAt) / 1_000_000n),
      at: new Date().toISOString(),
    });
  });

  next();
}
