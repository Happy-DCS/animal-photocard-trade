import {
  coerce,
  defaulted,
  integer,
  max,
  min,
  optional,
  refine,
  string,
  type,
  validate,
} from "superstruct";

import { ApiError } from "../lib/api-error.js";
import * as adminStatsService from "../services/admin-stats.service.js";

// 쿼리 문자열 "30" → 정수 30. 정수가 아니면 원본을 그대로 넘겨 검증에서 걸리게 한다
function queryIntBetween(low, high) {
  return coerce(max(min(integer(), low), high), string(), (value) => {
    const parsed = Number(value);
    return Number.isInteger(parsed) ? parsed : value;
  });
}

const IsoDateTime = refine(string(), "isoDateTime", (value) => !Number.isNaN(Date.parse(value)));

const TimeseriesQuery = type({
  days: defaulted(queryIntBetween(1, 90), 30),
});

const ActivityQuery = type({
  limit: defaulted(queryIntBetween(1, 100), 50),
  before: optional(IsoDateTime),
});

const QUERY_MESSAGES = {
  days: "days 는 1~90 사이의 정수여야 합니다",
  limit: "limit 는 1~100 사이의 정수여야 합니다",
  before: "before 는 ISO 8601 시각이어야 합니다",
};

function validateQuery(query, struct) {
  const [error, value] = validate(query, struct, { coerce: true });
  if (error) {
    const field = error.path[0] ?? error.key;
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      QUERY_MESSAGES[field] ?? "요청 파라미터가 올바르지 않습니다",
    );
  }
  return value;
}

// GET /admin/overview — 현재 상태 요약 (누적 수치)
export async function overview(req, res) {
  res.json({ data: await adminStatsService.getOverview() });
}

// GET /admin/timeseries?days=30 — 날짜별 지표 (한국 시간)
export async function timeseries(req, res) {
  const { days } = validateQuery(req.query, TimeseriesQuery);
  res.json({ data: await adminStatsService.getTimeseries(days) });
}

// GET /admin/activity?limit=50&before=ISO — 최근 활동 목록 (최신순)
export async function activity(req, res) {
  const { limit, before } = validateQuery(req.query, ActivityQuery);
  // DB 시각은 UTC로 저장되므로 비교용으로 UTC ISO 문자열로 맞춘다
  const beforeUtc = before ? new Date(before).toISOString() : undefined;
  res.json({ data: await adminStatsService.getActivity({ limit, before: beforeUtc }) });
}
