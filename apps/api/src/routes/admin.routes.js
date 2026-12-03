import { Router } from "express";

import * as adminController from "../controllers/admin.controller.js";
import { apiRateLimit } from "../middlewares/rate-limit.js";
import { requireAdminToken } from "../middlewares/require-admin-token.js";

// 관제(Admin Board) 전용 읽기 API. 사용자 로그인이 아닌 ADMIN_API_TOKEN으로 보호한다
export const adminRouter = Router();

// 토큰 대입 시도를 막기 위해 인증보다 먼저 요청 수를 제한한다
adminRouter.use(apiRateLimit, requireAdminToken);

adminRouter.get("/overview", adminController.overview);
adminRouter.get("/timeseries", adminController.timeseries);
adminRouter.get("/activity", adminController.activity);
