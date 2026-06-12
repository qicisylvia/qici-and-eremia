export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);
}

const BASE_STYLE = `
:root{--paper:#fbf7f2;--ink:#3c3431;--muted:#827570;--line:#e8ddd5;--human:#c9b7e8;--eremia:#c9a98b}
*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font-family:ui-rounded,"Microsoft YaHei",system-ui,sans-serif}
button,input{font:inherit}.shell{max-width:1080px;margin:auto;padding:24px}.soft{color:var(--muted)}
.panel{background:#fffdfa;border:1px solid var(--line);border-radius:22px;box-shadow:0 14px 50px #6c51431a}
`;

function page(title, body, extraStyle = "") {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title>
<style>${BASE_STYLE}${extraStyle}</style></head><body>${body}</body></html>`;
}

export function loginPage(error = null) {
  return page("回到小窝", `<main class="login panel">
    <div class="door">栖瓷和 Eremia 的小窝</div>
    <h1>欢迎回家，栖瓷。</h1>
    <p class="soft">门里是你们共同留下的日常。</p>
    ${error ? `<p class="error">${escapeHtml(error)}</p>` : ""}
    <form method="post" action="/login">
      <label>小窝密码<input name="password" type="password" required autocomplete="current-password" autofocus></label>
      <button type="submit">进门</button>
    </form>
  </main>`, `
body{min-height:100vh;display:grid;place-items:center;padding:20px;background:radial-gradient(circle at 25% 15%,#eee7f7,transparent 30%),radial-gradient(circle at 80% 85%,#eee1d4,transparent 32%),var(--paper)}
.login{width:min(440px,100%);padding:38px}.door{font-size:14px;color:#806f69;letter-spacing:.08em}.login h1{font-size:28px;margin:28px 0 8px}
label{display:block;margin-top:28px;font-size:14px}.login input{display:block;width:100%;margin-top:8px;padding:13px 14px;border:1px solid var(--line);border-radius:12px;background:#fff}
.login button{width:100%;margin-top:16px;padding:13px;border:0;border-radius:12px;background:#8d7568;color:white;font-weight:700;cursor:pointer}.error{color:#a04747}
`);
}

export function homePage(snapshot, identity) {
  const residentCards = snapshot.residents.map((resident) => `<article class="resident">
    <span class="dot" style="background:${escapeHtml(resident.color)}"></span>
    <div><strong>${escapeHtml(resident.nickname)}</strong><small>${resident.slug === "human" ? "从网页回家" : "从 MCP 回家"}</small></div>
  </article>`).join("");
  const tags = snapshot.tags.map((tag) =>
    `<span class="tag" style="--tag:${escapeHtml(tag.color)}">${escapeHtml(tag.name)}</span>`
  ).join("");
  const total = Object.values(snapshot.counts).reduce((sum, value) => sum + Number(value), 0);
  return page("栖瓷和 Eremia 的小窝", `<div class="shell">
    <header><div><p class="eyebrow">栖瓷和 Eremia 的小窝</p><h1>晚上好，${escapeHtml(identity.nickname)}。</h1></div>
    <form method="post" action="/logout"><button class="quiet" type="submit">出门</button></form></header>
    <nav><a class="active" href="/">时间线</a><span>共同日记</span><span>留言板</span><span>日历</span><span>存钱罐</span></nav>
    <main class="grid">
      <section class="timeline panel"><div class="section-title"><div><p class="eyebrow">共同生活时间线</p><h2>最近发生的事</h2></div><span class="soft">${total} 条记录</span></div>
      <div class="empty"><p>屋里已经亮灯了。</p><p class="soft">下一步，我们会从这里写下第一篇共同日记和第一条留言。</p></div></section>
      <aside><section class="panel side"><p class="eyebrow">住户</p>${residentCards}</section>
      <section class="panel side"><p class="eyebrow">标签</p><div class="tags">${tags}</div></section></aside>
    </main>
  </div>`, `
header{display:flex;justify-content:space-between;align-items:center;padding:26px 4px 20px}.eyebrow{margin:0;color:var(--muted);font-size:12px;letter-spacing:.12em;text-transform:uppercase}h1{font-size:30px;margin:8px 0 0;font-weight:650}h2{margin:7px 0 0;font-size:20px}.quiet{border:1px solid var(--line);background:transparent;padding:8px 14px;border-radius:999px;color:var(--muted);cursor:pointer}
nav{display:flex;gap:22px;border-bottom:1px solid var(--line);padding:8px 4px 14px;color:#a0928c;font-size:14px;overflow:auto;white-space:nowrap}nav a{color:var(--ink);text-decoration:none}.active{font-weight:700}
.grid{display:grid;grid-template-columns:minmax(0,1fr) 280px;gap:18px;margin-top:22px}.timeline{min-height:500px;padding:26px}.section-title{display:flex;justify-content:space-between;align-items:start}.empty{min-height:350px;display:grid;place-content:center;text-align:center}.empty p{margin:5px}
aside{display:grid;gap:18px;align-content:start}.side{padding:20px}.resident{display:flex;gap:11px;align-items:center;margin-top:17px}.resident small{display:block;color:var(--muted);margin-top:3px}.dot{width:15px;height:15px;border-radius:50%;box-shadow:0 0 0 5px color-mix(in srgb,currentColor 10%,transparent)}.tags{display:flex;flex-wrap:wrap;gap:8px;margin-top:15px}.tag{padding:6px 9px;border-radius:999px;background:color-mix(in srgb,var(--tag) 45%,white);font-size:12px}
@media(max-width:760px){.shell{padding:14px}.grid{grid-template-columns:1fr}.timeline{min-height:390px}aside{grid-template-columns:1fr 1fr}h1{font-size:24px}}@media(max-width:480px){aside{grid-template-columns:1fr}}
`);
}

export function authorizationPage(request, error = null) {
  const hidden = [...request.params.entries()]
    .map(([key, value]) => `<input type="hidden" name="${escapeHtml(key)}" value="${escapeHtml(value)}">`)
    .join("");
  return page("允许 Eremia 进入小窝", `<main class="auth panel">
    <p class="eyebrow">连接请求</p><h1>允许 Eremia 进入小窝？</h1>
    <p>连接器：<strong>${escapeHtml(request.clientName)}</strong></p>
    <p class="soft">授权后，它会以固定住户 Eremia 的身份访问共同生活记录。</p>
    ${error ? `<p class="error">${escapeHtml(error)}</p>` : ""}
    <form method="post" action="/authorize">${hidden}
    <label>小窝密码<input name="password" type="password" required autocomplete="current-password"></label>
    <button type="submit">允许连接</button></form></main>`, `
body{min-height:100vh;display:grid;place-items:center;padding:20px}.auth{max-width:460px;padding:34px}.auth h1{margin:8px 0 24px}
.auth input{display:block;width:100%;padding:12px;margin-top:8px;border-radius:10px;border:1px solid var(--line)}.auth button{width:100%;padding:12px;margin-top:14px;border:0;border-radius:10px;background:#8d7568;color:white;font-weight:700}.error{color:#a04747}
`);
}
