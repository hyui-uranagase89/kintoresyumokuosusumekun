(function () {
  const sb = supabase.createClient(APP_CONFIG.SUPABASE_URL, APP_CONFIG.SUPABASE_KEY);
  const $ = (id) => document.getElementById(id);
  const equipText = (e) => e.equip + (e.bench ? "＋ベンチ" : "");
  const byId = Object.fromEntries(EXERCISES.map((e) => [e.id, e]));

  const state = {
    user: null,
    part: "胸",
    equips: new Set(["自重", "ダンベル"]),
    favs: new Set(),
    logs: [], // 今月の記録
    current: null,
    signup: false,
  };

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const monthStart = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); };
  const total = (logs) => logs.reduce((s, l) => s + l.reps * l.sets, 0);
  const monthTotalOf = (id) => total(state.logs.filter((l) => l.exercise_id === id));

  // ---------- ログイン ----------
  function setAuthMode(signup) {
    state.signup = signup;
    $("authTitle").textContent = signup ? "新規登録" : "ログイン";
    $("authSubmit").textContent = signup ? "登録してはじめる" : "ログイン";
    $("authToggle").textContent = signup ? "登録済みの方はこちら（ログイン）" : "はじめての方はこちら（新規登録）";
    $("password").autocomplete = signup ? "new-password" : "current-password";
    $("authMsg").textContent = "";
  }
  $("authToggle").onclick = () => setAuthMode(!state.signup);

  $("authForm").onsubmit = async (e) => {
    e.preventDefault();
    const email = $("email").value.trim();
    const password = $("password").value;
    $("authMsg").className = "msg";
    $("authMsg").textContent = "通信中…";
    const { error } = state.signup
      ? await sb.auth.signUp({ email, password })
      : await sb.auth.signInWithPassword({ email, password });
    if (error) {
      $("authMsg").textContent = authErrorText(error.message);
    } else {
      $("authMsg").textContent = "";
    }
  };
  function authErrorText(m) {
    if (/Invalid login/i.test(m)) return "メールアドレスかパスワードが違います";
    if (/already registered/i.test(m)) return "このメールアドレスは登録済みです。ログインしてください";
    if (/at least 6/i.test(m)) return "パスワードは6文字以上にしてください";
    if (/valid email|invalid/i.test(m)) return "メールアドレスの形式を確認してください";
    return "エラー：" + m;
  }
  $("logoutBtn").onclick = () => sb.auth.signOut();

  let started = false;
  sb.auth.onAuthStateChange((_ev, session) => {
    const user = session ? session.user : null;
    if (started && (user && user.id) === (state.user && state.user.id)) return;
    started = true;
    state.user = user;
    setTimeout(showView, 0);
  });

  async function showView() {
    const logged = !!state.user;
    $("authView").classList.toggle("hidden", logged);
    $("appView").classList.toggle("hidden", !logged);
    $("tabbar").classList.toggle("hidden", !logged);
    $("logoutBtn").classList.toggle("hidden", !logged);
    if (logged) {
      renderSearch();
      await loadData();
    } else {
      state.favs = new Set();
      state.logs = [];
      setAuthMode(false);
    }
  }

  // ---------- データ ----------
  async function loadData() {
    const [f, l] = await Promise.all([
      sb.from("favorites").select("exercise_id"),
      sb.from("workout_logs").select("*").gte("done_at", monthStart().toISOString()).order("done_at", { ascending: false }),
    ]);
    if (f.error || l.error) {
      alert("データを読み込めませんでした。schema.sql を実行済みか確認してください。\n" + (f.error || l.error).message);
      return;
    }
    state.favs = new Set(f.data.map((r) => r.exercise_id));
    state.logs = l.data;
    renderAll();
  }

  function renderAll() { renderSearch(); renderFav(); renderLog(); }

  // ---------- さがす ----------
  function chip(label, on, onclick) {
    const b = document.createElement("button");
    b.className = "chip" + (on ? " on" : "");
    b.textContent = label;
    b.onclick = onclick;
    return b;
  }
  function renderSearch() {
    const pc = $("partChips"); pc.innerHTML = "";
    PARTS.forEach((p) => pc.appendChild(chip(p, state.part === p, () => { state.part = p; renderSearch(); })));
    const ec = $("equipChips"); ec.innerHTML = "";
    EQUIPS.forEach((q) => ec.appendChild(chip(q, state.equips.has(q), () => {
      state.equips.has(q) ? state.equips.delete(q) : state.equips.add(q);
      renderSearch();
    })));

    const list = EXERCISES.filter((e) => e.part === state.part && state.equips.has(e.equip) && (!e.bench || state.equips.has("フラットベンチ")));
    // フラットベンチを選んでいるときは、ベンチを使う種目を先に並べる
    if (state.equips.has("フラットベンチ")) list.sort((a, b) => (b.bench ? 1 : 0) - (a.bench ? 1 : 0));
    $("resultCount").textContent = `おすすめ ${list.length}種目（押すとやり方と記録）`;
    renderList($("resultList"), list, "器具を選ぶと種目が出てきます");
  }

  function renderList(ul, list, emptyText, showZero) {
    ul.innerHTML = "";
    if (!list.length) { ul.innerHTML = `<li class="empty">${esc(emptyText)}</li>`; return; }
    list.forEach((e) => {
      const li = document.createElement("li");
      li.className = "item";
      const t = monthTotalOf(e.id);
      li.innerHTML = `<div><div class="name">${state.favs.has(e.id) ? "★ " : ""}${esc(e.name)}</div>
        <div class="meta">${esc(e.part)}・${esc(equipText(e))}・${esc(e.level)}</div></div>
        <div class="right">${t || showZero ? "今月 " + t + "回" : "›"}</div>`;
      li.onclick = () => openSheet(e.id);
      ul.appendChild(li);
    });
  }

  // ---------- マイ種目表 ----------
  function renderFav() {
    const list = [...state.favs].map((id) => byId[id]).filter(Boolean)
      .sort((a, b) => PARTS.indexOf(a.part) - PARTS.indexOf(b.part));
    renderList($("favList"), list, "まだありません。種目を開いて「★ マイ種目表に追加」を押してください", true);
  }

  // ---------- 記録 ----------
  function renderLog() {
    $("monthTotal").textContent = total(state.logs) + "回";
    const ul = $("logList"); ul.innerHTML = "";
    if (!state.logs.length) { ul.innerHTML = `<li class="empty">今月の記録はまだありません</li>`; return; }
    state.logs.forEach((l) => {
      const d = new Date(l.done_at);
      const li = document.createElement("li");
      li.className = "item";
      li.innerHTML = `<div><div class="name">${esc(l.exercise_name)}</div>
        <div class="meta">${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}
        ・${l.reps}回×${l.sets}セット${l.weight ? "・" + l.weight + "kg" : ""}</div></div>
        <div class="right">${l.reps * l.sets}回</div>`;
      const del = document.createElement("button");
      del.className = "del-btn"; del.textContent = "削除";
      del.onclick = async (ev) => {
        ev.stopPropagation();
        if (!confirm("この記録を削除しますか？")) return;
        const { error } = await sb.from("workout_logs").delete().eq("id", l.id);
        if (error) return alert("削除できませんでした：" + error.message);
        state.logs = state.logs.filter((x) => x.id !== l.id);
        renderAll();
      };
      li.appendChild(del);
      li.onclick = () => byId[l.exercise_id] && openSheet(l.exercise_id);
      ul.appendChild(li);
    });
  }

  // ---------- 詳細シート ----------
  function openSheet(id) {
    const e = byId[id];
    state.current = e;
    $("dName").textContent = e.name;
    $("dMeta").textContent = `${e.part}・${equipText(e)}・${e.level}`;
    $("dSteps").innerHTML = e.steps.map((s) => `<li>${esc(s)}</li>`).join("");
    $("dTip").textContent = "ポイント：" + e.tip;
    $("logMsg").textContent = "";
    const last = state.logs.find((l) => l.exercise_id === id);
    if (last) { $("reps").value = last.reps; $("sets").value = last.sets; $("weight").value = last.weight ?? ""; }
    renderSheetState();
    $("sheet").classList.remove("hidden");
  }
  function renderSheetState() {
    const e = state.current;
    const on = state.favs.has(e.id);
    $("favBtn").textContent = on ? "★ マイ種目表に登録済み（押すと外す）" : "☆ マイ種目表に追加";
    $("favBtn").classList.toggle("on", on);
    $("dMonth").textContent = monthTotalOf(e.id) + "回";
  }
  document.querySelectorAll("[data-close]").forEach((el) => (el.onclick = () => $("sheet").classList.add("hidden")));

  $("favBtn").onclick = async () => {
    const id = state.current.id;
    const on = state.favs.has(id);
    const { error } = on
      ? await sb.from("favorites").delete().eq("exercise_id", id)
      : await sb.from("favorites").insert({ exercise_id: id });
    if (error) return alert("保存できませんでした：" + error.message);
    on ? state.favs.delete(id) : state.favs.add(id);
    renderSheetState(); renderAll();
  };

  $("logForm").onsubmit = async (ev) => {
    ev.preventDefault();
    const e = state.current;
    const row = {
      exercise_id: e.id,
      exercise_name: e.name,
      reps: parseInt($("reps").value, 10),
      sets: parseInt($("sets").value, 10),
      weight: $("weight").value === "" ? null : Number($("weight").value),
    };
    $("logMsg").className = "msg"; $("logMsg").textContent = "保存中…";
    const { data, error } = await sb.from("workout_logs").insert(row).select().single();
    if (error) { $("logMsg").textContent = "保存できませんでした：" + error.message; return; }
    state.logs.unshift(data);
    $("logMsg").className = "msg ok";
    $("logMsg").textContent = `記録しました！（${row.reps}回×${row.sets}セット）`;
    renderSheetState(); renderAll();
  };

  // ---------- タブ ----------
  document.querySelectorAll(".tabbar button").forEach((b) => {
    b.onclick = () => {
      document.querySelectorAll(".tabbar button").forEach((x) => x.classList.toggle("active", x === b));
      ["search", "fav", "log"].forEach((t) => $("tab-" + t).classList.toggle("hidden", t !== b.dataset.tab));
      window.scrollTo(0, 0);
    };
  });

})();
