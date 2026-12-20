const SHEET_DEFS = {
  users: ['user_id', 'name', 'role', 'password_hash', 'salt', 'is_active', 'created_at', 'updated_at', 'job_types', 'menus', 'store_name', 'password_view'],
  weekly_reports: ['report_id', 'user_id', 'week_start', 'actual', 'plan', 'issues', 'reflection', 'status', 'submitted_at', 'updated_at',
    'next_goal', 'decision_needed', 'review_result', 'review_reason', 'review_improvement', 'review_learning',
    'daily', 'progress', 'next_week', 'current_work'],
  evaluations: ['evaluation_id', 'report_id', 'evaluator_id', 'score', 'comment', 'evaluated_at'],
  sessions: ['token', 'user_id', 'created_at', 'expires_at'],
  admin_replies: ['reply_id', 'user_id', 'week_start', 'reply', 'promise', 'replied_by', 'updated_at'],
  stores: ['store_name', 'manager_name', 'admin_name', 'updated_at'],
  staff_evals: ['target_user_id', 'evaluator_id', 'scores', 'total', 'updated_at', 'period'],
  eval_periods: ['period', 'status', 'started_at', 'ended_at'],
  site_settings: ['key', 'value', 'updated_at', 'updated_by']
};
const ROLES = ['N1', 'N2', 'N3', 'N4'];
const TZ = 'Asia/Tokyo';
const SESSION_HOURS = 24 * 14;

function doGet() {
  return json_({ ok: true, service: 'nihon-riyou-weekly-report' });
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    return json_({ ok: true, data: route_(req) });
  } catch (err) {
    return json_({ ok: false, error: err.message || String(err) });
  } finally {
    lock.releaseLock();
  }
}

// 初回・更新時に実行可能（何度実行しても安全）
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss.getSheetByName('users')) {
    ss.getSheets()[0].setName('users');
  }
  Object.keys(SHEET_DEFS).forEach(function (name) {
    const sh = ss.getSheetByName(name) || ss.insertSheet(name);
    const headers = SHEET_DEFS[name];
    sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sh.setFrozenRows(1);
  });
  ss.getSheetByName('users').getRange('A:A').setNumberFormat('@');
  ss.getSheetByName('users').getRange('D:E').setNumberFormat('@');
  ss.getSheetByName('sessions').getRange('A:A').setNumberFormat('@');
  ss.getSheetByName('weekly_reports').getRange('B:B').setNumberFormat('@');
  ss.getSheetByName('weekly_reports').getRange('D:G').setNumberFormat('@');
  if (sheetRows_('users').length === 0) {
    const pw = randomPassword_();
    createUserRaw_({ user_id: 'admin', name: '管理者', role: 'N1', password: pw });
    Logger.log('初期N1アカウント  ID: admin  PW: ' + pw);
  }
}

function route_(req) {
  const act = req.action;
  if (act === 'login') return login_(req.user_id, req.password);
  const me = authUser_(req.token);
  if (!me) throw new Error('unauthorized');
  if (act === 'logout') return logout_(req.token);
  if (act === 'me') return publicUser_(me);
  // N2（従業員）が自分の週報を扱う
  if (act === 'getMyReport') return getMyReport_(me, req.week_start);
  if (act === 'saveMyReport') return saveMyReport_(me, req);
  if (act === 'listMyReports') return listMyReports_(me);
  // 評価を記入：対象者の一覧・評価（N1は全N2、N3は自分の店舗の店舗管理者）
  if (act === 'listEvalTargets') {
    const map = critTargetsMap_();
    return evalTargetsFor_(me).map(function (u) {
      const p = publicUser_(u);
      p.crit_depts = critDeptsOf_(map, u.user_id);
      return p;
    });
  }
  if (act === 'getStaffEval') return getStaffEval_(me, req);
  if (act === 'saveStaffEval') return saveStaffEval_(me, req);
  if (act === 'getEvalPeriod') return evalPeriodInfo_();
  // 評価項目は閲覧のみ（評価を記入の画面で全ユーザーが使う）。保存はN1のみ
  if (act === 'listEvalItems') return listEvalItems_();
  // 自分のパスワード変更（全員）
  if (act === 'changeOwnPassword') return changeOwnPassword_(me, req);
  // 年間目標（TOPに表示）：全員が読める
  if (act === 'getAnnualGoals') return getAnnualGoals_();
  // ここから下はN1（管理者）専用
  if (me.role !== 'N1') throw new Error('forbidden');
  switch (act) {
    case 'listUsers': return listUsers_();
    case 'createUser': return createUser_(req);
    case 'updateUser': return updateUser_(req, me);
    case 'resetPassword': return resetPassword_(req);
    case 'deleteUser': return deleteUser_(req, me);
    case 'getUserPassword': return getUserPassword_(req);
    case 'listEvalItems': return listEvalItems_();
    case 'saveEvalItems': return saveEvalItems_(req);
    case 'listWeeklyReports': return listReports_(req.week_start);
    case 'getReport': return getReport_(req.report_id);
    case 'saveAdminReply': return saveAdminReply_(me, req);
    case 'listStores': return listStores_();
    case 'saveStores': return saveStores_(req);
    case 'listEvalResults': return listEvalResults_(req);
    case 'getEvalOverview': return evalOverview_(req);
    case 'startEvalPeriod': return startEvalPeriod_();
    case 'endEvalPeriod': return endEvalPeriod_();
    case 'seedRandomEvals': return seedRandomEvals_();
    case 'saveAnnualGoals': return saveAnnualGoals_(me, req);
    default: throw new Error('unknown_action');
  }
}

function login_(userId, password) {
  const u = findUser_(userId);
  if (!u || !isActive_(u)) throw new Error('invalid_credentials');
  if (hashPassword_(u.salt, password) !== u.password_hash) throw new Error('invalid_credentials');
  const token = 't_' + Utilities.getUuid() + Utilities.getUuid().replace(/-/g, '');
  const now = new Date();
  const exp = new Date(now.getTime() + SESSION_HOURS * 3600 * 1000);
  appendRow_('sessions', { token: token, user_id: String(u.user_id), created_at: now, expires_at: exp });
  return { token: token, user: publicUser_(u), expires_at: fmt_(exp) };
}

function logout_(token) {
  const s = sheetRows_('sessions').find(function (x) { return String(x.token) === String(token); });
  if (s) updateRow_('sessions', s._row, { expires_at: new Date(0) });
  return { loggedOut: true };
}

function authUser_(token) {
  if (!token) return null;
  const s = sheetRows_('sessions').find(function (x) { return String(x.token) === String(token); });
  if (!s || new Date(s.expires_at) < new Date()) return null;
  const u = findUser_(s.user_id);
  return u && isActive_(u) ? u : null;
}

// ===== N2：自分の週報 =====

function getMyReport_(me, weekStart) {
  const week = normWeek_(weekStart);
  const r = findMyReport_(me, week);
  return { week_start: week, report: r ? serializeReport_(r) : null };
}

function listMyReports_(me) {
  return sheetRows_('weekly_reports')
    .filter(function (r) { return String(r.user_id) === String(me.user_id); })
    .map(serializeReport_)
    .sort(function (a, b) { return b.week_start.localeCompare(a.week_start); });
}

// 週報の作成・提出は、書く週（月曜）の前の金・土・日（日本時間）の間だけ
function shiftDate_(str, n) {
  const ms = Date.parse(str + 'T00:00:00+09:00') + n * 86400000;
  return Utilities.formatDate(new Date(ms), TZ, 'yyyy-MM-dd');
}
function reportWindowOpen_(week) {
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  return today >= shiftDate_(week, -3) && today <= shiftDate_(week, -1);
}

function saveMyReport_(me, req) {
  const week = normWeek_(req.week_start);
  assertMonday_(week);
  if (!reportWindowOpen_(week)) throw new Error('out_of_report_period');
  const existing = findMyReport_(me, week);
  if (existing && existing.status === '評価済') throw new Error('already_evaluated');
  const now = new Date();
  const submit = !!req.submit;
  // 週報の項目（添付の週報と同じ並び）。旧項目の列は書き換えず、古い週報の内容をそのまま残す
  const fields = {
    daily: txt_(req.daily),
    progress: txt_(req.progress),
    next_week: txt_(req.next_week),
    current_work: txt_(req.current_work)
  };
  if (existing) {
    const changes = Object.assign({}, fields, { status: submit ? '提出済' : '下書き', updated_at: now });
    if (submit && !existing.submitted_at) changes.submitted_at = now;
    updateRow_('weekly_reports', existing._row, changes);
  } else {
    appendRow_('weekly_reports', Object.assign({
      report_id: 'r_' + Utilities.getUuid(),
      user_id: String(me.user_id),
      week_start: week,
      status: submit ? '提出済' : '下書き',
      submitted_at: submit ? now : '',
      updated_at: now
    }, fields));
  }
  return serializeReport_(findMyReport_(me, week));
}

function findMyReport_(me, week) {
  return findReportByUserWeek_(String(me.user_id), week);
}

function findReportByUserWeek_(userId, week) {
  return sheetRows_('weekly_reports').find(function (x) {
    return String(x.user_id) === String(userId) && fmtDate_(x.week_start) === week;
  }) || null;
}

// ===== N1：アカウント管理・週報確認 =====

function createUser_(req) {
  validateUserInput_(req, true);
  if (findUser_(req.user_id)) throw new Error('user_id_exists');
  createUserRaw_(req);
  return publicUser_(findUser_(req.user_id));
}

// 一覧：各従業員（N2）の定量の担当部門を付けて返す
function listUsers_() {
  const map = critTargetsMap_();
  return sheetRows_('users').map(function (u) {
    const p = publicUser_(u);
    p.crit_depts = critDeptsOf_(map, u.user_id);
    return p;
  });
}
function updateUser_(req, me) {
  const u = findUser_(req.user_id);
  if (!u) throw new Error('not_found');
  const self = String(u.user_id) === String(me.user_id);
  const changes = { updated_at: new Date() };
  let targetId = String(u.user_id);

  // IDの変更（関連する週報・回答・ログイン情報も新しいIDに付け替える）
  if (req.new_user_id !== undefined && String(req.new_user_id).trim() !== String(u.user_id)) {
    const nid = String(req.new_user_id).trim();
    if (!/^[A-Za-z0-9_.-]{3,32}$/.test(nid)) throw new Error('invalid_user_id');
    if (findUser_(nid)) throw new Error('user_id_exists');
    renameUserRefs_(String(u.user_id), nid);
    changes.user_id = nid;
    targetId = nid;
  }
  if (req.name !== undefined) changes.name = req.name;
  if (req.role !== undefined) {
    if (ROLES.indexOf(req.role) < 0) throw new Error('invalid_role');
    if (self && req.role !== me.role) throw new Error('cannot_change_own_role');
    changes.role = req.role;
  }
  if (req.is_active !== undefined) {
    if (self) throw new Error('cannot_disable_self');
    changes.is_active = !!req.is_active;
  }
  if (req.store_name !== undefined) changes.store_name = txt_(req.store_name).trim();
  if (req.menus !== undefined) {
    const reqMenus = Array.isArray(req.menus) ? req.menus.filter(k => MENU_KEYS_.indexOf(k) >= 0) : [];
    if (self) {
      // 自分自身は「週報の記入」「評価の説明」のチェックだけ変更できる（ほかのメニューは現状を維持）
      const next = parseMenus_(u.menus, u.role).filter(k => SELF_MENU_KEYS_.indexOf(k) < 0);
      SELF_MENU_KEYS_.forEach(k => { if (reqMenus.indexOf(k) >= 0) next.push(k); });
      changes.menus = menusToCell_(next);
    } else {
      changes.menus = menusToCell_(reqMenus);
    }
  }
  // 定量の担当部門（従業員N2のみ）：部門ごとの対象者を付け替える
  if (req.crit_depts !== undefined && u.role === 'N2') {
    const want = (Array.isArray(req.crit_depts) ? req.crit_depts : []).map(String);
    const oldId = String(u.user_id);
    const map = critTargetsMap_();
    Object.keys(map).forEach(function (d) {
      map[d] = (map[d] || []).map(function (x) { return x === oldId ? targetId : x; })
        .filter(function (x) { return x !== targetId; });
    });
    want.forEach(function (d) { map[d] = (map[d] || []).concat([targetId]); });
    saveCritTargets_(map);
  }
  updateRow_('users', u._row, changes);
  return publicUser_(findUser_(targetId));
}

function renameUserRefs_(oldId, newId) {
  sheetRows_('weekly_reports').forEach(function (r) {
    if (String(r.user_id) === oldId) updateRow_('weekly_reports', r._row, { user_id: newId });
  });
  sheetRows_('admin_replies').forEach(function (a) {
    if (String(a.user_id) === oldId) updateRow_('admin_replies', a._row, { user_id: newId });
  });
  sheetRows_('sessions').forEach(function (s) {
    if (String(s.user_id) === oldId) updateRow_('sessions', s._row, { user_id: newId });
  });
}

function resetPassword_(req) {
  const u = findUser_(req.user_id);
  if (!u) throw new Error('not_found');
  if (String(req.password || '').length < 4) throw new Error('password_too_short');
  const salt = 's_' + Utilities.getUuid();
  updateRow_('users', u._row, { salt: salt, password_hash: hashPassword_(salt, req.password), password_view: String(req.password), updated_at: new Date() });
  sheetRows_('sessions').forEach(function (s) {
    if (String(s.user_id) === String(u.user_id)) updateRow_('sessions', s._row, { expires_at: new Date(0) });
  });
  return { reset: true };
}

// 自分のパスワードを変更する（現在のパスワードの確認が必要）
function changeOwnPassword_(me, req) {
  const u = findUser_(me.user_id);
  if (!u || !isActive_(u)) throw new Error('unauthorized');
  if (hashPassword_(u.salt, String(req.current_password || '')) !== u.password_hash) throw new Error('wrong_current_password');
  if (String(req.password || '').length < 4) throw new Error('password_too_short');
  const salt = 's_' + Utilities.getUuid();
  updateRow_('users', u._row, { salt: salt, password_hash: hashPassword_(salt, req.password), password_view: String(req.password), updated_at: new Date() });
  return { changed: true };
}

// 管理者が、ユーザーが最後に設定したパスワードを見る（パスワード再設定の画面で表示）
function getUserPassword_(req) {
  const u = findUser_(req.user_id);
  if (!u) throw new Error('not_found');
  return { user_id: String(u.user_id), password: txt_(u.password_view) };
}

// アカウントを完全に削除する（users の行を消す。週報・回答は残すが、ユーザー情報は残らない）
function deleteUser_(req, me) {
  const u = findUser_(req.user_id);
  if (!u) throw new Error('not_found');
  if (String(u.user_id) === String(me.user_id)) throw new Error('cannot_delete_self');
  sheetRows_('sessions').forEach(function (s) {
    if (String(s.user_id) === String(u.user_id)) updateRow_('sessions', s._row, { expires_at: new Date(0) });
  });
  SpreadsheetApp.getActiveSpreadsheet().getSheetByName('users').deleteRow(u._row);
  return { user_id: String(u.user_id) };
}

function listReports_(weekStart) {
  const week = normWeek_(weekStart);
  const byUser = {};
  sheetRows_('weekly_reports').forEach(function (r) {
    if (fmtDate_(r.week_start) === week) byUser[String(r.user_id)] = r;
  });
  const replies = sheetRows_('admin_replies');
  return sheetRows_('users').filter(function (u) { return isActive_(u) && u.role === 'N2'; }).map(function (u) {
    const uid = String(u.user_id);
    const r = byUser[uid];
    const own = replies.find(function (x) {
      return String(x.user_id) === uid && fmtDate_(x.week_start) === week;
    });
    return {
      user_id: uid,
      name: u.name,
      week_start: week,
      status: r ? r.status : '未提出',
      report: r ? serializeReport_(r) : null,
      reply: own ? { text: txt_(own.reply), promise: txt_(own.promise) } : null,
      last_promise: lastPromise_(replies, uid, week)
    };
  });
}

// 対象週より前で、最も新しい回答の約束を返す
function lastPromise_(replies, userId, week) {
  const prev = replies
    .filter(function (x) {
      return String(x.user_id) === userId && fmtDate_(x.week_start) < week && txt_(x.promise).trim() !== '';
    })
    .sort(function (a, b) { return fmtDate_(b.week_start).localeCompare(fmtDate_(a.week_start)); });
  return prev.length ? txt_(prev[0].promise) : null;
}

// N1の回答・約束を保存（同じ人・同じ週は上書き）
function saveAdminReply_(me, req) {
  const week = normWeek_(req.week_start);
  assertMonday_(week);
  const target = findUser_(req.user_id);
  if (!target) throw new Error('not_found');
  if (!findReportByUserWeek_(String(target.user_id), week)) throw new Error('not_found');
  const reply = txt_(req.reply);
  const promise = txt_(req.promise);
  const now = new Date();
  const existing = sheetRows_('admin_replies').find(function (x) {
    return String(x.user_id) === String(target.user_id) && fmtDate_(x.week_start) === week;
  });
  if (existing) {
    updateRow_('admin_replies', existing._row, { reply: reply, promise: promise, replied_by: String(me.user_id), updated_at: now });
  } else {
    appendRow_('admin_replies', {
      reply_id: 'a_' + Utilities.getUuid(),
      user_id: String(target.user_id),
      week_start: week,
      reply: reply,
      promise: promise,
      replied_by: String(me.user_id),
      updated_at: now
    });
  }
  return { user_id: String(target.user_id), week_start: week, reply: reply, promise: promise };
}

function getReport_(reportId) {
  const r = sheetRows_('weekly_reports').find(function (x) { return String(x.report_id) === String(reportId); });
  if (!r) throw new Error('not_found');
  const evals = sheetRows_('evaluations').filter(function (e) {
    return String(e.report_id) === String(reportId);
  }).map(serializeEval_);
  return { report: serializeReport_(r), evaluations: evals };
}

// ===== 評価を記入（N1が、N2の従業員を4段階で評価） =====
// シートが無ければ作成する（見出し付き）
function ensureSheet_(name) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, SHEET_DEFS[name].length).setValues([SHEET_DEFS[name]]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}
// 評価対象者：N1は有効なN2全員、N3は自分の店舗の店舗管理者（N2）だけ
function evalTargetsFor_(me) {
  const n2 = sheetRows_('users').filter(function (u) { return u.role === 'N2' && isActive_(u); });
  if (me.role === 'N1') return n2;
  // 記入者（N4）：定量評価を記入する対象は全従業員（評価を記入の権限がある人だけ）
  if (me.role === 'N4') return parseMenus_(me.menus, me.role).indexOf('eval_input') >= 0 ? n2 : [];
  // 従業員（N2）：自己評価は全員できる。他の幹部（N2）の評価は、評価を記入の権限がある人だけ
  if (me.role === 'N2') {
    const canPeer = parseMenus_(me.menus, me.role).indexOf('eval_input') >= 0;
    return canPeer ? n2 : n2.filter(function (u) { return String(u.user_id) === String(me.user_id); });
  }
  if (me.role !== 'N3') return [];
  const store = txt_(me.store_name);
  if (!store) return [];
  const st = sheetRows_('stores').find(function (s) { return txt_(s.store_name) === store; });
  if (!st) return [];
  const adminId = txt_(st.admin_name);
  return n2.filter(function (u) { return String(u.user_id) === adminId; });
}
// 評価の区分：定性＝管理者N1・幹部N2、定量＝記入者N4、現場＝店長N3
function kindForRole_(role) {
  if (role === 'N4') return '基準';
  if (role === 'N3') return '現場';
  return '定性';
}
// 評価項目のID → 区分（基準・現場・定性）
function itemKindMap_() {
  const m = {};
  listEvalItems_().items.forEach(function (it) {
    m[String(it.item_id)] = (it.kind === '基準' || it.kind === '現場') ? it.kind : '定性';
  });
  return m;
}
function staffTarget_(me, userId) {
  const u = findUser_(userId);
  if (!u || u.role !== 'N2' || !isActive_(u)) throw new Error('not_found');
  if (!evalTargetsFor_(me).some(function (x) { return String(x.user_id) === String(userId); })) throw new Error('forbidden');
  return u;
}
const JOB_TO_DEPT_ = {
  '広報': '広報・求人', '人事': '人事', 'シフト': 'シフト', '店舗運営設計': '店舗運営設計',
  '店舗運営管理': '店舗運営管理', '技術管理': '技術管理', '社内活動': '社内活動・イベント・サークル', '総務': '総務・経理'
};

// 定量評価の部門ごとの対象者（部門名 → 対象者IDの配列）
// 未設定のときは、従来の職種（job_types）から作る
const CRIT_TARGETS_KEY_ = 'crit_targets';
function critTargetsMap_() {
  const row = siteRow_(CRIT_TARGETS_KEY_);
  if (row && txt_(row.value)) {
    try { return JSON.parse(txt_(row.value)) || {}; } catch (e) { /* 初期値へ */ }
  }
  const m = {};
  sheetRows_('users').forEach(function (u) {
    if (u.role !== 'N2') return;
    parseJobs_(u.job_types).forEach(function (j) {
      const d = JOB_TO_DEPT_[j];
      if (!d) return;
      (m[d] = m[d] || []).push(String(u.user_id));
    });
  });
  return m;
}
function critDeptsOf_(map, userId) {
  return Object.keys(map).filter(function (d) { return (map[d] || []).indexOf(String(userId)) >= 0; });
}
function saveCritTargets_(m) {
  const clean = {};
  Object.keys(m || {}).forEach(function (d) {
    const ids = Array.isArray(m[d]) ? m[d] : [];
    clean[String(d)] = ids.map(String).filter(function (x) { return x !== ''; });
  });
  const obj = { key: CRIT_TARGETS_KEY_, value: JSON.stringify(clean), updated_at: nowStr_(), updated_by: '' };
  const row = siteRow_(CRIT_TARGETS_KEY_);
  if (row) updateRow_('site_settings', row._row, obj);
  else appendRow_('site_settings', obj);
}

// ===== 評価期間（半期：2026下期・2027上期など） =====
function periodRows_() { ensureSheet_('eval_periods'); return sheetRows_('eval_periods'); }
function openPeriod_() {
  return periodRows_().find(function (p) { return txt_(p.status) === '進行中'; }) || null;
}
function periodKey_(name) {
  const m = /^(\d{4})(上期|下期)$/.exec(name || '');
  return m ? Number(m[1]) * 2 + (m[2] === '下期' ? 1 : 0) : 0;
}
// 直前の期間の次の半期を返す（最初は今日の日付から判断：7月以降は下期）
function nextPeriodName_(last) {
  if (!last) {
    const parts = Utilities.formatDate(new Date(), TZ, 'yyyy M').split(' ');
    return parts[0] + (Number(parts[1]) >= 7 ? '下期' : '上期');
  }
  const m = /^(\d{4})(上期|下期)$/.exec(last);
  if (!m) throw new Error('bad_period');
  return m[2] === '上期' ? m[1] + '下期' : (Number(m[1]) + 1) + '上期';
}
function nowStr_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm'); }
function currentPeriodOrThrow_() {
  const p = openPeriod_();
  if (!p) throw new Error('no_open_period');
  return txt_(p.period);
}
function evalPeriodInfo_() {
  const p = openPeriod_();
  return { period: p ? txt_(p.period) : '' };
}
function startEvalPeriod_() {
  if (openPeriod_()) throw new Error('period_already_open');
  let last = '';
  periodRows_().forEach(function (p) {
    const n = txt_(p.period);
    if (periodKey_(n) > periodKey_(last)) last = n;
  });
  const name = nextPeriodName_(last);
  appendRow_('eval_periods', { period: name, status: '進行中', started_at: nowStr_(), ended_at: '' });
  return { period: name };
}
function endEvalPeriod_() {
  const p = openPeriod_();
  if (!p) throw new Error('no_open_period');
  const prog = evalProgress_(txt_(p.period));
  if (!prog.complete) throw new Error('evaluation_incomplete');
  updateRow_('eval_periods', p._row, { status: '終了', ended_at: nowStr_() });
  return { period: txt_(p.period) };
}

// ===== 評価の保存・読込（評価期間ごと） =====
function findStaffEval_(evaluatorId, targetId, period) {
  ensureSheet_('staff_evals');
  return sheetRows_('staff_evals').find(function (x) {
    return String(x.target_user_id) === String(targetId) &&
      String(x.evaluator_id) === String(evaluatorId) && txt_(x.period) === period;
  });
}
function getStaffEval_(me, req) {
  staffTarget_(me, req.target_user_id);
  const open = openPeriod_();
  const period = open ? txt_(open.period) : '';
  const row = period ? findStaffEval_(me.user_id, req.target_user_id, period) : null;
  let stored = {};
  if (row && txt_(row.scores)) {
    try { stored = JSON.parse(txt_(row.scores)) || {}; } catch (e) { stored = {}; }
  }
  const isNew = !!(stored.scores && typeof stored.scores === 'object');
  return {
    target_user_id: String(req.target_user_id),
    period: period,
    scores: isNew ? stored.scores : stored,
    crit_selected: isNew && Array.isArray(stored.crit_selected) ? stored.crit_selected : [],
    total: row ? Number(row.total) || 0 : 0,
    updated_at: row ? fmt_(row.updated_at) : ''
  };
}
function upsertStaffEval_(evaluatorId, targetId, period, scores, critSelected) {
  let total = 0;
  Object.keys(scores).forEach(function (k) { total += Number(scores[k]) || 0; });
  const obj = {
    target_user_id: String(targetId),
    evaluator_id: String(evaluatorId),
    period: period,
    scores: JSON.stringify({ scores: scores, crit_selected: critSelected }),
    total: total,
    updated_at: nowStr_()
  };
  const row = findStaffEval_(evaluatorId, targetId, period);
  if (row) updateRow_('staff_evals', row._row, obj);
  else appendRow_('staff_evals', obj);
}
function saveStaffEval_(me, req) {
  staffTarget_(me, req.target_user_id);
  const period = currentPeriodOrThrow_();
  const raw = req.scores && typeof req.scores === 'object' ? req.scores : {};
  const scores = {};
  // 自分の区分の項目だけ保存する（定性＝N1・N2、定量＝N4、現場＝N3）
  const want = kindForRole_(me.role);
  const kinds = itemKindMap_();
  Object.keys(raw).forEach(function (k) {
    if ((kinds[k] || '定性') !== want) return;
    const v = raw[k];
    if (v === '' || v === null || v === undefined) return;
    const n = Number(v);
    if (n !== 1 && n !== 2 && n !== 3 && n !== 4) throw new Error('invalid_score');
    scores[k] = n;
  });
  const critSelected = Array.isArray(req.crit_selected) ? req.crit_selected.map(String) : [];
  upsertStaffEval_(me.user_id, req.target_user_id, period, scores, critSelected);
  return { saved: Object.keys(scores).length, period: period };
}

// テスト用：現在の評価期間の、全員分の評価をランダムな点数で入れる
function seedRandomEvals_() {
  const period = currentPeriodOrThrow_();
  const prog = evalProgress_(period);
  const items = listEvalItems_().items;
  const kindOf = function (it) { return (it.kind === '基準' || it.kind === '現場') ? it.kind : '定性'; };
  const qual = items.filter(function (it) { return kindOf(it) === '定性'; });
  const field = items.filter(function (it) { return kindOf(it) === '現場'; });
  const crit = items.filter(function (it) { return kindOf(it) === '基準'; });
  const critMap = critTargetsMap_();
  const rnd = function () { return 1 + Math.floor(Math.random() * 4); };
  let count = 0;
  prog.targets.forEach(function (t) {
    const target = findUser_(t.target_user_id);
    const depts = critDeptsOf_(critMap, t.target_user_id);
    const cs = crit.filter(function (it) { return depts.indexOf(it.group) >= 0; });
    const critSelected = cs.map(function (it) { return it.item_id; });
    const plan = [
      [t.rep.concat(t.peer, t.self), qual],
      [t.quant, cs],
      [t.store, field]
    ];
    plan.forEach(function (p) {
      if (!p[1].length) return;
      p[0].forEach(function (ev) {
        const sc = {};
        p[1].forEach(function (it) { sc[it.item_id] = rnd(); });
        upsertStaffEval_(ev.evaluator_id, t.target_user_id, period, sc, critSelected);
        count++;
      });
    });
  });
  return { seeded: count, period: period };
}

// ===== 評価の確認（N1）：N2ごとの評価を、代表40％・他の幹部20％・店長・現場40％で合算 =====
// 各評価者の点＝その人が付けた項目の平均（1〜4）。区分ごとに平均し、区分を100点に換算して合計する（300点満点）
function scoresOf_(raw) {
  let stored = {};
  if (txt_(raw)) { try { stored = JSON.parse(txt_(raw)) || {}; } catch (e) { stored = {}; } }
  return (stored.scores && typeof stored.scores === 'object') ? stored.scores : stored;
}
function listEvalResults_(req) {
  ensureSheet_('staff_evals');
  const open = openPeriod_();
  const period = req && req.period ? String(req.period) : (open ? txt_(open.period) : '');
  if (!period) return [];
  const users = sheetRows_('users');
  const byId = {};
  users.forEach(function (u) { byId[String(u.user_id)] = u; });
  const stores = sheetRows_('stores');
  const evals = sheetRows_('staff_evals').filter(function (e) { return txt_(e.period) === period; });
  const kinds = itemKindMap_();
  const items = listEvalItems_().items;
  const kindOf = function (it) { return (it.kind === '基準' || it.kind === '現場') ? it.kind : '定性'; };
  // 区分の有無（項目が1つもない区分は合計に入れない）
  const has = { qual: items.some(function (it) { return kindOf(it) === '定性'; }),
    quant: items.some(function (it) { return kindOf(it) === '基準'; }),
    field: items.some(function (it) { return kindOf(it) === '現場'; }) };
  const requiredKeys = ['qual', 'quant', 'field'].filter(function (k) { return has[k]; });
  return users.filter(function (u) { return u.role === 'N2' && isActive_(u); }).map(function (t) {
    const tid = String(t.user_id);
    const myStores = stores.filter(function (s) { return String(s.admin_name) === tid; })
      .map(function (s) { return txt_(s.store_name); }).filter(function (n) { return n !== ''; });
    const groups = { rep: [], peer: [], quant: [], store: [], self: [] };
    const details = [];
    evals.filter(function (e) { return String(e.target_user_id) === tid; }).forEach(function (e) {
      const ev = byId[String(e.evaluator_id)];
      if (!ev) return;
      let group = null;
      if (String(ev.user_id) === tid) group = 'self';
      else if (ev.role === 'N1') group = 'rep';
      else if (ev.role === 'N2') group = 'peer';
      else if (ev.role === 'N4') group = 'quant';
      else if (ev.role === 'N3' && myStores.indexOf(txt_(ev.store_name)) >= 0) group = 'store';
      if (!group) return;
      const want = group === 'quant' ? '基準' : (group === 'store' ? '現場' : '定性');
      const sc = scoresOf_(e.scores);
      const clean = {};
      Object.keys(sc).forEach(function (k) {
        const v = Number(sc[k]);
        if (v >= 1 && v <= 4 && (kinds[k] || '定性') === want) clean[k] = v;
      });
      const vals = Object.keys(clean).map(function (k) { return clean[k]; });
      if (!vals.length) return;
      const avg = vals.reduce(function (a, b) { return a + b; }, 0) / vals.length;
      groups[group].push(avg);
      details.push({ group: group, user_id: String(ev.user_id), name: txt_(ev.name), items: vals.length, avg: avg, scores: clean });
    });
    const stat = function (arr) {
      return { avg: arr.length ? arr.reduce(function (a, b) { return a + b; }, 0) / arr.length : null, count: arr.length };
    };
    const qual = stat(groups.rep.concat(groups.peer));
    const quant = stat(groups.quant);
    const field = stat(groups.store);
    const self = stat(groups.self);
    const to100 = function (s) { return s.avg === null ? null : s.avg / 4 * 100; };
    const parts = { qual: to100(qual), quant: to100(quant), field: to100(field) };
    const avail = requiredKeys.filter(function (k) { return parts[k] !== null; });
    const total = avail.length ? avail.reduce(function (a, k) { return a + parts[k]; }, 0) : null;
    return {
      user_id: tid, name: txt_(t.name), stores: myStores,
      qual: qual, quant: quant, field: field, self: self,
      rep: stat(groups.rep), peer: stat(groups.peer),
      details: details.slice().sort(function (a, b) {
        const o = { rep: 0, peer: 1, quant: 2, store: 3, self: 4 };
        return o[a.group] - o[b.group];
      }),
      parts: parts,
      total: total,
      total_max: requiredKeys.length * 100,
      partial: avail.length > 0 && avail.length < requiredKeys.length
    };
  });
}

// 評価の進捗：対象N2ごとに、評価すべき人（代表・他のN2・店長）の済／未
function evalProgress_(period) {
  ensureSheet_('staff_evals');
  const users = sheetRows_('users');
  const active = users.filter(function (u) { return isActive_(u); });
  const n1s = active.filter(function (u) { return u.role === 'N1'; });
  const n2s = active.filter(function (u) { return u.role === 'N2'; });
  const n3s = active.filter(function (u) { return u.role === 'N3'; });
  const n4s = active.filter(function (u) { return u.role === 'N4'; });
  const stores = sheetRows_('stores');
  const items = listEvalItems_().items;
  const kindOf = function (it) { return (it.kind === '基準' || it.kind === '現場') ? it.kind : '定性'; };
  const hasField = items.some(function (it) { return kindOf(it) === '現場'; });
  const critGroups = items.filter(function (it) { return kindOf(it) === '基準'; }).map(function (it) { return it.group; });
  const critMap = critTargetsMap_();
  const done = {};
  sheetRows_('staff_evals').filter(function (e) { return txt_(e.period) === period; }).forEach(function (e) {
    if (Object.keys(scoresOf_(e.scores)).length) done[String(e.target_user_id) + '|' + String(e.evaluator_id)] = true;
  });
  const pick = function (list, tid, group) {
    return list.map(function (ev) {
      return { evaluator_id: String(ev.user_id), name: txt_(ev.name), group: group, done: !!done[tid + '|' + String(ev.user_id)] };
    });
  };
  const targets = n2s.map(function (t) {
    const tid = String(t.user_id);
    const managed = stores.filter(function (s) { return String(s.admin_name) === tid; })
      .map(function (s) { return txt_(s.store_name); }).filter(function (n) { return n !== ''; });
    const depts = critDeptsOf_(critMap, tid);
    const hasCrit = depts.some(function (d) { return critGroups.indexOf(d) >= 0; });
    const rep = pick(n1s, tid, 'rep');
    const peer = pick(n2s.filter(function (x) { return String(x.user_id) !== tid; }), tid, 'peer');
    const quant = hasCrit ? pick(n4s, tid, 'quant') : [];
    const store = hasField ? pick(n3s.filter(function (x) { return managed.indexOf(txt_(x.store_name)) >= 0; }), tid, 'store') : [];
    const self = pick([t], tid, 'self');
    const all = rep.concat(peer, quant, store, self);
    return {
      target_user_id: tid, name: txt_(t.name), stores: managed,
      rep: rep, peer: peer, quant: quant, store: store, self: self,
      done: all.filter(function (x) { return x.done; }).length, total: all.length
    };
  });
  const missing = targets.reduce(function (a, t) { return a + (t.total - t.done); }, 0);
  return { period: period, targets: targets, missing: missing, complete: targets.length > 0 && missing === 0 };
}

// 評価期間の画面用：期間の状態・進捗・終了した期間の一覧
function evalOverview_(req) {
  const open = openPeriod_();
  const rows = periodRows_();
  const period = req && req.period ? String(req.period) : (open ? txt_(open.period) : '');
  const rec = rows.find(function (p) { return txt_(p.period) === period; });
  const status = rec ? txt_(rec.status) : '';
  const ended = rows.filter(function (p) { return txt_(p.status) === '終了'; })
    .map(function (p) { return txt_(p.period); })
    .sort(function (a, b) { return periodKey_(b) - periodKey_(a); });
  const prog = status === '進行中' ? evalProgress_(period) : { targets: [], missing: 0, complete: false };
  return {
    period: period, status: status, has_open: !!open, ended: ended,
    targets: prog.targets, missing: prog.missing, complete: prog.complete
  };
}

// ===== 共通 =====

function createUserRaw_(u) {
  const salt = 's_' + Utilities.getUuid();
  const now = new Date();
  appendRow_('users', {
    user_id: String(u.user_id),
    name: u.name,
    role: u.role,
    password_hash: hashPassword_(salt, u.password),
    salt: salt,
    is_active: true,
    created_at: now,
    updated_at: now,
    job_types: '',
    menus: menusToCell_(u.menus === undefined ? defaultMenus_(u.role) : u.menus),
    store_name: txt_(u.store_name),
    password_view: String(u.password)
  });
}

function validateUserInput_(req, needPassword) {
  if (!req.user_id || !/^[A-Za-z0-9_.-]{3,32}$/.test(String(req.user_id))) throw new Error('invalid_user_id');
  if (!req.name) throw new Error('name_required');
  if (ROLES.indexOf(req.role) < 0) throw new Error('invalid_role');
  if (needPassword && String(req.password || '').length < 4) throw new Error('password_too_short');
}

function randomPassword_() {
  return Utilities.getUuid().replace(/-/g, '').slice(0, 12);
}

function hashPassword_(salt, password) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + ':' + password, Utilities.Charset.UTF_8);
  return 'sha256$' + bytes.map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
}

function normWeek_(v) {
  return v ? fmtDate_(v) : currentWeekMonday_();
}

function assertMonday_(week) {
  const d = new Date(week + 'T00:00:00+09:00');
  if (isNaN(d.getTime()) || Utilities.formatDate(d, TZ, 'u') !== '1') throw new Error('invalid_week');
}

function currentWeekMonday_() {
  const d = new Date();
  const day = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - day);
  return Utilities.formatDate(d, TZ, 'yyyy-MM-dd');
}

function isActive_(u) {
  return u.is_active === true || String(u.is_active).toUpperCase() === 'TRUE';
}

function findUser_(userId) {
  return sheetRows_('users').find(function (u) { return String(u.user_id) === String(userId); }) || null;
}

function publicUser_(u) {
  return { user_id: String(u.user_id), name: u.name, role: u.role, is_active: isActive_(u), menus: parseMenus_(u.menus, u.role), store_name: txt_(u.store_name) };
}

// 表示メニュー（週報・評価・アカウント管理・評価項目管理・店舗登録）
const MENU_KEYS_ = ['weekly', 'weekly_input', 'eval', 'eval_input', 'eval_guide', 'accounts', 'items', 'goals', 'stores'];
// 自分自身で変更できるメニュー（ほかは現状を維持）
const SELF_MENU_KEYS_ = ['weekly_input', 'eval_guide', 'goals'];
function defaultMenus_(role) {
  if (role === 'N1') return MENU_KEYS_.slice();
  if (role === 'N4') return ['eval_input'];
  return ['weekly_input'];
}
// 未設定（空）のアカウントは権限ごとの初期値にする
function parseMenus_(v, role) {
  const raw = txt_(v);
  if (raw === '') return defaultMenus_(role);
  return raw.split(',').map(function (k) { return k.trim(); }).filter(function (k) { return MENU_KEYS_.indexOf(k) >= 0; });
}
// 保存用。すべて外された場合は「none」と書き、初期値に戻らないようにする
function menusToCell_(v) {
  const list = Array.isArray(v) ? v.filter(function (k) { return MENU_KEYS_.indexOf(k) >= 0; }) : [];
  return list.length ? list.join(',') : 'none';
}

// シートの「広報,人事」の文字列を配列にする
function parseJobs_(v) {
  return txt_(v).split(',').map(function (s) { return s.trim(); }).filter(function (s) { return s !== ''; });
}

// 受け取った職種の配列を、保存用の文字列にする
function normJobs_(v) {
  return Array.isArray(v) ? v.map(function (s) { return String(s).trim(); }).filter(function (s) { return s !== ''; }) : [];
}

function serializeReport_(r) {
  return {
    report_id: String(r.report_id), user_id: String(r.user_id), week_start: fmtDate_(r.week_start),
    daily: txt_(r.daily), progress: txt_(r.progress), next_week: txt_(r.next_week), current_work: txt_(r.current_work),
    actual: txt_(r.actual), plan: txt_(r.plan), issues: txt_(r.issues), reflection: txt_(r.reflection),
    next_goal: txt_(r.next_goal), decision_needed: txt_(r.decision_needed),
    review_result: txt_(r.review_result), review_reason: txt_(r.review_reason),
    review_improvement: txt_(r.review_improvement), review_learning: txt_(r.review_learning),
    status: r.status, submitted_at: fmt_(r.submitted_at), updated_at: fmt_(r.updated_at)
  };
}

function serializeEval_(e) {
  return {
    evaluation_id: String(e.evaluation_id), report_id: String(e.report_id), evaluator_id: String(e.evaluator_id),
    score: e.score, comment: e.comment, evaluated_at: fmt_(e.evaluated_at)
  };
}

// 空欄・未設定を空文字にする
function txt_(v) {
  return v === undefined || v === null ? '' : String(v);
}

function fmt_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ, 'yyyy-MM-dd HH:mm:ss');
  return v === '' || v === undefined ? '' : String(v);
}

function fmtDate_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
  return String(v).slice(0, 10);
}

function sheetRows_(name) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  const values = sh.getDataRange().getValues();
  const headers = SHEET_DEFS[name];
  const rows = [];
  for (let i = 1; i < values.length; i++) {
    if (values[i][0] === '') continue;
    const o = { _row: i + 1 };
    headers.forEach(function (h, j) { o[h] = values[i][j]; });
    rows.push(o);
  }
  return rows;
}

// 見出し行が足りない（新しい列を追加した直後など）ときは、見出しを書き直す
function ensureHeaders_(sh, name) {
  const headers = SHEET_DEFS[name];
  const current = sh.getRange(1, 1, 1, headers.length).getValues()[0];
  if (current.join('|') !== headers.join('|')) {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
  }
}

function appendRow_(name, obj) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  ensureHeaders_(sh, name);
  sh.appendRow(SHEET_DEFS[name].map(function (h) { return obj[h] === undefined ? '' : obj[h]; }));
}

function updateRow_(name, rowNum, changes) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  ensureHeaders_(sh, name);
  const headers = SHEET_DEFS[name];
  const range = sh.getRange(rowNum, 1, 1, headers.length);
  const current = range.getValues()[0];
  headers.forEach(function (h, j) { if (changes[h] !== undefined) current[j] = changes[h]; });
  range.setValues([current]);
}

// ===== 店舗登録（店長名・管理者名）=====
function listStores_() {
  return sheetRows_('stores').map(function (s) {
    return { store_name: txt_(s.store_name), manager_name: txt_(s.manager_name), admin_name: txt_(s.admin_name) };
  });
}

// 店舗名称が一致する行を更新し、なければ追加する
function saveStores_(req) {
  const list = Array.isArray(req.stores) ? req.stores : [];
  const existing = sheetRows_('stores');
  const now = new Date();
  let saved = 0;
  list.forEach(function (s) {
    const name = txt_(s.store_name).trim();
    if (!name) return;
    const changes = { manager_name: txt_(s.manager_name).trim(), admin_name: txt_(s.admin_name).trim(), updated_at: now };
    const row = existing.find(function (x) { return String(x.store_name) === name; });
    if (row) {
      updateRow_('stores', row._row, changes);
    } else {
      appendRow_('stores', Object.assign({ store_name: name }, changes));
    }
    saved++;
  });
  return { saved: saved };
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// ===== 年間目標（TOPに表示する文言）=====
const ANNUAL_GOALS_KEY_ = 'annual_goals';
function defaultAnnualGoals_() {
  return {
    headings: { goals: '2027年目標', schedule: '出店スケジュール', budget: '求人予算（年間）', focus: '2027年度の重点施策' },
    goals: [
      { label: '全店舗売上', value: '8', unit: '億円' },
      { label: '既存店の売上（前年比）', value: '+8', unit: '%' },
      { label: '新店舗数', value: '5', unit: '店舗' },
      { label: '年末の営業店舗数', value: '22', unit: '店舗' },
      { label: '新しく働き始める仲間', value: '20', unit: '名' },
      { label: '既存スタッフの年間離職率', value: '5', unit: '%' }
    ],
    schedule: [
      { when: '3月末まで', text: '関西・沖縄で各1店、合計2店舗を開業', note: '' },
      { when: '9月ごろ', text: '関西・沖縄で各1店、さらに2店を開業', note: '' },
      { when: '年末まで', text: '三宮の移転先1店を開業', note: '現店舗は12月の契約満了近くまで営業し、新店舗へつなぎます。' }
    ],
    budget: {
      title: '年間の総採用予算', total: '1,248', unit: '万円',
      items: [{ label: '求人活動費', value: '648' }, { label: '入社祝い金', value: '600' }]
    },
    focus: [
      { text: '営業時間の短縮・料金改定・付加価値報酬' },
      { text: '日本理容・琉球理容の独自商品。開発に着手し、店頭販売を始める' },
      { text: 'サークル活動を拡充し、店舗を越えた交流の機会を増やす' },
      { text: '沖縄の新事業「スカルプインク」' }
    ]
  };
}
// 保存前に長さと形を整える（空の行は捨てる）
function sanitizeAnnualGoals_(v) {
  const o = v && typeof v === 'object' ? v : {};
  const s = function (x) { return txt_(x).trim().slice(0, 200); };
  const arr = function (a, n, f) {
    return (Array.isArray(a) ? a : []).slice(0, n).map(f)
      .filter(function (r) { return Object.keys(r).some(function (k) { return r[k] !== ''; }); });
  };
  const h = o.headings || {};
  const b = o.budget || {};
  return {
    headings: { goals: s(h.goals), schedule: s(h.schedule), budget: s(h.budget), focus: s(h.focus) },
    goals: arr(o.goals, 12, function (g) { return { label: s(g.label), value: s(g.value), unit: s(g.unit) }; }),
    schedule: arr(o.schedule, 12, function (x) { return { when: s(x.when), text: s(x.text), note: s(x.note) }; }),
    budget: {
      title: s(b.title), total: s(b.total), unit: s(b.unit),
      items: arr(b.items, 8, function (i) { return { label: s(i.label), value: s(i.value) }; })
    },
    focus: arr(o.focus, 12, function (f) { return { text: s(f.text) }; })
  };
}
function siteRow_(key) {
  ensureSheet_('site_settings');
  return sheetRows_('site_settings').find(function (r) { return txt_(r.key) === key; }) || null;
}
function getAnnualGoals_() {
  const row = siteRow_(ANNUAL_GOALS_KEY_);
  if (row && txt_(row.value)) {
    try { return JSON.parse(txt_(row.value)); } catch (e) { /* 壊れていたら初期値 */ }
  }
  return defaultAnnualGoals_();
}
function saveAnnualGoals_(me, req) {
  const d = sanitizeAnnualGoals_(req.goals);
  const obj = { key: ANNUAL_GOALS_KEY_, value: JSON.stringify(d), updated_at: nowStr_(), updated_by: String(me.user_id) };
  const row = siteRow_(ANNUAL_GOALS_KEY_);
  if (row) updateRow_('site_settings', row._row, obj);
  else appendRow_('site_settings', obj);
  return { saved: true };
}
