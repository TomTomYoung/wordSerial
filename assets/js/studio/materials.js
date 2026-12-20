import { REG } from '../domain/models/registry.js';
import { Bag } from '../domain/models/bag.js';
import { commit } from '../ui/components/bag-list.js';
import { parseBagData } from '../infra/file-loader.js';
import { lines, clean } from './text.js';
import { esc } from './sheet.js';
import { runGraph, operations, ports, starter, portNames, removeNode } from './graph.js';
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
        '<p class="sub">収録辞書と読みの変換は「単語加工」から。リストの「工房に送る」で語義や削除位置も移せます。</p>' +
        '<label>JSON・TXT から<input type="file" id="bankFile" accept=".json,.txt"></label>' +
        '<label>直接入力　1行に1語<textarea id="words" rows="6" placeholder="たまご&#10;はたけ&#10;あした"></textarea></label>' +
        btn('wordsSet', '入力した語で置き換える') +
        '<hr><h2>選んだ素材を使う</h2>' +
        btn('toSearch', '右札の候補にする', 'major') +
        btn('toNodes', '素材ノードとして追加') +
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
                .join('') || '<p class="sub">左の入力欄か、単語加工のリストから素材を追加できます。</p>';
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
        '<div class="page-title"><h1>ノード設計</h1><span>下の順方向プレビューは各素材の先頭候補を使います。</span></div>' +
        '<section class="box controls" id="inverse"></section>' +
        '<div class="box spread bar"><div class="hstack"><select aria-label="追加する操作" id="newOp">' +
        Object.entries(operations)
            .map(([key, [label]]) => '<option value="' + key + '">' + esc(label) + '</option>')
            .join('') +
        '</select>' +
        btn('insertNode', '＋ 追加', 'major') +
        '</div><div class="hstack"><select id="unitGraph" aria-label="単位"><option>字</option><option>拍</option></select>' +
        btn('resetGraph', '作例に戻す') +
        '</div></div>' +
        '<div class="canvas"></div>';
    const inverse = inversePanel(ctx);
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
                    '<div class="node-fields">' +
                    ['a', 'b']
                        .slice(0, count)
                        .map(
                            (k, j) =>
                                '<label>入力 ' +
                                (j + 1) +
                                '<select data-field="' +
                                k +
                                '">' +
                                options(i, n[k]) +
                                '</select></label>',
                        )
                        .join('') +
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
                          (['source', 'map'].includes(n.op) ? 3 : 1) +
                          '">' +
                          esc(n.value) +
                          '</textarea></label>'
                        : '') +
                    '<details class="contract"><summary>逆算と可逆性</summary>' +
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
    function update(changed = true) {
        if (changed) inverse.invalidate();
        const preview = nodes.map((n) =>
            n.mode && n.mode !== 'fixed' ? { ...n, value: choices(n)[0]?.join('\n') || '' } : n,
        );
        results = runGraph(preview, p.unit);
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
                              '">右札へ</button></div></div>',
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
        const n = { op, value: '' };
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
        nodes[+el.closest('article').dataset.idx][el.dataset.field] = el.value;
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
            p.nodes = removeNode(nodes, i);
            go('graph', false);
            return;
        }
        const data = results[i][el.dataset.port];
        if (el.dataset.to === 'list') toBag('工程' + (i + 1) + '・' + ports[el.dataset.port], data);
        else feed(data);
    });
    return inverse.stop;
}
