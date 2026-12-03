import * as adminStatsRepository from "../repositories/admin-stats.repository.js";

// 날짜별 지표 이름. 응답 days[]의 각 날짜에 이 키가 모두 채워진다 (없으면 0)
const DAILY_METRICS = [
  "signups",
  "withdrawals",
  "uploads",
  "cardsCreated",
  "salesListed",
  "purchases",
  "salesCanceled",
  "exchangesProposed",
  "exchangesAccepted",
];

// 현재 상태 요약
export async function getOverview() {
  const [counts, providers] = await Promise.all([
    adminStatsRepository.getOverviewCounts(),
    adminStatsRepository.getActiveUsersByProvider(),
  ]);

  return {
    generatedAt: new Date().toISOString(),
    users: {
      active: counts.activeUsers,
      withdrawn: counts.withdrawnUsers,
      byProvider: Object.fromEntries(providers.map((row) => [row.provider, row.count])),
    },
    points: {
      inCirculation: Number(counts.pointsInCirculation),
    },
    cards: {
      images: counts.images,
      cards: counts.cards,
    },
    sales: {
      onSale: counts.salesOnSale,
      purchased: counts.purchases,
      canceled: counts.salesCanceled,
      purchaseVolume: Number(counts.purchaseVolume),
    },
    exchanges: {
      pending: counts.exchangesPending,
      accepted: counts.exchangesAccepted,
      rejected: counts.exchangesRejected,
      canceled: counts.exchangesCanceled,
    },
  };
}

// 최근 days일의 날짜별 지표 (한국 시간 기준, 오래된 날짜부터)
export async function getTimeseries(days) {
  const rows = await adminStatsRepository.getDailyMetrics(days);

  const byDate = new Map();
  for (const row of rows) {
    if (!byDate.has(row.date)) {
      byDate.set(row.date, {
        date: row.date,
        ...Object.fromEntries(DAILY_METRICS.map((metric) => [metric, 0])),
        purchaseVolume: 0,
      });
    }
    if (!row.metric) continue;

    const day = byDate.get(row.date);
    day[row.metric] = row.count;
    if (row.metric === "purchases") day.purchaseVolume = Number(row.amount);
  }

  const list = [...byDate.values()];
  return {
    timezone: "Asia/Seoul",
    from: list[0]?.date ?? null,
    to: list.at(-1)?.date ?? null,
    days: list,
  };
}

function toUser(id, name) {
  return id ? { id, nickname: name } : null;
}

// 최근 활동 목록 (최신순). nextBefore를 다음 요청의 before로 넘기면 이어서 볼 수 있다
export async function getActivity({ limit, before }) {
  const rows = await adminStatsRepository.getRecentActivity({ limit, before: before ?? null });

  const items = rows.map((row) => ({
    type: row.type,
    at: row.at.toISOString(),
    actor: toUser(row.actorId, row.actorName),
    counterpart: toUser(row.counterpartId, row.counterpartName),
    card: row.cardId ? { id: row.cardId, name: row.cardName } : null,
    amount: row.amount === null ? null : Number(row.amount),
  }));

  return {
    items,
    nextBefore: items.length === limit ? items.at(-1).at : null,
  };
}
