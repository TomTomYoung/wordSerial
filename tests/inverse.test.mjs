import test from 'node:test';
import assert from 'node:assert/strict';
import { operations, runGraph } from '../assets/js/studio/graph.js';
import { contracts, graphDemo, designGraph, solveGraph, choices } from '../assets/js/studio/inverse.js';
import { Network, smallest } from '../assets/js/studio/finite.js';
import {
    generate,
    verify,
    reduceClues,
    minimumClues,
    publish,
    enumerate,
    rebuildSequence,
} from '../assets/js/studio/engine.js';
import { defaults, catalog } from '../assets/js/studio/catalog.js';
import { fresh, restore } from '../assets/js/studio/project.js';
import { sheet } from '../assets/js/studio/sheet.js';

const source = (value, mode = 'line') => ({ op: 'source', value, mode });
const unary = (op, value = '', a = '0.out') => ({ op, value, a });
const binary = (op, value = '', a = '0.out', b = '1.out') => ({ op, value, a, b });
const solve = (nodes, query, clues = [], unit = '字', limits) =>
    solveGraph({ nodes, unit, query, clues }, limits);
const strings = (a) => a.map((x) => JSON.stringify(x)).sort();
test('all node operations, grouped sources, partial functions and kana match forward brute force', () => {
    assert.deepEqual(Object.keys(operations).sort(), Object.keys(contracts).sort());
    const w = source('しゃしん\nしずく\n𠮷野\nしゃしん');
    const multi = source('あい\nうえ\n\nかき\nくけ', 'group');
    const cases = [
        [w],
        [w, unary('erase', 'しゃ')],
        [w, unary('reverse')],
        [w, unary('rotate', '-1')],
        [w, unary('split')],
        [w, unary('take', '3,1,1')],
        [w, unary('measure')],
        [w, unary('map', 'しずく=雨\nしずく=水\nしゃしん=紙')],
        [w, unary('shift', 'あいうえお')],
        [multi, unary('grid')],
        [multi, unary('join', '・')],
        [multi, multi, binary('zip', '+')],
        [multi, source('赤\n青\n\n青\n赤', 'group'), binary('keep', '青')],
        [multi, source('あい\nうえ\nくけ'), binary('include')],
        [w, source('1,2\n2\n3'), binary('read', '右')],
        [w, unary('reverse'), binary('zip', '～')],
        [w, binary('zip', '', '0.out', '0.out')],
    ];
    for (const nodes of cases)
        for (const unit of ['字', '拍']) {
            const expected = [];
            function visit(i, fixed) {
                if (i === nodes.length) {
                    const results = runGraph(fixed, unit);
                    if (!results.some((r) => r.error)) expected.push(results.at(-1).out);
                    return;
                }
                const n = nodes[i];
                if (n.op === 'source')
                    for (const a of choices(n)) visit(i + 1, [...fixed, source(a.join('\n'), 'fixed')]);
                else visit(i + 1, [...fixed, n]);
            }
            visit(0, []);
            const query = nodes.length - 1 + '.out';
            const all = solve(nodes, query, [], unit);
            assert.ok(!all.stopped);
            assert.deepEqual(strings(all.matches.map((m) => m.rows)), strings(expected), nodes.at(-1).op);
            for (const rows of all.answers) {
                const result = solve(nodes, query, [{ ref: query, rows }], unit);
                assert.equal(result.unique, true);
                assert.equal(
                    result.matches.length,
                    expected.filter((a) => JSON.stringify(a) === JSON.stringify(rows)).length,
                );
            }
        }
});
test('deletion ports stay correlated, even across two reconverging branches', () => {
    const nodes = [
        source('けいと\nいけと\nいとけ\nけけ\nけいと'),
        unary('erase', 'け'),
        source('たぬき', 'fixed'),
        binary('read', '左', '2.out', '1.gone'),
        binary('zip', '/', '1.out', '3.out'),
    ];
    const r = solve(nodes, '4.out', [{ ref: '1.gone', rows: ['1'] }]);
    assert.deepEqual(r.answers, [['いと/た']]);
    assert.equal(r.matches.length, 2);
    assert.equal(r.unique, true);
    assert.deepEqual(
        r.matches.map((m) => m.sources[0].index),
        [0, 4],
    );
    const empty = solve(nodes, '1.out', [{ ref: '1.count', rows: ['2'] }]);
    assert.deepEqual(empty.answers, [['']]);
    assert.deepEqual(empty.matches[0].values[1].kept, ['']);
    assert.equal(
        solve(nodes, '1.original', [
            { ref: '1.removed', rows: ['けけ'] },
            { ref: '1.kept', rows: ['1,2'] },
        ]).matches.length,
        0,
    );
    assert.throws(() => solve([source('a'), unary('take', '1', '1.out')], '1.out'));
});
test('goal is private, public counterexamples survive, exact minimum is reproducible', () => {
    const d = graphDemo(),
        r = designGraph(d, true);
    assert.equal(r.generated.count, 4);
    assert.deepEqual(r.generated.stats.remaining.slice(0, 2), [2, 2]);
    assert.equal(r.minimum.ids.length, 2);
    assert.equal(r.minimum.exact, true);
    assert.equal(r.proof.unique, true);
    assert.deepEqual(r.proof.answers, [['ほし']]);
    assert.ok(!JSON.stringify(r.puzzle).includes('ほし'));
    assert.ok(!sheet(r.puzzle).includes('ほし'));
    assert.deepEqual(solveGraph(JSON.parse(JSON.stringify(r.puzzle))).answers, [['ほし']]);
    for (const ref of d.inverse.clues) {
        const partial = designGraph({ ...d, inverse: { ...d.inverse, clues: [ref] } });
        assert.equal(partial.proof.countAnswers, 4);
        assert.ok(partial.proof.example);
    }
    d.inverse.clues = [];
    assert.equal(designGraph(d).proof.countAnswers, 9);
    d.inverse.goal = 'むり';
    assert.equal(designGraph(d).generated.count, 0);
});
test('limited propagation, compilation, enumeration and minimization fail closed', () => {
    const d = graphDemo(),
        { puzzle } = designGraph(d);
    for (const limits of [{ work: 1 }, { tables: 1 }, { cap: 0 }]) {
        const v = solveGraph(puzzle, limits);
        assert.ok(v.stopped && !v.unique);
    }
    const same = solve([source('あ\nあ')], '0.out', [], '字', { cap: 1 });
    assert.ok(same.stopped && !same.unique && same.answers.length === 1);
    assert.ok(!designGraph(d, true, { budget: 0 }).minimum.exact);
    assert.ok(!designGraph(d, true, { cap: 4 }).minimum.exact);
    const large = solve(
        [source(Array(500).fill('a').join('\n')), source(Array(500).fill('b').join('\n')), binary('zip')],
        '2.out',
    );
    assert.ok(large.stopped && !large.unique);
});
test('fixed point without a witness is unsatisfiable', () => {
    const n = new Network();
    const [a, b, c] = [0, 1, 2].map(() => n.variable([0, 1]));
    for (const [x, y] of [
        [a, b],
        [b, c],
        [c, a],
    ])
        n.equal(
            x,
            (v) => v,
            y,
            (v) => 1 - v,
        );
    const r = n.solve((v) => v);
    assert.deepEqual(r.stats.remaining, [2, 2, 2]);
    assert.ok(!r.stopped && !r.matches.length);
});
test('minimum can beat greedy, ignores same-answer paths, matches a subset oracle', () => {
    const ids = [0, 1, 2],
        p = { clues: ids.map((i) => ({ key: 'k' + i, value: true })) };
    const space = {
        matches: [
            [1, 1, 1],
            [0, 1, 0],
            [0, 0, 1],
            [0, 0, 0],
        ].map((row, i) => ({
            answer: i === 0 || i === 3 ? 'a' : 'b',
            facts: Object.fromEntries(row.map((v, k) => ['k' + k, !!v])),
        })),
        stopped: false,
    };
    assert.deepEqual(reduceClues(p, ids, space), [1, 2]);
    assert.deepEqual(minimumClues(p, ids, space).ids, [0]);
    assert.throws(() => minimumClues(p, ids, { ...space, stopped: true }));
    assert.deepEqual(smallest(ids, []).ids, []);
    let seed = 404;
    const next = () => (seed = (seed * 16807) % 2147483647);
    for (let t = 0; t < 120; t++) {
        const ids = Array.from({ length: 7 }, (_, i) => i);
        const conflicts = Array.from({ length: next() % 10 }, () => ids.filter(() => next() % 2)).filter(
            (r) => r.length,
        );
        const pick = smallest(ids, conflicts);
        const subsets = Array.from({ length: 128 }, (_, i) => ids.filter((k) => i & (1 << k)));
        assert.equal(pick.exact, true);
        assert.equal(
            pick.ids.length,
            Math.min(
                ...subsets
                    .filter((s) => conflicts.every((c) => c.some((k) => s.includes(k))))
                    .map((s) => s.length),
            ),
        );
    }
});
test('all nine formats preserve generated sheets, answer sets and path multiplicities for every clue subset', () => {
    for (const kind of [...Object.keys(catalog), 'auto']) {
        const d = kind === 'auto' ? { ...defaults('trace'), seeds: '' } : defaults(kind);
        const a = generate(d),
            b = generate({ ...d, byNodes: true });
        assert.equal(!!b.stopped, false);
        assert.deepEqual(strings(a.items), strings(b.items.map(({ byNodes, ...q }) => q)), kind);
        for (const q of b.items) {
            const { byNodes, ...old } = q;
            const x = enumerate(old),
                y = enumerate(q);
            assert.equal(y.stopped, false);
            for (let mask = 0; mask < 2 ** q.clues.length; mask++) {
                const ids = q.clues.map((_, i) => i).filter((i) => mask & (1 << i));
                const v = verify(q, ids, y),
                    w = verify(old, ids, x);
                assert.deepEqual(
                    strings(v.matches.map((m) => m.answer)),
                    strings(w.matches.map((m) => m.answer)),
                    kind,
                );
                if (v.unique) {
                    const best = minimumClues(q, ids, y);
                    assert.ok(best.exact);
                    assert.deepEqual(verify(publish(q, best.ids)).answers, v.answers);
                }
            }
        }
    }
});
test('answer-first sound, ledger and rule trials; repeated visits, empty outputs, shared answers', () => {
    const make = (kind, nodeGoal, opts = {}) =>
        generate({ ...defaults(kind), byNodes: true, nodeGoal, ...opts }).items;
    assert.deepEqual(make('sound', 'らくさ')[0].rows, ['くじら', 'しゅやく', 'ちょうさ']);
    assert.deepEqual(verify(make('ledger', 'こかげ')[0]).answers, ['こかげ']);
    const rules = make('rules', 'さささ');
    assert.ok(rules.some((q) => q.query === 'ささたさた' && verify(q).answers.includes('さささ')));
    assert.throws(() => make('sound', 'ぬ'));
    assert.throws(() => make('ledger', 'こかげら'));
    const route = make('route', '', { routeTarget: 'あいうあ', route: 'A あう A,B\nB い A' })[0];
    assert.deepEqual(verify(route).answers, ['あいうあ']);
    const ledger = make('ledger', 'ひかり', { table: defaults('ledger').table + '\n雨傘｜あめ｜東｜ひ' })[0];
    assert.equal(verify(ledger).matches.length, 2);
    assert.ok(verify(ledger).unique);
    const q = make('rules', '∅', { examples: 'た→∅', query: 'た' })[0];
    assert.deepEqual(verify(q).answers, ['∅']);
});
test('project load, old data defaults, port validation and node-generated sequence', () => {
    const old = fresh();
    delete old.inverse;
    assert.deepEqual(restore(old), fresh());
    const p = {
        ...fresh(),
        ...graphDemo(),
        draft: { ...defaults('ledger'), byNodes: true, nodeGoal: 'ひかり' },
    };
    assert.deepEqual(restore(JSON.parse(JSON.stringify(p))), p);
    const stages = ['ledger', 'sound'].map((k, i) => ({
        draft: i ? { ...defaults(k), byNodes: true } : p.draft,
        chosen: 0,
        active: [0, 1],
        index: 1,
        title: '',
        intro: '',
        hints: '',
    }));
    assert.deepEqual(
        rebuildSequence(restore({ ...p, sequence: stages }).sequence).map((m) => m.letter),
        ['ひ', 'さ'],
    );
    p.inverse.query = '5.out.extra';
    assert.throws(() => restore(p));
    p.inverse.query = '5.out';
    p.nodes[0].mode = 'script';
    assert.throws(() => restore(p));
});

test('zip requirement indexes matching suffixes without forming one million pairs', () => {
    const bank = source(Array.from({ length: 1000 }, (_, i) => String(i)).join('\n'));
    const r = solve([bank, bank, binary('zip', '・')], '2.out', [{ ref: '2.out', rows: ['123・456'] }]);
    assert.ok(r.unique);
    assert.equal(r.stats.built, 1);
    assert.deepEqual(
        r.matches[0].sources.map((x) => x.index),
        [123, 456],
    );
    const split = solve([source('a\na-'), source('b\n-b'), binary('zip', '-')], '2.out', [
        { ref: '2.out', rows: ['a--b'] },
    ]);
    assert.ok(split.unique && split.matches.length === 2);
});
