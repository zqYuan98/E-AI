export async function postMarket(owner: string, csrf: string, body: Record<string, unknown>) {
  const res = await fetch("/api/access/market", { method: "POST", headers: { "content-type": "application/json", "x-csrf-token": csrf },
    body: JSON.stringify({ ...body, owner }) }).catch(() => null);
  if (!res) throw new Error("网络中断，请刷新确认操作结果。");
  if (!res.ok) {
    const detail = (await res.json().catch(() => null))?.detail;
    throw new Error(res.status === 401 ? "请重新登录。" : detail || "操作未完成，请刷新后重试。");
  }
}
