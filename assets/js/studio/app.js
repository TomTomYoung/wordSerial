import { workflow, instructions, examples, showGuide, updateGuide, pointTo } from './guide.js';
import { mountDifficulty, mountReasoning } from './reasoning-panel.js';
import { expandPuzzle, asDesign, combine, mixed } from './composition.js';
import { createSearchWorker } from './worker-client.js';
import { REG } from '../domain/models/registry.js';
import { units, lines, clean } from './text.js';
import { catalog, defaults } from './catalog.js';
import { publish, enumerate, verify, reduceClues, minimumClues, follow } from './engine.js';
import { must } from './search.js';
import { sheet, describe, esc, play, standalone } from './sheet.js';
import { graphDemo } from './inverse.js';
import { fresh, localProject, restore } from './project.js';
import { graphPanel, materials, receive, bagChoices } from './materials.js';

const $ = (sel) => document.querySelector('#studio ' + sel);
const host = $('#bench');
document.querySelector('#studio').addEventListener('click', (e) => {
    const {locate,word} = e.target.dataset;
    if (!locate) return;
    const field = $('#'+locate);
    pointTo(field);
    if (word && field?.setSelectionRange) {
        let start = 0;
        for (const line of field.value.split('\n')) {
            if (clean(line) === word) {
                field.setSelectionRange(start,start+line.length);
                break;
            }
            start += line.length+1;
        }
    }
});
let disposePanel;
let p = fresh(),
    page = 'build',
    batch,
    worker,
    space,
    proof,
    solution = 0;
function flash(message, error = false) {
    const node = $('#flash');
    node.hidden = !message;
    node.textContent = message;
    node.classList.toggle('bad', error);
    if (message) node.scrollIntoView({ block: 'nearest' });
}
const safe =
    (fn) =>
    async (...args) => {
        try {
            await fn(...args);
        } catch (err) {
            flash(err.message, true);
        }
    };
function save(name, data, type = 'application/json') {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(
        new Blob([typeof data === 'string' ? data : JSON.stringify(data, null, 2)], { type }),
    );
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
const drafts = new Map();
function switchKind(kind) {
    const { draft, title, intro, next, hints, chosen, active } = p;
    drafts.set(draft.kind, { draft, title, intro, next, hints, chosen, active });
    reset();
    clearText();
    Object.assign(p, drafts.get(kind) ?? { draft: defaults(kind) });
    editor();
    $('#kind').focus({ preventScroll: true });
    launch(true);
}
const selected = () => batch?.items[p.chosen];
const publicSheet = () => publish(selected(), p.active);
function cancel() {
    worker?.terminate();
    worker = null;
}
function reset() {
    cancel();
    batch = space = proof = null;
    solution = 0;
    p.chosen = 0;
    p.active = null;
}
function choose(i, keep = false) {
    p.chosen = i;
    const puzzle = selected();
    if (!keep || p.active === null) p.active = puzzle.clues.map((_, k) => k);
    p.active = p.active.filter((n) => puzzle.clues[n]);
    solution = 0;
    space = enumerate(puzzle);
    proof = verify(puzzle, p.active, space);
}
function feed(values) {
    const text = values.filter(Boolean).join('\n');
    must(text.length && text.length <= 12000000, '候補は1語以上、合計1,200万文字以内です。');
    if (p.draft.kind !== 'trace') {
        p.draft = defaults('trace');
        clearText();
    }
    p.draft.pool = text;
    reset();
    go('build');
    flash('「消えた位置」の「読む語の候補」欄に素材を入れました。条件を確認して「候補を探す」ボタンを押してください。');
}
function clearText() {
    Object.assign(p, { title: '', intro: '', next: '', hints: '' });
}
function openSection(dest, selector) {
    if (page !== dest) go(dest, false);
    $('#workGuide details').open = false;
    pointTo($(selector));
}
function go(dest, scroll = true) {
    disposePanel?.();
    disposePanel = null;
    page = dest;
    flash('');
    for (const el of document.querySelectorAll('#studio-nav button'))
        el.setAttribute('aria-pressed', String(el.dataset.page === dest));
    const ctx = { p, host, $, go, flash, safe, feed, save };
    showGuide({ ...ctx, openSection }, dest, !!batch);
    if (dest === 'graph') disposePanel = graphPanel(ctx);
    else if (dest === 'bank') materials(ctx);
    else if (dest === 'build') editor();
    else if (!batch) {
        host.innerHTML =
            '<div class="box"><h2>まだ問題がありません</h2><p>作問画面で条件を確認し、「候補を探す」ボタンを押してください。</p><button class="major" id="start">作問へ</button></div>';
        $('#start').onclick = () => go('build');
    } else if (dest === 'check') audit();
    else handout();
    if (scroll) window.scrollTo(0, 0);
}
function launch(keep = false) {
    if (!keep) reset();
    else cancel();
    flash('');
    const thread = createSearchWorker();
    worker = thread;
    const finish = (result, error) => {
        if (worker !== thread) return;
        cancel();
        if (result) {
            batch = result;
            choose(Math.min(p.chosen, batch.items.length - 1), keep);
        } else reset();
        if (page === 'build') refreshPreview(error);
        else if (['check', 'play'].includes(page)) go(page, false);
        else updateGuide($, p, !!batch);
        if (error) flash(error, true);
        else if (page === 'build' && !keep)
            $('#candidatePanel').scrollIntoView({ block: 'nearest' });
    };
    thread.onmessage = safe((e) => finish(e.data.batch, e.data.error));
    thread.onerror = () => finish(null, '探索を実行できません。HTTP または HTTPS で開き直してください。');
    thread.postMessage(p.draft);
    if (page === 'build') refreshPreview();
}
function field(key, title, value, rows, help) {
    const id = 'cond-' + key;
    let input;
    if (Array.isArray(rows))
        input =
            '<select id="' +
            id +
            '">' +
            rows
                .map((w) => '<option ' + (w === value ? 'selected' : '') + '>' + esc(w) + '</option>')
                .join('') +
            '</select>';
    else if (rows)
        input =
            '<textarea id="' +
            id +
            '" rows="' +
            rows +
            '" maxlength="' +
            (['pool', 'squareWords'].includes(key) ? 12000000 : 24000) +
            '" spellcheck="false">' +
            esc(value) +
            '</textarea>';
    else input = '<input id="' + id + '" maxlength="140" value="' + esc(value) + '">';
    return (
        '<label>' +
        esc(title) +
        input +
        (help ? '<span class="help">' + esc(help) + '</span>' : '') +
        '</label>'
    );
}
function listPicker(title) {
    return '<details class="from-bank wide"><summary>リストから候補を入れる</summary>' +
        '<p class="sub">選ぶと、上の「' + esc(title) + '」欄をリストの語で置き換えます。作例のまま試す場合は選択不要です。</p>' +
        '<p class="sub">一覧には、画面上部の「単語加工」で作ったリストと「素材庫」に取り込んだ語が表示されます。</p>' +
        '<select aria-label="素材を選ぶ" id="useList">' + bagChoices() +
        (p.wordlist ? '<option value="bank">素材庫　' + esc(p.origin) + '</option>' : '') +
        '</select></details>';
}
function editor() {
    const kind = p.draft.kind,
        [name, level, , fields] = catalog[kind];
    const extra = {
        sound: '出題する語を素材に、指定した拍で答えを作ります。同じ語は一度だけ使います。',
        ledger: '指定した印の並びが得られる所属を探します。',
        rules: '本番の入力と試す語から、目標を出せる入力を探します。',
    };
    const bankKey = kind === 'trace' ? 'pool' : kind === 'square' ? 'squareWords' : '';
    host.innerHTML =
        '<div class="split build-grid"><section class="box format-panel">' +
        '<div class="panel-label"><small>選択欄</small><label for="kind">仕掛けを選ぶ</label></div>' +
        '<select id="kind" aria-describedby="kindHelp modelInfo">' +
        Object.entries(catalog)
            .map(
                ([k, [name]]) =>
                    '<option value="' + k + '" ' + (k === kind ? 'selected' : '') + '>' + name + '</option>',
            )
            .join('') +
        '</select><div id="modelInfo"><span>対応モデル</span> <b>' + level + '</b> <small>（分類番号）</small></div>' +
        '<details class="format-usage"><summary>操作方法</summary>' +
        '<div class="guide"><p>作例の入力は済んでいます。自分で作るときは、下の「条件を編集」パネルを使います。</p>' +
        '<ol><li><b>用意する</b><p>' + esc(instructions[kind][0]) + '</p></li>' +
        '<li><b>決める</b><p>' + esc(instructions[kind][1]) + '</p></li>' +
        '<li><b>作成する</b><p>「条件を編集」パネル上部の「候補を探す」ボタンを押します。「作問候補」パネルに「' +
        esc(name) + '」の問題案が出ます。</p></li></ol>' +
        '<div class="guide-links">' +
        fields.slice(0, kind === 'trace' ? 2 : 1).map(([key, title]) =>
            '<button data-locate="cond-' + key + '">「' + esc(title.split('　')[0]) + '」欄へ移動 ↓</button>').join('') +
        '</div></div></details>' +
        '<details class="format-example"><summary>作問のメカニズム</summary>' +
        '<div class="field-example"><b>「' + esc(name) + '」の初期例</b>' +
        examples[kind].map(paragraph => '<p>' + esc(paragraph) + '</p>').join('') +
        '</div></details></section>' +
        '<section class="box" id="candidatePanel" aria-labelledby="candidateTitle">' +
        '<div class="spread"><div class="panel-label"><small>結果パネル</small><h2 id="candidateTitle">作問候補</h2></div>' +
        '<div id="candidateNav"></div></div>' +
        '<div class="candidate-row"><div id="candidateStatus" role="status"></div>' +
        '<button id="inspect" disabled>別解・手がかりを検査</button></div>' +
        '<div class="spread" id="candidateHelp"></div></section>' +
        '<section class="box controls" id="conditions" aria-labelledby="conditionsTitle">' +
        '<div class="spread search-tools"><h2 id="conditionsTitle">条件を編集</h2>' +
        '<button class="major" id="search" aria-controls="candidatePanel results">候補を探す</button></div>' +
        '<div class="condition-intro"><p id="kindHelp">' + esc(workflow[kind]) + '</p>' +
        '<p class="sub">作例は入力済みです。変更後は上の「候補を探す」ボタンを押します。</p></div>' +
        '<div class="settings">' +
        fields
            .map(
                ([k, t, , r, h, group]) =>
                    (group ? '<h3 class="wide">' + esc(group) + '</h3>' : '') +
                    '<div class="' +
                    (!r || Array.isArray(r) ? 'short' : 'wide') +
                    '">' +
                    field(k, t, p.draft[k], r, h) +
                    '</div>' +
                    (k === bankKey ? listPicker(t.split('　')[0]) : ''),
            )
            .join('') +
        '</div>' +
        (p.draft.byNodes && extra[kind]
            ? field('nodeGoal', '作りたい答え（任意）', p.draft.nodeGoal || '', null, extra[kind])
            : '') +
        '<button id="resetKind">作例に戻す</button>' +
        '<div><label class="inverse-switch"><input type="checkbox" id="byNodes" ' +
        (p.draft.byNodes ? 'checked' : '') +
        '>汎用ノードで作問・検証</label><small class="help">オンにすると、文字を消す・拾うなどの工程に分けて同じ形式を組み立てます。初めはオフで試せます。</small></div></section>' +
        '<section id="results" aria-label="候補の詳しい解き方"></section></div>';
    $('#inspect').onclick = () => openSection('check', '#cluePanel');
    $('#kind').onchange = (e) => switchKind(e.target.value);
    $('#byNodes').onchange = (e) => {
        reset();
        if (e.target.checked) p.draft.byNodes = true;
        else {
            delete p.draft.byNodes;
            delete p.draft.nodeGoal;
        }
        editor();
        launch();
    };
    if ($('#cond-nodeGoal'))
        $('#cond-nodeGoal').oninput = (e) => {
            p.draft.nodeGoal = e.target.value;
            reset();
            refreshPreview();
        };
    for (const [k] of fields)
        $('#cond-' + k).oninput = (e) => {
            p.draft[k] = e.target.value;
            if (worker || batch || $('#flash').classList.contains('bad')) {
                flash('');
                reset();
                refreshPreview();
            }
        };
    if (bankKey)
        $('#useList').onchange = safe((e) => {
            const id = e.target.value;
            if (!id) return;
            const value = id === 'bank' ? p.wordlist : [...REG.get(id).items].join('\n');
            must(value.length <= 12000000, '大きすぎます。単語加工で候補を絞ってください。');
            p.draft[bankKey] = $('#cond-' + bankKey).value = value;
            reset();
            refreshPreview();
        });
    $('#resetKind').onclick = () => {
        reset();
        p.draft = defaults(kind);
        clearText();
        editor();
        launch();
    };
    $('#search').onclick = safe(() => {
        if (worker) {
            cancel();
            reset();
            refreshPreview();
        } else launch();
    });
    refreshPreview();
}
function badge() {
    return (
        '<span class="tag ' +
        (proof.unique ? '' : 'warn') +
        '">' +
        (proof.stopped ? '判定保留' : proof.unique ? '答えは1つ' : proof.answers.length + ' 通りの答え') +
        '</span>'
    );
}
function pages() {
    return (
        '<div class="hstack pager"><button id="prev" aria-label="前の候補">‹</button><input type="number" min="1" max="' +
        batch.items.length +
        '" value="' +
        (p.chosen + 1) +
        '" id="candidate" aria-label="候補番号"><span> / ' +
        batch.items.length +
        (batch.stopped ? ' 以上' : '') +
        '</span><button id="next" aria-label="次の候補">›</button></div>'
    );
}
function wirePages() {
    const len = batch.items.length;
    const change = (i) => {
        const focusId = document.activeElement?.closest('.pager') && document.activeElement.id;
        choose((i + len) % len);
        if (page === 'build') refreshPreview();
        else go(page, false);
        if (focusId) $('#' + focusId)?.focus({ preventScroll: true });
    };
    $('#prev').onclick = () => change(p.chosen - 1);
    $('#next').onclick = () => change(p.chosen + 1);
    $('#prev').disabled = $('#next').disabled = len <= 1;
    $('#candidate').onchange = (e) => {
        if (e.target.value && e.target.checkValidity()) change(+e.target.value - 1);
        else e.target.value = p.chosen + 1;
    };
}
function answerBoard() {
    const selectedProof = proof.matches[solution];
    if (!selectedProof) return '<p>条件に合う解がありません。</p>';
    if (p.draft.kind !== 'trace')
        return '<div class="sheet">' + sheet(publicSheet(), p, selectedProof) + '</div>';
    const { rows, unit } = selected();
    return (
        '<div class="trace-board"><p class="sub">取り消し線は消す文字、黄色は答えに使う文字です。上から1行ずつ読みます。</p><div class="trace-labels"><span>消す前の語</span><span>残った語</span><span>読む語</span></div>' +
        rows
            .map(([a, b, c], i) => {
                const offset = selectedProof.cuts[i].gone[0] - 1;
                const cells = (w, n, cls) =>
                    units(w, unit)
                        .map((u, j) => '<span class="' + (j === n ? cls : '') + '">' + esc(u) + '</span>')
                        .join('');
                return (
                    '<div class="trace-row"><div>' +
                    cells(a, offset, 'cut') +
                    '</div><div>' +
                    esc(b || '∅') +
                    '</div><div>' +
                    cells(c, selectedProof.mirror ? units(c, unit).length - 1 - offset : offset, 'hit') +
                    '</div></div><p class="read-row">' + (i + 1) + '行目　「' + esc(a) + '」の' + (offset + 1) +
                    '番目を消し、「' + esc(c) + '」の' + (selectedProof.mirror ? '右' : '左') + 'から' +
                    (offset + 1) + '番目の「' + esc(selectedProof.picked[i]) + '」を取ります。</p>' +
                    (page !== 'build' ? '' : '<div class="guide-links word-source"><small>入力欄で見る</small>' +
                    '<button data-locate="cond-' + (p.draft.seeds.trim() ? 'seeds' : 'pool') + '" data-word="' + esc(a) + '">' + esc(a) +
                    '</button><button data-locate="cond-pool" data-word="' + esc(c) + '">' + esc(c) + '</button></div>')
                );
            })
            .join('') +
        '</div>'
    );
}
function refreshPreview(error) {
    disposePanel?.();
    disposePanel = null;
    updateGuide($, p, !!batch);
    $('#search').textContent = worker ? '探索を中止' : '候補を探す';
    $('#inspect').disabled = !batch;
    const box = $('#results');
    const status = $('#candidateStatus');
    const help = $('#candidateHelp');
    $('#candidateNav').innerHTML = batch ? pages() : '';
    if (!batch) {
        status.textContent = worker ? '候補を探しています…' : error ? '候補を作れませんでした' : '条件を変更しました';
        help.textContent = worker ? '探索中も条件を変更できます。' : '「候補を探す」ボタンで結果を更新すると、検査できます。';
        box.replaceChildren();
        return;
    }
    const r = proof.matches[solution];
    status.innerHTML = '<div class="answer-bar"><div><small>読み取れる答え</small><strong>' +
        esc(proof.answers.slice(0, 4).join(' ／ ') || 'なし') +
        (proof.answers.length > 4 ? ' …' : '') +
        '</strong></div>' + badge() + '</div>';
    help.innerHTML = '<span>推定難度　<b id="candidateScore" role="status">評価中…</b></span>' +
        '<button class="jump" id="openReasoning">推論と難度を見る</button>' +
        '<button class="jump" data-locate="results">解き方へ ↓</button>';
    $('#openReasoning').onclick = () => openSection('check', '#reasoning');
    disposePanel = mountDifficulty($('#candidateScore'), p, publicSheet());
    box.innerHTML =
        '<div class="box controls"><h2>候補 ' + (p.chosen + 1) + ' の解き方</h2>' +
        answerBoard() +
        '<p class="explain">' +
        esc(r?.path || '') +
        '</p>' +
        (p.draft.kind === 'trace' && r
            ? '<p class="aside">逆の端から数えると <b>' +
              esc(space.matches.find((a) => a.mirror !== r.mirror)?.answer ?? '—') +
              '</b> と読めます。</p>'
            : '') +
        '<p class="sub">' + esc(batch.note) +
        (batch.stopped ? ' ・ 探索上限により一部のみ表示' : '') +
        (batch.items.length > 1 ? '<br>作問候補の「‹」「›」ボタンで案を切り替えると、手がかりはすべて公開に戻ります。' : '') +
        '</p><button class="major" id="issue">問題を仕上げる　→</button>' +
        (r ? '<div class="hstack"><button id="expandGraph">この候補をノード設計に展開</button>' +
            '<button id="appendGraph">今の設計に追加</button></div>' : '') +
        (p.draft.kind === 'trace' && r
            ? '<button class="low" id="toGraph">読み方を固定して5工程だけ追加</button>'
            : '') +
        '</div>' +
        rankingPanel();
    wirePages();
    wireRanking();
    $('#issue').onclick = () => go('play');
    if ($('#expandGraph')) {
        const expand = (append) => {
            const next = asDesign(expandPuzzle(publicSheet()), r.answer);
            if (!append && p.nodes.length && !confirm('現在のノード設計をこの候補で置き換えますか？ 作問の内容は残ります。')) return;
            const offset = p.nodes.length;
            Object.assign(p, append ? combine(p, next) : next);
            go('graph');
            if (append) flash('工程' + (offset + 1) + 'から追加しました。入力欄で前半の出力を選んで接続できます。');
            else $('#invert').click();
        };
        $('#expandGraph').onclick = safe(() => expand(false));
        $('#appendGraph').onclick = safe(() => expand(true));
    }
    if ($('#toGraph'))
        $('#toGraph').onclick = () => {
            if (p.nodes.length > 43) {
                flash('5個のノードを追加する空きがありません。', true);
                return;
            }
            const n = p.nodes.length;
            const words = (j) =>
                selected()
                    .rows.map((r) => r[j])
                    .join('\n');
            p.unit = selected().unit;
            p.nodes.push(
                { op: 'source', value: words(0) },
                { op: 'erase', a: n + '.out', value: r.key },
                { op: 'source', value: words(2) },
                { op: 'read', a: n + 2 + '.out', b: n + 1 + '.gone', value: r.mirror ? '右' : '左' },
                { op: 'join', a: n + 3 + '.out', value: '' },
            );
            go('graph');
            $('.graph-node:last-child').scrollIntoView({ block: 'center' });
        };
}
function rankingPanel() {
    if (!batch.ranking) return '';
    return (
        '<div class="box controls"><h2>次に試すと規則を絞れる語</h2><p class="sub">返答を選ぶと、見本に追加して検証します。平均は各規則が同じ確率と仮定した残数です。</p>' +
        (batch.ranking
            .map(
                (r, i) =>
                    '<div class="trial"><b>' +
                    esc(r.word) +
                    '</b><small>最大 ' +
                    r.worst +
                    ' ／ 平均 ' +
                    r.expected.toFixed(2) +
                    '</small><div class="hstack">' +
                    r.groups
                        .map(
                            ([s, n], j) =>
                                '<button data-testword="' +
                                i +
                                ',' +
                                j +
                                '">' +
                                esc(s || '∅') +
                                '（' +
                                n.length +
                                '）</button>',
                        )
                        .join('') +
                    '</div></div>',
            )
            .join('') || '<p>これ以上候補を分ける語はありません。</p>') +
        '</div>'
    );
}
function wireRanking() {
    for (const el of host.querySelectorAll('[data-testword]'))
        el.onclick = () => {
            const [i, j] = el.dataset.testword.split(',');
            const r = batch.ranking[i];
            p.draft.examples += '\n' + r.word + '→' + (r.groups[j][0] || '∅');
            reset();
            go('build');
            launch();
        };
}

function audit() {
    disposePanel?.();
    const pr = selected();
    host.innerHTML =
        '<div class="page-title"><h1>検証</h1>' +
        pages() +
        '</div><div class="split">' +
        '<section class="box controls" id="cluePanel"><div class="spread"><h2>公開する手がかり</h2>' +
        badge() +
        '</div>' +
        (p.draft.kind === 'trace' ? '<p class="field-example">「見本」は解く人に渡す短い例です。初期例では見本を外すと、左から読む「ほたる」と右から読む「こたつ」が両方残ります。</p>' : '') +
        '<p class="sub">チェックを外すと、その条件を知らない人が残す候補を計算します。変更は出題にも反映します。</p>' +
        pr.clues
            .map((c, i) => {
                const effect = proof.effects.find((e) => e.i === i);
                const label = !effect
                    ? '非公開'
                    : proof.stopped
                      ? '探索上限のため保留'
                      : '外すと ' +
                        effect.ways +
                        ' 経路 ・ ' +
                        effect.count +
                        ' 答え' +
                        (effect.example ? '　例「' + effect.example + '」' : '');
                return (
                    '<label class="toggle"><input type="checkbox" data-clue="' +
                    i +
                    '" ' +
                    (effect ? 'checked' : '') +
                    '><span>' +
                    esc(c.label) +
                    '<small>' +
                    esc(label) +
                    '</small></span></label>'
                );
            })
            .join('') +
        '<div class="hstack"><button id="all">全部使う</button><button id="reduce" ' +
        (proof.unique ? '' : 'disabled') +
        '>余分な条件を順に外す</button><button id="minimum" ' +
        (proof.unique ? '' : 'disabled') +
        '>必要な手がかりの最少数を探す</button></div>' +
        '<p class="sub">上の「余分な条件を順に外す」ボタンは一つずつ外して試します。「必要な手がかりの最少数を探す」ボタンは選択中の手がかりの組み合わせを調べます。</p>' +
        '<button id="toReasoning">推論と難度を見る ↓</button>' +
        '<button class="major" id="toPlay">公開面を確認する　→</button></section>' +
        '<section class="box controls" id="answerPanel"><div class="spread"><h2>解き直した結果</h2><span class="tag">' +
        space.matches.length +
        (space.stopped ? '以上' : '') +
        ' → ' +
        proof.matches.length +
        ' 経路</span></div>' +
        '<p class="sub">' +
        (proof.stopped
            ? '探索を打ち切ったため、以下は一部です。'
            : '指定した読み方と公開資料の範囲で判定。') +
        ' 下の答えを押すとその読み方が表に出ます。</p>' +
        '<div class="paths">' +
        proof.matches
            .slice(0, 40)
            .map(
                (m, i) =>
                    '<button data-path="' +
                    i +
                    '" aria-pressed="' +
                    (i === solution) +
                    '"><b>' +
                    esc(m.answer || '∅') +
                    '</b> ' +
                    esc(m.path) +
                    '</button>',
            )
            .join('') +
        '</div>' +
        (proof.matches.length > 40 ? '<small>先頭40件の経路を表示</small>' : '') +
        answerBoard() +
        '</section></div>' +
        '<section class="box controls reasoning" id="reasoning" aria-label="推論と難度"></section>' +
        rankingPanel();
    disposePanel = mountReasoning($('#reasoning'), {
        p, puzzle: publicSheet(), answer: proof.unique ? proof.answers[0] : null, save,
        backToCandidate: () => openSection('build', '#candidatePanel'),
    });
    $('#toReasoning').onclick = () => openSection('check', '#reasoning');
    wirePages();
    wireRanking();
    const update = (ids) => {
        p.active = ids;
        proof = verify(pr, ids, space);
        solution = 0;
        audit();
    };
    host.querySelectorAll('[data-clue]').forEach(
        (b) =>
            (b.onchange = () =>
                update([...host.querySelectorAll('[data-clue]:checked')].map((n) => +n.dataset.clue))),
    );
    host.querySelectorAll('[data-path]').forEach(
        (b) =>
            (b.onclick = () => {
                solution = +b.dataset.path;
                audit();
            }),
    );
    $('#all').onclick = () => update(pr.clues.map((_, i) => i));
    $('#reduce').onclick = safe(() => update(reduceClues(pr, p.active, space)));
    $('#minimum').onclick = safe(() => {
        const r = minimumClues(pr, p.active, space);
        if (!r.exact) return flash('手がかりの最少数は未確定です。現在の選択を維持しました。', true);
        update(r.ids);
        flash('選択した範囲で最小 ' + r.ids.length + ' 件です。別の答えが残らないことを確認しました。');
    });
    $('#toPlay').onclick = () => go('play');
}
function handout() {
    const q = publicSheet(),
        [title, , tips] = describe(q);
    host.innerHTML =
        '<div class="page-title"><h1>出題</h1>' +
        badge() +
        '</div><div class="split"><section class="box controls" id="author">' +
        '<h2>問題を仕上げる</h2><p class="sub">題名とヒントは空欄なら例の文を使います。第2問も任意です。「ほたる」から「た」を消すと、第2問の答えは「ほる」になります。</p>' +
        field('title', '題名', p.title) +
        field('intro', '導入文（任意）', p.intro, 2) +
        field('hints', '段階ヒント　1行に一つ', p.hints, 3) +
        field('next', '第2問で答えから消す文字（任意）', p.next) +
        '<p id="second" class="aside"></p><p id="issueStatus" class="sub"></p>' +
        '<div class="hstack"><button id="test" class="major">試しに解く</button><button id="solve">解説を見る</button><button id="backCheck">検証へ</button></div>' +
        '<hr><h2>配布用</h2><div class="hstack"><button id="htmlOut">遊べる HTML</button><button id="svgOut">問題 SVG</button><button id="print">印刷</button><button id="publicOut">問題 JSON</button></div>' +
        '<p class="sub">問題 SVG・問題 JSON・印刷は第1問の公開面のみ。遊べる HTML はヒントと自動採点用の答えを含みます。</p>' +
        '<div class="hstack"><button id="gameOut">ゲーム用 JSON（解答付）</button><button id="solutionOut">解説 SVG</button></div>' +
        '<hr><h2>小問をつなぐ</h2><p class="sub">第1問だけを登録し、各答えから一文字ずつ取る大謎を作ります。小さい文字も一文字です。別の形式に切り替えて追加できます。</p>' +
        '<div class="spread"><label>答えの何文字目？<input id="indexInAnswer" class="tight" type="number" min="1" max="512" value="1"></label><button id="pin">小問を追加</button></div><div id="sequence"></div>' +
        '</section><section class="box controls" id="paper"><div class="spread"><h2 id="paperTitle">公開面</h2><small>WORD SERIAL</small></div><div id="printable" class="sheet"></div><div id="try"></div></section></div>';
    $('#cond-title').placeholder = title;
    $('#cond-hints').placeholder = tips.join('\n');
    function game() {
        must(proof.unique, '採点用の出力には、この規則の範囲で答えを一つにする必要があります。');
        const hints = lines(p.hints);
        const data = {
            format: 'wordserial-game/1',
            title: p.title || title,
            puzzle: q,
            svg: sheet(q, p),
            intro: p.intro,
            hints: hints.length ? hints : tips,
            answers: [proof.answers],
        };
        if (clean(p.next)) {
            const second = follow(proof.answers[0], clean(p.next));
            data.answers.push([second.answer]);
            data.key = second.key;
        }
        return data;
    }
    function preview(show = false) {
        $('#paperTitle').textContent = show ? '解説 ・ 経路例' : '公開面';
        $('#try').replaceChildren();
        $('#printable').hidden = false;
        $('#printable').innerHTML = sheet(q, p, show ? proof.matches[solution] : null);
        $('#second').hidden = !clean(p.next);
        const buttons = ['#test', '#gameOut', '#htmlOut'];
        try {
            const g = game();
            $('#second').textContent = g.key
                ? '第1問「' + g.answers[0][0] + '」 → 第2問「' + g.answers[1][0] + '」'
                : '';
            $('#issueStatus').textContent = '配布前に試しに解いて、ヒントと入力を確認できます。';
            buttons.forEach((id) => ($(id).disabled = false));
        } catch (err) {
            $('#second').hidden = true;
            $('#issueStatus').textContent = err.message;
            buttons.forEach((id) => ($(id).disabled = true));
        }
    }
    preview();
    for (const k of ['title', 'intro', 'hints', 'next'])
        $('#cond-' + k).oninput = (e) => {
            p[k] = e.target.value;
            preview();
        };
    function renderStages() {
        $('#sequence').innerHTML =
            p.sequence
                .map(
                    (s, i) =>
                        '<div class="spread trial"><span>' +
                        (i + 1) +
                        '　' +
                        esc(s.title || catalog[s.draft.kind][0]) +
                        ' ／ ' +
                        s.index +
                        ' 字目</span><button data-unpin="' +
                        i +
                        '">外す</button></div>',
                )
                .join('') +
            (p.sequence.length >= 2
                ? '<button id="compose" class="major">大謎を組み立てる</button><div id="combined"></div>'
                : '<p class="sub">小問は2〜12問。現在 ' + p.sequence.length + ' 問</p>');
        host.querySelectorAll('[data-unpin]').forEach(
            (el) =>
                (el.onclick = () => {
                    p.sequence.splice(+el.dataset.unpin, 1);
                    renderStages();
                }),
        );
        if ($('#compose'))
            $('#compose').onclick = safe(() => {
                const stages = p.sequence.slice(),
                    target = $('#combined');
                target.textContent = '各小問を再検査中…';
                const t = createSearchWorker();
                t.onerror = () => {
                    target.textContent = '再検査できませんでした。';
                    t.terminate();
                };
                t.onmessage = safe(({ data }) => {
                    t.terminate();
                    if (!target.isConnected) return;
                    if (data.error) {
                        target.textContent = data.error;
                        return;
                    }
                    const levels = data.batch.map(({ q, answer }, i) => {
                        const s = stages[i];
                        const hints = lines(s.hints);
                        return {
                            index: s.index,
                            game: {
                                svg: sheet(q, s),
                                answers: [[answer]],
                                hints: hints.length ? hints : describe(q)[2],
                                puzzle: q,
                            },
                        };
                    });
                    target.innerHTML =
                        '<p class="aside">最後の答え　' +
                        esc(data.batch.map((s) => s.letter).join('')) +
                        '</p><button id="chainOut">連続出題 HTML</button> <button id="chainData">ゲーム用 JSON</button>';
                    $('#chainOut').onclick = () =>
                        save(
                            'WordSerial-Sequence.html',
                            standalone({ stages: levels }),
                            'text/html;charset=utf-8',
                        );
                    $('#chainData').onclick = () =>
                        save('WordSerial-Sequence.json', { format: 'wordserial-sequence/1', stages: levels });
                });
                t.postMessage({ sequence: stages });
            });
    }
    renderStages();
    $('#pin').onclick = safe(() => {
        const index = $('#indexInAnswer').valueAsNumber;
        must(proof.unique && p.sequence.length < 12, '答えが一つの小問を12問まで登録できます。');
        must(
            Number.isInteger(index) &&
                index >= 1 &&
                index <= 512 &&
                index <= Array.from(proof.answers[0]).length,
            '答えにある文字の番号を指定してください。',
        );
        const { draft, chosen, active, title, intro, hints } = p;
        p.sequence.push({ draft: { ...draft }, chosen, active: active.slice(), title, intro, hints, index });
        renderStages();
    });
    $('#backCheck').onclick = () => go('check');
    $('#solve').onclick = () => preview($('#paperTitle').textContent === '公開面');
    $('#test').onclick = safe(() => {
        if ($('#printable').hidden) {
            preview();
            return;
        }
        $('#paperTitle').textContent = '試遊';
        $('#printable').hidden = true;
        play($('#try'), game());
        $('#paper').scrollIntoView({ block: 'start' });
    });
    $('#htmlOut').onclick = safe(() =>
        save('WordSerial-Play.html', standalone(game()), 'text/html;charset=utf-8'),
    );
    $('#svgOut').onclick = () => save('WordSerial-Puzzle.svg', sheet(q, p), 'image/svg+xml;charset=utf-8');
    $('#solutionOut').onclick = () =>
        save('WordSerial-Solution.svg', sheet(q, p, proof.matches[solution]), 'image/svg+xml;charset=utf-8');
    $('#publicOut').onclick = () =>
        save('WordSerial-Puzzle.json', {
            format: 'wordserial-sheet/1',
            title: p.title || title,
            intro: p.intro,
            puzzle: q,
            svg: sheet(q, p),
        });
    $('#gameOut').onclick = safe(() => save('WordSerial-Game.json', game()));
    $('#print').onclick = () => {
        preview();
        window.print();
    };
}

const menu = $('.file-menu');
function pack() {
    return restore(p);
}
function load(data) {
    must(data, 'この端末に保存したプロジェクトはありません。');
    const restored = restore(data);
    if (!confirm('現在の工房を保存した内容に置き換えます。単語加工のリストはそのまま残ります。')) return;
    reset();
    drafts.clear();
    p = restored;
    go('build');
    if (data.generated) launch(true);
}
menu.addEventListener('click', (e) => {
    if (e.target.closest('button')) menu.open = false;
});
$('#saveLocal').onclick = safe(async () => {
    const old = await localProject();
    if (old && !confirm('この端末の工房の保存を上書きしますか？')) return;
    await localProject({ ...pack(), generated: !!batch });
    flash('工房の素材、条件、設計、出題設定をこの端末に保存しました。');
});
$('#openLocal').onclick = safe(async () => load(await localProject()));
$('#saveWork').onclick = safe(() => save('WordSerial-Project.json', { ...pack(), generated: !!batch }));
$('#openWork').onclick = () => $('#workFile').click();
$('#workFile').onchange = safe(async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (file) load(JSON.parse(await file.text()));
});
$('#studio-nav').onclick = (e) => {
    const target = e.target.dataset.page;
    if (target) {
        menu.open = false;
        go(target);
    }
};
let first = true;
export function openWorkshop(bag) {
    if (bag) {
        receive(p, bag);
        page = 'bank';
    }
    const example = document.documentElement.dataset.example || new URLSearchParams(location.search).get('example');
    if (first && !bag && example === 'reasoning') page = 'check';
    if (first && !bag && example === 'nodes') page = 'graph';
    const demo = first && !bag && (example === 'inverse' || Object.hasOwn(mixed, example));
    if (demo) {
        const item = mixed[example];
        Object.assign(p, item ? asDesign(item.puzzle(), item.goal) : graphDemo());
        p.draft.byNodes = true;
        page = 'graph';
    }
    go(page);
    if (first && !bag) launch(true);
    if (demo) $('#invert').click();
    first = false;
}
