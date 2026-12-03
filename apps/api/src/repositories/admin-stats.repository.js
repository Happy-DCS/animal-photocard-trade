import { prisma } from "../lib/prisma.js";

// 관제(Admin Board) 전용 집계 쿼리. 모두 읽기 전용이다.
//
// 시간 규칙
// - DB의 DateTime 칼럼은 timestamp(시간대 없음)이며 UTC로 저장된다
// - 날짜별 묶음은 한국 시간(Asia/Seoul) 기준이다: ("createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Seoul')::date
//
// "포인트 구매"와 "교환 성사"는 둘 다 Sale.status = SOLD_OUT 이다.
// 수락된 교환(Exchange.status = ACCEPTED)이 있으면 교환 성사, 없으면 포인트 구매로 구분한다
// (Sale.buyerId가 생기기 전의 행도 같은 규칙으로 구분할 수 있다)

// 현재 상태 요약 (누적 수치)
export async function getOverviewCounts() {
  const [row] = await prisma.$queryRaw`
    SELECT
      (SELECT count(*) FROM "User" WHERE "deletedAt" IS NULL)::int                  AS "activeUsers",
      (SELECT count(*) FROM "User" WHERE "deletedAt" IS NOT NULL)::int              AS "withdrawnUsers",
      (SELECT coalesce(sum(point), 0) FROM "User" WHERE "deletedAt" IS NULL)::bigint AS "pointsInCirculation",
      (SELECT count(*) FROM "ImageData")::int                                       AS "images",
      (SELECT count(*) FROM "Card")::int                                            AS "cards",
      (SELECT count(*) FROM "Sale" WHERE status = 'ON_SALE')::int                   AS "salesOnSale",
      (SELECT count(*) FROM "Sale" WHERE status = 'CANCELED')::int                  AS "salesCanceled",
      (SELECT count(*) FROM "Sale" s WHERE s.status = 'SOLD_OUT' AND NOT EXISTS (
         SELECT 1 FROM "Exchange" e WHERE e."saleId" = s.id AND e.status = 'ACCEPTED'
       ))::int                                                                      AS "purchases",
      (SELECT coalesce(sum(s.price), 0) FROM "Sale" s WHERE s.status = 'SOLD_OUT' AND NOT EXISTS (
         SELECT 1 FROM "Exchange" e WHERE e."saleId" = s.id AND e.status = 'ACCEPTED'
       ))::bigint                                                                   AS "purchaseVolume",
      (SELECT count(*) FROM "Exchange" WHERE status = 'PENDING')::int               AS "exchangesPending",
      (SELECT count(*) FROM "Exchange" WHERE status = 'ACCEPTED')::int              AS "exchangesAccepted",
      (SELECT count(*) FROM "Exchange" WHERE status = 'REJECTED')::int              AS "exchangesRejected",
      (SELECT count(*) FROM "Exchange" WHERE status = 'CANCELED')::int              AS "exchangesCanceled"
  `;
  return row;
}

// 가입 경로별 활성 사용자 수 (local, google 등)
export function getActiveUsersByProvider() {
  return prisma.$queryRaw`
    SELECT provider, count(*)::int AS count
    FROM "User"
    WHERE "deletedAt" IS NULL
    GROUP BY provider
    ORDER BY provider
  `;
}

// 최근 days일(오늘 포함, 한국 시간)의 날짜별 지표.
// 지표가 하나도 없는 날도 { date, metric: null } 한 줄로 나오므로 빈 날짜가 빠지지 않는다
export function getDailyMetrics(days) {
  return prisma.$queryRaw`
    WITH
      bounds AS (
        SELECT date_trunc('day', now() AT TIME ZONE 'Asia/Seoul') - make_interval(days => ${days}::int - 1) AS kst_start
      ),
      since AS (
        -- 한국 시간 자정을 DB 저장 형식(UTC, 시간대 없음)으로 바꾼다
        SELECT (kst_start AT TIME ZONE 'Asia/Seoul') AT TIME ZONE 'UTC' AS utc_start, kst_start FROM bounds
      ),
      calendar AS (
        SELECT generate_series(
          since.kst_start,
          date_trunc('day', now() AT TIME ZONE 'Asia/Seoul'),
          interval '1 day'
        )::date AS day
        FROM since
      ),
      events AS (
        SELECT 'signups' AS metric, ("createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Seoul')::date AS day,
               count(*)::int AS count, 0::bigint AS amount
        FROM "User", since WHERE "createdAt" >= since.utc_start GROUP BY 2

        UNION ALL
        SELECT 'withdrawals', ("deletedAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Seoul')::date, count(*)::int, 0
        FROM "User", since WHERE "deletedAt" >= since.utc_start GROUP BY 2

        UNION ALL
        SELECT 'uploads', ("createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Seoul')::date, count(*)::int, 0
        FROM "ImageData", since WHERE "createdAt" >= since.utc_start GROUP BY 2

        UNION ALL
        SELECT 'cardsCreated', ("createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Seoul')::date, count(*)::int, 0
        FROM "Card", since WHERE "createdAt" >= since.utc_start GROUP BY 2

        UNION ALL
        SELECT 'salesListed', ("createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Seoul')::date, count(*)::int, 0
        FROM "Sale", since WHERE "createdAt" >= since.utc_start GROUP BY 2

        UNION ALL
        SELECT 'purchases', (s."closedAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Seoul')::date, count(*)::int,
               coalesce(sum(s.price), 0)::bigint
        FROM "Sale" s, since
        WHERE s.status = 'SOLD_OUT' AND s."closedAt" >= since.utc_start
          AND NOT EXISTS (SELECT 1 FROM "Exchange" e WHERE e."saleId" = s.id AND e.status = 'ACCEPTED')
        GROUP BY 2

        UNION ALL
        SELECT 'salesCanceled', ("closedAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Seoul')::date, count(*)::int, 0
        FROM "Sale", since WHERE status = 'CANCELED' AND "closedAt" >= since.utc_start GROUP BY 2

        UNION ALL
        SELECT 'exchangesProposed', ("createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Seoul')::date, count(*)::int, 0
        FROM "Exchange", since WHERE "createdAt" >= since.utc_start GROUP BY 2

        UNION ALL
        SELECT 'exchangesAccepted', ("respondedAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Seoul')::date, count(*)::int, 0
        FROM "Exchange", since WHERE status = 'ACCEPTED' AND "respondedAt" >= since.utc_start GROUP BY 2
      )
    SELECT to_char(calendar.day, 'YYYY-MM-DD') AS date, events.metric, events.count, events.amount
    FROM calendar
    LEFT JOIN events ON events.day = calendar.day
    ORDER BY calendar.day
  `;
}

// 테이블들의 시각 칼럼을 이어 붙여 만든 최근 활동 목록 (최신순).
// before(UTC ISO 문자열)보다 이전 것만 돌려주므로, 마지막 항목의 at을 다음 요청의 before로 넘기면 이어서 볼 수 있다.
// actor: 행동한 사용자, counterpart: 상대 사용자(판매자 등). 탈퇴 사용자는 탈퇴 처리된 닉네임으로 나온다
export function getRecentActivity({ limit, before }) {
  return prisma.$queryRaw`
    SELECT type, at, "actorId", "actorName", "counterpartId", "counterpartName", "cardId", "cardName", amount
    FROM (
      SELECT 'USER_SIGNUP'::text AS type, u."createdAt" AS at,
             u.id AS "actorId", u.nickname AS "actorName",
             NULL::text AS "counterpartId", NULL::text AS "counterpartName",
             NULL::text AS "cardId", NULL::text AS "cardName", NULL::bigint AS amount
      FROM "User" u

      UNION ALL
      SELECT 'USER_WITHDRAWN', u."deletedAt", u.id, u.nickname, NULL, NULL, NULL, NULL, NULL
      FROM "User" u WHERE u."deletedAt" IS NOT NULL

      UNION ALL
      SELECT 'CARD_CREATED', c."createdAt", c."createdById", cu.nickname, NULL, NULL, c.id, c.name, NULL
      FROM "Card" c JOIN "User" cu ON cu.id = c."createdById"

      UNION ALL
      SELECT 'SALE_LISTED', s."createdAt", s."sellerId", su.nickname, NULL, NULL, c.id, c.name, s.price
      FROM "Sale" s JOIN "User" su ON su.id = s."sellerId" JOIN "Card" c ON c.id = s."cardId"

      UNION ALL
      -- buyerId가 생기기 전의 구매는 구매자를 알 수 없어 actor가 null이다
      SELECT 'SALE_PURCHASED', s."closedAt", s."buyerId", bu.nickname, s."sellerId", su.nickname, c.id, c.name, s.price
      FROM "Sale" s
      JOIN "User" su ON su.id = s."sellerId"
      LEFT JOIN "User" bu ON bu.id = s."buyerId"
      JOIN "Card" c ON c.id = s."cardId"
      WHERE s.status = 'SOLD_OUT'
        AND NOT EXISTS (SELECT 1 FROM "Exchange" e WHERE e."saleId" = s.id AND e.status = 'ACCEPTED')

      UNION ALL
      SELECT 'SALE_CANCELED', s."closedAt", s."sellerId", su.nickname, NULL, NULL, c.id, c.name, s.price
      FROM "Sale" s JOIN "User" su ON su.id = s."sellerId" JOIN "Card" c ON c.id = s."cardId"
      WHERE s.status = 'CANCELED'

      UNION ALL
      -- 교환 이벤트: actor는 제시자(offererId가 생기기 전 행은 null), counterpart는 판매자, card는 판매글의 카드
      SELECT 'EXCHANGE_PROPOSED', e."createdAt", e."offererId", ou.nickname, s."sellerId", su.nickname, c.id, c.name, NULL
      FROM "Exchange" e
      JOIN "Sale" s ON s.id = e."saleId"
      JOIN "User" su ON su.id = s."sellerId"
      LEFT JOIN "User" ou ON ou.id = e."offererId"
      JOIN "Card" c ON c.id = s."cardId"

      UNION ALL
      SELECT 'EXCHANGE_' || e.status::text, e."respondedAt", e."offererId", ou.nickname, s."sellerId", su.nickname, c.id, c.name, NULL
      FROM "Exchange" e
      JOIN "Sale" s ON s.id = e."saleId"
      JOIN "User" su ON su.id = s."sellerId"
      LEFT JOIN "User" ou ON ou.id = e."offererId"
      JOIN "Card" c ON c.id = s."cardId"
      WHERE e.status <> 'PENDING' AND e."respondedAt" IS NOT NULL
    ) activity
    WHERE at IS NOT NULL
      AND at < coalesce(${before}::timestamp, now() AT TIME ZONE 'UTC')
    ORDER BY at DESC
    LIMIT ${limit}
  `;
}
