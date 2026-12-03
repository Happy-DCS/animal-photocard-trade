import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import { LOCAL_UPLOAD_DIR, LOCAL_UPLOAD_ROUTE, isLocalStorage } from "./lib/image-storage.js";
import { csrfProtection } from "./middlewares/csrf.js";
import { errorHandler, notFoundHandler } from "./middlewares/error-handler.js";
import { requestLog } from "./middlewares/request-log.js";
import { adminRouter } from "./routes/admin.routes.js";
import { authRouter } from "./routes/auth.routes.js";
import { cardRouter } from "./routes/card.routes.js";
import { exchangeRouter } from "./routes/exchange.routes.js";
import { healthRouter } from "./routes/health.routes.js";
import { imageRouter } from "./routes/image.routes.js";
import { notificationRouter } from "./routes/notification.routes.js";
import { saleRouter } from "./routes/sale.routes.js";
import { userRouter } from "./routes/user.routes.js";
BigInt.prototype.toJSON = function () {
  return Number(this);
};

export const app = express();

// 응답 헤더로 서버 기술(Express)을 드러내지 않는다
app.disable("x-powered-by");

// Render 등 리버스 프록시 뒤에서 실행될 때 X-Forwarded-For/Proto를 신뢰하게 한다.
// 이게 없으면 express-rate-limit이 X-Forwarded-For 헤더를 보고도 trust proxy가 꺼져있다며
// ERR_ERL_UNEXPECTED_X_FORWARDED_FOR 에러를 던져 card/image 라우트 요청이 실패한다.
app.set("trust proxy", 1);

// 모든 응답(CORS 거절, JSON 파싱 오류 포함)을 기록하려고 가장 앞에 둔다. ADMIN_BOARD_URL이 없으면 아무것도 하지 않는다
app.use(requestLog);

// 보호 해제 상태에서는 아무 사이트나 쿠키를 실어 API를 부를 수 있으므로 로컬 개발용이며, 배포 환경에서는 반드시 true로 켠다
const allowedOrigin =
  process.env.CORS_ENABLED === "true" ? (process.env.CORS_ORIGIN ?? "http://localhost:3000") : true;

app.use(cors({ origin: allowedOrigin, credentials: true }));
app.use(express.json());
app.use(cookieParser());

// Supabase 설정이 없을 때만: apps/api/uploads/ 에 저장된 업로드 이미지를 /uploads 로 공개한다 (lib/image-storage.js)
if (isLocalStorage) {
  app.use(
    LOCAL_UPLOAD_ROUTE,
    express.static(LOCAL_UPLOAD_DIR, {
      index: false,
      dotfiles: "ignore",
      setHeaders: (res) => {
        res.set("X-Content-Type-Options", "nosniff");
        // 웹(3000)이 다른 출처에서 <img>/next/image로 불러갈 수 있게 한다
        res.set("Cross-Origin-Resource-Policy", "cross-origin");
        // 카드 이미지 다운로드(html-to-image)·도트 필터(canvas)는 이미지를 fetch/픽셀로 읽어야 해서 CORS 허용이 필요하다.
        // 누구나 볼 수 있는 공개 이미지이고 쿠키도 쓰지 않으므로 모든 출처(*)를 허용한다 (Supabase 공개 버킷과 같은 정책)
        res.set("Access-Control-Allow-Origin", "*");
      },
    }),
  );
}

// GET이 아닌 API 요청은 로그인·가입을 빼고 모두 CSRF 헤더를 확인한다 (middlewares/csrf.js)
app.use("/api/v1", csrfProtection);

app.use("/api/v1/health", healthRouter);
app.use("/api/v1/images", imageRouter);
app.use("/api/v1/cards", cardRouter);
app.use("/api/v1/sales", saleRouter);
app.use("/api/v1/notification", notificationRouter);
app.use("/api/v1/exchanges", exchangeRouter);
app.use("/api/v1/users", userRouter);
app.use("/api/v1/auth", authRouter);
app.use("/api/v1/admin", adminRouter);

app.use(notFoundHandler);
app.use(errorHandler);
