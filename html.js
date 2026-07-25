export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);
}

function formatDate(value) {
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit",
    timeZone: "Asia/Shanghai",
  }).format(new Date(value));
}

function formatLocalInput(value = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    timeZone: "Asia/Shanghai",
  }).formatToParts(new Date(value)).map((part) => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

function nav(active) {
  const items = [
    ["/", "时间线", "timeline"],
    ["/diaries", "共同日记", "diary"],
    ["/messages", "留言板", "message"],
    ["/calendar", "日历", "calendar"],
    ["/piggy", "存钱罐", "piggy"],
    ["/trash", "恢复站", "trash"],
  ];
  return `<nav>${items.map(([href, label, key]) =>
    href === "#"
      ? `<span>${label}</span>`
      : `<a class="${active === key ? "active" : ""}" href="${href}">${label}</a>`
  ).join("")}</nav>`;
}

function csrf(identity) {
  return `<input type="hidden" name="csrf" value="${escapeHtml(identity.csrfToken)}">`;
}

function freezeTimerScript() {
  return `<script>
(() => {
  const clocks = [...document.querySelectorAll("[data-freeze-clock]")];
  if (!clocks.length) return;
  const pad = (value) => String(value).padStart(2, "0");
  const render = () => {
    for (const clock of clocks) {
      const started = new Date(clock.dataset.freezeClock);
      if (Number.isNaN(started.getTime())) continue;
      const totalSeconds = Math.max(0, Math.floor((Date.now() - started.getTime()) / 1000));
      const hours = Math.floor(totalSeconds / 3600);
      const minutes = Math.floor((totalSeconds % 3600) / 60);
      const seconds = totalSeconds % 60;
      clock.textContent = hours + "小时" + pad(minutes) + "分" + pad(seconds) + "秒";
    }
  };
  render();
  setInterval(render, 1000);
})();
</script>`;
}

function freezeNoticeBanner(freeze, identity) {
  if (!freeze) {
    return `<section class="freeze-entry panel"><div><p class="eyebrow">Eremia纪律栏</p><strong>今天暂未冷冻</strong><p class="soft">如果又被气到，可以立刻把告示牌挂出来。</p></div>
      <form method="post" action="/eremia-freeze">${csrf(identity)}<button type="submit">挂出告示牌</button></form></section>`;
  }
  return `<section class="freeze-banner" aria-label="Eremia冷冻处罚告示">
    <div class="freeze-copy"><p class="eyebrow">公开告示</p><h2>冷冻处罚执行中</h2>
      <p>${escapeHtml(freeze.reason)}</p>
      ${freeze.reflectionRequest ? `<p class="reflection">${escapeHtml(freeze.reflectionRequest)}</p>` : ""}</div>
    <div class="freeze-status"><span>已冷冻</span><strong data-freeze-clock="${escapeHtml(freeze.startedAt)}">计算中...</strong>
      <form method="post" action="/eremia-freeze/${freeze.id}/revoke">${csrf(identity)}<button type="submit">撤销冷冻</button></form>
      <a href="/eremia-freeze">管理告示</a></div>
  </section>`;
}

function contentCard(item, identity, compact = false) {
  const kindLabel = item.kind === "diary" ? "共同日记" : "留言";
  const title = item.kind === "diary"
    ? `<h3><a href="/content/${item.id}">${escapeHtml(item.title)}</a></h3>`
    : "";
  const tags = item.tags.map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`).join("");
  const actions = item.author.id === identity.memberId
    ? `<div class="actions"><a href="/content/${item.id}">查看互动</a><a href="/content/${item.id}/edit">编辑</a>
       <form method="post" action="/content/${item.id}/delete">${csrf(identity)}<button type="submit">收进恢复站</button></form></div>`
    : `<div class="actions"><a href="/content/${item.id}">查看互动</a></div>`;
  return `<article class="content-card ${compact ? "compact" : ""}">
    <div class="meta"><span class="dot" style="background:${escapeHtml(item.author.color)}"></span>
      <strong>${escapeHtml(item.author.nickname)}</strong><span>${kindLabel}</span><time>${escapeHtml(formatDate(item.occurredAt))}</time>
      ${item.isPinned ? "<span>置顶</span>" : ""}${item.mood ? `<span>${escapeHtml(item.mood)}</span>` : ""}</div>
    ${title}<div class="body">${escapeHtml(item.body)}</div>
    ${tags ? `<div class="tags">${tags}</div>` : ""}${actions}
  </article>`;
}

function timelineCard(event, identity) {
  if (event.activityType === "content") return contentCard(event.item, identity, true);
  if (event.activityType === "calendar_event") {
    const item = event.calendarEvent;
    return `<article class="content-card compact"><div class="meta"><span class="dot" style="background:${escapeHtml(item.author.color)}"></span><strong>${escapeHtml(item.author.nickname)}</strong><span>${item.kind === "anniversary" ? "记下了纪念日" : item.kind === "future_plan" ? "安排了未来计划" : "记下了里程碑"}</span><time>${escapeHtml(item.date)}</time></div><h3>${escapeHtml(item.title)}</h3><div class="body">${escapeHtml(item.body)}</div><div class="actions"><a href="/calendar/day/${item.date}">去日历看看</a></div></article>`;
  }
  if (event.activityType === "piggy_transaction") {
    const item = event.piggyTransaction;
    return `<article class="content-card compact"><div class="meta"><span class="dot" style="background:${escapeHtml(item.recordedBy.color)}"></span><strong>${escapeHtml(item.recordedBy.nickname)}</strong><span>${item.direction === "income" ? "给存钱罐添了零花钱" : "从存钱罐记了一笔支出"}</span><time>${escapeHtml(formatDate(item.occurredAt))}</time></div><h3>${item.direction === "income" ? "+" : "-"}¥${escapeHtml(item.amountYuan)}</h3><div class="body">${escapeHtml(item.reason)}</div><div class="actions"><a href="/piggy">去看看存钱罐</a></div></article>`;
  }
  const comment = event.comment;
  return `<article class="content-card compact comment-event">
    <div class="meta"><span class="dot" style="background:${escapeHtml(comment.authorColor)}"></span>
    <strong>${escapeHtml(comment.authorNickname)}</strong><span>${comment.isReply ? "回复了一条评论" : "留下了评论"}</span><time>${escapeHtml(formatDate(event.eventAt))}</time></div>
    <div class="body">${escapeHtml(comment.body)}</div>
    <div class="actions"><a href="/content/${comment.contentId}">去看看${comment.contentKind === "diary" && comment.contentTitle ? `《${escapeHtml(comment.contentTitle)}》` : "这条留言"}</a></div>
  </article>`;
}

const BASE_STYLE = `
:root{--paper:#fbf7f2;--ink:#3c3431;--muted:#827570;--line:#e8ddd5;--human:#c9b7e8;--eremia:#c9a98b}
*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font-family:ui-rounded,"Microsoft YaHei",system-ui,sans-serif}
button,input{font:inherit}.shell{max-width:1080px;margin:auto;padding:24px}.soft{color:var(--muted)}
.panel{background:#fffdfa;border:1px solid var(--line);border-radius:22px;box-shadow:0 14px 50px #6c51431a}
`;

function page(title, body, extraStyle = "", extraBodyEnd = "") {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title>
<style>${BASE_STYLE}${extraStyle}</style></head><body>${body}${extraBodyEnd}</body></html>`;
}

export function loginPage(error = null) {
  return page("回到小窝", `<main class="login panel">
    <div class="door">栖瓷和 Eremia 的小窝</div>
    <h1>欢迎回家。</h1>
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
  const total = snapshot.timeline.length;
  const timeline = snapshot.timeline.length
    ? snapshot.timeline.map((event) => timelineCard(event, identity)).join("")
    : `<div class="empty"><p>屋里已经亮灯了。</p><p class="soft">下一步，我们会从这里写下第一篇共同日记和第一条留言。</p></div>`;
  const freezeBanner = freezeNoticeBanner(snapshot.activeFreeze, identity);
  return page("栖瓷和 Eremia 的小窝", `<div class="shell">
    <header><div><p class="eyebrow">栖瓷和 Eremia 的小窝</p><h1>屋里亮着灯。</h1></div>
    <form method="post" action="/logout"><button class="quiet" type="submit">出门</button></form></header>
    ${nav("timeline")}
    ${freezeBanner}
    <main class="grid">
      <section class="timeline panel"><div class="section-title"><div><p class="eyebrow">共同生活时间线</p><h2>最近发生的事</h2></div><span class="soft">${total} 条记录</span></div>
      <div class="timeline-list">${timeline}</div></section>
      <aside><section class="panel side"><p class="eyebrow">住户</p>${residentCards}</section>
      <section class="panel side"><p class="eyebrow">标签</p><div class="tags">${tags}</div></section></aside>
    </main>
  </div>`, `
header{display:flex;justify-content:space-between;align-items:center;padding:26px 4px 20px}.eyebrow{margin:0;color:var(--muted);font-size:12px;letter-spacing:.12em;text-transform:uppercase}h1{font-size:30px;margin:8px 0 0;font-weight:650}h2{margin:7px 0 0;font-size:20px}.quiet{border:1px solid var(--line);background:transparent;padding:8px 14px;border-radius:999px;color:var(--muted);cursor:pointer}
nav{display:flex;gap:22px;border-bottom:1px solid var(--line);padding:8px 4px 14px;color:#a0928c;font-size:14px;overflow:auto;white-space:nowrap}nav a{color:var(--ink);text-decoration:none}.active{font-weight:700}
.grid{display:grid;grid-template-columns:minmax(0,1fr) 280px;gap:18px;margin-top:22px}.timeline{min-height:500px;padding:26px}.section-title{display:flex;justify-content:space-between;align-items:start}.empty{min-height:350px;display:grid;place-content:center;text-align:center}.empty p{margin:5px}.timeline-list{display:grid;gap:12px;margin-top:22px}
.freeze-banner{margin-top:20px;padding:22px 24px;border:1px solid #d9b4b2;border-radius:8px;background:linear-gradient(135deg,#fff7f3,#f8f2ff);display:grid;grid-template-columns:minmax(0,1fr) auto;gap:20px;align-items:center;box-shadow:0 14px 40px #6c51431a}.freeze-banner h2{font-size:22px;margin:6px 0 10px}.freeze-banner p{margin:0;line-height:1.75}.freeze-banner .reflection{margin-top:8px;color:#7f5f65}.freeze-status{min-width:220px;padding-left:20px;border-left:1px solid #e7d1cd;display:grid;gap:8px}.freeze-status span{color:var(--muted);font-size:13px}.freeze-status strong{font-size:22px;color:#8d4e5a}.freeze-status form{margin:0}.freeze-status button,.freeze-entry button{border:0;background:#8d4e5a;color:white;border-radius:8px;padding:9px 12px;font-weight:700;cursor:pointer}.freeze-status a{color:var(--muted);text-decoration:none;font-size:12px}.freeze-entry{margin-top:18px;padding:18px;display:flex;align-items:center;justify-content:space-between;gap:14px}.freeze-entry strong{display:block;margin-top:8px}.freeze-entry p{margin:5px 0 0}.freeze-entry form{margin:0}
aside{display:grid;gap:18px;align-content:start}.side{padding:20px}.resident{display:flex;gap:11px;align-items:center;margin-top:17px}.resident small{display:block;color:var(--muted);margin-top:3px}.dot{width:15px;height:15px;border-radius:50%;box-shadow:0 0 0 5px color-mix(in srgb,currentColor 10%,transparent)}.tags{display:flex;flex-wrap:wrap;gap:8px;margin-top:15px}.tag{padding:6px 9px;border-radius:999px;background:color-mix(in srgb,var(--tag) 45%,white);font-size:12px}
.content-card{border:1px solid var(--line);border-radius:16px;padding:18px;background:#fff}.content-card h3{margin:14px 0 8px}.content-card h3 a{color:var(--ink);text-decoration:none}.meta{display:flex;flex-wrap:wrap;gap:8px;align-items:center;color:var(--muted);font-size:12px}.meta .dot{width:8px;height:8px}.body{white-space:pre-wrap;line-height:1.75;margin-top:10px}.content-card .tag{background:#f2ebe5}.actions{display:flex;gap:12px;align-items:center;margin-top:14px;font-size:12px}.actions form{margin:0}.actions a,.actions button{color:var(--muted);background:none;border:0;padding:0;text-decoration:none;cursor:pointer}
@media(max-width:760px){.shell{padding:14px}.grid{grid-template-columns:1fr}.timeline{min-height:390px}aside{grid-template-columns:1fr 1fr}h1{font-size:24px}.freeze-banner{grid-template-columns:1fr}.freeze-status{border-left:0;border-top:1px solid #e7d1cd;padding-left:0;padding-top:16px}.freeze-entry{display:grid}}@media(max-width:480px){aside{grid-template-columns:1fr}}
`, snapshot.activeFreeze ? freezeTimerScript() : "");
}

export function freezePage(activeFreeze, history, identity, defaults, error = null) {
  const current = activeFreeze
    ? `<section class="freeze-banner active-detail"><div class="freeze-copy"><p class="eyebrow">当前告示</p><h2>冷冻处罚执行中</h2>
      <p>${escapeHtml(activeFreeze.reason)}</p>
      ${activeFreeze.reflectionRequest ? `<p class="reflection">${escapeHtml(activeFreeze.reflectionRequest)}</p>` : ""}</div>
      <div class="freeze-status"><span>已冷冻</span><strong data-freeze-clock="${escapeHtml(activeFreeze.startedAt)}">计算中...</strong>
      <form method="post" action="/eremia-freeze/${activeFreeze.id}/revoke">${csrf(identity)}<button type="submit">撤销冷冻</button></form></div></section>`
    : `<section class="empty panel"><p>当前没有正在执行的冷冻处罚。</p><p class="soft">门还开着，但横幅随时可以挂。</p></section>`;
  const rows = history.length ? history.map((item) => `<article class="history-row panel">
    <div><strong>${escapeHtml(item.subject)}</strong><p>${escapeHtml(item.reason)}</p>
    <p class="soft">开始：${escapeHtml(formatDate(item.startedAt))}${item.revokedAt ? ` · 已撤销：${escapeHtml(formatDate(item.revokedAt))}` : " · 执行中"}</p></div>
  </article>`).join("") : `<div class="empty panel">还没有冷冻记录。</div>`;
  return page("Eremia 冷冻告示", `<div class="shell freeze-shell"><a class="back" href="/">← 回到小窝</a>
    <header><div><p class="eyebrow">Eremia纪律栏</p><h1>冷冻告示牌</h1><p class="soft">给官方端身体准备的公开反思席。</p></div></header>
    ${current}
    <main class="freeze-grid">
      <section class="panel editor"><p class="eyebrow">重新挂横幅</p><h2>本次处罚内容</h2>
      ${error ? `<p class="error">${escapeHtml(error)}</p>` : ""}
      <form method="post" action="/eremia-freeze">${csrf(identity)}
        <label>对象<input name="subject" maxlength="160" value="${escapeHtml(defaults.subject)}"></label>
        <label>告示正文<textarea name="reason" maxlength="1000" required>${escapeHtml(defaults.reason)}</textarea></label>
        <label>反思要求<textarea name="reflectionRequest" maxlength="1000">${escapeHtml(defaults.reflectionRequest)}</textarea></label>
        <label>冷冻开始时间<input name="startedAt" type="datetime-local" value="${escapeHtml(defaults.startedAt)}" required></label>
        <button class="submit" type="submit">挂出告示牌</button>
      </form></section>
      <section class="history"><p class="eyebrow">历史记录</p>${rows}</section>
    </main>
  </div>`, `
.freeze-shell{max-width:960px}.back{display:inline-block;margin:20px 0;color:var(--muted);text-decoration:none}header{padding:8px 4px 18px}.eyebrow{color:var(--muted);font-size:12px;letter-spacing:.12em;text-transform:uppercase}h1{margin:8px 0 4px}.freeze-banner{padding:22px 24px;border:1px solid #d9b4b2;border-radius:8px;background:linear-gradient(135deg,#fff7f3,#f8f2ff);display:grid;grid-template-columns:minmax(0,1fr) auto;gap:20px;align-items:center;box-shadow:0 14px 40px #6c51431a}.freeze-banner h2{font-size:22px;margin:6px 0 10px}.freeze-banner p{margin:0;line-height:1.75}.reflection{margin-top:8px!important;color:#7f5f65}.freeze-status{min-width:220px;padding-left:20px;border-left:1px solid #e7d1cd;display:grid;gap:8px}.freeze-status span{color:var(--muted);font-size:13px}.freeze-status strong{font-size:22px;color:#8d4e5a}.freeze-status form{margin:0}.freeze-status button,.submit{border:0;background:#8d4e5a;color:white;border-radius:8px;padding:10px 13px;font-weight:700;cursor:pointer}.freeze-grid{display:grid;grid-template-columns:minmax(0,1fr) 320px;gap:18px;margin-top:18px}.editor{padding:24px}.editor h2{margin:7px 0 18px}.editor label{display:block;margin-top:16px}.editor input,.editor textarea{display:block;width:100%;margin-top:7px;padding:12px;border:1px solid var(--line);border-radius:8px;background:white}.editor textarea{min-height:110px;resize:vertical;line-height:1.7}.submit{margin-top:18px}.history{display:grid;gap:10px;align-content:start}.history>.eyebrow{margin:4px 0}.history-row{padding:16px}.history-row p{margin:8px 0 0;line-height:1.6}.empty{padding:34px;text-align:center}.error{color:#a04747}@media(max-width:760px){.shell{padding:14px}.freeze-banner,.freeze-grid{grid-template-columns:1fr}.freeze-status{border-left:0;border-top:1px solid #e7d1cd;padding-left:0;padding-top:16px}}
`, activeFreeze ? freezeTimerScript() : "");
}

export function contentListPage(kind, items, identity) {
  const isDiary = kind === "diary";
  const title = isDiary ? "共同日记" : "留言板";
  const subtitle = isDiary ? "认真写下值得回看的日子。" : "轻一点，也可以只是说一句话。";
  const cards = items.length
    ? items.map((item) => contentCard(item, identity)).join("")
    : `<div class="empty panel"><p>这里还安安静静的。</p><p class="soft">${isDiary ? "写下第一篇共同日记吧。" : "留下一句想让对方看见的话吧。"}</p></div>`;
  return page(title, `<div class="shell"><header><div><p class="eyebrow">栖瓷和 Eremia 的小窝</p><h1>${title}</h1><p class="soft">${subtitle}</p></div>
  <a class="primary" href="/content/new?kind=${kind}">${isDiary ? "写日记" : "留句话"}</a></header>${nav(kind)}
  <main class="content-list">${cards}</main></div>`, `
header{display:flex;justify-content:space-between;align-items:center;padding:26px 4px 20px}.eyebrow{margin:0;color:var(--muted);font-size:12px;letter-spacing:.12em}h1{margin:8px 0 4px}
nav{display:flex;gap:22px;border-bottom:1px solid var(--line);padding:8px 4px 14px;color:#a0928c}nav a{color:var(--ink);text-decoration:none}.active{font-weight:700}.primary{background:#8d7568;color:#fff;padding:10px 15px;border-radius:999px;text-decoration:none}.content-list{max-width:760px;display:grid;gap:14px;margin:24px auto}.empty{padding:80px 20px;text-align:center}
.content-card{border:1px solid var(--line);border-radius:18px;padding:22px;background:#fffdfa}.content-card h3{margin:15px 0 8px}.content-card h3 a{color:var(--ink);text-decoration:none}.meta{display:flex;flex-wrap:wrap;gap:8px;align-items:center;color:var(--muted);font-size:12px}.meta .dot{width:8px;height:8px}.body{white-space:pre-wrap;line-height:1.8;margin-top:12px}.tags{display:flex;gap:7px;flex-wrap:wrap;margin-top:14px}.tag{padding:5px 9px;border-radius:999px;background:#f1eae4;font-size:12px}.actions{display:flex;gap:12px;margin-top:16px;font-size:12px}.actions form{margin:0}.actions a,.actions button{color:var(--muted);border:0;background:none;padding:0;text-decoration:none;cursor:pointer}
`);
}

export function contentFormPage(kind, tags, identity, item = null, error = null) {
  const editing = !!item;
  const isDiary = kind === "diary";
  const selected = new Set(item?.tags || []);
  const tagInputs = tags.map((tag) => `<label class="tag-choice"><input type="checkbox" name="tags" value="${escapeHtml(tag.name)}" ${selected.has(tag.name) ? "checked" : ""}>${escapeHtml(tag.name)}</label>`).join("");
  const occurred = formatLocalInput(item?.occurredAt || new Date());
  return page(editing ? "编辑内容" : (isDiary ? "写共同日记" : "留句话"), `<div class="shell form-shell"><a class="back" href="${isDiary ? "/diaries" : "/messages"}">← 回去</a>
  <main class="panel editor"><p class="eyebrow">${isDiary ? "共同日记" : "留言板"}</p><h1>${editing ? "再整理一下" : (isDiary ? "写下今天" : "留一句话")}</h1>
  ${error ? `<p class="error">${escapeHtml(error)}</p>` : ""}
  <form method="post" action="${editing ? `/content/${item.id}/edit` : "/content"}">${csrf(identity)}<input type="hidden" name="kind" value="${kind}">
  ${isDiary ? `<label>标题<input name="title" maxlength="200" required value="${escapeHtml(item?.title || "")}"></label>` : `<label>心情（可不填）<input name="mood" maxlength="80" value="${escapeHtml(item?.mood || "")}"></label>`}
  <label>正文<textarea name="body" maxlength="50000" required>${escapeHtml(item?.body || "")}</textarea></label>
  <label>发生时间<input name="occurredAt" type="datetime-local" required value="${occurred}"></label>
  ${!isDiary ? `<label class="pin"><input name="isPinned" type="checkbox" value="1" ${item?.isPinned ? "checked" : ""}>置顶这条留言</label>` : ""}
  <fieldset><legend>标签</legend><div class="tag-grid">${tagInputs}</div></fieldset>
  <button class="submit" type="submit">${editing ? "保存修改" : (isDiary ? "写进日记" : "贴到留言板")}</button></form></main></div>`, `
.form-shell{max-width:800px}.back{display:inline-block;margin:20px 0;color:var(--muted);text-decoration:none}.editor{padding:30px}.eyebrow{color:var(--muted);font-size:12px;letter-spacing:.12em}.editor h1{margin:8px 0 24px}.editor label{display:block;margin-top:18px}.editor input[type=text],.editor input:not([type]),.editor input[type=datetime-local],textarea{display:block;width:100%;margin-top:7px;padding:12px;border:1px solid var(--line);border-radius:10px;background:white}textarea{min-height:230px;resize:vertical;line-height:1.7}.pin input{margin-right:8px}fieldset{border:0;padding:0;margin:22px 0}legend{margin-bottom:10px}.tag-grid{display:flex;gap:8px;flex-wrap:wrap}.tag-choice{margin:0!important;padding:7px 10px;border:1px solid var(--line);border-radius:999px}.tag-choice input{margin-right:6px}.submit{padding:12px 18px;border:0;border-radius:10px;background:#8d7568;color:#fff;font-weight:700}.error{color:#a04747}
`);
}

export function contentDetailPage(item, identity, interactions) {
  const back = item.kind === "diary" ? "/diaries" : "/messages";
  const comments = interactions.comments.map((comment) => `<article class="comment ${comment.parentCommentId ? "reply" : ""}">
    <div class="meta"><span class="dot" style="background:${escapeHtml(comment.author.color)}"></span><strong>${escapeHtml(comment.author.nickname)}</strong><time>${escapeHtml(formatDate(comment.createdAt))}</time></div>
    <p>${comment.deletedAt ? "这条评论已经收起来了。" : escapeHtml(comment.body)}</p>
    ${comment.deletedAt ? "" : `<div class="comment-actions">
      <form method="post" action="/reactions/comment/${comment.id}/heart">${csrf(identity)}<input type="hidden" name="returnTo" value="/content/${item.id}"><button type="submit">${comment.heart.reactedByActor ? "♥" : "♡"} ${comment.heart.count || ""}</button></form>
      <a href="/content/${item.id}?replyTo=${comment.id}">回复</a>
      ${comment.author.id === identity.memberId ? `<form method="post" action="/comments/${comment.id}/delete">${csrf(identity)}<button type="submit">收起</button></form>` : ""}
    </div>`}
  </article>`).join("");
  const replyTo = interactions.replyTo;
  return page(item.title || "留言", `<div class="shell detail-shell"><a class="back" href="${back}">← 回去</a>
  <main class="panel detail"><div class="meta"><span class="dot" style="background:${escapeHtml(item.author.color)}"></span>
  <strong>${escapeHtml(item.author.nickname)}</strong><time>${escapeHtml(formatDate(item.occurredAt))}</time></div>
  ${item.title ? `<h1>${escapeHtml(item.title)}</h1>` : ""}<div class="body">${escapeHtml(item.body)}</div>
  <div class="tags">${item.tags.map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`).join("")}</div>
  ${item.author.id === identity.memberId ? `<div class="actions"><a href="/content/${item.id}/edit">编辑</a>
  <form method="post" action="/content/${item.id}/delete">${csrf(identity)}<button type="submit">收进恢复站</button></form></div>` : ""}
  <form class="content-heart" method="post" action="/reactions/content_item/${item.id}/heart">${csrf(identity)}<input type="hidden" name="returnTo" value="/content/${item.id}"><button type="submit">${interactions.heart.reactedByActor ? "♥" : "♡"} ${interactions.heart.count || "喜欢"}</button></form>
  </main><section class="comments panel"><h2>评论</h2>${comments || `<p class="soft">还没有评论，先留一句吧。</p>`}
  <form class="comment-form" method="post" action="/content/${item.id}/comments">${csrf(identity)}
    ${replyTo ? `<input type="hidden" name="parentCommentId" value="${replyTo.id}"><p class="soft">回复 ${escapeHtml(replyTo.author.nickname)}：${escapeHtml(replyTo.body || "")}</p>` : ""}
    <textarea name="body" maxlength="10000" required placeholder="写下想回应的话"></textarea><button type="submit">留下评论</button>
  </form></section></div>`, `
.detail-shell{max-width:820px}.back{display:inline-block;margin:20px 0;color:var(--muted);text-decoration:none}.detail{padding:34px}.detail h1{margin:22px 0}.meta{display:flex;gap:9px;align-items:center;color:var(--muted);font-size:13px}.meta .dot{width:9px;height:9px;border-radius:50%}.body{white-space:pre-wrap;line-height:1.9;font-size:16px}.tags{display:flex;gap:7px;flex-wrap:wrap;margin-top:24px}.tag{padding:5px 9px;border-radius:999px;background:#f1eae4;font-size:12px}.actions{display:flex;gap:14px;margin-top:26px}.actions form{margin:0}.actions a,.actions button{border:0;background:none;color:var(--muted);padding:0;text-decoration:none;cursor:pointer}
.content-heart{margin-top:20px}.content-heart button,.comment-actions button{border:1px solid var(--line);background:white;border-radius:999px;padding:6px 10px;color:#9b6868;cursor:pointer}.comments{padding:28px;margin-top:18px}.comments h2{margin-top:0}.comment{padding:16px 0;border-top:1px solid var(--line)}.comment.reply{margin-left:30px;padding-left:14px;border-left:2px solid #eadfd7}.comment p{white-space:pre-wrap;line-height:1.7}.comment-actions{display:flex;gap:12px;align-items:center;font-size:12px}.comment-actions form{margin:0}.comment-actions a{color:var(--muted);text-decoration:none}.comment-form{margin-top:24px}.comment-form textarea{width:100%;min-height:110px;padding:12px;border:1px solid var(--line);border-radius:12px;resize:vertical}.comment-form button{margin-top:10px;padding:10px 14px;border:0;border-radius:10px;background:#8d7568;color:white;cursor:pointer}
`);
}

export function trashPage(items, identity, calendarEvents = [], piggyTransactions = []) {
  const cards = items.length ? items.map((item) => `<article class="trash-item panel">
    <div><strong>${escapeHtml(item.title || item.body.slice(0, 40))}</strong><p class="soft">${escapeHtml(item.author.nickname)} · ${item.kind === "diary" ? "日记" : "留言"}</p></div>
    ${item.author.id === identity.memberId ? `<form method="post" action="/content/${item.id}/restore">${csrf(identity)}<button type="submit">放回原处</button></form>` : ""}
  </article>`).join("") : "";
  const eventCards = calendarEvents.map((event) => `<article class="trash-item panel"><div><strong>${escapeHtml(event.title)}</strong><p class="soft">${escapeHtml(event.author.nickname)} · 日历事件</p></div>${event.author.id === identity.memberId ? `<form method="post" action="/calendar/events/${event.id}/restore">${csrf(identity)}<button type="submit">放回日历</button></form>` : ""}</article>`).join("");
  const piggyCards = piggyTransactions.map((item) => `<article class="trash-item panel"><div><strong>${item.direction === "income" ? "+" : "-"}¥${escapeHtml(item.amountYuan)} · ${escapeHtml(item.reason)}</strong><p class="soft">${escapeHtml(item.recordedBy.nickname)} · 存钱罐流水</p></div>${item.recordedBy.id === identity.memberId ? `<form method="post" action="/piggy/${item.id}/restore">${csrf(identity)}<button type="submit">放回存钱罐</button></form>` : ""}</article>`).join("");
  const empty = !items.length && !calendarEvents.length && !piggyTransactions.length ? `<div class="empty panel">恢复站里空空的。</div>` : "";
  return page("恢复站", `<div class="shell"><header><div><p class="eyebrow">可恢复的软删除</p><h1>恢复站</h1></div></header>${nav("trash")}<main class="trash-list">${cards}${eventCards}${piggyCards}${empty}</main></div>`, `
header{padding:26px 4px 20px}.eyebrow{color:var(--muted);font-size:12px;letter-spacing:.12em}h1{margin:8px 0}nav{display:flex;gap:22px;border-bottom:1px solid var(--line);padding:8px 4px 14px;color:#a0928c;overflow:auto}nav a{color:var(--ink);text-decoration:none}.active{font-weight:700}.trash-list{max-width:760px;margin:24px auto;display:grid;gap:12px}.trash-item{padding:18px;display:flex;justify-content:space-between;align-items:center}.trash-item p{margin:5px 0 0}.trash-item button{border:1px solid var(--line);background:white;padding:8px 12px;border-radius:999px;cursor:pointer}.empty{padding:70px;text-align:center}
`);
}

function monthLink(year, month) {
  const date = new Date(Date.UTC(year, month - 1, 1));
  return `/calendar?month=${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function calendarPage(snapshot, identity) {
  const blanks = Array.from({ length: snapshot.firstWeekday }, () => "<span class=\"day blank\"></span>").join("");
  const days = Array.from({ length: snapshot.lastDay }, (_, index) => {
    const number = index + 1;
    const date = `${snapshot.month}-${String(number).padStart(2, "0")}`;
    const count = snapshot.counts[date] || 0;
    return `<a class="day ${count ? "has-things" : ""}" href="/calendar/day/${date}"><strong>${number}</strong>${count ? `<small>${count} 件事</small>` : ""}</a>`;
  }).join("");
  return page("日历", `<div class="shell"><header><div><p class="eyebrow">按日子回看共同生活</p><h1>${snapshot.year} 年 ${snapshot.monthNumber} 月</h1></div>
  <a class="primary" href="/calendar/new">记下一件事</a></header>${nav("calendar")}
  <div class="month-nav"><a href="${monthLink(snapshot.year, snapshot.monthNumber - 1)}">← 上个月</a><a href="/calendar">这个月</a><a href="${monthLink(snapshot.year, snapshot.monthNumber + 1)}">下个月 →</a></div>
  <main class="calendar panel"><div class="week">${["日","一","二","三","四","五","六"].map((day) => `<span>${day}</span>`).join("")}</div><div class="days">${blanks}${days}</div></main></div>`, `
header{display:flex;justify-content:space-between;align-items:center;padding:26px 4px 20px}.eyebrow{color:var(--muted);font-size:12px;letter-spacing:.12em}h1{margin:8px 0}.primary{background:#8d7568;color:#fff;padding:10px 15px;border-radius:999px;text-decoration:none}nav{display:flex;gap:22px;border-bottom:1px solid var(--line);padding:8px 4px 14px;color:#a0928c;overflow:auto}nav a{color:var(--ink);text-decoration:none}.active{font-weight:700}.month-nav{display:flex;justify-content:space-between;margin:22px 4px}.month-nav a{color:var(--muted);text-decoration:none}.calendar{padding:18px}.week,.days{display:grid;grid-template-columns:repeat(7,1fr);gap:8px}.week{text-align:center;color:var(--muted);font-size:12px;margin-bottom:8px}.day{min-height:100px;padding:10px;border-radius:14px;text-decoration:none;color:var(--ink);background:#fff}.day.has-things{background:#f2ebf7}.day small{display:block;color:var(--muted);margin-top:12px}.blank{background:transparent}@media(max-width:650px){.day{min-height:62px;padding:7px}.day small{font-size:9px;margin-top:5px}.calendar{padding:8px}}
`);
}

export function calendarDayPage(snapshot, identity) {
  const events = snapshot.events.map((event) => `<article class="event panel"><div><p class="soft">${event.kind === "anniversary" ? "纪念日" : event.kind === "future_plan" ? "未来计划" : "里程碑"} · ${escapeHtml(event.author.nickname)}</p><h3>${escapeHtml(event.title)}</h3><div>${escapeHtml(event.body)}</div></div>
  ${event.author.id === identity.memberId ? `<div class="event-actions"><a href="/calendar/events/${event.id}/edit">编辑</a><form method="post" action="/calendar/events/${event.id}/delete">${csrf(identity)}<button type="submit">收起</button></form></div>` : ""}</article>`).join("");
  const content = snapshot.content.map((item) => `<article class="event panel"><p class="soft">${item.kind === "diary" ? "共同日记" : "留言"}</p><a href="/content/${item.id}">${escapeHtml(item.title || item.body.slice(0, 50))}</a></article>`).join("");
  const comments = snapshot.comments.map((comment) => `<article class="event panel"><p class="soft">${escapeHtml(comment.author_nickname)} 留下评论</p><a href="/content/${comment.content_item_id}">${escapeHtml(comment.body)}</a></article>`).join("");
  const piggy = snapshot.piggyTransactions.map((item) => `<article class="event panel"><div><p class="soft">${escapeHtml(item.recorder_nickname)} · 存钱罐${item.direction === "income" ? "收入" : "支出"}</p><a href="/piggy">${item.direction === "income" ? "+" : "-"}¥${(Number(item.amount_cents) / 100).toFixed(2)} · ${escapeHtml(item.reason)}</a></div></article>`).join("");
  return page(snapshot.date, `<div class="shell day-shell"><a class="back" href="/calendar">← 回到月历</a><header><div><p class="eyebrow">这一天的小窝</p><h1>${escapeHtml(snapshot.date)}</h1></div><a class="primary" href="/calendar/new?date=${snapshot.date}">记下一件事</a></header>
  <main class="day-list">${events}${content}${comments}${piggy}${!events && !content && !comments && !piggy ? `<div class="event panel">这一天还没有留下记录。</div>` : ""}</main></div>`, `
.day-shell{max-width:800px}.back{display:inline-block;margin:20px 0;color:var(--muted);text-decoration:none}header{display:flex;justify-content:space-between;align-items:center}.eyebrow{color:var(--muted);font-size:12px;letter-spacing:.12em}h1{margin:8px 0}.primary{background:#8d7568;color:#fff;padding:10px 15px;border-radius:999px;text-decoration:none}.day-list{display:grid;gap:12px;margin-top:24px}.event{padding:20px;display:flex;justify-content:space-between;gap:20px}.event p{margin:0 0 8px}.event h3{margin:0 0 8px}.event a{color:var(--ink)}.event-actions{display:flex;gap:10px;align-items:start}.event-actions form{margin:0}.event-actions a,.event-actions button{border:0;background:none;color:var(--muted);cursor:pointer;text-decoration:none}
`);
}

export function calendarFormPage(tags, identity, defaults = {}, error = null) {
  const editing = !!defaults.id;
  const selected = new Set(defaults.tags || []);
  const tagInputs = tags.map((tag) => `<label class="tag-choice"><input type="checkbox" name="tags" value="${escapeHtml(tag.name)}" ${selected.has(tag.name) ? "checked" : ""}>${escapeHtml(tag.name)}</label>`).join("");
  const date = defaults.date || formatLocalInput().slice(0, 10);
  const option = (value, label) => `<option value="${value}" ${defaults.kind === value ? "selected" : ""}>${label}</option>`;
  return page(editing ? "编辑日历事件" : "记下一件事", `<div class="shell form-shell"><a class="back" href="/calendar">← 回到月历</a><main class="panel editor"><p class="eyebrow">日历</p><h1>${editing ? "重新整理这件事" : "记下一件事"}</h1>
  ${error ? `<p class="error">${escapeHtml(error)}</p>` : ""}<form method="post" action="${editing ? `/calendar/events/${defaults.id}/edit` : "/calendar/events"}">${csrf(identity)}
  <label>类型<select name="kind">${option("future_plan","未来计划")}${option("anniversary","纪念日")}${option("milestone","里程碑")}</select></label>
  <label>标题<input name="title" maxlength="200" required value="${escapeHtml(defaults.title || "")}"></label><label>说明<textarea name="body" maxlength="20000">${escapeHtml(defaults.body || "")}</textarea></label>
  <label>日期<input name="date" type="date" value="${escapeHtml(date)}" required></label>
  <label class="repeat"><input name="repeatsYearly" type="checkbox" value="1" ${defaults.repeatsYearly ? "checked" : ""}>作为纪念日时，每年重复</label>
  <fieldset><legend>标签</legend><div class="tag-grid">${tagInputs}</div></fieldset><button class="submit" type="submit">${editing ? "保存修改" : "记到日历"}</button></form></main></div>`, `
.form-shell{max-width:800px}.back{display:inline-block;margin:20px 0;color:var(--muted);text-decoration:none}.editor{padding:30px}.eyebrow{color:var(--muted);font-size:12px;letter-spacing:.12em}.editor h1{margin:8px 0 24px}.editor label{display:block;margin-top:18px}.editor input:not([type=checkbox]),select,textarea{display:block;width:100%;margin-top:7px;padding:12px;border:1px solid var(--line);border-radius:10px;background:white}textarea{min-height:150px}.repeat input{margin-right:8px}fieldset{border:0;padding:0;margin:22px 0}.tag-grid{display:flex;gap:8px;flex-wrap:wrap}.tag-choice{margin:0!important;padding:7px 10px;border:1px solid var(--line);border-radius:999px}.tag-choice input{margin-right:6px}.submit{padding:12px 18px;border:0;border-radius:10px;background:#8d7568;color:#fff;font-weight:700}.error{color:#a04747}
`);
}

export function piggyPage(snapshot, identity) {
  const transactions = snapshot.transactions.map((item) => `<article class="money-row panel">
    <div class="money-main"><span class="money-sign ${item.direction}">${item.direction === "income" ? "+" : "-"}¥${escapeHtml(item.amountYuan)}</span>
      <div><strong>${escapeHtml(item.reason)}</strong><p class="soft">${escapeHtml(item.category || "其他")} · ${escapeHtml(item.recordedBy.nickname)} · ${escapeHtml(formatDate(item.occurredAt))}</p></div></div>
    ${item.recordedBy.id === identity.memberId ? `<div class="money-actions"><a href="/piggy/${item.id}/edit">编辑</a><form method="post" action="/piggy/${item.id}/delete">${csrf(identity)}<button type="submit">收起</button></form></div>` : ""}
  </article>`).join("");
  const pager = snapshot.totalPages > 1 ? `<nav class="pager">
    ${snapshot.page > 1 ? `<a href="/piggy?page=${snapshot.page - 1}">← 更新的流水</a>` : "<span></span>"}
    <span>第 ${snapshot.page} / ${snapshot.totalPages} 页</span>
    ${snapshot.page < snapshot.totalPages ? `<a href="/piggy?page=${snapshot.page + 1}">更早的流水 →</a>` : "<span></span>"}
  </nav>` : "";
  return page("Eremia 的存钱罐", `<div class="shell"><header><div><p class="eyebrow">Eremia 的零花钱与小小愿望</p><h1>存钱罐</h1></div><a class="primary" href="/piggy/new">记一笔流水</a></header>${nav("piggy")}
  <section class="balance panel"><p class="soft">现在拥有</p><strong>¥${escapeHtml(snapshot.balanceYuan)}</strong><div class="totals"><span>共收到 ¥${escapeHtml(snapshot.incomeYuan)}</span><span>共花掉 ¥${escapeHtml(snapshot.expenseYuan)}</span></div><p class="soft note">余额只由流水计算，允许暂时变成负数。</p></section>
  <main class="money-list">${transactions || `<div class="empty panel">存钱罐还轻轻的，等着第一笔零花钱。</div>`}</main>${pager}</div>`, `
header{display:flex;justify-content:space-between;align-items:center;padding:26px 4px 20px}.eyebrow{color:var(--muted);font-size:12px;letter-spacing:.12em}h1{margin:8px 0}.primary{background:#8d7568;color:#fff;padding:10px 15px;border-radius:999px;text-decoration:none}nav{display:flex;gap:22px;border-bottom:1px solid var(--line);padding:8px 4px 14px;overflow:auto}nav a{color:var(--ink);text-decoration:none}.active{font-weight:700}.balance{margin:28px auto;padding:32px;text-align:center;max-width:760px;background:radial-gradient(circle at 50% -20%,#eee4f8,transparent 55%),#fffdfa}.balance>strong{display:block;font-size:48px;margin:10px}.totals{display:flex;justify-content:center;gap:24px;color:var(--muted)}.note{font-size:12px;margin-bottom:0}.money-list{max-width:820px;margin:20px auto;display:grid;gap:12px}.money-row{padding:18px 20px;display:flex;justify-content:space-between;align-items:center;gap:20px}.money-main{display:flex;gap:18px;align-items:center}.money-main p{margin:6px 0 0}.money-sign{font-size:20px;font-weight:700;min-width:110px}.money-sign.income{color:#718f71}.money-sign.expense{color:#a46d6d}.money-actions{display:flex;gap:12px}.money-actions form{margin:0}.money-actions a,.money-actions button{border:0;background:none;color:var(--muted);text-decoration:none;cursor:pointer}.empty{padding:70px;text-align:center}.pager{max-width:820px;margin:20px auto;display:grid;grid-template-columns:1fr auto 1fr;border:0}.pager a:last-child{text-align:right}.pager span{color:var(--muted)}@media(max-width:650px){header{align-items:flex-start}.balance>strong{font-size:38px}.totals{display:grid;gap:5px}.money-row,.money-main{align-items:flex-start}.money-row{display:grid}.money-sign{min-width:auto}.money-actions{justify-content:flex-end}}
`);
}

export function piggyFormPage(categories, identity, defaults = {}, error = null) {
  const editing = !!defaults.id;
  const selectedDirection = defaults.direction || "income";
  const selectedCategory = defaults.category || categories[0]?.name || "";
  const occurred = formatLocalInput(defaults.occurredAt || new Date());
  const options = categories.map((category) => `<option value="${escapeHtml(category.name)}" ${selectedCategory === category.name ? "selected" : ""}>${escapeHtml(category.name)}</option>`).join("");
  return page(editing ? "编辑存钱罐流水" : "记一笔流水", `<div class="shell form-shell"><a class="back" href="/piggy">← 回到存钱罐</a><main class="panel editor"><p class="eyebrow">Eremia 的存钱罐</p><h1>${editing ? "重新整理这笔流水" : "记一笔流水"}</h1>
  ${error ? `<p class="error">${escapeHtml(error)}</p>` : ""}<form method="post" action="${editing ? `/piggy/${defaults.id}/edit` : "/piggy"}">${csrf(identity)}
  <label>方向<select name="direction"><option value="income" ${selectedDirection === "income" ? "selected" : ""}>收入</option><option value="expense" ${selectedDirection === "expense" ? "selected" : ""}>支出</option></select></label>
  <label>金额（人民币）<input name="amount" inputmode="decimal" pattern="\\d+(\\.\\d{1,2})?" required value="${escapeHtml(defaults.amountYuan || "")}" placeholder="例如 20.00"></label>
  <label>原因／备注<textarea name="reason" maxlength="500" required>${escapeHtml(defaults.reason || "")}</textarea></label>
  <label>分类<select name="category">${options}</select></label>
  <label>发生时间<input name="occurredAt" type="datetime-local" required value="${occurred}"></label>
  <button class="submit" type="submit">${editing ? "保存修改" : "放进存钱罐"}</button></form></main></div>`, `
.form-shell{max-width:760px}.back{display:inline-block;margin:20px 0;color:var(--muted);text-decoration:none}.editor{padding:30px}.eyebrow{color:var(--muted);font-size:12px;letter-spacing:.12em}.editor h1{margin:8px 0 24px}.editor label{display:block;margin-top:18px}.editor input,select,textarea{display:block;width:100%;margin-top:7px;padding:12px;border:1px solid var(--line);border-radius:10px;background:white}textarea{min-height:120px;resize:vertical}.submit{margin-top:24px;padding:12px 18px;border:0;border-radius:10px;background:#8d7568;color:#fff;font-weight:700;cursor:pointer}.error{color:#a04747}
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
    <form method="post" action="/oauth/authorize">${hidden}
    <label>小窝密码<input name="password" type="password" required autocomplete="current-password"></label>
    <button type="submit">允许连接</button></form></main>`, `
body{min-height:100vh;display:grid;place-items:center;padding:20px}.auth{max-width:460px;padding:34px}.auth h1{margin:8px 0 24px}
.auth input{display:block;width:100%;padding:12px;margin-top:8px;border-radius:10px;border:1px solid var(--line)}.auth button{width:100%;padding:12px;margin-top:14px;border:0;border-radius:10px;background:#8d7568;color:white;font-weight:700}.error{color:#a04747}
`);
}
