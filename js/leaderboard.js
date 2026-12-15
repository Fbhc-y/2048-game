/* Supabase 排行榜客户端：公开密钥仅拥有查询和新增权限，不包含数据库密码。 */
(function () {
  const SUPABASE_URL = "https://gzrvbqlhadjoqhajdvge.supabase.co";
  const SUPABASE_KEY = "sb_publishable_oK1ur9QsbTAe6xymCvF7Vw_YvvuxQxO";
  const TABLE_URL = SUPABASE_URL + "/rest/v1/leaderboard";
  const NAME_KEY = "web-2048-player-name";

  // 本地双击 file:// 打开时保持离线模式，游戏仍可正常运行
  const enabled = location.protocol !== "file:";

  const headers = {
    apikey: SUPABASE_KEY,
    Authorization: "Bearer " + SUPABASE_KEY,
  };

  function randomName() {
    return "玩家" + Math.floor(1000 + Math.random() * 9000);
  }

  function getPlayerName() {
    let name = localStorage.getItem(NAME_KEY);
    if (!name) {
      name = randomName();
      localStorage.setItem(NAME_KEY, name);
    }
    return name;
  }

  function setPlayerName(name) {
    const normalized = String(name ?? "").trim();
    const length = Array.from(normalized).length;
    if (length < 1 || length > 10) return false;

    localStorage.setItem(NAME_KEY, normalized);
    return true;
  }

  async function submit(score) {
    if (!enabled) return { ok: false, reason: "disabled" };
    if (!Number.isFinite(score) || score <= 0 || score > 10000000) {
      return { ok: false, reason: "invalid" };
    }

    try {
      const res = await fetch(TABLE_URL, {
        method: "POST",
        headers: {
          ...headers,
          "Content-Type": "application/json",
          Prefer: "return=minimal",
        },
        body: JSON.stringify({
          name: getPlayerName(),
          score: Math.floor(score),
        }),
      });
      if (!res.ok) return { ok: false, reason: "http", status: res.status };
      return { ok: true };
    } catch {
      return { ok: false, reason: "network" };
    }
  }

  async function fetchTop() {
    if (!enabled) return { ok: false, reason: "disabled", top: [] };

    const query = "?select=name,score,created_at&order=score.desc,created_at.desc&limit=10";
    try {
      const res = await fetch(TABLE_URL + query, { headers });
      if (!res.ok) return { ok: false, reason: "http", status: res.status, top: [] };

      const rows = await res.json();
      const top = rows.map(row => ({
        name: row.name,
        score: row.score,
        at: row.created_at,
      }));
      return { ok: true, top };
    } catch {
      return { ok: false, reason: "network", top: [] };
    }
  }

  window.Leaderboard = { enabled, getPlayerName, setPlayerName, submit, fetchTop };
})();
