// API 호출 이력을 관제(Admin Board)로 보낸다.
// - ADMIN_BOARD_URL 또는 ADMIN_API_TOKEN이 없으면 아무것도 모으지 않는다
// - 5초마다 모아서 한 번에 보내고, 보내기에 실패하면 그 묶음은 버리고 1분 동안 모으지 않는다
// - 어떤 경우에도 실제 API 응답에는 영향을 주지 않는다

const FLUSH_INTERVAL_MS = 5000;
const MAX_BATCH = 200;
// Admin Board가 느려도 메모리가 계속 늘지 않게 상한을 둔다 (넘치면 오래된 것부터 버린다)
const MAX_QUEUE = 1000;
const PAUSE_AFTER_FAILURE_MS = 60 * 1000;
const REQUEST_TIMEOUT_MS = 3000;

let queue = [];
let timer = null;
let flushing = false;
let pausedUntil = 0;
let warned = false;

function getConfig() {
  const url = process.env.ADMIN_BOARD_URL?.trim().replace(/\/+$/, "");
  const token = process.env.ADMIN_API_TOKEN;
  return url && token ? { url, token } : null;
}

export function isReportingEnabled() {
  return getConfig() !== null && Date.now() >= pausedUntil;
}

function pause(reason) {
  queue = [];
  pausedUntil = Date.now() + PAUSE_AFTER_FAILURE_MS;
  // 연결이 계속 안 될 때 1분마다 같은 경고가 쌓이지 않게 첫 실패만 알린다
  if (!warned) {
    console.warn(`[admin-board] 호출 이력을 보내지 못해 1분 동안 보내지 않습니다: ${reason}`);
    warned = true;
  }
}

async function flush() {
  if (flushing || queue.length === 0) return;
  const config = getConfig();
  if (!config) {
    queue = [];
    return;
  }

  flushing = true;
  const items = queue.splice(0, MAX_BATCH);
  try {
    const response = await fetch(`${config.url}/api/ingest/requests`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${config.token}` },
      body: JSON.stringify({ items }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    await response.body?.cancel();
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    if (warned) console.log("[admin-board] 호출 이력 전송을 다시 시작합니다");
    warned = false;
  } catch (error) {
    pause(error.cause?.code ?? error.message);
  } finally {
    flushing = false;
  }
}

export function enqueueRequestLog(item) {
  if (!isReportingEnabled()) return;
  if (queue.length >= MAX_QUEUE) queue.shift();
  queue.push(item);

  if (!timer) {
    timer = setInterval(flush, FLUSH_INTERVAL_MS);
    // 이 타이머 때문에 프로세스 종료가 막히지 않게 한다
    timer.unref();
  }
}
