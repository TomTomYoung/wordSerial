import test from 'node:test';
import assert from 'node:assert/strict';
import { catalog, defaults } from '../assets/js/studio/catalog.js';
import { generate, enumerate, verify, publish } from '../assets/js/studio/engine.js';
import { expandPuzzle, mixed, asDesign, combine, exampleOf } from '../assets/js/studio/composition.js';
import { contracts, solveGraph, designGraph, validPort } from '../assets/js/studio/inverse.js';
import { operations, evaluateNode, portNames, runGraph, ports } from '../assets/js/studio/graph.js';
import { operationMenu } from '../assets/js/studio/palette.js';
import { fresh, restore } from '../assets/js/studio/project.js';
import { sheet, standalone, describe } from '../assets/js/studio/sheet.js';

const roundTrip = (v) => JSON.parse(JSON.stringify(v));
const multiset = (a) => a.map(JSON.stringify).sort();
const answerRows = (s) => [s === '∅' ? '' : s];
const source = (value, mode = 'fixed') => ({ op: 'source', value, mode });
function compareAll(p) {
    const oldSpace = enumerate(p);
    assert.equal(oldSpace.stopped, false);
    const g = expandPuzzle(p);
    assert.equal(g.clues.length, p.clues.length);
    assert.ok(g.nodes.length <= 48 && validPort(g.nodes, g.query));
    for (let subset = 0; subset < 2 ** p.clues.length; subset++) {
        const ids = p.clues.map((_, i) => i).filter((i) => subset & (1 << i));
        const old = verify(p, ids, oldSpace);
        const publicGraph = { ...g, clues: ids.map((i) => g.clues[i]) };
        const check = solveGraph(publicGraph);
        assert.equal(check.stopped, false, p.kind + ' ' + check.reason);
        assert.equal(check.unique, old.unique);
        assert.deepEqual(multiset(check.matches.map((m) => m.rows)),
            multiset(old.matches.map((m) => answerRows(m.answer))), p.kind + ' ' + ids);
    }
    return 2 ** p.clues.length;
}
test('every default sheet, every clue subset: same answers and path multiplicities after expansion', (t) => {
    let sheets = 0, checks = 0;
    for (const kind of Object.keys(catalog)) {
        const items = generate(defaults(kind)).items;
        for (const p of items) {
            sheets++;
            checks += compareAll(p);
        }
        const p = items[0], g = expandPuzzle(p);
        const project = { ...fresh(), ...asDesign(g, verify(p).answers[0]) };
        const restored = restore(roundTrip(project));
        assert.deepEqual(restored, project);
        const design = designGraph(restored);
        assert.deepEqual(multiset(design.proof.answers), multiset(verify(p).answers.map(answerRows)));
        assert.deepEqual(design.puzzle.clues.map(({ ref, rows }) => ({ ref, rows })), g.clues);
        assert.ok(!('inverse' in design.puzzle));
    }
    t.diagnostic(sheets + ' sheets / ' + checks + ' public clue subsets');
});
test('custom sheets: duplicates, missing clues, revisits, empty rows, ten hypotheses and two-digit indices', () => {
    const make = (kind, opts) => generate({ ...defaults(kind), ...opts, byNodes: true }).items[0];
    const cases = [
        make('trace', { seeds: '' }),
        make('trace', { seeds: 'た', target: 'か', other: '', pool: 'かめ' }),
        make('trace', { seeds: 'しゃく', target: 'きょ', key: 'しゃ', other: '', pool: 'きょう', unit: '拍' }),
        make('route', { route: 'A あう A,B\nB い A', routeTarget: 'あいうあ' }),
        make('ledger', { table: defaults('ledger').table + '\n雨傘｜あめ｜東｜ひ' }),
        make('sound', { nodeGoal: 'らくさ' }),
        make('fold', { light: 'あお', shade: 'あか' }),
        make('rules', { examples: 'た→∅', query: 'た', ruleCount: '10' }),
        publish(make('rules', { examples: 'たまご→まご\nささたさた→さささ' }), [1]),
        make('square', { square: 'おと', squareWords: 'あお\nおと\nあか\nかと' }),
    ];
    for (const p of cases) compareAll(p);
    const long = expandPuzzle(make('route', { route: '駅 あい 駅', routeTarget: 'あい'.repeat(7) }));
    assert.deepEqual(solveGraph(long).answers, [['あい'.repeat(7)]]);
    const forty = expandPuzzle(make('rules', { examples: Array(40).fill('たまご→まご').join('\n') }));
    assert.equal(solveGraph(forty).matches.length, 5);
});
test('mixed examples need both observations and switch to a generic sheet as soon as edited', () => {
    for (const [name, item] of Object.entries(mixed)) {
        const p = item.puzzle();
        const d = asDesign(p, item.goal);
        const res = designGraph(d, true);
        assert.equal(exampleOf(res.puzzle), name);
        assert.ok(res.proof.unique && res.minimum.exact);
        assert.equal(res.minimum.ids.length, 2);
        assert.deepEqual(solveGraph(roundTrip(res.puzzle)).answers, [[item.goal]]);
        for (const clue of p.clues) {
            const limited = { ...p, clues: [clue] };
            assert.equal(exampleOf(limited), undefined);
            assert.ok(solveGraph(limited).answers.length > 1);
        }
        const svg = sheet(res.puzzle);
        assert.ok(svg.includes(item.title) && !svg.includes(item.goal));
        assert.ok(!JSON.stringify(res.puzzle).includes(item.goal));
        const play = standalone({ puzzle: p, svg, hints: describe(p)[2], answers: res.proof.answers });
        assert.ok(play.includes(item.goal));
        res.puzzle.nodes[0].value = '別の素材';
        assert.equal(exampleOf(res.puzzle), undefined);
        assert.ok(sheet(res.puzzle).includes('別の素材'));
    }
});
test('a changed target cannot silently change a fixed observation, and removal allows counterexamples', () => {
    const p = mixed.lantern.puzzle();
    const d = asDesign(p, 'ありか');
    assert.equal(designGraph(d).generated.count, 0);
    d.inverse.clues.shift();
    const res = designGraph(d);
    assert.deepEqual(multiset(res.proof.answers), multiset([['ありか'], ['あかり']]));
    d.inverse.clues = p.clues.map((c) => c.ref);
    delete d.inverse.observations;
    assert.deepEqual(designGraph(d).proof.answers, [['ありか']]);
});
test('palette and contracts cover every operation, every output supports reverse filtering', () => {
    const all = Object.keys(operations).sort();
    assert.deepEqual([...operationMenu.matchAll(/value="(\w+)"/g)].map((m) => m[1]).sort(), all);
    const covered = new Set();
    const graphs = Object.keys(catalog).map((k) => expandPuzzle(generate(defaults(k)).items[0]));
    graphs.push(...Object.values(mixed).map((e) => e.puzzle()));
    for (const p of graphs) {
        const witness = solveGraph(p).matches[0];
        const fixed = p.nodes.map((n, i) =>
            n.op === 'source' ? source(witness.values[i].out.join('\n')) : n);
        const forward = runGraph(fixed, p.unit);
        assert.deepEqual(forward, witness.values);
        p.nodes.forEach((n, i) => {
            covered.add(n.op);
            assert.equal(contracts[n.op].length, 4);
            assert.deepEqual(Object.keys(forward[i]).sort(), portNames(n.op).sort());
            for (const port of portNames(n.op)) {
                assert.ok(ports[port]);
                const ref = i + '.' + port;
                const rows = forward[i][port];
                const result = solveGraph({ ...p, query: ref, clues: [{ ref, rows }] });
                assert.deepEqual(result.answers, [rows]);
                assert.ok(result.unique);
            }
        });
    }
    for (const op of all.slice()) {
        if (['read','source','erase','take','reverse','rotate','split','join','zip','map','include','keep','measure','shift','grid'].includes(op)) continue;
        assert.ok(covered.has(op), op);
    }
});
test('rectangular rotations, layer order, multiplicity, impossible states and shared origins', () => {
    const apply = (op, a, b = [], value = '') => evaluateNode({ op, value }, a, b);
    const m = apply('transform', ['1,1', '1,3', '2,2'], ['裏90'], '2,3');
    assert.deepEqual(m, { out: ['3,2', '1,2', '2,1'], positions: ['6','2','3'], shape: ['3,2'] });
    assert.deepEqual(apply('fold', [...'abcdefgh'], ['1'], '2').faces, ['裏','表','裏','表']);
    assert.deepEqual(apply('delta', ['a','a','b'], ['a','b','b']), { out: ['1','1'], lost: ['a'], added: ['b'] });
    assert.throws(() => apply('coords', ['0'], [], '2,3'));
    assert.throws(() => apply('state', ['右'], [], '東\n東,左=北'));
    const p = mixed.lantern.puzzle();
    const state = p.nodes.find((n) => n.op === 'state');
    state.value = '消灯\n消灯,港=点灯';
    assert.equal(solveGraph(p).matches.length, 0);
    const r = solveGraph({ ...mixed.tide.puzzle(), clues: [] }, { cap: 1 });
    assert.ok(r.stopped && !r.unique);
    const values = [...Array(800)].map((_, i) => '番号' + i).join('\n');
    const graph = { nodes: [source(values, 'line'), { op: 'reverse', a: '0.out' },
        { op: 'measure', a: '0.out' }, { op: 'zip', a: '1.out', b: '2.out' }],
        query: '3.out', clues: [], unit: '字' };
    const result = solveGraph(graph);
    assert.equal(result.matches.length, 800);
    assert.equal(result.stats.built, 2400);
});
test('append remaps every wire and clue, then actually connect two graphs and re-solve', () => {
    const a = asDesign(mixed.tide.puzzle(), 'さかな');
    const b = asDesign(mixed.lantern.puzzle(), 'あかり');
    const combined = combine(a, b);
    assert.equal(combined.inverse.observations.length, 4);
    combined.nodes.push({ op: 'zip', value: 'と', a: a.inverse.query, b: combined.inverse.query });
    combined.inverse.query = combined.nodes.length - 1 + '.out';
    combined.inverse.goal = 'さかなとあかり';
    const restored = restore(roundTrip({ ...fresh(), ...combined }));
    const r = designGraph(restored, true);
    assert.deepEqual(r.proof.answers, [['さかなとあかり']]);
    assert.equal(r.minimum.ids.length, 4);
    assert.throws(() => combine(combined, combined));
    const differentUnits = combine(a, { ...b, unit: '拍' });
    assert.equal(differentUnits.unit, '字');
    assert.equal(differentUnits.nodes.find((n) => n.op === 'cycle').unit, '拍');
    assert.deepEqual(restore({ ...fresh(), ...differentUnits }).nodes, differentUnits.nodes);
    assert.deepEqual(evaluateNode({ op: 'take', value: '1', unit: '拍' }, ['きょう']).out, ['きょ']);
    restored.inverse.observations[0].ref = '0.mask';
    assert.throws(() => restore(restored));
});
