// Keep candidate counts and primitive work counters separate. A branch is not a time unit.
import assert from 'node:assert/strict';
import { defaults, catalog } from '../assets/js/studio/catalog.js';
import { generate, enumerate, verify, minimumClues } from '../assets/js/studio/engine.js';

let checks = 0;
const rows = [];
for (const kind of [...Object.keys(catalog), 'auto']) {
    const draft = kind === 'auto' ? { ...defaults('trace'), seeds: '' } : defaults(kind);
    const old = generate(draft),
        nodes = generate({ ...draft, byNodes: true });
    const signatures = (items) => items.map(({ byNodes, ...q }) => JSON.stringify(q)).sort();
    assert.deepEqual(signatures(old.items), signatures(nodes.items));
    assert.ok(!old.stopped && !nodes.stopped);
    const s = nodes.stats;
    const first = nodes.items[0];
    const paths = verify(first, []),
        full = verify(first);
    const minimum = full.unique
        ? minimumClues(
              first,
              first.clues.map((_, i) => i),
          )
        : null;
    assert.ok(!minimum || minimum.exact);
    let variants = 0;
    for (const q of nodes.items) {
        const { byNodes, ...ref } = q;
        const a = enumerate(ref),
            b = enumerate(q);
        assert.ok(!a.stopped && !b.stopped);
        for (let mask = 0; mask < 2 ** q.clues.length; mask++) {
            const ids = q.clues.flatMap((_, i) => (mask & (1 << i) ? [i] : []));
            const answers = (q, r) =>
                verify(q, ids, r)
                    .matches.map((m) => m.answer)
                    .sort();
            const oldAnswers = answers(ref, a),
                newAnswers = answers(q, b);
            assert.deepEqual(oldAnswers, newAnswers);
            if (new Set(newAnswers).size > 1) variants++;
            checks++;
        }
    }
    rows.push([
        kind === 'auto' ? '消えた位置（両側）' : catalog[kind][0],
        old.items.length,
        nodes.items.length,
        old.visits ?? '固定',
        s.branches,
        s.built ?? 0,
        s.work ?? 0,
        s.probes ?? s.transitions ?? 0,
        paths.matches.length + '/' + paths.answers.length,
        full.answers.length,
        minimum?.ids.length ?? '複数解',
        variants,
    ]);
}
console.log(
    '|形式|従来案|汎用案|従来の試行|汎用の分岐|局所評価|伝播量|辞書照合・遷移|無条件の経路/答え|全条件の答え|最小枚数|複数解の検査数|',
);
console.log('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
for (const row of rows) console.log('|' + row.join('|') + '|');
console.log('\n手がかりの部分集合を延べ ' + checks + ' 件比較。各答えの経路数まで一致。');
const keys = Array.from({ length: 5 }, (_, i) => '音' + i);
const table = keys
    .flatMap((k, i) => Array.from({ length: 7 }, (_, j) => [k + j, k, '組' + j, String(j)].join('|')))
    .join('\n');
const d = { ...defaults('ledger'), keys: keys.join('\n'), table };
for (const byNodes of [false, true]) {
    const batch = generate({ ...d, byNodes });
    const publicSpace = verify(batch.items[0]);
    console.log(
        byNodes ? '汎用' : '従来',
        batch.items.length,
        '案',
        batch.stopped ? '作問打切' : '作問完了',
        batch.visits ?? batch.stats.branches,
        '試行または分岐',
        publicSpace.stopped ? '検証保留' : '検証完了',
    );
    assert.ok(publicSpace.stopped && !publicSpace.unique);
}
