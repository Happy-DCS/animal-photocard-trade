import { Router } from "express";
import { prisma } from "../lib/prisma.js";

export const healthRouter = Router();

// DB가 응답하지 않을 때 요청이 오래 매달리지 않게 이 시간 안에 끝내지 못하면 실패로 본다
const DB_CHECK_TIMEOUT_MS = 3000;

// 서버 프로세스가 살아 있는지만 본다. DB를 확인하지 않으므로 keep-alive와 Render 헬스 체크는 이 주소를 쓴다
// (DB가 잠깐 끊겼다고 서버가 재시작되지 않게)
healthRouter.get("/", (req, res) => {
  res.json({ data: { status: "ok" } });
});

// DB까지 연결되는지 본다. 관제(Admin Board)에서 쓴다
healthRouter.get("/db", async (req, res) => {
  const startedAt = Date.now();
  let timer;
  try {
    await Promise.race([
      prisma.$queryRaw`SELECT 1`,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("DB 응답 시간 초과")), DB_CHECK_TIMEOUT_MS);
      }),
    ]);
    res.json({ data: { status: "ok", database: "connected", latencyMs: Date.now() - startedAt } });
  } catch (error) {
    // 접속 정보가 섞일 수 있으므로 오류 내용은 로그에만 남기고 응답에는 넣지 않는다
    console.error("[health] DB 확인 실패", error.message);
    res.status(503).json({ code: "DATABASE_UNAVAILABLE", message: "DB에 연결할 수 없습니다" });
  } finally {
    clearTimeout(timer);
  }
});
