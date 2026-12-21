import { createSearchWorker } from './worker-client.js';
import { esc, sheet, describe, play } from './sheet.js';
import { lines } from './text.js';
import { techniques } from './reasoning.js';
import { expandPuzzle } from './composition.js';
import { calibrate, studyPrediction, addTrial, eventNames, sameStudy, summarize, trialSummary } from './trials.js';
import { mountTrial, trialHTML } from './trial-play.js';

const seconds = (ms) => ms == null ? '未計測' : (ms / 1000).toLocaleString('ja-JP', { maximumFractionDigits: 1 }) + '秒';
const labels = { unique: '答えは1つ', multiple: '答えが複数', none: '解なし', limited: '検査未完了' };

function comparison(s) {
    if (!s.examples.length) return '';
    return '<details class="evidence"><summary>組ごとの予測　' + s.kept + ' / ' + s.tried +
        ' 組が成立' + (s.examples.length < s.tried ? '（先頭32組を表示）' : '') + '</summary><ol>' +
        s.examples.map((e) => '<li><b>' + (e.ok ? '○ 成立' : '× 棄却') + '</b>　' +
            esc(e.choice || '指定の素材') + ' → ' + esc(e.prediction) +
            (e.detail ? '<small>' + esc(e.detail) + '</small>' : '') + '</li>').join('') + '</ol></details>';
}

function step(s, number, focus) {
    return '<article class="deduction' + (focus ? ' focus' : '') + '"><div class="spread"><b>' +
        number + '　' + esc(s.title) + '</b>' + (focus ? '<span class="tag warn">注目する一手</span>' : '') +
        '</div>' + (s.links.length ? '<small>手順 ' + s.links.join('・') + ' の結果を使用</small>' : '') +
        '<p>' + esc(s.action) + '</p>' + (s.reason ? '<p class="sub">' + esc(s.reason) + '</p>' : '') +
        s.changes.map((c) => '<p class="change">' + esc(c.label) + '　<b>' + c.before + ' → ' +
            c.after + '</b>　' + esc(c.remaining.join('・')) + (c.after > c.remaining.length ? ' ほか' : '') +
            '</p>').join('') + '<strong>→ ' + esc(s.conclusion) + '</strong>' + comparison(s) + '</article>';
}

export function renderReport({ proof, model, rating }) {
    let html = '<div class="spread"><h3>公開条件の検査</h3><span class="tag' +
        (proof.status === 'unique' ? '' : ' warn') + '">' + labels[proof.status] +
        (proof.status === 'limited' ? '' : '　' + proof.paths + '経路 ／ ' + proof.answers + '答え') + '</span></div>';
    if (!model) return html + '<p>' + (proof.status === 'limited' ? esc(proof.reason) +
        '　検査を完了できなかったため、難度は保留です。' : '全条件に合う組がありません。手がかりを見直してください。') + '</p>';
    if (rating) {
        const n = model.steps.slice(0, rating.focus + 1).filter((s) => s.type !== 'read').length;
        html += '<div class="burden"><div class="spread"><h3>推定負荷　' + rating.band + '</h3><b>' +
            rating.score + ' / 8 点</b></div><div class="axes">' + rating.axes.map((a) =>
            '<div><small>' + esc(a.label) + '　' + a.value + ' / 2</small><b>' + esc(a.detail) +
            '</b><meter min="0" max="2" value="' + a.value + '"></meter></div>').join('') +
            '</div><p><b>手順 ' + n + ' を助けるなら　</b>' + esc(rating.suggestion) +
            '</p><details><summary>ヒントを段階的に出すには</summary><ol>' +
            rating.guidance.map(([label, value]) => '<li><b>' + label + '</b>　' + esc(value) + '</li>').join('') +
            '</ol><small>作問者向けの案です。試遊で表示するヒントには自動で追加されません。</small></details>' +
            '<details><summary>点数の読み方</summary><p>一度に比べる組は2組以下、3〜8組、9組以上で0、1、2点。' +
            '先の判断を使う連鎖は1段以下、2段、3段以上で0、1、2点。知識・操作は1種類につき1点で最大2点。' +
            '仮定して矛盾を見つけた場合は2点です。合計0〜1点は軽い、2〜3点は標準、4〜5点はやや重い、6〜8点は重いとします。</p>' +
            '<p>この手順を比較するための仮の尺度です。正答率、所要時間、文章の自然さは試遊で確かめます。</p></details></div>';
    } else {
        const status = proof.status === 'multiple' ? '別の答えが残っています' :
            model.status === 'limited' ? '手順の検査上限に達しました' : 'この設定では行き詰まりました';
        html += '<div class="obstacle"><h3>' + status + '　難度は保留</h3><p>' +
            esc(model.message || model.conflict || '') + '</p>' +
            (model.remaining ?? []).map((r) => '<p>' + esc(r.label) + '　' + r.count + '候補　' +
                esc(r.examples.join('・')) + (r.examples.length < r.count ? ' ほか' : '') + '</p>').join('') +
            (model.hint ? '<strong>改善案　' + esc(model.hint) + '</strong>' : '') + '</div>';
    }
    const reads = model.steps.filter((s) => s.type === 'read');
    const decisions = model.steps.filter((s) => s.type !== 'read');
    html += '<h3>解き手の推論例</h3>';
    if (!decisions.length) html += '<p>まだ確定できた手順はありません。</p>';
    let n = 0;
    for (const [i, s] of model.steps.entries()) {
        if (s.type === 'read') continue;
        if (s.type === 'answer' && reads.length) {
            html += '<details><summary>答えまでの読み取り　' + reads.length + '工程</summary>' +
                reads.map((r) => '<p><b>' + esc(r.title) + '</b>　' + esc(r.action) + '<br>' +
                    esc(r.reason) + ' → ' + esc(r.conclusion) + '</p>').join('') + '</details>';
        }
        html += step(s, ++n, rating?.focus === i);
    }
    const noChange = model.observations?.filter((o) => !decisions.some((s) => s.title === o.title)) ?? [];
    if (noChange.length) html += '<details' + (!decisions.length ? ' open' : '') +
        '><summary>候補を絞れなかった手がかり　' + noChange.length + '件</summary>' +
        noChange.map((o) => '<div>' + esc(o.title) + comparison(o) + '</div>').join('') + '</details>';
    if (model.alternatives) html += '<div>残った素材から予測できる出力（未照合の条件を含む場合があります）' +
        comparison(model.alternatives) + '</div>';
    if (model.trialNotes.length) html += '<details><summary>仮定の検討　' + model.trialNotes.length + '回</summary><ol>' +
        model.trialNotes.map((t) => '<li>' + esc(t.what) + '　' + t.deductions + '手後　' +
            (t.conflict ? esc(t.conflict) + ' に反する' : '矛盾は未発見') + '</li>').join('') + '</ol></details>';
    return html;
}

export function renderSummary(rows) {
    if (!rows.length) return '<p class="sub">未実測です。この問題用紙とヒントに一致する記録はまだありません。</p>';
    const stats = summarize(rows);
    const median = (a) => a.count ? a.median + ' / 5（' + a.count + '件）' : '未回答';
    return '<div class="axes"><div><small>ヒントなしで正解</small><b>' + stats.unaided + ' / ' + stats.total +
        '件</b></div><div><small>全正解 ／ 途中終了</small><b>' + stats.solved + '件 ／ ' + stats.quit +
        '件</b></div><div><small>正解までの中央値</small><b>' + seconds(stats.time) +
        '</b></div><div><small>ヒント ／ 誤答の合計</small><b>' + stats.hints + '回 ／ ' + stats.wrong +
        '回</b></div><div><small>体感難度の中央値</small><b>' + median(stats.difficulty) +
        '</b></div><div><small>問題文の自然さの中央値</small><b>' + median(stats.clarity) +
        '</b></div><div><small>正しい規則の説明までの中央値</small><b>' + seconds(stats.ruleTime) +
        '（確認済み' + stats.confirmed + '件）</b></div></div><p class="sub">受け取った記録だけを集計します。' +
        '規則を説明できた時点は、作問者がメモを確認して指定します。</p>' +
        rows.map((row, i) => {
            const s = trialSummary(row);
            const rules = row.events.flatMap((e, j) => e.type === 'rule' && e.text.trim() ?
                ['<option value="' + j + '"' + (j === row.confirmedRule ? ' selected' : '') + '>' +
                    seconds(e.ms) + '　' + esc(e.text.slice(0, 48)) + '</option>'] : []);
            return '<details><summary>試遊 ' + (i + 1) + '　' + (s.solved ? '正解' : '途中終了') + '　' +
                seconds(s.time) + '　ヒント ' + s.hints + '回 ／ 誤答 ' + s.wrong + '回</summary><ol>' +
                row.events.map((e) => '<li>' + seconds(e.ms) + '　' + eventNames[e.type] + '　' +
                    esc(e.text) + '</li>').join('') + '</ol><p>体感難度 ' + (row.difficulty ?? '未回答') +
                '　自然さ ' + (row.clarity ?? '未回答') + '　' + esc(row.feedback) + '</p>' +
                (rules.length ? '<label>初めて正しい規則を説明したメモ<select data-rule="' + i +
                    '"><option value="">未確認・該当なし</option>' + rules.join('') + '</select></label>' : '') +
                '<label>作問者の解釈と改善案<textarea rows="2" maxlength="400" data-interpret="' + i + '">' +
                esc(row.interpretation) + '</textarea></label><button data-remove-trial="' + i +
                '">この記録を削除</button></details>';
        }).join('');
}

export function calibrationText(rows) {
    const r = calibrate(rows);
    return '<details><summary>工房全体の試遊と推定点を比べる　'+r.total+'件</summary>' +
        '<p>語を個別に絞る方法（第1版、32組、仮定あり）を基準にします。分母は途中終了を含む試遊件数です。推定点のない記録は'+r.missing+'件で、比較から外します。</p>' +
        r.bands.map((b,i)=>'<p>'+['0〜1','2〜3','4〜5','6〜8'][i]+'点　ヒントなし正解 '+b.correct+' / '+b.n+' 件　途中終了 '+b.quit+'件</p>').join('')+
        '<p>似た工程を一つの群にまとめ、1群ずつ外して残りから正解率を予測します。'+r.families+'群。'+
        (r.evaluated ? '評価'+r.evaluated+'件の平均二乗誤差は点数帯別 '+r.loss.toFixed(3)+'、全体平均 '+r.baseline.toFixed(3)+'。小さいほど誤差が少なくなります。' :
            '別の工程を使う問題の記録も必要です。')+(r.improved?'この記録では誤差が減りました。':'未校正です。')+
        '試遊の人数や初見かどうかは未確認です。点数には自動反映しません。</p></details>';
}

function trialPanel(root, { p, puzzle, answer, save }, score) {
    const prediction = score == null ? undefined : studyPrediction(puzzle.kind==='graph'?puzzle:expandPuzzle(puzzle),score);
    const q = (sel) => root.querySelector(sel);
    if (!answer?.trim() || answer.length > 512 || JSON.stringify(puzzle).length >= 20000) {
        root.innerHTML = '<p class="sub">試遊には、問題データが2万文字未満で答えが空でない1行・512文字以内の問題を使えます。</p>';
        return;
    }
    const custom = puzzle.kind === 'graph' ? {} : p;
    const hints = lines(custom.hints || '');
    const game = { puzzle, svg: sheet(puzzle, custom), answers: [[answer]], hints: hints.length ? hints : describe(puzzle)[2] };
    const key = sameStudy(game);
    if (key.length > 160000) {
        root.textContent = '試遊用の問題用紙とヒントが大きすぎます。';
        return;
    }
    root.innerHTML = '<h3>試遊で確かめる</h3><p class="sub">この1問だけを試遊します。' +
        '別の端末では試遊用 HTML を開き、終了後に保存した記録をここで読み込めます。HTML は採点用の答えを含みます。</p>' +
        '<div class="hstack"><button id="localTrial">この端末で試遊</button><button id="exportTrial">試遊用 HTML</button>' +
        '<button id="importTrials">試遊記録を読み込む</button><input type="file" accept=".json" multiple hidden></div>' +
        '<p class="sub">記録と解釈を残すには工房のプロジェクトを保存してください。試遊用 HTML に過去の記録は入りません。</p>' +
        '<p role="status"></p><div class="trial-results"></div>' +
        '<dialog aria-label="謎の試遊"><button class="dismiss">閉じる</button><div class="session"></div></dialog>';
    const results = q('.trial-results');
    function refresh(open) {
        const rows = p.trials.filter((r) => r.sheet === key);
        results.innerHTML = renderSummary(rows) + calibrationText(p.trials);
        if (open !== undefined) results.querySelectorAll('details')[open].open = true;
        for (const field of results.querySelectorAll('[data-interpret]'))
            field.oninput = () => { rows[+field.dataset.interpret].interpretation = field.value; };
        for (const button of results.querySelectorAll('[data-remove-trial]')) {
            button.onclick = () => {
                const row = rows[+button.dataset.removeTrial];
                if (!confirm('選んだ試遊記録と作問者の解釈を工房から削除しますか？')) return;
                p.trials = p.trials.filter((r) => r !== row);
                refresh();
            };
        }
        for (const field of results.querySelectorAll('[data-rule]')) {
            field.onchange = () => {
                const i = +field.dataset.rule;
                rows[i].confirmedRule = field.value === '' ? null : +field.value;
                refresh(i);
            };
        }
    }
    refresh();
    const dialog = q('dialog');
    q('.dismiss').onclick = () => dialog.close();
    dialog.onclose = () => { if (!dialog.open) q('.session').replaceChildren(); };
    q('#localTrial').onclick = () => {
        mountTrial(q('.session'), game, play, (row) => {
            addTrial(p, row, key, prediction);
            refresh();
        });
        dialog.showModal();
        dialog.scrollTop = 0;
    };
    q('#exportTrial').onclick = () => save('WordSerial-Trial.html', trialHTML(game), 'text/html;charset=utf-8');
    const input = q('[type=file]');
    q('#importTrials').onclick = () => input.click();
    input.onchange = async () => {
        const files = [...input.files];
        input.value = '';
        let added = 0;
        const errors = [];
        for (const f of files) {
            if (!root.isConnected) return;
            try {
                if (f.size > 1500000) throw Error('記録が大きすぎます。');
                const raw = JSON.parse(await f.text());
                if (!root.isConnected) return;
                addTrial(p, raw, key, prediction);
                added++;
            } catch (e) { errors.push(f.name + '　' + e.message); }
        }
        q('[role=status]').textContent = added + '件を追加しました。' + errors.join(' ／ ');
        refresh();
    };
}

// Keep comparisons under the same reader assumptions when the author
// toggles a public clue or examines another example in this project.
const profiles = new WeakMap();
function profileFor(project) {
    if (!profiles.has(project))
        profiles.set(project, { width: 32, assume: true, pairs: false, unavailable: new Set() });
    return profiles.get(project);
}
const optionsFor = profile => ({ ...profile, unavailable: [...profile.unavailable] });

function difficultyText(report) {
    if (report.rating) return report.rating.score + ' / 8 点（' + report.rating.band + '）';
    const reason = { multiple: '別解あり', none: '解なし', limited: '検査未完了' };
    return '保留（' + (reason[report.proof.status] || '推論未完了') + '）';
}

// Score only the public clues, with the same assumptions as the full report.
export function mountDifficulty(el, project, puzzle) {
    let worker;
    const stop = () => {
        worker?.terminate();
        worker = null;
    };
    const finish = report => {
        if (!el.isConnected) return stop();
        el.textContent = report ? difficultyText(report) : '評価できません';
        stop();
    };
    try {
        worker = createSearchWorker();
        worker.onmessage = ({ data }) => finish(data.report);
        worker.onerror = () => finish();
        worker.postMessage({ reasoning: puzzle, options: optionsFor(profileFor(project)) });
    } catch {
        finish();
    }
    return stop;
}

export function mountReasoning(root, ctx) {
    const q = (sel) => root.querySelector(sel);
    root.innerHTML = '<div class="spread"><h2>推論と難度</h2>' +
        (ctx.backToCandidate ? '<button id="backToCandidate">作問候補に戻る</button>' : '') +
        '<button id="reportJson" disabled>評価 JSON</button></div>' +
        '<div class="difficulty">推定難度　<b role="status" id="reportScore"></b></div>' +
        '<p class="sub">解く人が試す手順をもとに、難しさを8点満点で見積もります。点数が高いほど負担が大きくなります。下の「解き方」選択欄で手順を切り替えると、点数と内訳が変わります。</p>' +
        '<div class="hstack"><label>解き方<select id="strategy"><option value="single">候補を一つずつ絞る</option><option value="pairs">組を残して比べる</option></select></label><label>一度に比べる組<select id="compareWidth"><option>8</option><option selected>32</option><option>128</option></select></label>' +
        '<label class="toggle"><input type="checkbox" id="assume" checked>一つ仮定して矛盾を探す</label>' +
        '<button id="assess">再評価</button></div><div class="hstack techniques"></div>' +
        '<div class="replay" aria-live="polite"></div><section class="trials"></section>';
    if (ctx.backToCandidate) q('#backToCandidate').onclick = ctx.backToCandidate;
    const out = q('.replay'), skills = q('.techniques'), download = q('#reportJson');
    const profile = profileFor(ctx.p);
    q('#compareWidth').value = String(profile.width);
    q('#assume').checked = profile.assume;
    q('#strategy').value = profile.pairs ? 'pairs' : 'single';
    let worker, initialized = false;
    const stop = () => {
        worker?.terminate();
        worker = null;
    };
    function run() {
        stop();
        download.disabled = true;
        q('#reportScore').textContent = '評価中…';
        out.textContent = '公開した手がかりを照合中…';
        profile.width = Number(q('#compareWidth').value);
        profile.assume = q('#assume').checked;
        for (const el of skills.querySelectorAll('input')) {
            if (el.checked) profile.unavailable.delete(el.value);
            else profile.unavailable.add(el.value);
        }
        profile.pairs = q('#strategy').value === 'pairs';
        const options = optionsFor(profile);
        const fail = (message) => {
            stop();
            q('#reportScore').textContent = '評価できません';
            out.textContent = message;
        };
        try {
            const current = worker = createSearchWorker();
            current.onerror = () => {
                if (current === worker) fail('推論の検査を実行できませんでした。');
            };
            current.onmessage = ({ data }) => {
                if (current !== worker) return;
                if (data.error) return fail(data.error);
                stop();
                const r = data.report;
                q('#reportScore').textContent = difficultyText(r);
                const label = report => (report.version === 'pairs/1' ? '組を残す' : '一つずつ絞る') +
                    '　' + (report.rating ? report.rating.score+'点' : '保留');
                out.innerHTML = '<div class="field-example"><b>'+label(r)+'　／　'+label(data.alternative)+
                    '</b><p>同じ手がかり、比較上限、仮定の設定で比べています。下には選んだ解き方の手順を表示します。</p></div>' + renderReport(r);
                download.disabled = false;
                download.onclick = () => ctx.save('WordSerial-Reasoning.json', {
                    format: 'wordserial-reasoning/1', puzzle: ctx.puzzle, options, report: r, alternative:data.alternative,
                });
                if (initialized) return;
                initialized = true;
                if (r.available.length) skills.innerHTML = '<b>使える知識</b>' + r.available.map((k) =>
                    '<label class="toggle"><input type="checkbox" ' + (profile.unavailable.has(k) ? '' : 'checked') +
                    ' value="' + k + '">' + techniques[k][0] + '</label>').join('');
                if (r.proof.status === 'unique') trialPanel(q('.trials'), ctx, data.score);
            };
            current.postMessage({ reasoning: ctx.puzzle, options, compare:true });
        } catch (e) { fail(e.message); }
    }
    q('#strategy').onchange = skills.onchange = q('#compareWidth').onchange = q('#assume').onchange = q('#assess').onclick = run;
    run();
    return stop;
}
