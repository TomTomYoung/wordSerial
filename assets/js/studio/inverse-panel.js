import { renderPairs, renderAdvice } from './pair-panel.js';
import { pointTo } from './guide.js';
import { mountReasoning } from './reasoning-panel.js';
import { createSearchWorker } from './worker-client.js';
import { operations, ports, portNames, runGraph } from './graph.js';
import { graphDemo, portLabel, rowText } from './inverse.js';
import { esc, describe, sheet, standalone } from './sheet.js';
import { must } from './search.js';

const sourceSummary = (sources) =>
    sources
        .map(
            ({ i, index, rows }) =>
                '工程' + (i + 1) + '・候補' + (index + 1) + '　' + rowText(rows).slice(0, 140),
        )
        .join('　／　');
const count = (r) => r.count + (r.stopped ? ' 以上' : '');
const nodeName = (nodes, ref) => portLabel(ref) + '（' + operations[nodes[+ref.split('.')[0]].op][0] + '）';

export function inversePanel({ p, $, go, safe, flash, save, preview }) {
    const settings = p.inverse,
        box = $('#inverse'),
        nodes = p.nodes;
    const refs = nodes.flatMap((n, i) => portNames(n.op).map((k) => i + '.' + k));
    let thread, disposeAssessment;
    box.innerHTML =
        '<div class="spread"><h2>答えから素材を探す</h2><button id="graphDemo">作例「ほし」を開く</button></div>' +
        '<p class="sub">「答えにする出力」は解く人に尋ねる値、「作りたい答え」は作者だけが指定する目標です。「公開する手がかり」を開き、解く人に見せる工程の結果を選びます。</p>' +
        '<div class="inverse-grid"><label>答えにする出力<select id="goalPort"><option value="">出力を選択</option>' +
        refs.map((r) => '<option value="' + r + '">' + esc(nodeName(nodes, r)) + '</option>').join('') +
        '</select></label><label>作りたい答え（行ごとに指定、空の行は ∅）<textarea id="graphGoal" rows="1" maxlength="24000">' +
        esc(settings.goal) +
        '</textarea></label></div>' +
        '<div id="observed"></div><details id="evidence"><summary></summary><div class="inverse-grid"></div></details>' +
        '<div class="hstack"><button class="major" id="invert">逆算して検証</button><button id="minGraph">必要な手がかりの最少数を探す</button></div>' +
        '<div id="design" aria-live="polite"></div>';
    const output = $('#design');
    $('#goalPort').value = settings.query;
    function stop() {
        disposeAssessment?.();
        disposeAssessment = null;
        thread?.terminate();
        thread = null;
        $('#invert').textContent = '逆算して検証';
        $('#minGraph').disabled = false;
    }
    function invalidate(reset = true) {
        stop();
        settings.index = 0;
        output.replaceChildren();
        if (reset) preview();
    }
    const observation = (ref) => settings.observations?.find((c) => c.ref === ref);
    function evidence() {
        const fixed = settings.clues.filter(observation);
        $('#observed').innerHTML = settings.observations?.length
            ? '<div class="hstack"><b>元の手がかり</b>' +
                fixed.map((ref) => '<span class="tag">' + esc(portLabel(ref) + ' ＝ ' +
                    rowText(observation(ref).rows).slice(0, 60)) + '</span>').join('') +
                '<button id="releaseValues">値の固定を解除</button></div>' +
                '<small>チェックを外すとその条件を除外します。固定を解除すると、目標に合う素材から値を作り直します。</small>' : '';
        if ($('#releaseValues')) $('#releaseValues').onclick = () => {
            delete settings.observations;
            invalidate();
            evidence();
        };
        const options = refs.filter((r) => r !== settings.query);
        $('#evidence summary').textContent = '公開する手がかり　' + settings.clues.length + ' 件を選択';
        $('#evidence .inverse-grid').innerHTML =
            options
                .map(
                    (r) =>
                        '<label class="inverse-switch"><input type="checkbox" value="' +
                        r +
                        '" ' +
                        (settings.clues.includes(r) ? 'checked' : '') +
                        '>' +
                        esc(nodeName(nodes, r)) +
                        (observation(r) ? ' ＝ ' + esc(rowText(observation(r).rows).slice(0, 60)) : '') +
                        '</label>',
                )
                .join('') || 'ほかの工程を追加してください。';
    }
    evidence();
    $('#goalPort').onchange = (e) => {
        settings.query = e.target.value;
        invalidate();
        settings.clues = settings.clues.filter((r) => r !== settings.query);
        evidence();
    };
    $('#evidence').onchange = () => {
        invalidate();
        settings.clues = [...box.querySelectorAll('#evidence input:checked')].map((el) => el.value);
        evidence();
    };
    $('#graphGoal').oninput = (e) => {
        invalidate();
        settings.goal = e.target.value;
    };
    $('#graphDemo').onclick = () => {
        if (!confirm('現在のノード設計を作例「ほし」に置き換えますか？')) return;
        Object.assign(p, graphDemo());
        go('graph');
        $('#invert').click();
    };
    function render({ generated: g, puzzle: q, proof: r, minimum, sources, selected, advice }) {
        if (!g.count) {
            preview();
            output.textContent = g.stopped
                ? '探索を打ち切りました。' + g.reason
                : 'この条件で答えを作れる素材がありません。';
            return;
        }
        settings.index = selected;
        preview(sources);
        if (minimum?.exact) {
            settings.clues = q.clues.map((c) => c.ref);
            evidence();
        }
        const status = r.stopped ? '判定保留' : r.unique ? '答えは1つ' : r.countAnswers + ' 通りの答え';
        const minimumNote = minimum?.exact
            ? '最小 ' + q.clues.length + ' 件で確定'
            : minimum
              ? '最少数は未確定です。選択を保ちました。'
              : '';
        const playable =
            r.unique && r.answers[0].length === 1 && r.answers[0][0].trim() && r.answers[0][0].length <= 512;
        const short = JSON.stringify(q).length < 20000;
        output.innerHTML =
            '<div class="controls"><div class="spread"><strong>素材案　' +
            count(g) +
            ' 件</strong>' +
            '<label class="hstack">選択 <select id="witness">' +
            Array.from(
                { length: g.count },
                (_, i) =>
                    '<option value="' +
                    i +
                    '" ' +
                    (i === selected ? 'selected' : '') +
                    '>' +
                    (i + 1) +
                    '</option>',
            ).join('') +
            '</select></label></div>' +
            '<div>' +
            esc(sourceSummary(sources)) +
            '</div>' +
            '<div class="hstack">' +
            (q.clues.map((c) => '<span class="tag">' + esc(c.label.slice(0, 140)) + '</span>').join('') ||
                '公開する手がかりなし') +
            ' ' +
            esc(minimumNote) +
            '</div>' +
            '<div class="answer-bar"><div><small>公開条件だけで解き直した結果　' +
            count(r) +
            ' 経路</small><strong>' +
            esc(r.answers.map(rowText).join('　／　').slice(0, 200) || 'なし') +
            (r.countAnswers > 8 ? ' …' : '') +
            '</strong></div>' +
            '<span class="tag ' +
            (r.unique ? '' : 'warn') +
            '">' +
            status +
            '</span></div>' +
            (r.stopped ? '<p>' + esc(r.reason) + '。表示は途中までです。</p>' : '') +
            (r.example ? '<p>別解の素材　' + esc(sourceSummary(r.example)) + '</p>' : '') +
            renderAdvice(advice) + renderPairs(q) +
            '<details><summary>候補の絞り込みと計算量</summary><p class="sub">作問時の分岐 ' +
            (g.stats.branches ?? '—') +
            ' 回 ・ 局所関係の評価 ' +
            (g.stats.built ?? '—') +
            ' 回 ・ 解き直しの分岐 ' +
            (r.stats.branches ?? '—') +
            ' 回</p>' +
            '<div class="inverse-grid">' +
            nodes
                .map(
                    (n, i) =>
                        '<span>' +
                        (i + 1) +
                        '　' +
                        operations[n.op][0] +
                        '　' +
                        (g.stats.initial?.[i] ?? '—') +
                        ' → ' +
                        (g.stats.remaining?.[i] ?? '未確定') +
                        '<br><small>' +
                        esc(g.stats.samples?.[i]?.join(' ・ ') || '—') +
                        '</small></span>',
                )
                .join('') +
            '</div><p class="sub">左は関係を作った時点、右は目標を伝播した直後の候補数です。結果の例を最大3件示します。分岐前なので、同時には選べない組も含みます。</p></details>' +
            '<div class="hstack"><button id="graphJson">問題 JSON</button>' +
            (short
                ? '<button id="graphSvg">問題 SVG</button><button id="graphHtml" ' +
                  (playable ? '' : 'disabled') +
                  '>遊べる HTML</button>'
                : '') +
            '<button class="low" id="materialize">この素材で順方向を確認</button></div>' +
            '<p class="sub">' +
            (short
                ? '採点版は空でない一行の答え（512文字以内）が一意のときに作れます。'
                : '大きな設計は問題 JSON で保存できます。') +
            '計算上の一意性は、語の自然さや人が解ける難しさを保証しません。</p><div id="materialPreview"></div></div>' +
            '<section class="controls reasoning" id="reasoning"></section>';
        if ($('#applyEvidence')) $('#applyEvidence').onclick = () => {
            p.nodes = [...nodes,...advice.extra];
            p.inverse = {...settings,observations:advice.observations,clues:advice.observations.map(c=>c.ref), index:0};
            go('graph',false);
            $('#invert').click();
            pointTo($('#design'));
        };
        disposeAssessment = mountReasoning($('#reasoning'), {
            p, puzzle: q, answer: playable ? r.answers[0][0] : null, save,
        });
        $('#witness').onchange = (e) => {
            settings.index = Number(e.target.value);
            run(false);
        };
        $('#graphJson').onclick = () =>
            save('WordSerial-Node-Puzzle.json', { format: 'wordserial-node/1', puzzle: q });
        if (short) {
            $('#graphSvg').onclick = () =>
                save('WordSerial-Node-Puzzle.svg', sheet(q), 'image/svg+xml;charset=utf-8');
            $('#graphHtml').onclick = () =>
                save(
                    'WordSerial-Node-Play.html',
                    standalone({
                        puzzle: q,
                        svg: sheet(q),
                        answers: [[r.answers[0][0]]],
                        hints: describe(q)[2],
                    }),
                    'text/html;charset=utf-8',
                );
        }
        $('#materialize').onclick = () => {
            const fixed = nodes.map((n, i) =>
                n.op === 'source'
                    ? { op: 'source', value: sources.find((s) => s.i === i).rows.join('\n') }
                    : n,
            );
            const calc = runGraph(fixed, p.unit);
            $('#materialPreview').innerHTML = calc
                .map(
                    (v, i) =>
                        '<p><b>' +
                        (i + 1) +
                        '　' +
                        operations[fixed[i].op][0] +
                        '</b>　' +
                        (v.error
                            ? esc(v.error)
                            : Object.entries(v)
                                  .map(([k, a]) => ports[k] + '「' + esc(rowText(a).slice(0, 100)) + '」')
                                  .join('　')) +
                        '</p>',
                )
                .join('');
        };
    }
    const run = safe((minimize) => {
        if (thread) {
            stop();
            output.textContent = '中止しました。';
            return;
        }
        must(settings.query, '答えにする出力を選んでください。');
        must(settings.goal.trim(), '作りたい答えを入力してください。');
        flash('');
        stop();
        thread = createSearchWorker();
        const current = thread;
        output.textContent = '候補を照合しています…';
        $('#invert').textContent = '探索を中止';
        $('#minGraph').disabled = true;
        current.onmessage = safe(({ data }) => {
            if (thread !== current) return;
            stop();
            if (data.error) output.textContent = data.error;
            else {
                render(data.design);
                if (minimize && data.design.proof && !data.design.proof.unique && !data.design.minimum)
                    flash('先に手がかりで答えを一つに絞ってください。', true);
            }
        });
        current.onerror = () => {
            if (thread !== current) return;
            stop();
            output.textContent = '探索を実行できません。設計と候補の量を確認してください。';
        };
        current.postMessage({ graph: { nodes, unit: p.unit, inverse: settings }, minimize, advice:true });
    });
    $('#invert').onclick = () => run(false);
    $('#minGraph').onclick = () => run(true);
    return { invalidate, stop };
}
