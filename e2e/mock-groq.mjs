/**
 * E2E 용 가짜 Groq 서버. 백엔드는 GROQ_BASE_URL 로 이 서버를 부른다 (groq-sdk 가 읽는 환경 변수, 운영 코드 변경 없음).
 * 실제 Groq 를 부르지 않으므로 키·비용·응답 변동 없이 AI 생성 흐름(한도 기록·저장·화면 표시)을 끝까지 확인한다.
 *
 * GET  /health            → 준비 확인 (Playwright webServer)
 * POST /openai/v1/chat/completions → 고정 응답 (JSON 모드 요청이면 "{}")
 * GET  /__requests        → 받은 요청 본문 목록 (프롬프트에 사용자 데이터가 들어갔는지 확인용)
 * POST /__reset           → 요청 목록 비우기
 */
import http from "node:http";

export const MOCK_COVER_LETTER = "E2E 모의 자소서 초안입니다.";

const port = Number(process.env.MOCK_GROQ_PORT ?? 4010);
const requests = [];

const send = (res, status, body) => {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
};

const server = http.createServer((req, res) => {
  if (req.method === "GET" && req.url === "/health") return send(res, 200, { status: "ok" });
  if (req.method === "GET" && req.url === "/__requests") return send(res, 200, requests);
  if (req.method === "POST" && req.url === "/__reset") {
    requests.length = 0;
    return send(res, 200, { ok: true });
  }
  if (req.method === "POST" && req.url === "/openai/v1/chat/completions") {
    let raw = "";
    req.on("data", (chunk) => (raw += chunk));
    req.on("end", () => {
      let body = {};
      try {
        body = JSON.parse(raw || "{}");
      } catch {
        return send(res, 400, { error: { message: "invalid json" } });
      }
      requests.push(body);
      const json = body.response_format?.type === "json_object";
      send(res, 200, {
        id: `mock-${requests.length}`,
        object: "chat.completion",
        created: Math.floor(Date.now() / 1000),
        model: body.model ?? "mock",
        choices: [
          { index: 0, finish_reason: "stop", message: { role: "assistant", content: json ? "{}" : MOCK_COVER_LETTER } },
        ],
        usage: { prompt_tokens: 10, completion_tokens: 20, total_tokens: 30 },
      });
    });
    return;
  }
  send(res, 404, { error: { message: "not found" } });
});

server.listen(port, "127.0.0.1", () => console.log(`[mock-groq] http://127.0.0.1:${port}`));
