import { inputLabel, nodeExample } from './node-help.js';
import { seriesPanel } from './series-panel.js';
import { pairPanel } from './pair-panel.js';
import { palette, wirePalette, operationMenu } from './palette.js';
import { primitives } from './primitives.js';
import { REG } from '../domain/models/registry.js';
import { Bag } from '../domain/models/bag.js';
import { commit } from '../ui/components/bag-list.js';
import { parseBagData } from '../infra/file-loader.js';
import { lines, clean } from './text.js';
import { esc } from './sheet.js';
import { runGraph, operations, ports, starter, portNames, removeNode, usesUnit } from './graph.js';
import { contracts, choices } from './inverse.js';
import { inversePanel } from './inverse-panel.js';
import { must } from './search.js';

export function toBag(name, words) {
    const items = words.filter(Boolean);
    must(items.length, '単語がありません。');
    const b = new Bag(name, items, { from: '謎解き工房', occurrences: items });
    REG.add(b);
    commit(b, '工房から追加');
    location.hash = 'list-' + b.id;
}
export const bagChoices = () =>
    '<option value="">単語加工から選ぶ…</option>' +
    REG.all()
        .filter((b) => b.status === 'ready')
        .map((b) => '<option value="' + b.id + '">' + esc(b.label()) + '</option>')
        .join('');
export function receive(p, bag) {
    p.origin = bag.name;
    p.wordlist = (bag.meta.occurrences ?? [...bag.items]).join('\n');
    p.entries = bag.meta.entries ?? [];
    p.traces = bag.meta.traces ?? [];
}
const btn = (id, label, cls = '') => '<button id="' + id + '" class="' + cls + '">' + label + '</button>';

export function materials({ p, host, $, go, flash, safe, feed }) {
    host.innerHTML =
        '<div class="page-title"><h1>素材庫</h1><span>単語・語義・加工の記録を探す</span></div>' +
        '<div class="split"><section class="box controls"><h2>素材を取り込む</h2><label>開いているリスト<select id="bankSource">' +
        bagChoices() +
        '</select></label>' +
        '<p class="sub">「開いているリスト」には「単語加工」で追加済みのものだけが出ます。選ぶと今の素材が入れ替わります。</p>' +
        '<label>JSON・TXT から<input type="file" id="bankFile" accept=".json,.txt"></label>' +
        '<label>直接入力　1行に1語<textarea id="words" rows="6" placeholder="たまご&#10;はたけ&#10;あした"></textarea></label>' +
        btn('wordsSet', '入力した語で置き換える') +
        '<hr><h2>取り込んだ全件を使う</h2><p class="sub">検索してもこの3つの操作は全件が対象です。一部だけなら「一致した語を加工に送る」を使います。</p>' +
        btn('toSearch', '作問の「読む語の候補」に入れる', 'major') +
        btn('toNodes', 'ノード設計に「素材」として追加') +
        btn('toList', '単語加工に送る') +
        '</section><section class="box controls"><div class="spread"><h2 id="origin"></h2><span id="recordCount" class="tag"></span></div>' +
        '<label>語・読み・語義で検索<input type="search" id="needle" placeholder="例　影を落とす"></label><div class="spread"><span id="hits" class="sub"></span>' +
        btn('filterList', '一致した語を加工に送る') +
        '</div><div class="records"></div><div class="spread">' +
        btn('previousBank', '前の30件') +
        btn('nextBank', '次の30件') +
        '</div></section></div>';
    const terms = lines(p.wordlist);
    const records = p.traces.length ? p.traces : p.entries.length ? p.entries : terms;
    $('#origin').textContent = p.origin || '素材はまだありません';
    $('#recordCount').textContent = records.length.toLocaleString() + ' 件';
    let matches = records,
        offset = 0;
    const recordText = (row) =>
        typeof row === 'string'
            ? [row]
            : row.lemmas
              ? [...row.lemmas, row.pos, row.id, row.reading, ...(row.glosses || [])]
              : [row.input, row.output, row.removed];
    function table() {
        $('#hits').textContent =
            matches.length.toLocaleString() +
            ' 件一致' +
            (matches.length
                ? ' ・ ' + (offset + 1) + '〜' + Math.min(offset + 30, matches.length) + '件目'
                : '');
        $('.records').innerHTML =
            matches
                .slice(offset, offset + 30)
                .map((row) => {
                    if (typeof row === 'string') return '<div>' + esc(row) + '</div>';
                    if (row.lemmas)
                        return (
                            '<div><b>' +
                            esc(row.lemmas.join(' ・ ')) +
                            '</b>　<small>' +
                            esc([row.pos, row.reading, row.id].filter(Boolean).join(' ／ ')) +
                            '</small><p>' +
                            esc((row.glosses || []).join(' ／ ')) +
                            '</p></div>'
                        );
                    return (
                        '<div><b>' +
                        esc(row.input) +
                        ' → ' +
                        esc(row.output || '∅') +
                        '</b><p>消えた文字　' +
                        esc(row.removed || 'なし') +
                        '　位置 ' +
                        esc(row.gone.join('・') || 'なし') +
                        '　残った位置 ' +
                        esc(row.kept.join('・') || 'なし') +
                        '</p></div>'
                    );
                })
                .join('') || '<p class="sub">「直接入力」に1行ずつ入れ、「入力した語で置き換える」を押してください。</p>';
        for (const id of ['toSearch','toNodes','toList']) $('#'+id).disabled = !terms.length;
        $('#filterList').disabled = !matches.length;
        $('#previousBank').disabled = !offset;
        $('#nextBank').disabled = offset + 30 >= matches.length;
    }
    table();
    $('#previousBank').onclick = () => {
        offset -= 30;
        table();
    };
    $('#nextBank').onclick = () => {
        offset += 30;
        table();
    };
    let timer;
    $('#needle').oninput = (e) => {
        const needle = clean(e.target.value);
        clearTimeout(timer);
        timer = setTimeout(() => {
            if (!host.querySelector('.records')) return;
            matches = needle
                ? records.filter((r) => recordText(r).some((v) => v?.includes(needle)))
                : records;
            offset = 0;
            table();
        }, 160);
    };
    const replace = (list, origin) => {
        must(list.words.length || list.traces?.length, '素材がありません。');
        Object.assign(p, {
            origin,
            wordlist: (list.occurrences || list.words).join('\n'),
            entries: list.entries || [],
            traces: list.traces || [],
        });
        go('bank');
    };
    $('#bankSource').onchange = (e) => {
        if (e.target.value) {
            receive(p, REG.get(e.target.value));
            go('bank');
        }
    };
    $('#bankFile').onchange = safe(async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const raw = await file.text();
        replace(/\.json$/i.test(file.name) ? parseBagData(raw) : { words: lines(raw) }, file.name);
    });
    $('#wordsSet').onclick = safe(() => replace({ words: lines($('#words').value) }, '手入力'));
    $('#toSearch').onclick = safe(() => feed(terms));
    $('#toNodes').onclick = safe(() => {
        must(
            terms.length && terms.length <= 50000 && p.wordlist.length <= 500000 && p.nodes.length < 48,
            '素材を1〜5万行、50万文字以内に絞り、ノード数を確認してください。',
        );
        p.nodes.push({ op: 'source', value: p.wordlist });
        go('graph');
        $('.graph-node:last-child').scrollIntoView({block:'center'});
    });
    $('#toList').onclick = safe(() => toBag(p.origin, terms));
    $('#filterList').onclick = safe(() =>
        toBag(
            '検索結果',
            matches.flatMap((r) => (typeof r === 'string' ? [r] : (r.lemmas ?? [r.output]))),
        ),
    );
}

export function graphPanel(ctx) {
    const { p, host, $, go, safe, feed } = ctx;
    const nodes = p.nodes;
    host.innerHTML =
        '<div class="page-title"><h1>ノード設計</h1><span>' + nodes.length + ' / 48 工程　' +
        Object.keys(operations).length + ' 種類の操作</span></div>' +
        '<details class="box controls" id="autoPairs"></details>' +
        '<details class="box controls" id="seriesCheck"><summary>連作を検査する　2問目の答えが先に分かってしまうとき</summary></details>' +
        palette +
        '<section class="box controls" id="inverse"></section>' +
        '<div class="box spread bar"><div class="hstack"><select aria-label="追加する操作" id="newOp">' +
        operationMenu +
        '</select>' +
        btn('insertNode', '＋ 追加', 'major') +
        '<button id="addRules" hidden>規則10種を素材に追加</button>' +
        '</div><div class="hstack"><select id="unitGraph" aria-label="単位"><option>字</option><option>拍</option></select>' +
        btn('resetGraph', '作例に戻す') +
        '</div><small id="opNote"></small></div>' +
        '<div id="flow" class="box"><div class="spread"><h2>接続と出力</h2><small id="previewMode"></small></div>' +
        '<p class="sub">番号を押して工程を編集します。「素材」の「全行で固定」は全行を一緒に使い、「1行ずつ候補」はどれか1行を選びます。後の工程の入力欄から、前の工程の番号と使う結果を選びます。各工程の「この工程の入力例と結果」で具体例を確認できます。</p>' +
        '<div id="flowSteps"></div></div><div class="canvas"></div>';
    const stopPairs = pairPanel(ctx);
    $('#seriesCheck').ontoggle = () => {
        const section = $('#seriesCheck');
        if (section?.open && !section.querySelector('#seriesReport')) seriesPanel(ctx);
    };
    wirePalette(ctx);
    const inverse = inversePanel({ ...ctx, preview: (sources) => update(false, sources) });
    $('#flowSteps').onclick = (e) => {
        const button = e.target.closest('[data-jump]');
        if (!button) return;
        const card = $('[data-idx="' + button.dataset.jump + '"]');
        card.scrollIntoView({ block: 'center' });
        card.querySelector('select,textarea')?.focus({ preventScroll: true });
    };
    $('#unitGraph').value = p.unit;
    const options = (i, value) =>
        '<option value="">接続元を選択</option>' +
        nodes
            .slice(0, i)
            .flatMap((n, k) =>
                portNames(n.op).map((port) => {
                    const id = k + '.' + port;
                    return (
                        '<option value="' +
                        id +
                        '" ' +
                        (id === value ? 'selected' : '') +
                        '>' +
                        (k + 1) +
                        '　' +
                        operations[n.op][0] +
                        ' ／ ' +
                        ports[port] +
                        '</option>'
                    );
                }),
            )
            .join('');
    $('.canvas').innerHTML =
        nodes
            .map((n, i) => {
                const [label, count, help] = operations[n.op];
                return (
                    '<article class="graph-node" data-idx="' +
                    i +
                    '"><div class="node-name"><span class="number">' +
                    (i + 1) +
                    '</span><b>' +
                    label +
                    '</b><button class="minus" aria-label="工程' +
                    (i + 1) +
                    'を削除">削除</button></div>' +
                    '<div class="node-fields"><details><summary>この工程の入力例と結果</summary><p class="sub">' +
                    esc(nodeExample(n.op)) + '</p><small>「／」で区切った部分は1行ずつ入力します。</small></details>' +
                    ['a', 'b']
                        .slice(0, count)
                        .map(
                            (k, j) =>
                                '<label>' +
                                inputLabel(n.op,j) +
                                '<select data-field="' +
                                k +
                                '">' +
                                options(i, n[k]) +
                                '</select></label>',
                        )
                        .join('') +
                    (usesUnit(n.op)
                        ? '<label>この工程の数え方<select data-field="unit"><option value="">全体に従う</option>' +
                          ['字', '拍'].map((v) => '<option' + (v === n.unit ? ' selected' : '') + '>' + v + '</option>').join('') +
                          '</select></label>' : '') +
                    (n.op === 'source'
                        ? '<label>逆算時の選び方<select data-field="mode">' +
                          [
                              ['fixed', '全行で固定'],
                              ['line', '1行ずつ候補'],
                              ['group', '空行で区切った組から選択'],
                          ]
                              .map(
                                  ([k, v]) =>
                                      '<option value="' +
                                      k +
                                      '" ' +
                                      (n.mode === k ? 'selected' : '') +
                                      '>' +
                                      v +
                                      '</option>',
                              )
                              .join('') +
                          '</select></label>'
                        : '') +
                    (help
                        ? '<label>' +
                          help +
                          '<textarea data-field="value" maxlength="' +
                          (n.op === 'source' ? 500000 : 24000) +
                          '" rows="' +
                          (['source', 'map', 'step', 'state'].includes(n.op) ? 3 : Math.min(5, n.value.split('\n').length)) +
                          '">' +
                          esc(n.value) +
                          '</textarea></label>'
                        : '') +
                    '<details class="contract"><summary>入力から何が分かるか・元に戻せるか</summary>' +
                    contracts[n.op]
                        .map(
                            (v, j) =>
                                '<p>' + ['順方向', '逆算', '失う情報', '復元'][j] + '　' + esc(v) + '</p>',
                        )
                        .join('') +
                    '</details></div><div class="outputs"></div></article>'
                );
            })
            .join('') || '<p>「素材」を追加してください。</p>';
    let results;
    function update(changed = true, selected = null) {
        if (changed) inverse.invalidate(false);
        $('#previewMode').textContent = selected ? '逆算で選んだ素材案を表示中' : '各素材の先頭候補でプレビュー';
        const preview = nodes.map((n, i) => {
            if (!n.mode || n.mode === 'fixed') return n;
            const rows = selected?.find((s) => s.i === i)?.rows ?? choices(n)[0];
            return { ...n, value: rows?.join('\n') || '' };
        });
        results = runGraph(preview, p.unit);
        $('#flowSteps').innerHTML = nodes.map((n, i) => {
            const refs = [n.a, n.b].filter(Boolean).map((ref) => +ref.split('.')[0] + 1);
            const [goal, port] = p.inverse.query.split('.');
            const answer = goal === String(i);
            const rows = results[i][answer ? port : 'out'];
            const detail = rows ? rows.slice(0, 4).map((s) => s || '∅').join('・') || '行なし' : '条件外';
            const caption = answer ? '答え・' + ports[port] : refs.length ? '入力 ' + refs.join('・') : '素材';
            return '<button data-jump="' + i + '" class="' + (answer ? 'chosen' : '') +
                '"><b>' + (i + 1) + '　' + operations[n.op][0] + '</b><small>' + caption +
                '</small><span>' + esc(detail.slice(0, 40)) + '</span></button>';
        }).join('');
        host.querySelectorAll('.outputs').forEach((box, i) => {
            const r = results[i];
            box.innerHTML = r.error
                ? '<p class="bad">' + esc(r.error) + '</p>'
                : Object.entries(r)
                      .map(
                          ([port, values]) =>
                              '<div class="port"><span>' +
                              ports[port] +
                              ' · ' +
                              values.length +
                              '</span><b>' +
                              values
                                  .slice(0, 6)
                                  .map((v) => esc(v.slice(0, 50) || '∅'))
                                  .join(' ／ ') +
                              (values.length > 6 ? ' …' : '') +
                              '</b><div class="hstack"><button data-to="list" data-port="' +
                              port +
                              '">加工へ</button><button data-to="pool" data-port="' +
                              port +
                              '">「読む語の候補」へ</button><button data-to="answer" data-port="' +
                              port + '">答えにする</button></div></div>',
                      )
                      .join('');
        });
    }
    update(false);
    $('#unitGraph').onchange = (e) => {
        p.unit = e.target.value;
        update();
    };
    $('#insertNode').onclick = safe(() => {
        const op = $('#newOp').value;
        must(nodes.length < 48, 'ノードは48個までです。');
        const n = { op, value: primitives[op]?.initial ?? '' };
        if (nodes.length && operations[op][1]) n.a = nodes.length - 1 + '.out';
        nodes.push(n);
        go('graph', false);
        $('.graph-node:last-child').scrollIntoView({ block: 'center' });
    });
    $('#resetGraph').onclick = () => {
        if (confirm('現在の設計を作例で置き換えますか？')) {
            p.nodes = starter();
            p.inverse = { query: '4.out', goal: 'ほたる', clues: [], index: 0 };
            p.unit = '字';
            go('graph');
        }
    };
    $('.canvas').oninput = (e) => {
        const el = e.target;
        if (!el.dataset.field) return;
        const node = nodes[+el.closest('article').dataset.idx];
        if (el.dataset.field === 'unit' && !el.value) delete node.unit;
        else node[el.dataset.field] = el.value;
        update();
    };
    $('.canvas').onclick = safe((e) => {
        const el = e.target.closest('button');
        if (!el) return;
        const i = +el.closest('article').dataset.idx;
        if (el.classList.contains('minus')) {
            const move = (ref) => {
                if (!ref) return '';
                const [j, k] = ref.split('.');
                return +j === i ? '' : (+j > i ? +j - 1 : +j) + '.' + k;
            };
            p.inverse = {
                ...p.inverse,
                query: move(p.inverse.query),
                clues: p.inverse.clues.map(move).filter(Boolean),
                index: 0,
            };
            if (p.inverse.observations) {
                p.inverse.observations = p.inverse.observations
                    .map((c) => ({ ...c, ref: move(c.ref) }))
                    .filter((c) => c.ref);
            }
            p.nodes = removeNode(nodes, i);
            go('graph', false);
            return;
        }
        if (el.dataset.to === 'answer') {
            $('#goalPort').value = i + '.' + el.dataset.port;
            $('#goalPort').dispatchEvent(new Event('change'));
            $('#graphGoal').focus();
            $('#graphGoal').select();
            return;
        }
        const data = results[i][el.dataset.port];
        if (el.dataset.to === 'list') toBag('工程' + (i + 1) + '・' + ports[el.dataset.port], data);
        else feed(data);
    });
    return () => { stopPairs(); inverse.stop(); };
}
