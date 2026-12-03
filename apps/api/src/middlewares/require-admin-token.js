import { createHash, timingSafeEqual } from "node:crypto";

import { ApiError } from "../lib/api-error.js";

// 관제(Admin Board) 서버가 서버 간 호출로 쓰는 고정 토큰. 사용자 로그인(JWT)과는 별개다
const MIN_TOKEN_LENGTH = 32;

function sha256(value) {
  return createHash("sha256").update(value).digest();
}

// Authorization: Bearer <ADMIN_API_TOKEN> 이 일치해야 통과한다.
// 토큰이 설정되지 않았거나 너무 짧으면 관리자 API 전체를 닫는다 (빈 토큰으로 열리는 사고 방지)
export function requireAdminToken(req, res, next) {
  const expected = process.env.ADMIN_API_TOKEN ?? "";
  if (expected.length < MIN_TOKEN_LENGTH) {
    throw new ApiError(503, "ADMIN_API_DISABLED", "관리자 API가 설정되지 않았습니다");
  }

  const given = req.get("Authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  // 길이가 달라도 비교 시간이 같도록 해시로 길이를 맞춘 뒤 비교한다
  if (!given || !timingSafeEqual(sha256(given), sha256(expected))) {
    throw new ApiError(401, "ADMIN_UNAUTHORIZED", "관리자 토큰이 올바르지 않습니다");
  }
  next();
}
