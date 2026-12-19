// ===== 評価項目（スプシからの初期データ。編集内容は「eval_items」シートに保存）=====

const EVAL_SHEET = 'eval_items';
const EVAL_HEADERS = ['item_id', 'kind', 'group', 'no', 'name', 'l1', 'l2', 'l3', 'l4', 'evidence'];
const EVAL_NOTE_KIND = '説明';
const DEFAULT_EVAL_NOTE = "各項目を４段階で評価し、代表40％、他の幹部20％、店長・現場40％の割合で各グループの平均点を合算します。\n10項目は同じ配点です。自己評価は総合点に加えず、本人と周囲の見方が違う点を面談で確認する際の参考にします。";
const DEFAULT_EVAL_ITEMS = [
  {
    "kind": "定性",
    "group": "",
    "no": "1",
    "name": "理念理解",
    "l1": "理念・社訓の意味を理解できておらず、顧客第一や仲間との協力、誠実な判断に結びついていない。",
    "l2": "理念・社訓の言葉は理解しているが、顧客の利便性、仲間との協力、奉仕・感謝を具体的な判断に反映できていない。",
    "l3": "会社の存在意義、顧客第一、利便性、仲間との協力、向上・奉仕・感謝・誠実・和の意味を理解し、事例に即して判断・説明できる。",
    "l4": "理念の背景まで理解し、顧客満足と会社の持続的成長を両立する判断を行い、周囲も理念に沿って自ら判断できるよう導いている。",
    "evidence": "方針説明、会議での判断理由"
  },
  {
    "kind": "定性",
    "group": "",
    "no": "2",
    "name": "理念実践・貢献",
    "l1": "自己都合や効率を優先し、顧客への誠実な対応、仲間への配慮、会社の定めた方針を欠く行動が見られる。",
    "l2": "顧客第一や協力の意識はあるが、接客・技術の妥協、意見の聞き取り不足、改善の未完了など、実践や貢献に不足がある。",
    "l3": "顧客を公平に扱い、品質・利便性・効率を両立し、仲間の意見を理解して協力するなど、理念・社訓を日々実践し会社に貢献している。",
    "l4": "自ら理念を実践し、仲間への伴走や改善の仕組みづくりを通じて、顧客満足・人材成長・サービス品質の向上を実現し、組織全体に波及させている。",
    "evidence": "顧客対応、店舗改善、周囲への波及"
  },
  {
    "kind": "定性",
    "group": "",
    "no": "3",
    "name": "人間性・誠実性",
    "l1": "事実の隠蔽、責任転嫁、不公平な対応など信頼を損なう行動がある。",
    "l2": "誠実に対応しようとしているが、報告の遅れや言動の不一致が見られる。",
    "l3": "立場にかかわらず公平に接し、都合の悪い事実も正確に報告し、約束を守っている。",
    "l4": "困難な局面でも誠実さを貫き、周囲が率直に相談・報告できる信頼関係を築いている。",
    "evidence": "報告内容、約束の履行、トラブル時の対応"
  },
  {
    "kind": "定性",
    "group": "",
    "no": "4",
    "name": "関係構築・協調性",
    "l1": "他者の意見を聞かず、必要な連携を怠り、業務に支障を生じさせている。",
    "l2": "連絡や協力は行うが、相手の事情や意見の背景への理解が不足している。",
    "l3": "相手の立場や背景を理解し、意見の違いがあっても対話を通じて協力関係を築いている。",
    "l4": "部門や店舗を越えた対立・課題を調整し、継続的に協力できる関係を形成している。",
    "evidence": "部門間連携、会議、意見調整"
  },
  {
    "kind": "定性",
    "group": "",
    "no": "5",
    "name": "現状把握・本質理解",
    "l1": "事実確認をせず、思い込みや表面的な情報で問題を捉えている。",
    "l2": "情報収集は行うが、原因や背景の分析が浅く、重要な要因を見落としている。",
    "l3": "数値、現場の状況、関係者の意見を照合し、問題の原因と背景を適切に把握できる。",
    "l4": "複数の課題の関連や潜在的な問題まで見抜き、組織が取り組むべき本質を明らかにしている。",
    "evidence": "分析資料、現場確認、原因整理"
  },
  {
    "kind": "定性",
    "group": "",
    "no": "6",
    "name": "判断力",
    "l1": "根拠が乏しいまま判断し、必要な対応を見落とす、または不要な変更を行う。",
    "l2": "根拠を集めて判断するが、優先順位や影響の見極めに不足がある。",
    "l3": "現状と目的を照らし、改善の要否・優先順位を正しく判断し、その妥当性を説明できる。",
    "l4": "全社への影響、将来リスク、費用対効果を踏まえ、複雑な選択肢から適切な判断を導き成果につなげている。",
    "evidence": "判断理由、選択肢比較、判断後の結果"
  },
  {
    "kind": "定性",
    "group": "",
    "no": "7",
    "name": "発案・企画力",
    "l1": "課題を認識しても提案せず、必要な取り組みを他者任せにしている。",
    "l2": "提案はするが、目的や実現方法、期待効果が具体化されていない。",
    "l3": "課題に即した実行可能な案を立て、目的・方法・必要な資源を明確にしている。",
    "l4": "既存の枠にとらわれない有効な企画を生み出し、関係者を巻き込んで大きな成果につなげている。",
    "evidence": "企画書、提案内容、実施結果"
  },
  {
    "kind": "定性",
    "group": "",
    "no": "8",
    "name": "計画・実行・責任遂行力",
    "l1": "計画を立てずに担当業務を放置する。理由のない未提出や報告漏れを、指摘後も繰り返している。",
    "l2": "予定は立てるが、期限や完了条件が曖昧で、未達の原因確認や計画の修正が遅れている。",
    "l3": "毎週、重点目標の期限と完了条件を決める。実績と照らして遅れを報告・修正し、求められる品質と成果を確保する。",
    "l4": "障害を先読みし、関係者と優先順位や進め方を調整する。難しい状況でも計画を立て直し、期待を超える成果を上げる。",
    "evidence": "週報⑦と翌週①、②〜④、進捗・完了の記録、関係者への確認"
  },
  {
    "kind": "定性",
    "group": "",
    "no": "9",
    "name": "向上心・自己成長・自己改善力",
    "l1": "自分の課題に向き合わず、指摘を受けても実践や改善に取り組まない。",
    "l2": "反省や学習の記録はあるが、実務で試す機会が少なく、行動の変化を確認できない。",
    "l3": "自分の判断や行動を振り返り、課題に応じて学んだことを実務で試し、仕事の進め方や能力の向上を確認できる。",
    "l4": "自ら難しい課題を選び、試行と検証を重ねて成果につなげる。学んだ方法を周囲に伝え、ほかの人の成長にも役立てる。",
    "evidence": "週報⑤⑥、試す前後の業務記録、店長の声、月次面談での確認"
  },
  {
    "kind": "定性",
    "group": "",
    "no": "10",
    "name": "奉仕・人材育成力",
    "l1": "周囲の困り事や成長課題に関心を示さず、必要な支援を行っていない。",
    "l2": "相談対応や支援は行うが、相手の課題に応じた働きかけやその後の確認が不足している。",
    "l3": "相手の状況に合った支援や助言を行い、自立や能力向上につなげている。",
    "l4": "継続的に人材が育つ環境をつくり、次の担い手の成長や組織全体の能力向上を実現している。",
    "evidence": "支援記録、育成後の行動変化、後継者の成長"
  }
];

function evalSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(EVAL_SHEET);
  if (!sh) {
    sh = ss.insertSheet(EVAL_SHEET);
    sh.getRange(1, 1, 1, EVAL_HEADERS.length).setValues([EVAL_HEADERS]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

// 評価項目を取得（シートが空のときは初期データを返す）
function listEvalItems_() {
  const values = evalSheet_().getDataRange().getValues();
  const rows = values.slice(1).filter(function (r) { return String(r[0]) !== ''; });
  const noteRow = rows.find(function (r) { return String(r[1]) === EVAL_NOTE_KIND; });
  const items = rows.filter(function (r) { return String(r[1]) !== EVAL_NOTE_KIND; }).map(evalRowToItem_);
  if (items.length === 0) {
    return {
      note: DEFAULT_EVAL_NOTE,
      items: DEFAULT_EVAL_ITEMS.map(function (it, i) { return Object.assign({ item_id: 'd_' + (i + 1) }, it); }),
      is_default: true
    };
  }
  return { note: noteRow ? txt_(noteRow[4]) : '', items: items, is_default: false };
}

// 評価項目を保存（シートの内容を入れ替える）
function saveEvalItems_(req) {
  const items = Array.isArray(req.items) ? req.items : [];
  const rows = [];
  rows.push(['e_note', EVAL_NOTE_KIND, '', '', txt_(req.note), '', '', '', '', '']);
  items.forEach(function (it) {
    const name = txt_(it.name).trim();
    if (name === '') return;
    rows.push([
      txt_(it.item_id) || ('e_' + Utilities.getUuid()),
      txt_(it.kind).trim(), txt_(it.group).trim(), txt_(it.no).trim(), name,
      txt_(it.l1), txt_(it.l2), txt_(it.l3), txt_(it.l4), txt_(it.evidence)
    ]);
  });
  const sh = evalSheet_();
  const last = sh.getLastRow();
  if (last > 1) sh.getRange(2, 1, last - 1, EVAL_HEADERS.length).clearContent();
  sh.getRange(2, 1, rows.length, EVAL_HEADERS.length).setValues(rows);
  return { saved: rows.length - 1 };
}

function evalRowToItem_(r) {
  return {
    item_id: String(r[0]), kind: txt_(r[1]), group: txt_(r[2]), no: txt_(r[3]), name: txt_(r[4]),
    l1: txt_(r[5]), l2: txt_(r[6]), l3: txt_(r[7]), l4: txt_(r[8]), evidence: txt_(r[9])
  };
}
