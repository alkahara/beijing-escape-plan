"use strict";
const $ = (s) => document.querySelector(s),
  esc = (v) =>
    String(v ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
const S = {
  user: null,
  records: [],
  cities: [],
  pages: [],
  page: "M1",
  city: "大同",
  trip: null,
  deck: 0,
  round: 0,
  selected: new Set(),
  busy: false,
  render: 0,
};
async function api(path, method = "GET", data) {
  const r = await fetch("/api/" + path, {
    method,
    headers: data ? { "Content-Type": "application/json" } : {},
    body: data ? JSON.stringify(data) : undefined,
  });
  const result = await r.json();
  if (!r.ok) {
    if (r.status === 401) {
      sessionStorage.setItem("bird-return", location.hash || "#M1");
      location.hash = "A3";
    }
    throw Error(result.error || "请求失败");
  }
  return result;
}
function toast(t) {
  $("#toast").textContent = t;
  $("#toast").style.display = "block";
  clearTimeout(S.toast);
  S.toast = setTimeout(() => ($("#toast").style.display = "none"), 4500);
}
function go(id) {
  location.hash = id;
}
function byKind(kind) {
  return S.records.filter((r) => r.kind === kind);
}
async function refresh() {
  if (S.user) S.records = (await api("records")).items;
  else S.records = [];
  window.birdSyncMaps?.();
}
function requireUser() {
  if (S.user) return true;
  sessionStorage.setItem("bird-return", location.hash);
  go("A3");
  toast("登录后可以保存到私人空间");
  return false;
}
async function create(kind, data, publish = false) {
  if (!requireUser()) {
    sessionStorage.setItem(
      "bird-pending-record",
      JSON.stringify({ kind, data, publish }),
    );
    return null;
  }
  const r = await api("records", "POST", { kind, data, publish });
  await refresh();
  return r;
}
async function update(r, data) {
  await api("records/" + r.id, "PATCH", { data });
  await refresh();
}
function currentTrip() {
  return S.records.find((r) => r.id === S.trip) || byKind("trip")[0];
}
function title(t, sub = "") {
  return `<div class="eyebrow">逐野 / ${esc(S.pages.find((g) => g.nodes.some((n) => n[0] === S.page))?.name.split(" · ")[0] || "旅行")}</div><h1>${esc(t)}</h1>${sub ? `<p class="lead">${esc(sub)}</p>` : ""}`;
}
function btn(text, action, args = "", cls = "") {
  return `<button type="button" class="${cls}" data-action="${action}" data-value="${esc(args)}">${esc(text)}</button>`;
}
function link(text, id) {
  return `<a href="#${id}">${esc(text)} ↗</a>`;
}
function artwork(i = 0) {
  return `<div class="art"><svg viewBox="0 0 400 180" aria-hidden="true"><circle cx="${280 + (i % 3) * 10}" cy="45" r="22" fill="#f2c75c"/><path d="M0 165L95 61L166 136L235 78L400 170Z" fill="${i % 2 ? "#85b7d4" : "#88a87d"}" stroke="#655447" stroke-width="2"/><path d="M55 46Q67 30 80 45Q93 29 107 43M145 33Q155 20 169 31Q181 19 194 29" stroke="#655447" fill="none" stroke-width="2"/><path d="M0 175Q100 155 200 170T400 165" fill="none" stroke="#655447" stroke-dasharray="5 5"/></svg></div>`;
}
function cityCards(cities) {
  return `<div class="grid">${cities.map((c, i) => `<article class="card">${artwork(i)}<small>${esc(c.zone)} / ${esc((c.tags || []).join(" · "))}</small><h3>${esc(c.name)}</h3><p>${esc(c.reason)}</p><div class="row">${btn("看看这里", "city", c.name)}${btn("♡ 心动", "favorite", c.name)}</div></article>`).join("")}</div>`;
}
function fieldsRecord(kind, extra = "") {
  return `<form class="form" data-form="record" data-kind="${kind}"><label>标题<input name="title" required maxlength="120" placeholder="给这一刻起个名字"></label><label>城市<select name="city">${S.cities.map((c) => `<option ${c.name === S.city ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></label><label>内容<textarea name="text" required maxlength="12000" placeholder="写下你想留下的事…"></textarea></label>${extra}<label>附上一张照片（可选，会压缩并移除附带的位置等元数据）<input name="image" type="file" accept="image/png,image/jpeg,image/webp"></label>${["letter", "bottle", "request", "activity", "relay"].includes(kind) ? '<label><input type="checkbox" name="publish"> 提交公开审核，审核通过前仅自己可见</label>' : ""}<button class="primary">保存${["letter", "bottle", "request", "activity", "relay"].includes(kind) ? "并按选择提交审核" : "到私人空间"}</button></form>`;
}
function recordCards(records) {
  return records.length
    ? `<div class="grid">${records.map((r) => `<article class="card">${r.data.image ? `<img class="record-image" src="${esc(safeImage(r.data.image))}" alt="${esc(r.data.title)}">` : ""}<small>${esc(r.data.city || "旅途")} · ${new Date(r.created * 1000).toLocaleDateString("zh-CN")} · ${r.visibility === "pending" ? "审核中" : r.visibility === "public" ? "公开" : "仅自己可见"}</small><h3>${esc(r.data.title || r.data.city)}</h3><p style="white-space:pre-wrap">${esc(r.data.text || "")}</p>${r.kind === "trip" ? btn("打开旅行", "trip", r.id) : ""}<div class="row">${r.kind !== "trip" ? btn("编辑", "edit-record", r.id) : ""}${["note", "artwork"].includes(r.kind) && r.data.image ? btn("自愿分享为出发灵感", "share-inspiration", r.id) : ""}${btn("删除", "delete", r.id, "danger")}</div></article>`).join("")}</div>`
    : '<div class="empty">这里还留着空白，等你愿意时再写下第一笔。</div>';
}
function safeImage(s) {
  return /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(s || "")
    ? s
    : "";
}
function formValues(form) {
  return Object.fromEntries(new FormData(form));
}
function onboarding() {
  return `${title("让飞鸟先认识你一点", "答案随时可以修改，也可以跳过。")}<form class="form" data-form="profile"><label>通常从哪里出发<input name="origin" value="${esc(S.user?.profile?.origin || "北京")}" required></label><label>一次旅行的预算<input name="budget" type="number" min="0" max="100000" value="${esc(S.user?.profile?.budget || 600)}"></label><label>你想怎样度过周末<select name="pace"><option>松弛</option><option>尽兴</option><option>少走路</option><option>摄影</option></select></label><label>最晚希望几点回家<input name="returnTime" type="time" value="20:00"></label><button class="primary">带着这些偏好开始</button> <a href="#M1">以后再说</a></form>`;
}
function intro() {
  return `<section class="intro"><svg class="flock" viewBox="0 0 700 100" aria-hidden="true">${[0, 1, 2, 3, 4].map((i) => `<path d="M${80 + i * 100} ${30 + (i % 2) * 20}q15 -18 30 0q15 -18 30 0"/>`).join("")}</svg><div class="lines" id="intro-lines"></div><div class="row">${btn("继续这段故事", "intro-next")}${link("跳过，去看看世界", "A2")}</div></section>`;
}
const introLines = [
  "周五下午，你有没有突然想过，",
  "如果今晚有一班火车，能不能去看海？",
  "周日早些回家，心里多一片旷野。",
  "轨道之外，生活之中。",
];
let introIndex = 0,
  introTimer;
function nextIntro() {
  clearTimeout(introTimer);
  const box = $("#intro-lines");
  if (!box) return;
  if (introIndex >= introLines.length) {
    localStorage.setItem("bird-intro", "1");
    go("A2");
    return;
  }
  box.querySelectorAll("p").forEach((p) => p.classList.add("old"));
  if (box.children.length > 1) box.firstChild.remove();
  const p = document.createElement("p");
  box.append(p);
  const text = introLines[introIndex++];
  let i = 0;
  function type() {
    if (!p.isConnected) return;
    p.textContent = text.slice(0, ++i);
    if (i < text.length)
      introTimer = setTimeout(
        type,
        matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 70,
      );
  }
  type();
}
function auth() {
  return `${title("把心动留在自己的世界", "注册后，收藏、行程和旅途记录会保存在本地服务中。")}<form class="form" data-form="auth"><label>用户名<input name="username" autocomplete="username" required minlength="2" maxlength="40"></label><label>密码<input type="password" name="password" autocomplete="current-password" required minlength="10" maxlength="200"></label><div class="row"><button class="primary" name="mode" value="login">登录</button><button name="mode" value="register">创建账号</button><a href="#M1">先逛逛</a></div></form>`;
}
function map() {
  return `${title(S.page === "A2" ? "世界比周末大一点" : "把心动放到地图上", S.page === "A2" ? "先看看，再决定什么时候出发。" : "102 个目的地，沿着自己的好奇心走。")}<div class="row between"><input id="city-search" aria-label="搜索目的地" placeholder="搜城市、古建、海边、美食…">${S.page === "A2" ? btn("开始我的旅行", "go", "A3", "primary") : btn("收好这些心动，去规划", "go", "P2", "primary")}</div><div class="map-layout"><iframe class="map-frame" src="/dev/index.html?bird=1" title="102城铁路旅行地图"></iframe><div class="city-list" id="city-list">${cityList(S.cities)}</div></div><small>地图与车次沿用已有研究资料，车次为 2026 年 11 月静态记录。</small>`;
}
function cityList(cs) {
  return (
    cs
      .map(
        (c) =>
          `<button data-action="city" data-value="${esc(c.name)}">${esc(c.name)}<small>${esc(c.score)} 分</small></button>`,
      )
      .join("") || "<p>没有符合的目的地，试试别的词。</p>"
  );
}
async function destination() {
  const r = await api("destination?city=" + encodeURIComponent(S.city)),
    d = r.destination,
    t = r.trains;
  return `${title(S.city, d.reason)}<div class="row">${btn("♡ 加入心动清单", "favorite", S.city, "primary")}${btn("从这里出发", "plan-city", S.city)}${btn("问问飞鸟", "ask", `想去${S.city}，如何安排一个松弛的周末？`)}</div><div class="grid"><article class="card"><h2>值得留意</h2><p>${esc(d.sights)}</p>${Object.entries(
    d.folk || {},
  )
    .map(
      ([k, v]) =>
        `<p><strong>${{ geo: "地理", history: "历史", food: "风味", culture: "文化", custom: "风俗" }[k] || k}</strong> ${esc(v)}</p>`,
    )
    .join(
      "",
    )}<p>接驳 ${esc(d.access_note)}</p></article><article class="card"><h2>表内车次参考</h2>${
    t.plans
      .filter((p) => p.available)
      .slice(0, 9)
      .map(
        (p) =>
          `<p><strong>${esc(p.train)} · ¥${esc(p.price_cny)}</strong><br>${esc(p.leg)}<br>${esc(p.origin)} ${esc(p.depart)} → ${esc(p.destination)} ${esc(p.arrive)}</p>`,
      )
      .join("") || "<p>资料中没有可确认的车次。</p>"
  }</article></div><div class="notice">${esc(t.disclaimer)}</div><details><summary>资料来源</summary>${(
    S.cities.find((c) => c.name === S.city)?.refs || []
  )
    .filter((r) => /^https?:\/\//.test(r[1]))
    .map(
      (r) =>
        `<p><a href="${esc(r[1])}" target="_blank" rel="noopener noreferrer">${esc(r[0])}</a></p>`,
    )
    .join("")}</details>`;
}
function discover() {
  return `${title("这个周末，想对什么心动？", "可以从一张图、一个问题，或一本书开始。")}<div class="row">${link("心动翻牌", "D2")}${link("旅行人格", "D3")}${link("带着问题出发", "D4")}${link("事件与愿望", "D5")}${link("带一本书", "D6")}</div>${cityCards([...S.cities].sort((a, b) => b.score - a.score).slice(0, 9))}`;
}
function deckCity() {
  const photos = S.inspirationPhotos || [];
  return photos.length
    ? S.cities.find((c) => c.name === photos[S.deck % photos.length].data.city)
    : S.cities[S.deck % S.cities.length];
}
function deck() {
  const c = deckCity(),
    photos = S.inspirationPhotos || [],
    photo = photos.length ? photos[S.deck % photos.length] : null;
  return `${title("凭感觉，选一处心动", photo ? "照片来自旅行者自愿公开的旅途记录，先凭感觉，再揭晓故事。" : "当前配手绘目的地图文卡；公开照片审核通过后，会进入这里。")}${S.user?.profile?.aesthetic ? `<div class="notice">${esc(S.user.profile.aesthetic.profile)}</div>` : ""}<article class="card deck">${photo ? `<div class="art"><img src="${esc(photo.data.image)}" alt="等待揭晓的真实旅途照片"></div><h2>一个人眼中的世界</h2><p>先凭感觉，再揭晓地点与故事。</p>` : artwork(S.deck) + `<h2>${esc(c.sights)}</h2><p>${esc(c.reason)}</p>`}<details><summary>揭晓这里的名字</summary>${esc(c.name)} ${photo ? esc(photo.data.text) : ""} ${btn("去地图看看", "city", c.name)}</details><div class="row">${btn("无感，下一张", "swipe", "no")}${btn("♡ 心动", "swipe", "yes", "primary")}${btn("★ 超爱", "swipe", "love")}</div><small>收藏 ${byKind("favorite").length} 个地方</small></article>`;
}
function personality() {
  return `${title("你的旅行，有自己的性格", "按此刻的偏好选择，结果可以随时改变。")}<form class="form" data-form="personality"><label>最想靠近哪种世界<select name="world"><option>山野与植物</option><option>街巷与早市</option><option>古建与历史</option><option>海风与日落</option><option>列车与远方</option><option>光影与照片</option><option>书店与城市</option><option>音乐与新体验</option></select></label><label>愿意怎样安排时间<select name="pace"><option>边走边决定</option><option>留下充分空白</option><option>先有大致计划</option></select></label><button class="primary">看看此刻的我</button></form><div id="personality-result"></div>`;
}
function explore() {
  return `${title("带着一个问题出发", "有些好奇不必有用，却值得走一趟。")}<form class="form" data-form="explore"><label>你想知道什么<textarea name="message" required placeholder="长城走到海边是什么样？"></textarea></label><label>参考画面（可选，会发送给 DeepSeek 分析）<input name="referenceImage" type="file" accept="image/png,image/jpeg,image/webp"></label><button class="primary">让飞鸟找找</button></form><div id="explore-result"></div>`;
}
function planForm() {
  return `${title("这一次，你想怎样出发？", "先说一个念头，具体安排可以慢慢来。")}<form class="form" data-form="plan"><label>给这次旅行起个名字<input name="title" required value="${esc(S.city)}的周末"></label><div class="row"><label>出发日期<input name="date" type="date" required></label><label>预算（元）<input name="budget" type="number" min="0" max="100000" value="${esc(S.user?.profile?.budget || 600)}" required></label></div><label>出发地<input name="origin" value="${esc(S.user?.profile?.origin || "北京")}"></label><label>最晚回家时间<input name="returnTime" type="time" value="20:00"></label><label>最想保留的体验<textarea name="text" placeholder="比如在海边一直待到日落…"></textarea></label><button class="primary">把心动放上拼贴板</button></form>`;
}
function getTripPriorities() {
  const id = currentTrip()?.id;
  if (S.priorityTrip !== id) {
    S.priorityTrip = id;
    S.priorities = { ...(currentTrip()?.data.priorities || {}) };
  }
  return S.priorities;
}
function collage() {
  const trip = currentTrip(),
    cities = byKind("favorite").map((r) => r.data.city),
    options = [...new Set([...(trip?.data.cities || []), ...cities, S.city])];
  return `${title("旅行拼贴板", ["凭感觉挑选", "收藏落到地图", "给心动做减法", "选一个旅行节奏"][S.round])}<div class="row steps">${["选照片与地点", "落到地图", "优先级", "安排路线"].map((x, i) => btn(`${i + 1} ${x}`, "round", i, i === S.round ? "on" : "")).join("")}</div>${S.round === 1 ? '<iframe class="map-frame" src="/dev/index.html?bird=1" title="规划地图"></iframe>' : ""}<div class="grid">${options.map((n, i) => `<article class="card">${artwork(i)}<h3>${esc(n)}</h3><label><input type="checkbox" data-select-city="${esc(n)}" ${S.selected.has(n) ? "checked" : ""}> 这次想去</label>${S.round >= 2 ? `<label>优先级 <select data-priority="${esc(n)}">${["非去不可", "很想去", "顺路", "下次"].map((level) => `<option ${level === (getTripPriorities()[n] || "很想去") ? "selected" : ""}>${level}</option>`).join("")}</select></label>` : ""}</article>`).join("")}</div><div class="row actions">${btn(S.round < 3 ? "下一步 →" : "比较四种路线 →", "collage-next", "", "primary")}${link("继续找地点", "M1")}</div>`;
}
function routeView() {
  const t = currentTrip();
  if (!t) return emptyTrip();
  return `${title("给旅行一个舒服的节奏", "这里生成的是地点顺序草稿，未核实当地交通，无法保证步行最短或完整预算。")}<div class="row">${["尽兴", "松弛", "少走路", "摄影"].map((x) => btn(x, "pace", x, t.data.pace === x ? "primary" : "")).join("")}</div><div class="timeline">${(t.data.cities || []).map((n, i) => `<article class="card"><small>地点 ${i + 1} · ${esc(t.data.priorities?.[n] || "很想去")}</small><h3>${esc(n)}</h3><div class="row">${btn("↑ 提前", "move", i + ":-1")}${btn("↓ 推后", "move", i + ":1")}${btn("查看交通", "city", n)}</div></article>`).join("")}<div class="card"><h3>给今天留一段空白</h3><p>不安排、不催促。这段时间属于你。</p></div></div><div class="notice">预算上限 ¥${esc(t.data.budget)}，住宿、门票与接驳尚未计入。最晚到家 ${esc(t.data.returnTime)}，需结合最新返程班次核验。</div>${btn("确认草稿，生成计划书", "confirm-trip", "", "primary")} ${btn("让飞鸟核对资料", "ask", `计划去${t.data.cities?.join("、")}，预算${t.data.budget}，最晚${t.data.returnTime}到家。请核对已有资料并指出需要确认的安排。`)}`;
}
function emptyTrip() {
  return `${title("这里还没有旅行计划")}<div class="empty">先说说你想怎样出发。${link("新建旅行", "P2")}</div>`;
}
function planBook() {
  const t = currentTrip();
  if (!t) return emptyTrip();
  return `${title(t.data.title, "准予出逃 · 旅行计划书")}<article class="card"><div class="eyebrow">${esc(t.data.date)} / ${esc(t.data.origin)}出发</div><h2>${esc((t.data.cities || []).join(" → "))}</h2><p>${esc(t.data.text)}</p><div class="budget">预算上限 ¥${esc(t.data.budget)}</div><p>旅行节奏 ${esc(t.data.pace || "松弛")} · 最晚到家 ${esc(t.data.returnTime)}</p><p>留白时段由你决定。</p>${window.birdPlanDetails ? window.birdPlanDetails(t) : ""}<h3>出发前核对</h3><p>最新往返车次与余票、住宿、接驳、开放时间、天气。</p><div class="checklist">${["身份证", "充电器", "常用药", "水杯", "雨具"].map((x) => `<label><input type="checkbox"> ${x}</label>`).join("")}</div></article><div class="row actions">${btn("开始这次旅行", "start-trip", "", "primary")}${btn("打印 / 保存 PDF", "print")}${btn("导出计划 JSON", "export-trip")}${link("修改安排", "P4")}</div>`;
}
function travelling() {
  const t = currentTrip();
  if (!t) return emptyTrip();
  return `${title("旅行正在发生", t.data.title)}<div class="notice">记得给回家后的生活留些力气。最晚到家目标 ${esc(t.data.returnTime)}，当前车次仍需实时确认。</div>${cityCards((t.data.cities || []).map((n) => S.cities.find((c) => c.name === n)).filter(Boolean))}<div class="row actions">${link("我改变主意了", "T2")}${link("旅途随手记", "T3")}${link("领一个观察主题", "E5")}${btn("平安归来，结束旅行", "finish-trip", "", "primary")}</div>`;
}
function memory() {
  return `${title("我曾经怎样生活", "每次出发，都可以成为一本自己的书。")}<div class="row">${link("照片与生命地图", "R2")}${link("回顾旅行", "R3")}${link("图文工作室", "R4")}${link("做份纪念品", "R5")}</div>${recordCards(S.records.filter((r) => ["trip", "note", "artwork", "review", "observation"].includes(r.kind)))}`;
}
const recordTypes = {
  D5: [
    "wish",
    "把愿望留给未来",
    "想看的花、想经历的事；当前支持保存愿望与日期，尚未接入实时活动源或提醒服务。",
  ],
  D6: ["book", "带一本书去远方", "记录你想随身携带的书名、作者与读书问题。"],
  P6: ["note", "同行筹备本", "先记下同伴的想法与分工，当前为个人筹备记录。"],
  T3: ["note", "旅途随手记", "不必写成游记，一句话、一张照片也值得留下。"],
  E2: [
    "activity",
    "发起一个公共邀请",
    "只选择公共场所，不写实时行踪和个人联系方式。",
  ],
  E3: [
    "letter",
    "陌生人的半封信",
    "匿名留下文字。公开内容提交审核，随时可以删除。",
  ],
  E4: ["request", "借你一双眼睛", "想请后来的人替你看看什么？"],
  E5: [
    "observation",
    "世界观察员",
    "收集五种蓝色，听两种时刻的声音，或写下自己的观察主题。",
  ],
  E6: ["relay", "照片接力", "为同一处地方，留下一张你眼中的照片。"],
  R2: [
    "note",
    "生命地图与时光相册",
    "记录在哪里感受到自由。当前按城市整理你的私人照片和文字。",
  ],
  R3: [
    "review",
    "平安归来",
    "今天最想留下哪个瞬间？实际花费多少？有哪些计划外的惊喜？",
  ],
  R4: [
    "artwork",
    "把记忆整理成作品",
    "写下最想保留的瞬间，附上照片。飞鸟可以根据你的真实记录协助整理。",
  ],
};
async function render() {
  const version = ++S.render;
  clearTimeout(introTimer);
  S.page = location.hash.slice(1).split("?")[0] || "M1";
  const found = S.pages.flatMap((g) => g.nodes).find((n) => n[0] === S.page);
  if (!found) {
    go("M1");
    return;
  }
  document.title = found[1] + " · 逐野";
  document
    .querySelectorAll("nav a")
    .forEach((a) =>
      a.classList.toggle(
        "active",
        S.pages
          .find((g) => g.home === a.hash.slice(1))
          ?.nodes.some((n) => n[0] === S.page) ||
          (a.hash === "#P1" && S.page.startsWith("T")),
      ),
    );
  $("#account").textContent = S.user?.username || "登录 / 我的";
  $("#app").innerHTML = '<div class="loading">飞鸟正在整理这一页…</div>';
  let content = "";
  try {
    if (["D1", "D2"].includes(S.page))
      S.inspirationPhotos = (await api("feed")).items.filter(
        (r) =>
          safeImage(r.data.image) &&
          S.cities.some((c) => c.name === r.data.city),
      );
    const feature = window.birdFeaturePage
      ? await window.birdFeaturePage(S.page)
      : null;
    if (feature !== null) {
      content = feature;
    } else
      switch (S.page) {
        case "A1":
          content = intro();
          break;
        case "A3":
          content = auth();
          break;
        case "A4":
          content = onboarding();
          break;
        case "A2":
        case "M1":
          content = map();
          break;
        case "M2":
        case "M3":
          content = await destination();
          break;
        case "D1":
          content = discover();
          break;
        case "D2":
          content = deck();
          break;
        case "D3":
          content = personality();
          break;
        case "D4":
          content = explore();
          break;
        case "P1":
          content =
            title(
              "收好心动，随时出发",
              "草稿不用急着完成，计划也可以随时改变。",
            ) +
            btn("新建一段旅行", "go", "P2", "primary") +
            recordCards(byKind("trip")) +
            '<h2 style="margin-top:35px">心动清单</h2>' +
            recordCards(byKind("favorite"));
          break;
        case "P2":
          content = planForm();
          break;
        case "P3":
          content = collage();
          break;
        case "P4":
          content = routeView();
          break;
        case "P5":
          content = planBook();
          break;
        case "T1":
          content = travelling();
          break;
        case "T2":
          content =
            title("我改变主意了", "先记下新的念头，再核对交通和返程底线。") +
            `<form class="form" data-form="detour"><label>想怎样改变<textarea name="text" required placeholder="想多去一个地方，或者提前回家…"></textarea></label><button class="primary">请飞鸟核对资料</button></form>`;
          break;
        case "R1":
          content = memory();
          break;
        case "E1": {
          const feed = (await api("feed")).items;
          content =
            title("与世界建立一点联结", "相遇自愿发生，也可以轻轻告别。") +
            `<div class="grid">${["E2", "E3", "E4", "E5", "E6"]
              .map((id) => {
                const n = S.pages
                  .flatMap((g) => g.nodes)
                  .find((n) => n[0] === id);
                return `<article class="card"><h3>${esc(n[1])}</h3>${link("进去看看", id)}</article>`;
              })
              .join(
                "",
              )}</div><h2 style="margin-top:30px">经过审核的公共来信</h2>` +
            (feed.length
              ? feed
                  .map(
                    (r) =>
                      `<article class="card"><h3>${esc(r.data.title)}</h3><p>${esc(r.data.text)}</p>${btn("举报", "report", r.id)}</article>`,
                  )
                  .join("")
              : '<div class="empty">暂时没有公开内容。你的私人记录始终由你自己决定。</div>');
          break;
        }
        case "G1":
          content =
            title("我的小世界") +
            (S.user
              ? `<p>${esc(S.user.username)}</p><div class="row">${link("修改旅行偏好", "A4")}${btn("导出全部私人记录", "export-all")}${btn("退出登录", "logout")}</div>`
              : link("登录或创建账号", "A3"));
          break;
        case "M4":
          content =
            title("出走口袋", "有些没有用的小东西，会把世界变得有趣。") +
            `<div class="grid">${[
              ["骰子，随机下车", "random", ""],
              ["观察卡", "go", "E5"],
              ["玻璃瓶与半封信", "go", "E3"],
              ["相机与本子", "go", "T3"],
              ["指南针，看地图", "go", "M1"],
              ["羽毛，留一段空白", "go", "P4"],
            ]
              .map(
                (x, i) =>
                  `<article class="card">${artwork(i)}${btn(...x)}</article>`,
              )
              .join("")}</div>`;
          break;
        case "R5":
          content =
            title("把旅途带回家", "生成一张属于这次旅行的纪念明信片。") +
            `<form class="form" data-form="souvenir"><label>城市<input name="city" value="${esc(S.city)}" required></label><label>想留下的话<textarea name="text" required></textarea></label><button class="primary">生成可下载明信片</button></form><div id="souvenir-result"></div>`;
          break;
        default: {
          const [kind, t, sub] = recordTypes[S.page];
          content =
            title(t, sub) +
            fieldsRecord(
              kind,
              S.page === "D5"
                ? '<label>期待日期<input name="date" type="date"></label>'
                : "",
            ) +
            recordCards(byKind(kind));
        }
      }
    if (version !== S.render) return;
    $("#app").innerHTML =
      (S.page === "A1" ? "" : `<a class="back" href="#M1">← 回到地图</a>`) +
      content +
      (S.page === "A1"
        ? ""
        : `<div class="actions">${found[3].map((e) => link(e[0], e[1])).join("")}</div>`);
    if (S.page === "A1") {
      introIndex = 0;
      nextIntro();
    }
    if (S.page === "M1" || S.page === "A2")
      $("#city-search").oninput = (e) => {
        $("#city-list").innerHTML = cityList(
          S.cities.filter((c) => JSON.stringify(c).includes(e.target.value)),
        );
      };
    window.scrollTo(0, 0);
    document.dispatchEvent(
      new CustomEvent("bird:render", { detail: { page: S.page } }),
    );
  } catch (e) {
    if (version === S.render)
      $("#app").innerHTML =
        title("这一页还没能打开") +
        `<div class="notice">${esc(e.message)}</div>`;
    toast(e.message);
  }
}
async function favorite(city) {
  if (byKind("favorite").some((r) => r.data.city === city)) {
    toast("已经在你的心动清单里了");
    return;
  }
  const r = await create("favorite", {
    title: city,
    city,
    text: S.cities.find((c) => c.name === city)?.reason || "",
  });
  if (r) toast("心动已收好");
}
document.addEventListener("change", (e) => {
  if (e.target.dataset.priority)
    getTripPriorities()[e.target.dataset.priority] = e.target.value;
  if (e.target.dataset.selectCity) {
    e.target.checked
      ? S.selected.add(e.target.dataset.selectCity)
      : S.selected.delete(e.target.dataset.selectCity);
  }
});
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-action]");
  if (!b) return;
  const a = b.dataset.action,
    v = b.dataset.value;
  b.disabled = true;
  try {
    switch (a) {
      case "go":
        go(v);
        break;
      case "intro-next":
        nextIntro();
        break;
      case "city":
        S.city = v;
        go(S.page === "M2" ? "M3" : "M2");
        if (["M2", "M3"].includes(S.page)) await render();
        break;
      case "favorite":
        await favorite(v);
        break;
      case "plan-city":
        S.selected.add(v);
        go("P2");
        break;
      case "swipe":
        if (v !== "no") {
          const name = deckCity().name;
          await favorite(name);
          S.likeSamples = [...(S.likeSamples || []), name].slice(-102);
        }
        S.deck++;
        if (S.deck % 20 === 0 && S.user) {
          toast("正在整理这几次选择中的心动偏好…");
          const portrait = await api("profile/aesthetic", "POST", {
            likes: S.likeSamples || [],
            seen: S.deck,
          });
          S.user.profile.aesthetic = portrait;
        }
        if (location.hash === "#D2") await render();
        break;
      case "round":
        S.round = Number(v);
        await render();
        break;
      case "collage-next": {
        if (S.round < 3) {
          S.round++;
          await render();
          break;
        }
        const t = currentTrip();
        if (!t) {
          go("P2");
          break;
        }
        const priorities = { ...getTripPriorities() };
        document
          .querySelectorAll("[data-priority]")
          .forEach((s) => (priorities[s.dataset.priority] = s.value));
        const cities = [...S.selected].filter((n) => priorities[n] !== "下次");
        if (!cities.length) throw Error("请至少选择一个这次想去的地方");
        await update(t, { ...t.data, cities, priorities });
        go("P4");
        break;
      }
      case "pace": {
        const t = currentTrip();
        if (t) {
          await update(t, { ...t.data, pace: v });
          await render();
        }
        break;
      }
      case "move": {
        const t = currentTrip(),
          [i, d] = v.split(":").map(Number),
          cs = [...t.data.cities],
          j = i + d;
        if (j >= 0 && j < cs.length) {
          [cs[i], cs[j]] = [cs[j], cs[i]];
          await update(t, { ...t.data, cities: cs });
          await render();
        }
        break;
      }
      case "confirm-trip": {
        const t = currentTrip();
        if (window.birdConfirmTrip) await window.birdConfirmTrip(t);
        else await update(t, { ...t.data, status: "planned" });
        go("P5");
        break;
      }
      case "start-trip": {
        const t = currentTrip();
        await update(t, {
          ...t.data,
          status: "travelling",
          startedAt: new Date().toISOString(),
        });
        go("T1");
        break;
      }
      case "finish-trip": {
        const t = currentTrip();
        await update(t, {
          ...t.data,
          status: "completed",
          endedAt: new Date().toISOString(),
        });
        go("R3");
        break;
      }
      case "trip":
        S.trip = v;
        S.selected = new Set(currentTrip()?.data.cities || []);
        go(currentTrip()?.data.status === "travelling" ? "T1" : "P5");
        break;
      case "delete":
        if (confirm("删除这条记录？删除后无法恢复。")) {
          await api("records/" + v, "DELETE");
          await refresh();
          await render();
        }
        break;
      case "print":
        window.print();
        break;
      case "export-trip":
        download(
          "旅行计划.json",
          JSON.stringify(currentTrip()?.data, null, 2),
          "application/json",
        );
        break;
      case "export-all":
        download(
          "逐野-私人记录.json",
          JSON.stringify(S.records, null, 2),
          "application/json",
        );
        break;
      case "logout":
        await api("auth/logout", "POST", {});
        S.user = null;
        S.records = [];
        go("M1");
        break;
      case "ask":
        await openAgent();
        $("#chat-input").value = v;
        break;
      case "random":
        S.city = S.cities[Math.floor(Math.random() * S.cities.length)].name;
        go("M2");
        break;
      case "report": {
        const reason = prompt("请描述举报原因");
        if (reason) {
          await api("reports", "POST", { record_id: v, reason });
          toast("举报已记录，等待审核");
        }
        break;
      }
    }
  } catch (err) {
    toast(err.message);
  } finally {
    b.disabled = false;
  }
});
async function readImage(file) {
  if (!file?.size) return "";
  if (file.size > 20 * 1024 * 1024) throw Error("请选择20MB以内的照片");
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type))
    throw Error("仅支持PNG、JPEG或WebP照片");
  const raw = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(Error("照片读取失败"));
    reader.readAsDataURL(file);
  });
  const image = new Image();
  image.src = raw;
  await image.decode();
  const canvas = document.createElement("canvas"),
    scale = Math.min(1, 1600 / image.width, 1600 / image.height);
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
  let result = canvas.toDataURL("image/webp", 0.82);
  if (result.length > 1200000) result = canvas.toDataURL("image/webp", 0.55);
  if (result.length > 1200000)
    throw Error("这张照片压缩后仍然较大，请裁小后重试");
  return result;
}
document.addEventListener("submit", async (e) => {
  const f = e.target;
  if (!f.dataset.form) return;
  e.preventDefault();
  const type = f.dataset.form,
    v = formValues(f),
    submit = e.submitter;
  if (submit) submit.disabled = true;
  try {
    switch (type) {
      case "auth": {
        const mode = submit?.value || "login";
        await api("auth/" + mode, "POST", v);
        S.user = (await api("me")).user;
        await refresh();
        let pendingTrip = false;
        const returnUrl = sessionStorage.getItem('bird-return-url');
        if (returnUrl && /^\/dev\/journey\//.test(returnUrl)) {
          sessionStorage.removeItem('bird-return-url');
          location.href = returnUrl;
          return;
        }
        const pendingRaw = sessionStorage.getItem("bird-pending-record");
        if (pendingRaw) {
          const pending = JSON.parse(pendingRaw),
            saved = await api("records", "POST", pending);
          sessionStorage.removeItem("bird-pending-record");
          await refresh();
          if (pending.kind === "trip") {
            S.trip = saved.id;
            S.selected = new Set(pending.data.cities || []);
            pendingTrip = true;
          }
        }
        go(
          mode === "register"
            ? "A4"
            : pendingTrip
              ? "P3"
              : sessionStorage.getItem("bird-return")?.slice(1) || "M1",
        );
        sessionStorage.removeItem("bird-return");
        break;
      }
      case "profile":
        if (!requireUser()) break;
        await api("me", "PATCH", { ...S.user.profile, ...v });
        S.user = (await api("me")).user;
        go("M1");
        break;
      case "record": {
        const image = await readImage(v.image);
        delete v.image;
        const r = await create(
          f.dataset.kind,
          { ...v, image, tripId: currentTrip()?.id },
          v.publish === "on",
        );
        if (r) {
          toast(
            r.visibility === "pending"
              ? "已提交审核，当前仅自己可见"
              : "已保存在私人空间",
          );
          await render();
        }
        break;
      }
      case "plan": {
        const cities = [...S.selected];
        if (!cities.length) cities.push(S.city);
        const r = await create("trip", {
          ...v,
          cities,
          status: "draft",
          pace: S.user?.profile?.pace || "松弛",
        });
        if (r) {
          S.trip = r.id;
          S.selected = new Set(cities);
          S.round = 0;
          go("P3");
        }
        break;
      }
      case "personality": {
        const names = [
            "荒野观察家",
            "人间烟火派",
            "时间考古者",
            "浪漫流浪者",
            "铁路漫游者",
            "光影收藏家",
            "城市阅读者",
            "快乐体验派",
          ],
          i = f.elements.world.selectedIndex;
        $("#personality-result").innerHTML =
          `<div class="card"><h2>${names[i]}</h2><p>这是依据你本次选择生成的趣味标签。${esc(v.world)}，${esc(v.pace)}。</p>${link("带着这份心动出发", "D2")}</div>`;
        if (S.user) {
          await api("me", "PATCH", { ...S.user.profile, persona: names[i] });
          S.user = (await api("me")).user;
        }
        break;
      }
      case "explore": {
        if (!requireUser()) break;
        const r = v.referenceImage?.size
          ? await api("agent/vision", "POST", {
              message: "请帮我找资料库中与这幅画面相似的旅行地点。" + v.message,
              image: await readImage(v.referenceImage),
            })
          : await api("agent/chat", "POST", { message: v.message, cities: [] });
        $("#explore-result").innerHTML =
          `<article class="card" style="white-space:pre-wrap">${esc(r.answer)}</article>` +
          cityCards(
            r.evidence
              .map((x) => S.cities.find((c) => c.name === x.destination.city))
              .filter(Boolean),
          );
        break;
      }
      case "detour":
        await openAgent();
        $("#chat-input").value =
          `我现在的计划是${currentTrip()?.data.cities?.join("、") || S.city}，最晚${currentTrip()?.data.returnTime || "20:00"}到家。我想${v.text}。请说明资料中能确认什么，不能确认什么。`;
        break;
      case "souvenir": {
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="650"><rect width="1000" height="650" fill="#FAF6E9"/><circle cx="780" cy="130" r="50" fill="#F2C75C"/><path d="M0 550L200 230L400 450L610 220L1000 550" fill="#88A87D" stroke="#655447" stroke-width="4"/><text x="70" y="100" font-size="35" fill="#655447">逐野 · ${esc(v.city)}</text><foreignObject x="70" y="135" width="650" height="180"><div xmlns="http://www.w3.org/1999/xhtml" style="font:26px serif;color:#655447;overflow-wrap:anywhere">${esc(v.text)}</div></foreignObject><text x="70" y="610" font-size="22" fill="#655447">轨道之外，生活之中 · ${new Date().toLocaleDateString("zh-CN")}</text></svg>`;
        download("逐野明信片.svg", svg, "image/svg+xml");
        toast("明信片已生成");
        break;
      }
    }
  } catch (err) {
    toast(err.message);
  } finally {
    if (submit) submit.disabled = false;
  }
});
function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type })),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function openAgent() {
  if (!requireUser()) return;
  const d = $("#agent");
  if (!d.open) d.showModal();
  const result = await api("agent/messages");
  $("#messages").innerHTML =
    result.items
      .map(
        (m) =>
          `<div class="message ${m.role === "user" ? "user" : ""}">${esc(m.content)}</div>`,
      )
      .join("") ||
    '<div class="message">我是飞鸟。你想去哪里，或者有什么好奇的问题？</div>';
  $("#messages").scrollTop = $("#messages").scrollHeight;
}
$("#agent-toggle").onclick = () => openAgent().catch((e) => toast(e.message));
$("#agent-close").onclick = () => $("#agent").close();
$("#account").onclick = () => go(S.user ? "G1" : "A3");
$("#chat-form").onsubmit = async (e) => {
  e.preventDefault();
  if (S.busy) return;
  const input = $("#chat-input"),
    message = input.value.trim();
  if (!message) return;
  S.busy = true;
  const button = e.target.querySelector("button");
  button.disabled = true;
  $("#messages").insertAdjacentHTML(
    "beforeend",
    `<div class="message user">${esc(message)}</div>`,
  );
  input.value = "";
  const pending = document.createElement("div");
  pending.className = "message";
  pending.textContent = "飞鸟正在查找资料…";
  $("#messages").append(pending);
  try {
    const t = currentTrip();
    const r = await api("agent/chat", "POST", {
      message,
      cities: t?.data.cities || [S.city],
    });
    pending.innerHTML =
      esc(r.answer) +
      `<details><summary>查看工具查询与资料</summary>${r.trace.map((t) => esc(t.tool + " · " + t.city)).join("<br>")}</details>`;
    $("#agent-mode").textContent =
      r.mode === "model"
        ? "模型已连接 · 资料辅助回答"
        : "本地资料检索 · 未连接语言模型";
  } catch (err) {
    pending.textContent = err.message;
    input.value = message;
  } finally {
    S.busy = false;
    button.disabled = false;
    $("#messages").scrollTop = $("#messages").scrollHeight;
  }
};
window.addEventListener("hashchange", render);
(async () => {
  try {
    const [catalog, groups, me, health] = await Promise.all([
      api("cities"),
      fetch("/dev/bird/pages.json").then((r) => r.json()),
      api("me"),
      api("health"),
    ]);
    S.cities = catalog.entries;
    S.pages = groups;
    S.user = me.user;
    $("#agent-mode").textContent =
      health.agent === "model" ? "DeepSeek 已配置" : "本地资料检索";
    await refresh();
    if (!location.hash)
      location.hash = localStorage.getItem("bird-intro") ? "M1" : "A1";
    else await render();
  } catch (err) {
    $("#app").innerHTML =
      `<div class="notice">${esc(err.message)}。请通过项目后端启动本页面。</div>`;
  }
})();
