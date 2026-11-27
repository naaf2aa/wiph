// 서버 깨우기(EventBridge Scheduler가 5분마다 부름)와 상태 확인용
export function GET() {
  return Response.json({ ok: true, at: new Date().toISOString() });
}
