"use strict";
const F = {
  room: null,
  rooms: [],
  compare: null,
  albumCity: "",
  draft: "",
  generatedImage: "",
  roomTimer: null,
};
function fbutton(text, action, value = "", cls = "") {
  return `<button type="button" class="${cls}" data-feature="${action}" data-value="${esc(value)}">${esc(text)}</button>`;
}
function tripChooser() {
  return `<label>选择这次旅行<select name="trip_id">${byKind("trip")
    .map(
      (t) =>
        `<option value="${t.id}" ${t.id === currentTrip()?.id ? "selected" : ""}>${esc(t.data.title)}</option>`,
    )
    .join("")}</select></label>`;
}
async function comparisonPage() {
  const t = currentTrip();
  if (!t) return emptyTrip();
  if (F.costTrip !== t.id) {
    F.costTrip = t.id;
    S.planCosts = {};
  }
  const inputs = { ...t.data, ...S.planCosts };
  const result = await api("planning/compare", "POST", inputs);
  F.compare = result;
  return `${title("选一种属于你的旅行节奏", "用历史交通资料与自己填写的费用，比较几种安排。")}<form class="form cost-form" data-feature-form="costs"><div class="row">${[
    ["lodging", "住宿预算"],
    ["food", "餐饮预算"],
    ["localTransport", "当地交通"],
    ["tickets", "门票预算"],
    ["reserve", "快乐备用金"],
  ]
    .map(
      ([k, n]) =>
        `<label>${n}<input name="${k}" type="number" min="0" max="100000" value="${esc(inputs[k] || 0)}"></label>`,
    )
    .join(
      "",
    )}<label>到站后返家缓冲（分钟）<input name="homeBuffer" type="number" min="0" max="360" value="${esc(inputs.homeBuffer ?? 60)}"></label></div><button>重新核算</button></form><div class="grid route-grid">${result.variants.map((v, i) => `<article class="card ${t.data.pace === v.name ? "selected" : ""}"><h2>${v.name}</h2><p>${esc(v.cities.join(" → "))}</p><p>留白 ${v.blankMinutes} 分钟</p><small>城市代表点往返直线约 ${v.distanceKm} km</small><div class="budget">¥${v.estimatedCost.toFixed(2)}</div><small>历史铁路 ¥${v.railCost.toFixed(2)} ＋ 自填支出</small><p>预算余量 ¥${v.remaining.toFixed(2)}</p>${v.returnTrain ? `<p>表内返程 ${esc(v.returnTrain.train)}<br>${esc(v.returnTrain.depart)} → ${esc(v.returnTrain.arrive)}<br>到站后预留 ${v.homeBuffer} 分钟回家</p>` : "<p>未找到符合返家时间的历史返程记录</p>"}<details><summary>待确认的安排</summary>${v.warnings.map((x) => `<p>${esc(x)}</p>`).join("")}</details><div class="row">${fbutton("采用这版安排", "choose-route", i, t.data.pace === v.name ? "primary" : "")}</div></article>`).join("")}</div><h2 style="margin-top:30px">按自己的顺序走</h2><p class="muted">可以拖动地点，也可以用上下按钮调整；修改后重新核对费用与历史返程。</p><div class="manual-route">${t.data.cities.map((city, i) => `<div class="trip-item" draggable="true" data-route-index="${i}"><span>⠿ ${esc(city)}</span><div class="row">${fbutton("上移", "manual-step", i + ":-1")}${fbutton("下移", "manual-step", i + ":1")}</div></div>`).join("")}</div><div class="notice">${esc(result.disclaimer)}\n${esc(result.distanceNote)}</div><div class="row">${btn("确认草稿，生成计划书", "confirm-trip", "", "primary")}${link("返回拼贴板取舍", "P3")}</div>`;
}
async function roomPage() {
  if (!S.user) return title("一起筹备这次旅行") + link("登录后加入同伴", "A3");
  F.rooms = (await api("rooms")).items;
  let room =
    F.rooms.find((r) => r.id === F.room?.id) ||
    F.rooms.find((r) => r.tripId === currentTrip()?.id);
  F.room = room;
  let html = title(
    "从决定出发那天，旅行就开始了",
    "一起挑地点、贴想法、投票和认领小事。只有通过邀请加入的同伴可以查看。",
  );
  html += `<div class="grid"><form class="card form" data-feature-form="create-room"><h3>为我的旅行开一个筹备室</h3>${tripChooser()}<button class="primary">创建／打开筹备室</button></form><form class="card form" data-feature-form="join-room"><h3>加入同伴</h3><label>同伴发来的邀请码<input name="token" required autocomplete="off"></label><button>自愿加入</button></form></div>`;
  if (F.rooms.length)
    html += `<div class="row actions">${F.rooms.map((r) => fbutton(byKind("trip").find((t) => t.id === r.tripId)?.data.title || "同行筹备室", "open-room", r.id, r.id === room?.id ? "primary" : "")).join("")}</div>`;
  if (!room) return html;
  const trip = byKind("trip").find((t) => t.id === room.tripId);
  html += `<section class="card room-board"><div class="row between"><h2>${esc(trip?.data.title || "同行筹备室")}</h2>${fbutton("刷新同伴的更新", "refresh-room")}</div><p>同伴 ${room.members.map((n) => `<span class="tag">${esc(n)}</span>`).join("")}</p><div class="row">${room.owner ? fbutton("生成24小时邀请码", "invite-room") : ""}${fbutton(room.owner ? "关闭筹备室" : "退出筹备室", "leave-room", "", "danger")}</div><div id="room-invite" class="notice" hidden></div><h3>这次想去哪里</h3><div class="row">${[...new Set([...(trip?.data.cities || []), ...byKind("favorite").map((x) => x.data.city)])].map((n) => fbutton(`${room.myVotes.includes(n) ? "♥" : "♡"} ${n} · ${room.votes.find((v) => v.city === n)?.count || 0} 票`, "room-vote", n, room.myVotes.includes(n) ? "primary" : "")).join("")}</div><h3 style="margin-top:25px">分工卡</h3>${room.tasks.map((t) => `<div class="trip-item"><div><strong>${esc(t.title)}</strong><br><small>${t.done ? "已完成" : t.claimName ? "由 " + esc(t.claimName) + " 认领" : "等待一位自愿的同伴"}</small></div>${!t.claimName ? fbutton("我来做", "claim-task", t.id) : t.mine ? fbutton(t.done ? "重新打开" : "完成", "complete-task", t.id) : ""}</div>`).join("") || '<p class="muted">还没有需要认领的小事。</p>'}<form class="form" data-feature-form="room-task"><label>添加分工<input name="title" required maxlength="150" placeholder="例如，交通部长核对最新返程车次"></label><button>贴一张分工卡</button></form><h3 style="margin-top:25px">同伴的想法</h3><form class="form" data-feature-form="room-comment"><label>贴一张留言<textarea name="text" required maxlength="3000"></textarea></label><button>贴上去</button></form>${room.comments.map((c) => `<div class="notice"><strong>${esc(c.name)}</strong> ${esc(c.text)}</div>`).join("")}</section>`;
  return html;
}
function albumPage() {
  const notes = S.records.filter(
      (r) => r.data.image && safeImage(r.data.image),
    ),
    moments = byKind("note").filter((r) => !r.data.image && r.data.text),
    cities = [...new Set([...notes, ...moments].map((r) => r.data.city))];
  const photos = F.albumCity
    ? notes.filter((r) => r.data.city === F.albumCity)
    : notes;
  return `${title("那些让我感受到生活的地方", "从城市走进照片，翻看同一个地方的不同时刻。照片与情感标记仅自己可见。")}<div class="row">${fbutton("全部城市", "album-city", "", !F.albumCity ? "primary" : "")}${cities.map((c) => fbutton(c, "album-city", c, F.albumCity === c ? "primary" : "")).join("")}</div>${photoMap(cities)}${moments.length ? recordCards(moments.filter((r) => !F.albumCity || r.data.city === F.albumCity)) : ""}${photos.length ? `<div class="grid">${photos.map((p) => `<article class="card"><img class="record-image" src="${esc(p.data.image)}" alt="${esc(p.data.title)}"><small>${esc(p.data.city)} · ${new Date(p.created * 1000).toLocaleDateString("zh-CN")}</small><h3>${esc(p.data.title)}</h3><p>${esc(p.data.text)}</p>${p.data.feeling ? `<span class="tag">${esc(p.data.feeling)}</span>` : ""}</article>`).join("")}</div>` : '<div class="empty">还没有旅途照片。去随手记留下一张吧。' + link("记录这一刻", "T3") + "</div>"}${F.albumCity && photos.length >= 2 ? `<h2 style="margin-top:25px">两个时刻，对照着看</h2><div class="photo-compare"><img src="${esc(photos[0].data.image)}" alt="较新的照片"><img class="compare-top" src="${esc(photos[photos.length - 1].data.image)}" alt="较早的照片" style="clip-path:inset(0 50% 0 0)"></div><label>移动查看两个时刻<input type="range" min="0" max="100" value="50" data-feature-slider="compare"></label>` : ""}`;
}
function photoMap(cities) {
  const points = cities
    .map((n) => S.cities.find((c) => c.name === n))
    .filter(Boolean);
  if (!points.length) return "";
  const all = points.map((c) => c.coords),
    minX = Math.min(...all.map((c) => c[0])) - 1,
    maxX = Math.max(...all.map((c) => c[0])) + 1,
    minY = Math.min(...all.map((c) => c[1])) - 1,
    maxY = Math.max(...all.map((c) => c[1])) + 1;
  return `<div class="memory-map"><svg viewBox="0 0 700 260" role="img" aria-label="私人照片的城市分布示意">${points
    .map((c) => {
      const x = 50 + (600 * (c.coords[0] - minX)) / (maxX - minX),
        y = 220 - (180 * (c.coords[1] - minY)) / (maxY - minY);
      return `<circle cx="${x}" cy="${y}" r="7" fill="#88a87d" stroke="#655447"/><text x="${x}" y="${y - 15}" text-anchor="middle" fill="#433e33" font-size="14">${esc(c.name)}</text>`;
    })
    .join(
      "",
    )}</svg><small>城市代表位置示意，照片未附加实时位置。</small></div>`;
}
function journalPage() {
  if (F.draftTrip !== currentTrip()?.id) {
    F.draftTrip = currentTrip()?.id;
    F.draft = "";
  }
  return `${title("把记忆整理成自己的作品", "先回答三个问题，再根据实际记录整理。生成的草稿可以自由改写。")}<form class="form" data-feature-form="journal">${tripChooser()}<label>最想保留哪个瞬间<textarea name="moment" placeholder="例如，我在城墙边坐了一会儿"></textarea></label><label>最重要的照片，记录了什么<textarea name="photo"></textarea></label><label>如果只能留下一个记忆，会是什么<textarea name="memory"></textarea></label><label><input type="checkbox" name="use_model" checked> 请 DeepSeek 协助整理，只依据本次真实记录</label><button class="primary">从真实记录整理草稿</button></form><form class="form" data-feature-form="save-journal"><label>游记草稿<textarea name="text" id="journal-draft" required style="min-height:260px">${esc(F.draft)}</textarea></label><button>编辑完成，存入私人图书馆</button>${fbutton("请飞鸟帮助润色", "polish-journal")}</form><h2 style="margin-top:35px">照片拼图工作室</h2><form class="form" data-feature-form="collage"><label>选择版式<select name="columns">${[
    [2, 1, "双列方形"],
    [3, 1, "九宫格"],
    [1, 1, "单列方形"],
    [2, 1.5, "双列横幅"],
    [3, 1.5, "三列横幅"],
    [1, 1.5, "横幅故事"],
    [2, 0.75, "双列拍立得"],
    [3, 0.75, "三列竖幅"],
    [1, 0.75, "竖版故事"],
  ]
    .map(
      ([cols, ratio, name]) =>
        `<option value="${cols}|${ratio}">${name}</option>`,
    )
    .join("")}</select></label><div class="checklist">${
    S.records
      .filter((r) => safeImage(r.data.image))
      .map(
        (r) =>
          `<label><input type="checkbox" name="photo" value="${r.id}"> ${esc(r.data.title || r.data.city)}</label>`,
      )
      .join("") || '<p class="muted">先在旅途随手记里上传照片。</p>'
  }</div><button>生成拼图并下载</button></form>${F.generatedImage ? `<img class="record-image" src="${F.generatedImage}" alt="刚刚生成的旅行拼图">` : ""}`;
}
function detourPage() {
  const t = currentTrip();
  if (!t) return emptyTrip();
  return `${title("我改变主意了", "调整前先看历史返程资料、预算和需要确认的部分。")}<form class="form" data-feature-form="detour"><label>想换成哪个城市<select name="city">${S.cities.map((c) => `<option ${c.name === S.city ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></label><label>调整方式<select name="mode"><option value="add">增加一段支线</option><option value="replace">改去这里</option><option value="home">提前回家，保留当前城市</option></select></label><label>最晚回家时间<input name="returnTime" type="time" value="${esc(t.data.returnTime || "20:00")}"></label><button class="primary">核对调整后的安排</button></form><div id="detour-result"></div>`;
}
window.birdFeaturePage = async (page) => {
  if (page === "P4") return await comparisonPage();
  if (page === "P6") return await roomPage();
  if (page === "R2") return albumPage();
  if (page === "R4") return journalPage();
  if (page === "T2") return detourPage();
  if (page === "P5" && currentTrip()?.data.secret) return sealedPlan();
  if (page === "D6") return await readingPage();
  if (page === "R3") return reviewPage();
  if (["E1", "E2", "E3", "E4", "E6"].includes(page))
    return await socialPage(page);
  return null;
};
async function roomAction(action, data = {}) {
  if (!F.room) throw Error("请先打开筹备室");
  F.room = await api("rooms/" + F.room.id + "/" + action, "POST", {
    version: F.room.version,
    ...data,
  });
  await render();
}
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-feature]");
  if (!b) return;
  e.preventDefault();
  const a = b.dataset.feature,
    v = b.dataset.value;
  b.disabled = true;
  try {
    switch (a) {
      case "seal-plan":
      case "reveal-plan": {
        const t = currentTrip();
        await update(t, { ...t.data, secret: a === "seal-plan" });
        await render();
        break;
      }
      case "apply-detour": {
        const t = currentTrip();
        if (!F.detour) break;
        await update(t, {
          ...F.detour,
          changeCount: (Number(t.data.changeCount) || 0) + 1,
        });
        F.detour = null;
        go("T1");
        break;
      }
      case "choose-route": {
        const t = currentTrip(),
          variant = F.compare.variants[Number(v)];
        await update(t, {
          ...t.data,
          ...S.planCosts,
          cities: variant.cities,
          pace: variant.name,
          manualOrder: false,
          planAnalysis: variant,
        });
        toast("已保存这版安排");
        await render();
        break;
      }
      case "album-city":
        F.albumCity = v;
        await render();
        break;
      case "open-room":
        F.room = F.rooms.find((r) => r.id === v);
        await render();
        break;
      case "refresh-room":
        await refresh();
        await render();
        toast("已同步同伴的更新");
        break;
      case "invite-room": {
        const r = await api("rooms/" + F.room.id + "/invite", "POST", {});
        $("#room-invite").hidden = false;
        $("#room-invite").textContent = "邀请码（24小时内有效） " + r.token;
        break;
      }
      case "leave-room":
        if (
          confirm(
            F.room.owner
              ? "关闭后同伴将无法进入筹备室，旅行计划会保留。继续吗？"
              : "确定退出这个筹备室？",
          )
        ) {
          await roomAction("leave");
          F.room = null;
          await refresh();
          await render();
        }
        break;
      case "room-vote":
        await roomAction("vote", {
          city: v,
          selected: !F.room.myVotes.includes(v),
        });
        break;
      case "claim-task":
        await roomAction("task", { id: v, claim: true });
        break;
      case "complete-task":
        await roomAction("task", {
          id: v,
          done: !F.room.tasks.find((t) => t.id === v)?.done,
        });
        break;
      case "polish-journal": {
        const text = $("#journal-draft")?.value;
        if (!text) throw Error("先生成或写下一段真实记录");
        await openAgent();
        $("#chat-input").value =
          "请只润色以下真实记录，不添加任何地点、事件或感受，也不要查询外部资料。\n" +
          text;
        break;
      }
    }
  } catch (err) {
    toast(err.message);
    if (/刷新/.test(err.message)) await render();
  } finally {
    b.disabled = false;
  }
});
document.addEventListener("input", (e) => {
  if (e.target.dataset.featureSlider === "compare") {
    const image = $(".compare-top");
    if (image) image.style.clipPath = `inset(0 ${100 - e.target.value}% 0 0)`;
  }
});
document.addEventListener("submit", async (e) => {
  const f = e.target;
  if (!f.dataset.featureForm) return;
  e.preventDefault();
  const v = formValues(f),
    button = e.submitter;
  if (button) button.disabled = true;
  try {
    switch (f.dataset.featureForm) {
      case "detour": {
        const t = currentTrip(),
          cities =
            v.mode === "replace"
              ? [v.city]
              : v.mode === "home"
                ? [t.data.cities[0]]
                : [...new Set([...t.data.cities, v.city])];
        const result = await api("planning/compare", "POST", {
          ...t.data,
          cities,
          returnTime: v.returnTime,
        });
        F.detour = { ...t.data, cities, returnTime: v.returnTime };
        const a = result.variants[0];
        $("#detour-result").innerHTML =
          `<article class="card"><h2>${esc(cities.join(" → "))}</h2><p>已知及自填费用 ¥${a.estimatedCost}，预算余量 ¥${a.remaining}</p>${a.warnings.map((x) => `<p>${esc(x)}</p>`).join("")}<p>表内满足返家底线的方案 ${a.returnCandidates} 条</p>${fbutton("保留这些待核实项，接受新安排", "apply-detour", "", "primary")}</article>`;
        break;
      }
      case "costs":
        S.planCosts = v;
        await render();
        break;
      case "create-room":
        F.room = await api("rooms", "POST", v);
        await refresh();
        await render();
        break;
      case "join-room":
        F.room = await api("rooms/join", "POST", v);
        S.trip = F.room.tripId;
        await refresh();
        await render();
        break;
      case "room-task":
        await roomAction("task", v);
        break;
      case "room-comment":
        await roomAction("comment", v);
        break;
      case "journal": {
        const draft = await api("journal/draft", "POST", {
          ...v,
          use_model: v.use_model === "on",
        });
        F.draft = draft.text;
        $("#journal-draft").value = draft.text;
        toast(`已整理 ${draft.sources} 条实际记录，可继续编辑`);
        break;
      }
      case "save-journal": {
        const r = await create("artwork", {
          title: currentTrip()?.data.title + " · 游记",
          city: S.city,
          text: v.text,
          tripId: currentTrip()?.id,
        });
        if (r) {
          toast("游记已存入私人图书馆");
          go("R1");
        }
        break;
      }
      case "collage": {
        const ids = new FormData(f).getAll("photo");
        if (!ids.length) throw Error("请至少选择一张自己的照片");
        if (ids.length > 9) throw Error("一次最多选择9张照片");
        const photos = ids.map((id) => S.records.find((r) => r.id === id)),
          layout = v.columns.split("|").map(Number),
          columns = layout[0],
          aspect = layout[1],
          w = 1200,
          gap = 26,
          cell = (w - gap * (columns + 1)) / columns,
          photoHeight = cell / aspect,
          rows = Math.ceil(photos.length / columns),
          canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = rows * (photoHeight + 70) + gap * 2;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#faf6e9";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        for (let i = 0; i < photos.length; i++) {
          const image = new Image();
          image.src = safeImage(photos[i].data.image);
          await image.decode();
          const x = gap + (i % columns) * (cell + gap),
            y = gap + Math.floor(i / columns) * (photoHeight + 70),
            ratio = Math.max(cell / image.width, photoHeight / image.height),
            iw = cell / ratio,
            ih = photoHeight / ratio;
          ctx.drawImage(
            image,
            (image.width - iw) / 2,
            (image.height - ih) / 2,
            iw,
            ih,
            x,
            y,
            cell,
            photoHeight,
          );
          ctx.fillStyle = "#655447";
          ctx.font = "22px sans-serif";
          ctx.fillText(
            photos[i].data.title || photos[i].data.city || "旅途",
            x,
            y + photoHeight + 35,
            cell,
          );
        }
        F.generatedImage = canvas.toDataURL("image/jpeg", 0.85);
        const a = document.createElement("a");
        a.href = F.generatedImage;
        a.download = "逐野-旅行拼图.jpg";
        a.click();
        toast("拼图已生成并下载");
        break;
      }
    }
  } catch (err) {
    toast(err.message);
  } finally {
    if (button) button.disabled = false;
  }
});

function mediaTools() {
  return `<section class="card" style="margin-top:30px"><h2>眼前的世界，也可以问飞鸟</h2><form class="form" data-media-form="vision"><label>拍下或选择眼前的事物<input name="image" type="file" accept="image/png,image/jpeg,image/webp" capture="environment" required></label><label>你想知道什么<textarea name="message" required placeholder="这块碑上写了什么？这栋建筑有什么特点？"></textarea></label><label>讲解方式<select name="style"><option>当地朋友</option><option>历史老师</option><option>自然观察员</option><option>给小朋友讲</option><option>一分钟讲完</option></select></label><small>点击后，这张图片和问题会发送到配置的 DeepSeek 服务。</small><button class="primary">请飞鸟看看</button></form><div id="vision-answer"></div></section>`;
}
async function adminRequest(path, method = "GET", data) {
  const r = await fetch("/api/" + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      "X-Admin-Key": F.adminKey || "",
    },
    body: data ? JSON.stringify(data) : undefined,
  });
  const result = await r.json();
  if (!r.ok) throw Error(result.error || "审核请求失败");
  return result;
}
async function drawAdmin() {
  const result = await adminRequest("admin/review");
  const box = $("#admin-results");
  if (!box) return;
  box.innerHTML = `<h3>待审核内容</h3>${result.pending.map((r) => `<article class="card"><small>${esc(r.kind)} · ${esc(r.data.city)}</small><h3>${esc(r.data.title)}</h3><p>${esc(r.data.text)}</p>${safeImage(r.data.image) ? `<img class="record-image" src="${esc(r.data.image)}" alt="待审核图片">` : ""}<div class="row">${fbutton("通过并公开", "approve", r.id)}${fbutton("退回私人空间", "reject", r.id)}</div></article>`).join("") || "<p>没有待审核内容。</p>"}<h3>待处理举报</h3>${result.reports.map((r) => `<article class="card"><p>${esc(r.reason)}</p><small>内容编号 ${esc(r.record_id)}</small><div class="row">${fbutton("隐藏相关内容", "hide-report", r.id)}${fbutton("结束处理，保留内容", "dismiss-report", r.id)}</div></article>`).join("") || "<p>没有待处理举报。</p>"}`;
}
document.addEventListener("bird:render", (e) => {
  const page = e.detail.page;
  if (page === "T3") {
    const form = $('[data-form="record"]');
    if (form) {
      form.querySelector("[name=image]").setAttribute("capture", "environment");
      form.insertAdjacentHTML(
        "beforeend",
        `<label>这一刻的感受<select name="feeling"><option value="">留白</option><option>自由</option><option>好奇</option><option>平静</option><option>被治愈</option><option>想念</option></select></label><div class="row">${fbutton("说一句话，写进记录", "dictate")}${fbutton("附上当前位置（仅自己可见）", "geolocate")}</div><input name="latitude" type="hidden"><input name="longitude" type="hidden">`,
      );
    }
    $("#app").insertAdjacentHTML("beforeend", mediaTools());
  }
  if (page === "E5") {
    const form = $('[data-form="record"]');
    if (form)
      form.insertAdjacentHTML(
        "beforebegin",
        `<div class="row">${["收集五种蓝色", "找到一块老广告牌", "听清晨与傍晚的声音", "认识一种路边植物", "今天不拍照"].map((x) => fbutton(x, "observe-theme", x)).join("")}</div>`,
      );
  }
  if (page === "E3") {
    const form = $('[data-form="record"]');
    if (form)
      form.insertAdjacentHTML(
        "afterbegin",
        `<label>选择想留下的物件<select name="letterKind"><option value="letter">半封信</option><option value="bottle">漂流瓶</option></select></label><label>希望什么时候被看见<input name="releaseDate" type="date"></label>`,
      );
  }
  if (page === "D5") {
    const form = $('[data-form="record"]');
    if (form)
      form.insertAdjacentHTML(
        "beforeend",
        `<small>愿望在对应日期再次打开逐野时出现，不会在后台发送通知。</small>`,
      );
    const today = new Date().toLocaleDateString("en-CA");
    const due = byKind("wish").filter(
      (r) => r.data.date && r.data.date <= today,
    );
    if (due.length)
      $("#app").insertAdjacentHTML(
        "afterbegin",
        `<div class="notice">有 ${due.length} 个愿望到了期待的日期。${due.map((r) => esc(r.data.title)).join("、")}</div>`,
      );
  }
  if (page === "G1" && S.user)
    $("#app").insertAdjacentHTML(
      "beforeend",
      `<details style="margin-top:35px"><summary>内容审核工作台</summary><form class="form" data-media-form="admin"><label>本机管理员密钥<input name="key" type="password" required autocomplete="off"></label><button>查看待审核内容</button></form><div id="admin-results"></div></details>`,
    );
});
document.addEventListener("change", (e) => {
  if (e.target.name === "letterKind") {
    const f = e.target.closest("[data-form=record]");
    if (f) f.dataset.kind = e.target.value;
  }
});
document.addEventListener(
  "submit",
  (e) => {
    const f = e.target;
    if (f.matches('[data-form="record"]') && f.elements.releaseDate?.value) {
      const release =
        new Date(f.elements.releaseDate.value + "T00:00:00+08:00").getTime() /
        1000;
      let input = f.querySelector("[name=releaseAt]");
      if (!input) {
        input = document.createElement("input");
        input.name = "releaseAt";
        input.type = "hidden";
        f.append(input);
      }
      input.value = release;
    }
  },
  true,
);
document.addEventListener("submit", async (e) => {
  const f = e.target;
  if (!f.dataset.mediaForm) return;
  e.preventDefault();
  const v = formValues(f),
    b = e.submitter;
  if (b) b.disabled = true;
  try {
    if (f.dataset.mediaForm === "vision") {
      const image = await readImage(v.image);
      const r = await api("agent/vision", "POST", {
        image,
        message: v.message,
        style: v.style,
      });
      $("#vision-answer").innerHTML =
        `<div class="notice">${esc(r.answer)}</div>`;
    } else if (f.dataset.mediaForm === "admin") {
      F.adminKey = v.key;
      f.reset();
      await drawAdmin();
    }
  } catch (err) {
    toast(err.message);
  } finally {
    if (b) b.disabled = false;
  }
});
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-feature]");
  if (!b) return;
  const a = b.dataset.feature,
    v = b.dataset.value;
  try {
    switch (a) {
      case "observe-theme": {
        const f = $('[data-form="record"]');
        if (f) {
          f.elements.title.value = v;
          f.elements.text.focus();
        }
        break;
      }
      case "dictate": {
        const Recognition =
          window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!Recognition)
          throw Error("此浏览器暂不支持语音转写，可以直接输入文字");
        if (F.recognition) F.recognition.abort();
        const recognition = new Recognition();
        F.recognition = recognition;
        recognition.lang = "zh-CN";
        recognition.interimResults = false;
        recognition.onresult = (ev) => {
          const text = $('[data-form="record"] [name=text]');
          if (text)
            text.value +=
              (text.value ? "\n" : "") + ev.results[0][0].transcript;
        };
        recognition.onerror = () =>
          toast("语音未能识别，请检查麦克风权限后重试");
        recognition.start();
        toast("正在听，讲完一句话即可");
        break;
      }
      case "geolocate":
        if (!navigator.geolocation) throw Error("浏览器不支持定位");
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            const f = $('[data-form="record"]');
            if (f) {
              f.elements.latitude.value = pos.coords.latitude;
              f.elements.longitude.value = pos.coords.longitude;
              toast("位置已附在这条私人记录中");
            }
          },
          () => toast("没有取得位置，你仍可手动选择城市"),
          { timeout: 8000 },
        );
        break;
      case "approve":
      case "reject":
        await adminRequest("moderate", "POST", {
          id: v,
          approve: a === "approve",
        });
        await drawAdmin();
        break;
      case "hide-report":
      case "dismiss-report":
        await adminRequest("admin/resolve", "POST", {
          id: v,
          hide: a === "hide-report",
        });
        await drawAdmin();
        break;
    }
  } catch (err) {
    toast(err.message);
  }
});

window.birdSyncMaps = () => {
  document.querySelectorAll("iframe.map-frame").forEach((frame) =>
    frame.contentWindow?.postMessage(
      {
        type: "bird:favorites",
        cities: byKind("favorite").map((r) => r.data.city),
      },
      location.origin,
    ),
  );
};
function sealedPlan() {
  const t = currentTrip();
  return `${title("有一处远方，暂时藏在信封里", "你可以随时揭晓，也可以把未知留到出发那一刻。")}<article class="card sealed"><img src="/dev/bird/bird.svg" width="90" height="60" alt="手绘小鸟"><h2>准予出逃</h2><p>${esc(t.data.date)} · 从 ${esc(t.data.origin)} 出发</p><p>预算上限 ¥${esc(t.data.budget)} · 最晚到家 ${esc(t.data.returnTime)}</p><p>记得带上证件、充电器、水杯和常用药。出发前仍需核实最新交通与天气。</p>${fbutton("拆开信封，揭晓目的地", "reveal-plan", "", "primary")}</article>`;
}
async function readingPage() {
  const result = await api("reading?city=" + encodeURIComponent(S.city));
  return `${title("带一本书去远方", "书单来自项目理念原稿；推荐只作阅读指引，不提供未经授权的全文。")}<p class="muted">正在参考 ${esc(S.city)} 的城市标签</p><div class="grid">${result.books.map((b) => `<article class="card"><h3>《${esc(b.title)}》</h3><small>${esc(b.author)}</small><p>${esc(b.reason)}</p>${fbutton("放进我的阅读口袋", "save-book", b.title + "|" + b.author)}</article>`).join("")}</div><div class="notice">${esc(result.question)}</div><h2>我的旅途阅读笔记</h2>${fieldsRecord("book")}${recordCards(byKind("book"))}`;
}
function reviewPage() {
  const t = currentTrip();
  if (!t) return emptyTrip();
  const entries = S.records.filter((r) => r.data.tripId === t.id),
    photos = entries.filter((r) => r.data.image),
    spent = entries
      .filter((r) => r.kind === "review")
      .reduce((sum, r) => sum + Number(r.data.expense || 0), 0);
  return `${title("平安归来，慢慢整理", "今天的计划完成多少，都不影响它属于你。")}<div class="grid"><article class="card"><h3>${photos.length} 张照片</h3><p>${entries.filter((r) => ["note", "observation"].includes(r.kind)).length} 段文字与观察</p></article><article class="card"><h3>${Number(t.data.changeCount) || 0} 次改变主意</h3><p>每一次调整，都是自己的选择。</p></article><article class="card"><h3>已记录支出 ¥${spent.toFixed(2)}</h3><p>计划预算上限 ¥${esc(t.data.budget)}${t.data.planAnalysis ? "<br>规划时费用估算 ¥" + esc(t.data.planAnalysis.estimatedCost) : ""}</p></article></div><h2 style="margin-top:30px">给这次旅行留一段话</h2>${fieldsRecord("review", '<label>这次记录的一笔花费（元，可选）<input name="expense" type="number" min="0" max="100000" step="0.01" value="0"></label>')}<div class="row actions">${link("整理成游记", "R4")}${link("制作旅行纪念品", "R5")}</div>${recordCards(entries.filter((r) => r.kind === "review"))}`;
}
function matchingPanel() {
  if (!F.room) return "";
  const m = F.room.match,
    trip = byKind("trip").find((t) => t.id === F.room.tripId),
    options = [
      ...new Set([
        ...(trip?.data.cities || []),
        ...byKind("favorite").map((r) => r.data.city),
        ...m.mine,
      ]),
    ];
  return `<section class="card" style="margin-top:25px"><h2>双人／同行心动匹配</h2><p>各自选择，所有已加入的同伴确认后同时揭晓。</p><form data-media-form="match"><div class="checklist">${options.map((c) => `<label><input type="checkbox" name="city" value="${esc(c)}" ${m.mine.includes(c) ? "checked" : ""}> ${esc(c)}</label>`).join("")}</div><button name="action" value="save">保存我的独立选择</button> <button name="action" value="ready" class="primary">我选好了，等待揭晓</button></form><p>已确认 ${m.readyCount} / ${F.room.members.length} 人</p>${m.revealed ? `<div class="notice">共同心动 ${m.common.map(esc).join("、") || "暂时没有相同地点"}<br>共同地点占全部选择 ${m.overlap}%</div>` : '<p class="muted">同伴的选择仍然藏着，刷新筹备室可查看是否已经同时揭晓。</p>'}</section>`;
}
document.addEventListener("bird:render", (e) => {
  const p = e.detail.page;
  if (p === "P5" && currentTrip() && !currentTrip().data.secret)
    $("#app").insertAdjacentHTML(
      "beforeend",
      fbutton("将目的地装进保密信封", "seal-plan"),
    );
  if (p === "P6" && F.room)
    $("#app").insertAdjacentHTML("beforeend", matchingPanel());
  if (p === "R1")
    $("#app").insertAdjacentHTML(
      "beforeend",
      `<section class="card" style="margin-top:25px"><h2>把这一年收成一本书</h2><form class="form" data-media-form="yearbook"><label>年份<input name="year" type="number" min="2000" max="2100" value="${new Date().getFullYear()}" required></label><button>导出可打印年鉴</button></form></section>`,
    );
  if (p === "R5")
    $("#app").insertAdjacentHTML(
      "beforeend",
      `<section class="card" style="margin-top:25px"><h2>让记忆再流动一会儿</h2><p>将当前旅行中自己上传的照片制作成无音频回忆短片。</p>${fbutton("生成并下载回忆视频", "memory-video")}<div id="video-progress" role="status"></div></section>`,
    );
});
document.addEventListener("submit", async (e) => {
  const f = e.target;
  if (!["match", "yearbook"].includes(f.dataset.mediaForm)) return;
  e.preventDefault();
  try {
    if (f.dataset.mediaForm === "match") {
      const cities = new FormData(f).getAll("city");
      await api("rooms/" + F.room.id + "/match", "POST", {
        version: F.room.version,
        cities,
      });
      F.room = await api("rooms/" + F.room.id);
      if (e.submitter?.value === "ready")
        F.room = await api("rooms/" + F.room.id + "/match", "POST", {
          version: F.room.version,
          ready: true,
        });
      await render();
    } else {
      const year = Number(f.elements.year.value),
        items = S.records.filter(
          (r) =>
            new Date(r.created * 1000).getFullYear() === year &&
            ["trip", "note", "review", "artwork", "observation"].includes(
              r.kind,
            ),
        );
      const html = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>逐野 ${year} 年鉴</title><style>body{max-width:850px;margin:50px auto;font:17px/1.9 sans-serif;padding:25px;background:#faf6e9;color:#433e33}article{margin:35px 0;padding-bottom:25px;border-bottom:1px solid #dcd7c5;break-inside:avoid}img{max-width:100%;max-height:500px}pre{white-space:pre-wrap;font:inherit}h1{font-family:serif}@media print{body{background:white;margin:0}}</style><h1>我曾经怎样生活 · ${year}</h1><p>逐野 · 私人旅行年鉴</p>${items.map((r) => `<article><h2>${esc(r.data.title || r.data.city)}</h2><small>${new Date(r.created * 1000).toLocaleDateString("zh-CN")}</small>${safeImage(r.data.image) ? `<p><img src="${esc(r.data.image)}" alt="${esc(r.data.title)}"></p>` : ""}<pre>${esc(r.data.text || r.data.cities?.join(" → ") || "")}</pre></article>`).join("")}</html>`;
      download("逐野-" + year + "年鉴.html", html, "text/html");
      toast("年鉴已导出，打开后可打印或保存为PDF");
    }
  } catch (err) {
    toast(err.message);
  }
});
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-feature]");
  if (!b) return;
  try {
    if (b.dataset.feature === "save-book") {
      const [name, author] = b.dataset.value.split("|");
      const r = await create("book", {
        title: name,
        city: S.city,
        text: author + " · 想带在旅途中的一本书",
      });
      if (r) toast("已放进阅读口袋");
    }
    if (b.dataset.feature === "memory-video") {
      if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream)
        throw Error("这个浏览器暂不支持视频导出");
      const t = currentTrip(),
        photos = S.records
          .filter((r) => r.data.tripId === t?.id && safeImage(r.data.image))
          .slice(0, 9);
      if (!photos.length) throw Error("先为这次旅行上传至少一张自己的照片");
      b.disabled = true;
      const canvas = document.createElement("canvas");
      canvas.width = 1280;
      canvas.height = 720;
      const ctx = canvas.getContext("2d"),
        stream = canvas.captureStream(15),
        mime = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
          ? "video/webm;codecs=vp9"
          : "video/webm",
        recorder = new MediaRecorder(stream, { mimeType: mime }),
        chunks = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size) chunks.push(ev.data);
      };
      const finished = new Promise((resolve) => (recorder.onstop = resolve));
      recorder.start();
      try {
        for (let i = 0; i < photos.length; i++) {
          const img = new Image();
          img.src = photos[i].data.image;
          await img.decode();
          ctx.fillStyle = "#faf6e9";
          ctx.fillRect(0, 0, 1280, 720);
          const scale = Math.min(1120 / img.width, 540 / img.height),
            w = img.width * scale,
            h = img.height * scale;
          ctx.drawImage(img, (1280 - w) / 2, 30 + (540 - h) / 2, w, h);
          ctx.fillStyle = "#655447";
          ctx.font = "28px sans-serif";
          ctx.fillText(
            photos[i].data.title || photos[i].data.city || "旅途",
            80,
            630,
            1120,
          );
          ctx.font = "20px sans-serif";
          ctx.fillText("逐野 · 轨道之外，生活之中", 80, 680);
          $("#video-progress").textContent =
            `正在整理第 ${i + 1} / ${photos.length} 张照片`;
          await new Promise((r) => setTimeout(r, 2000));
        }
      } finally {
        recorder.stop();
        await finished;
        stream.getTracks().forEach((track) => track.stop());
      }
      const url = URL.createObjectURL(new Blob(chunks, { type: "video/webm" })),
        a = document.createElement("a");
      a.href = url;
      a.download = "逐野-回忆短片.webm";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      $("#video-progress").textContent = "回忆短片已生成";
      b.disabled = false;
    }
  } catch (err) {
    b.disabled = false;
    toast(err.message);
  }
});
window.addEventListener("message", async (event) => {
  if (event.origin !== location.origin) return;
  const frame = Array.from(document.querySelectorAll("iframe.map-frame")).find(
    (f) => f.contentWindow === event.source,
  );
  if (!frame) return;
  const data = event.data;
  if (
    !data ||
    !["bird:map-ready", "bird:city", "bird:favorite"].includes(data.type)
  )
    return;
  if (data.type === "bird:map-ready") {
    window.birdSyncMaps();
    return;
  }
  if (!S.cities.some((c) => c.name === data.city)) return;
  try {
    if (data.type === "bird:favorite") {
      if (!requireUser()) return;
      const saved = byKind("favorite").find((r) => r.data.city === data.city);
      if (saved) {
        await api("records/" + saved.id, "DELETE");
        await refresh();
        toast("已取消这次心动收藏");
      } else await favorite(data.city);
      window.birdSyncMaps();
    } else {
      S.city = data.city;
      let panel = $("#selected-map-city");
      if (!panel) {
        panel = document.createElement("div");
        panel.id = "selected-map-city";
        panel.className = "notice";
        frame.before(panel);
      }
      panel.innerHTML = `你正在看 ${esc(data.city)}　${btn("查看资料并规划", "city", data.city)} ${btn("♡ 收入心动清单", "favorite", data.city)}`;
    }
  } catch (err) {
    toast(err.message);
  }
});

document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-action=edit-record]");
  if (!b) return;
  const record = S.records.find((r) => r.id === b.dataset.value);
  if (!record) return;
  F.editing = record;
  let dialog = $("#record-editor");
  if (!dialog) {
    dialog = document.createElement("dialog");
    dialog.id = "record-editor";
    document.body.append(dialog);
  }
  dialog.innerHTML = `<div style="padding:24px"><div class="row between"><h2>继续写下自己的故事</h2><button type="button" id="close-editor" aria-label="关闭编辑">×</button></div><form class="form" data-media-form="edit-record"><label>标题<input name="title" value="${esc(record.data.title || "")}" maxlength="120" required></label><label>内容<textarea name="text" maxlength="12000" required>${esc(record.data.text || "")}</textarea></label><label>更换照片（可选）<input name="image" type="file" accept="image/png,image/jpeg,image/webp"></label>${["letter", "bottle", "request", "activity", "relay"].includes(record.kind) ? `<label><input name="publish" type="checkbox" ${record.visibility !== "private" ? "checked" : ""}> 提交公开审核，修改后重新审核</label>` : ""}<label>自动删除日期（可选，默认长期保存）<input name="deleteDate" type="date" value="${record.data.deleteAfter ? new Date(record.data.deleteAfter * 1000).toLocaleDateString("en-CA") : ""}"></label><small>到这一天结束后，服务运行时会自动删除该记录。</small><button class="primary">保存这次修改</button></form></div>`;
  $("#close-editor").onclick = () => dialog.close();
  dialog.showModal();
});
document.addEventListener("submit", async (e) => {
  const f = e.target;
  if (f.dataset.mediaForm !== "edit-record") return;
  e.preventDefault();
  const b = e.submitter;
  b.disabled = true;
  try {
    const v = formValues(f),
      image = await readImage(v.image),
      data = {
        ...F.editing.data,
        title: v.title,
        text: v.text,
        deleteAfter: v.deleteDate
          ? new Date(v.deleteDate + "T23:59:59").getTime() / 1000
          : null,
      };
    if (image) data.image = image;
    await api("records/" + F.editing.id, "PATCH", {
      data,
      publish: v.publish === "on",
    });
    await refresh();
    $("#record-editor").close();
    await render();
    toast("修改已保存");
  } catch (err) {
    toast(err.message);
  } finally {
    b.disabled = false;
  }
});

function publicCards(items) {
  return items.length
    ? `<div class="grid">${items.map((r) => `<article class="card"><small>${esc(r.data.city)} · 匿名 · ${r.participants} 次自愿参与</small><h3>${esc(r.data.title)}</h3>${safeImage(r.data.image) ? `<img class="record-image" src="${esc(r.data.image)}" alt="${esc(r.data.title)}">` : ""}<p>${esc(r.data.text)}</p>${r.data.publicPlace ? `<p>公共地点 ${esc(r.data.publicPlace)}</p>` : ""}${r.data.endDate ? `<p>结束 ${esc(r.data.endDate.replace("T", " "))}，到时自动解除参与关系</p>` : ""}${!r.own ? (r.kind === "activity" ? fbutton(r.joined ? "退出这次邀请" : "自愿参与", "social-action", r.id + "|" + (r.joined ? "leave" : "join")) : r.kind === "request" ? fbutton(r.joined ? "查看我的委托" : "我愿替你看看", r.joined ? "my-social" : "social-action", r.id + "|claim") : `<form data-social-form="reply" data-record="${r.id}" class="form"><label>可选的匿名回应<textarea name="text" required maxlength="4000"></textarea></label><button>只回给留下这段文字的人</button></form>`) : '<span class="tag">这是你公开的文字</span>'}<div class="row">${btn("举报", "report", r.id)}${!r.own ? fbutton("屏蔽这位匿名作者", "social-block", r.author) : ""}</div></article>`).join("")}</div>`
    : '<div class="empty">这座城市暂时没有符合条件的公开内容。</div>';
}
function socialHistory(items) {
  return `<section id="my-social" style="margin-top:30px"><h2>自愿参与与收到的回应</h2>${items.length ? items.map((r) => `<article class="card"><h3>${esc(r.title)}</h3><small>${r.mine ? "我自愿参与的相遇" : "收到一位路人的回应"}</small><p>${esc(r.response.text || (r.role === "participant" ? "参与一场公共邀请" : r.role === "volunteer" ? "已自愿接下委托，等待记录所见" : "还没有留下文字"))}</p>${safeImage(r.response.image) ? `<img class="record-image" src="${esc(r.response.image)}" alt="路人提交的所见">` : ""}${r.mine && r.kind === "request" ? `<form class="form" data-social-form="complete" data-record="${r.recordId}"><label>替对方看到了什么<textarea name="text" required maxlength="4000">${esc(r.response.text || "")}</textarea></label><label>附上所见的照片（可选）<input name="image" type="file" accept="image/png,image/jpeg,image/webp"></label><button>只提交给委托人</button></form>` : ""}<div class="row">${r.mine ? fbutton("退出／撤回自己的回应", "social-action", r.recordId + "|leave") : fbutton("屏蔽这位匿名来客", "social-block", r.author)}</div></article>`).join("") : '<p class="muted">相遇还没有发生，也可以只是路过。</p>'}</section>`;
}
async function socialPage(page) {
  const info = {
      E1: ["相遇", "兴趣先于身份，相遇与告别都由自己决定。"],
      E2: ["一场公共邀请", "一起看日落，也可以不说话。"],
      E3: ["陌生人的半封信", "匿名留下，后来的人自愿续写。"],
      E4: ["借你一双眼睛", "请路过的人，替你看看那棵树或那片海。"],
      E6: ["照片接力", "同一处地方，不同时间的眼睛。"],
    }[page],
    kind = { E2: "activity", E3: "letter", E4: "request", E6: "relay" }[page],
    feed = (
      await api(
        "feed" +
          (F.socialCity ? "?city=" + encodeURIComponent(F.socialCity) : ""),
      )
    ).items,
    history = S.user ? (await api("social/mine")).items : [];
  let html =
    title(...info) +
    `<div class="row">${["E2", "E3", "E4", "E5", "E6"].map((id) => link(S.pages.flatMap((g) => g.nodes).find((n) => n[0] === id)[1], id)).join("")}</div><label>看看哪座城市<select id="social-city"><option value="">全部城市</option>${S.cities.map((c) => `<option ${c.name === F.socialCity ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></label>`;
  if (kind) {
    const extra =
      kind === "activity"
        ? '<label>公共场所名称<input name="publicPlace" required maxlength="200"></label><label>开始时间<input name="startDate" type="datetime-local" required></label><label>结束时间<input name="endDate" type="datetime-local" required></label><label><input type="checkbox" name="isPublicPlace" required> 这是公共场所，参与者可以随时退出</label>'
        : "";
    html += `<details style="margin-top:20px"><summary>留下我的${kind === "activity" ? "公共邀请" : kind === "request" ? "看看委托" : kind === "relay" ? "照片" : "半封信"}</summary>${fieldsRecord(kind, extra)}</details>`;
  }
  const subset = kind
    ? feed.filter((r) =>
        kind === "letter"
          ? ["letter", "bottle"].includes(r.kind)
          : r.kind === kind,
      )
    : feed;
  html += publicCards(subset);
  if (kind)
    html +=
      '<h2 style="margin-top:30px">自己的草稿与投稿</h2>' +
      recordCards(
        S.records.filter(
          (r) => r.kind === kind || (kind === "letter" && r.kind === "bottle"),
        ),
      );
  html += socialHistory(history);
  return html;
}
document.addEventListener("change", (e) => {
  if (e.target.id === "social-city") {
    F.socialCity = e.target.value;
    render();
  }
});
document.addEventListener(
  "submit",
  (e) => {
    const f = e.target;
    if (f.matches('[data-form="record"]') && f.elements.endDate?.value) {
      const ends = new Date(f.elements.endDate.value).getTime() / 1000;
      let input = f.querySelector("[name=expiresAt]");
      if (!input) {
        input = document.createElement("input");
        input.type = "hidden";
        input.name = "expiresAt";
        f.append(input);
      }
      input.value = ends;
    }
  },
  true,
);
document.addEventListener("submit", async (e) => {
  const f = e.target;
  if (!f.dataset.socialForm) return;
  e.preventDefault();
  if (!requireUser()) return;
  const b = e.submitter;
  b.disabled = true;
  try {
    const v = formValues(f),
      image =
        f.dataset.socialForm === "complete" ? await readImage(v.image) : "";
    await api("social/action", "POST", {
      record_id: f.dataset.record,
      action: f.dataset.socialForm,
      text: v.text,
      image,
    });
    toast("已私下保存给对方，你可以随时撤回");
    await render();
  } catch (err) {
    toast(err.message);
  } finally {
    b.disabled = false;
  }
});
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-feature]");
  if (!b) return;
  try {
    if (b.dataset.feature === "social-action") {
      if (!requireUser()) return;
      const [record_id, action] = b.dataset.value.split("|");
      await api("social/action", "POST", { record_id, action });
      toast(action === "leave" ? "已退出这次相遇" : "已记录你的自愿参与");
      await render();
    } else if (b.dataset.feature === "my-social")
      $("#my-social")?.scrollIntoView({ behavior: "smooth" });
    else if (b.dataset.feature === "social-block") {
      if (!requireUser()) return;
      await api("blocks", "POST", { user_id: b.dataset.value });
      toast("已屏蔽");
      await render();
    }
  } catch (err) {
    toast(err.message);
  }
});

window.birdConfirmTrip = async (t) => {
  const costs = S.planCosts || {},
    analysis = t.data.manualOrder
      ? F.compare?.variants[0]
      : F.compare?.variants.find((v) => v.name === t.data.pace) ||
        F.compare?.variants[0];
  await update(t, {
    ...t.data,
    ...costs,
    status: "planned",
    ...(analysis ? { planAnalysis: analysis, cities: analysis.cities } : {}),
  });
};
async function movePlace(from, to) {
  const t = currentTrip();
  if (
    !t ||
    from < 0 ||
    to < 0 ||
    from >= t.data.cities.length ||
    to >= t.data.cities.length ||
    from === to
  )
    return;
  const cities = [...t.data.cities],
    moved = cities.splice(from, 1)[0];
  cities.splice(to, 0, moved);
  const compared = await api("planning/compare", "POST", {
    ...t.data,
    ...S.planCosts,
    cities,
  });
  await update(t, {
    ...t.data,
    ...S.planCosts,
    cities,
    manualOrder: true,
    planAnalysis: compared.variants[0],
  });
  await render();
}
document.addEventListener("dragstart", (e) => {
  const row = e.target.closest("[data-route-index]");
  if (row) e.dataTransfer.setData("text/x-bird-route", row.dataset.routeIndex);
});
document.addEventListener("dragover", (e) => {
  if (e.target.closest("[data-route-index]")) e.preventDefault();
});
document.addEventListener("drop", (e) => {
  const row = e.target.closest("[data-route-index]"),
    raw = e.dataTransfer.getData("text/x-bird-route");
  if (!row || raw === "") return;
  e.preventDefault();
  movePlace(Number(raw), Number(row.dataset.routeIndex)).catch((err) =>
    toast(err.message),
  );
});
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-feature=manual-step]");
  if (b) {
    const [from, delta] = b.dataset.value.split(":").map(Number);
    movePlace(from, from + delta).catch((err) => toast(err.message));
  }
});

window.birdPlanDetails = (t) => {
  const a = t.data.planAnalysis;
  if (!a) return "";
  const labels = {
    lodging: "住宿预算",
    food: "餐饮预算",
    localTransport: "当地交通",
    tickets: "门票预算",
    reserve: "快乐备用金",
  };
  return `<h3>旅行预算小票</h3><div class="trip-item"><span>历史表内铁路费用</span><strong>¥${a.railCost.toFixed(2)}</strong></div>${Object.entries(
    a.allowances,
  )
    .map(
      ([k, v]) =>
        `<div class="trip-item"><span>${labels[k]}（自填）</span><strong>¥${Number(v).toFixed(2)}</strong></div>`,
    )
    .join(
      "",
    )}<div class="trip-item"><span>当前费用汇总</span><strong>¥${a.estimatedCost.toFixed(2)}</strong></div><p>预留 ${a.blankMinutes} 分钟，由你决定怎样度过。</p><h3>历史交通参考</h3>${[
    ["去程", a.outbound],
    ["返程", a.returnTrain],
  ]
    .map(
      ([name, p]) =>
        `<p>${name} ${p ? esc(p.train + " · " + p.origin + " " + p.depart + " → " + p.destination + " " + p.arrive) : "暂无符合条件的记录"}</p>`,
    )
    .join(
      "",
    )}<details><summary>需要出发前确认</summary>${a.warnings.map((w) => `<p>${esc(w)}</p>`).join("")}</details>`;
};

document.addEventListener("bird:render", async (e) => {
  const page = e.detail.page;
  if (page === "D6") {
    $("#app h1").insertAdjacentHTML(
      "afterend",
      `<form class="form" data-media-form="reading-guide"><label>这段车程有多久（分钟）<input name="minutes" type="number" min="5" max="1440" value="${currentTrip()?.data.planAnalysis?.outbound?.duration_min || 60}" required></label><button>给这段车程挑一种读法</button><div id="reading-guide"></div></form>`,
    );
  }
  if (page === "T1" && byKind("book").length)
    $("#app").insertAdjacentHTML(
      "beforeend",
      `<article class="card" style="margin-top:25px"><h2>车窗之外</h2><p>阅读口袋 ${byKind(
        "book",
      )
        .map((b) => esc(b.data.title))
        .join(
          "、",
        )}</p><p>到达后，留意一件这本书提醒你观察的小事。</p>${link("打开阅读口袋", "D6")}</article>`,
    );
  if (page === "E6")
    try {
      const feed = (await api("feed")).items.filter(
        (r) => r.kind === "relay" && safeImage(r.data.image),
      );
      if (S.page !== page) return;
      F.relayItems = feed;
      $("#app").insertAdjacentHTML(
        "beforeend",
        `<section><h2>沿着同一幅构图，拍下新的时刻</h2><div class="grid">${feed.map((r) => `<article class="card"><img class="record-image" src="${esc(r.data.image)}" alt="${esc(r.data.title)}"><h3>${esc(r.data.title)}</h3>${fbutton("用这张构图接力", "relay-guide", r.id)}</article>`).join("") || '<p class="muted">还没有经过审核的公开接力照片。你可以先留下自己的第一张。</p>'}</div></section>`,
      );
    } catch (err) {
      toast(err.message);
    }
});
document.addEventListener("submit", (e) => {
  const f = e.target;
  if (f.dataset.mediaForm === "reading-guide") {
    e.preventDefault();
    const n = Number(f.elements.minutes.value);
    $("#reading-guide").innerHTML =
      `<div class="notice">${n < 40 ? "读一篇短章，留一点时间看看车窗。可以从《我与地坛》或《人间草木》的一个片段开始。" : n < 120 ? "慢慢读一篇散文或短篇，途中随时停下来看看风景。可以从《受戒》或《边城》的章节开始。" : "带一本你想慢慢读的书，不必以读完为目标。可以从《看不见的城市》或《沙乡年鉴》中选几章。"}<br>到达后，试着找到一件让你想到这段文字的事。</div>`;
  }
});
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-feature=relay-guide]");
  if (!b) return;
  if (!requireUser()) return;
  const reference = F.relayItems.find((r) => r.id === b.dataset.value);
  if (!reference) return;
  F.relayReference = reference;
  let d = $("#relay-guide");
  if (!d) {
    d = document.createElement("dialog");
    d.id = "relay-guide";
    document.body.append(d);
  }
  d.innerHTML = `<div style="padding:20px"><div class="row between"><h2>在同一幅构图里相遇</h2><button type="button" id="relay-close">关闭</button></div><div class="relay-view"><video id="relay-camera" autoplay muted playsinline></video><img id="relay-local" alt="选择的接力照片" hidden><img id="relay-reference" src="${esc(reference.data.image)}" alt="参考构图" style="opacity:.4"></div><label>参考图透明度<input id="relay-opacity" type="range" min="0" max="80" value="40"></label><form class="form" data-media-form="relay-capture"><label>或从相册选一张<input name="image" type="file" accept="image/png,image/jpeg,image/webp"></label><label>这一刻想留下的话<textarea name="text"></textarea></label><button class="primary">拍下／选好，先存到自己的接力里</button></form><p class="muted">参考图只用于构图辅助，不会叠加到你保存的照片中。</p></div>`;
  d.addEventListener(
    "close",
    () => F.relayStream?.getTracks().forEach((t) => t.stop()),
    { once: true },
  );
  $("#relay-close").onclick = () => d.close();
  $("#relay-opacity").oninput = (ev) =>
    ($("#relay-reference").style.opacity = Number(ev.target.value) / 100);
  d.showModal();
  try {
    F.relayStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "environment" },
      audio: false,
    });
    if (!d.open) {
      F.relayStream.getTracks().forEach((t) => t.stop());
      return;
    }
    $("#relay-camera").srcObject = F.relayStream;
  } catch {
    toast("相机暂不可用，你可以从相册选择照片");
  }
});
document.addEventListener("change", async (e) => {
  if (
    e.target.closest("[data-media-form=relay-capture]") &&
    e.target.type === "file"
  )
    try {
      const src = await readImage(e.target.files[0]);
      if (src) {
        $("#relay-local").src = src;
        $("#relay-local").hidden = false;
        $("#relay-camera").hidden = true;
      }
    } catch (err) {
      toast(err.message);
    }
});
document.addEventListener("submit", async (e) => {
  const form = e.target;
  if (form.dataset.mediaForm !== "relay-capture") return;
  e.preventDefault();
  const b = e.submitter;
  b.disabled = true;
  try {
    const v = formValues(form);
    let image;
    if (v.image?.size) image = await readImage(v.image);
    else {
      const video = $("#relay-camera");
      if (!video.videoWidth) throw Error("请打开相机或选择一张照片");
      const c = document.createElement("canvas"),
        scale = Math.min(1, 1200 / video.videoWidth);
      c.width = video.videoWidth * scale;
      c.height = video.videoHeight * scale;
      c.getContext("2d").drawImage(video, 0, 0, c.width, c.height);
      image = c.toDataURL("image/webp", 0.8);
    }
    const r = await create("relay", {
      title: F.relayReference.data.title + " · 新的时刻",
      city: F.relayReference.data.city,
      text: v.text || "我眼中的这一刻",
      image,
      referenceId: F.relayReference.id,
    });
    if (r) {
      $("#relay-guide").close();
      await render();
      toast("已保存你的接力照片，是否公开由你决定");
    }
  } catch (err) {
    toast(err.message);
  } finally {
    b.disabled = false;
  }
});

document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-action=share-inspiration]");
  if (!b) return;
  const source = S.records.find((r) => r.id === b.dataset.value);
  if (!source) return;
  try {
    if (byKind("relay").some((r) => r.data.sourceId === source.id)) {
      toast("这张照片已经提交过了，可以到照片接力查看状态");
      return;
    }
    await create(
      "relay",
      {
        title: source.data.title,
        city: source.data.city,
        text: source.data.text,
        image: source.data.image,
        sourceId: source.id,
      },
      true,
    );
    toast("已提交公开审核。通过后，它会成为其他人的出发灵感。");
  } catch (err) {
    toast(err.message);
  }
});

function drawEventCalendar() {
  const box = $("#event-calendar");
  if (!box) return;
  const month =
    F.eventMonth || new Date().toLocaleDateString("en-CA").slice(0, 7);
  F.eventMonth = month;
  const [year, monthIndex] = month.split("-").map(Number);
  const days = new Date(year, monthIndex, 0).getDate();
  const offset = (new Date(year, monthIndex - 1, 1).getDay() + 6) % 7;
  const events = (F.calendarEvents || []).filter((r) =>
    String(r.data.startDate || r.data.endDate || "").startsWith(month),
  );
  box.innerHTML = `<h2>为了这件事，去一座城</h2><label>活动月份<input id="calendar-month" type="month" value="${month}"></label><div class="event-calendar">${["一", "二", "三", "四", "五", "六", "日"].map((x) => `<small>周${x}</small>`).join("")}${Array.from({ length: offset }, () => "<span></span>").join("")}${Array.from(
    { length: days },
    (_, i) => {
      const date = month + "-" + String(i + 1).padStart(2, "0"),
        count = events.filter(
          (r) =>
            (r.data.startDate || r.data.endDate || "").slice(0, 10) === date,
        ).length;
      return fbutton(
        String(i + 1) + (count ? " · " + count + "场" : ""),
        "calendar-day",
        date,
        F.eventDay === date ? "primary" : "",
      );
    },
  ).join(
    "",
  )}</div><div id="calendar-events">${F.eventDay ? publicCards(events.filter((r) => (r.data.startDate || r.data.endDate || "").slice(0, 10) === F.eventDay)) : '<p class="muted">选择一天查看公开活动。活动来自用户投稿与审核。</p>'}</div>`;
}
document.addEventListener("bird:render", async (event) => {
  if (event.detail.page !== "D5") return;
  $("#app").insertAdjacentHTML(
    "beforeend",
    '<section id="event-calendar" class="card" style="margin-top:30px"></section>',
  );
  try {
    F.calendarEvents = (await api("feed")).items.filter(
      (r) => r.kind === "activity",
    );
    if (S.page === "D5") drawEventCalendar();
  } catch (error) {
    toast(error.message);
  }
});
document.addEventListener("change", (event) => {
  if (event.target.id === "calendar-month") {
    F.eventMonth = event.target.value;
    F.eventDay = null;
    drawEventCalendar();
  }
});
document.addEventListener("click", (event) => {
  const button = event.target.closest('[data-feature="calendar-day"]');
  if (button) {
    F.eventDay = button.dataset.value;
    drawEventCalendar();
  }
});
