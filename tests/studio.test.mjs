import test from 'node:test';
import assert from 'node:assert/strict';
import {
    generate,
    enumerate,
    verify,
    reduceClues,
    publish,
    follow,
    rebuildSequence,
} from '../assets/js/studio/engine.js';
import { defaults, catalog } from '../assets/js/studio/catalog.js';
import { pick, erase, units } from '../assets/js/studio/text.js';
import { runGraph, starter, removeNode } from '../assets/js/studio/graph.js';
import { fresh, restore } from '../assets/js/studio/project.js';
import { sheet, standalone } from '../assets/js/studio/sheet.js';
import { folded, assignments } from '../assets/js/studio/search.js';
import { parseBagData } from '../assets/js/infra/file-loader.js';
import { REG } from '../assets/js/domain/models/registry.js';
import { Bag } from '../assets/js/domain/models/bag.js';
import { execute, reapplySeries } from '../assets/js/domain/ops/runner.js';

const solve = (kind, opts = {}) => generate({ ...defaults(kind), ...opts }).items[0];
test('provenance for repeats, collisions, empty words and non-BMP characters', async () => {
    const input = ['けいと', 'いけと', 'いとけ', 'けけ', 'けいと'];
    REG.restore([]);
    const src = REG.add(new Bag('words', input, { occurrences: input }));
    const b = await execute({ op: 'delete_chars', sources: [src], args: ['け', false], normalize: [] });
    assert.deepEqual([...b.items], ['いと']);
    assert.deepEqual(
        b.meta.traces.map((x) => x.gone),
        [[1], [2], [3], [1, 2], [1]],
    );
    assert.equal(b.meta.traces[3].output, '');
    assert.deepEqual(erase('𠮷野𠮷', '𠮷').kept, [2]);
    const record = { lemmas: ['霧', '霞'], glosses: ['漂う'], id: 'id1', pos: 'n' };
    assert.deepEqual(parseBagData(JSON.stringify([record])).entries, [record]);
    assert.throws(() => parseBagData('{"items":["aa"],"entries":[123]}'));
});
test('randomized list operations reapply with the same seed', async () => {
    REG.restore([]);
    const src = REG.add(new Bag('bag', ['abcdefgh', '23456789', 'ghijkl', 'mno', 'pqr']));
    for (const [op, args] of [
        ['sample', [3, '']],
        ['anagram', []],
    ]) {
        const b = await execute({ op, sources: [src], args, normalize: [] });
        const prev = [...b.items];
        assert.ok(b.meta.recipe.args.at(-1));
        await reapplySeries();
        assert.deepEqual([...b.items], prev);
    }
});
test('both inverse modes recover the ほたる / こたつ pair without publishing the answer', () => {
    for (const opts of [{}, { seeds: '' }]) {
        const b = generate({ ...defaults('trace'), ...opts });
        assert.equal(b.items.length, 2);
        for (const p of b.items) {
            assert.equal(JSON.stringify(p).includes('ほたる'), false);
            assert.deepEqual(verify(p).answers, ['ほたる']);
            assert.deepEqual(verify(publish(p, [])).answers, ['ほたる', 'こたつ']);
            assert.deepEqual(
                verify(p).matches[0].cuts.map((r) => r.gone),
                [[1], [2], [3]],
            );
        }
    }
    assert.equal(follow('ほたる', 'た').answer, 'ほる');
    assert.throws(() => follow('ほたる', 'ま'));
    assert.throws(() => solve('trace', { other: 'こた' }));
    assert.throws(() => solve('trace', { pool: 'あいう', seeds: '' }));
    assert.equal(
        assignments(
            [
                ['a', 'b'],
                ['a', 'b'],
            ],
            1,
        ).stopped,
        true,
    );
});
test('all 896 published masks solve independently and need both clues', () => {
    const b = generate(defaults('window'));
    assert.equal(b.items.length, 896);
    for (const p of b.items) {
        const proof = verify(p);
        assert.equal(proof.matches.length, 1);
        assert.deepEqual(proof.answers, ['はるかぜ']);
        assert.deepEqual(
            proof.effects.map((x) => x.count),
            [2, 2],
        );
        assert.equal(verify(p, []).matches.length, 8);
    }
    assert.throws(() => solve('window', { seasons: Array(4).fill('ああああ').join('\n') }));
});
test('word square, signed stack, numeric segment, route and projection', () => {
    assert.deepEqual(folded(8, 2), [
        [-4, 5, -8, 1],
        [-3, 6, -7, 2],
    ]);
    assert.deepEqual(verify(solve('fold'), []).answers, ['おかえり', 'ただいま']);
    for (const [k, y] of Object.entries({
        square: 'つきみ',
        route: 'あさがお',
        sound: 'さくら',
        sticks: '2',
        ledger: 'ひかり',
    })) {
        const q = solve(k);
        const ids = reduceClues(
            q,
            q.clues.map((_, i) => i),
        );
        assert.deepEqual(verify(publish(q, ids)).answers, [y]);
    }
    const ledger = verify(solve('ledger'), []);
    assert.equal(ledger.matches.length, 8);
    assert.equal(ledger.answers.length, 4);
    assert.throws(() => solve('route', { route: '港 い 島' }));
    const synthetic = { matches: ledger.matches, stopped: true };
    assert.equal(verify(solve('ledger'), [0, 1], synthetic).unique, false);
});
test('counterexamples distinguish hypotheses and let the author add evidence', () => {
    const p = solve('rules');
    assert.equal(verify(p).answers.length, 3);
    const best = generate(defaults('rules')).ranking[0];
    assert.equal(best.worst, 1);
    assert.equal(best.groups.length, 5);
    assert.deepEqual(verify(solve('rules', { examples: 'たまご→まご\nささたさた→さささ' })).answers, [
        'かき',
    ]);
    assert.throws(() => solve('rules', { examples: 'あ→xyz' }));
});
test('graph outputs retain order, multi-port edges, and invalid references are visible', () => {
    const g = starter(),
        r = runGraph(g);
    assert.deepEqual(r[4].out, ['ほたる']);
    assert.deepEqual(r[5].out, ['ほる']);
    g[3].value = '右';
    assert.deepEqual(runGraph(g)[4].out, ['こたつ']);
    assert.ok(runGraph(removeNode(g, 1))[2].error);
    assert.deepEqual(units('しゃしん', '拍'), ['しゃ', 'し', 'ん']);
    assert.equal(pick('きょう', [2, 1], false, '拍'), 'うきょ');
    assert.throws(() => pick('ねこ', [3]));
    assert.deepEqual(
        runGraph([
            { op: 'source', value: 'あい\nうえ' },
            { op: 'grid', a: '0.out' },
        ])[1].out,
        ['うあ', 'えい'],
    );
});
test('round trips keep recipes, not trusted HTML or answers', () => {
    const p = fresh();
    const stages = ['trace', 'sound'].map((kind) => ({
        draft: defaults(kind),
        active: [0],
        chosen: 0,
        index: 1,
        title: '',
        hints: '',
        intro: '',
    }));
    p.sequence = stages;
    const restored = restore(JSON.parse(JSON.stringify(p)));
    assert.deepEqual(restored, p);
    assert.deepEqual(
        rebuildSequence(stages).map((v) => v.letter),
        ['ほ', 'さ'],
    );
    const cycle = fresh();
    cycle.nodes[1].a = '1.out';
    assert.throws(() => restore(cycle));
    for (const kind of Object.keys(catalog)) {
        const q = solve(kind);
        assert.ok(enumerate(q).matches.length);
        const svg = sheet(q, { title: '<script>bad()</script>' });
        assert.ok(svg.includes('&lt;script&gt;') && !svg.includes('<script>'));
        const html = standalone({ svg, hints: ['</script><script>'], puzzle: q });
        assert.equal(html.split('</script>').length, 2);
    }
});
