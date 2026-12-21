import test from 'node:test';
import assert from 'node:assert/strict';
import { operations } from '../assets/js/studio/graph.js';
import { catalog, defaults } from '../assets/js/studio/catalog.js';
import { generate, publish, verify, enumerate } from '../assets/js/studio/engine.js';
import { mixed, expandPuzzle } from '../assets/js/studio/composition.js';
import { analyzeReasoning } from '../assets/js/studio/reasoning.js';
import { renderReport, renderSummary } from '../assets/js/studio/reasoning-panel.js';
import { fresh, restore } from '../assets/js/studio/project.js';
import { sameStudy, addTrial, summarize, readTrial, trialSummary } from '../assets/js/studio/trials.js';
import { trialHTML } from '../assets/js/studio/trial-play.js';

const first = (kind) => generate(defaults(kind)).items[0];
const source = (value) => ({ op: 'source', mode: 'line', value });
const graph = (nodes, query, clues = []) => ({ kind: 'graph', unit: '字', nodes, query, clues });
const fact = (ref, value) => ({ ref, rows: [value] });

test('all nine formats: replay is consistent with the independent public solver for every clue subset', (t) => {
    let sheets = 0, checks = 0, unique = 0;
    for (const kind of Object.keys(catalog)) {
        for (const p of generate(defaults(kind)).items) {
            sheets++;
            const all = enumerate(p);
            for (let mask = 0; mask < 2 ** p.clues.length; mask++) {
                const ids = p.clues.flatMap((_, i) => (mask & (1 << i)) ? [i] : []);
                const ref = verify(p, ids, all);
                const q = publish(p, ids);
                const report = analyzeReasoning(q);
                const { model, proof, rating } = report;
                checks++;
                assert.equal(proof.paths, ref.matches.length, kind);
                assert.equal(proof.answers, ref.answers.length, kind);
                assert.equal(proof.status, ref.unique ? 'unique' : 'multiple');
                if (ref.unique) {
                    unique++;
                    assert.equal(model.status, 'reached');
                    assert.deepEqual(model.answer, [ref.answers[0] === '∅' ? '' : ref.answers[0]]);
                    assert.equal(rating.axes.length, 4);
                    assert.equal(rating.score, rating.axes.reduce((s, a) => s + a.value, 0));
                    assert.ok(rating.score >= 0 && rating.score <= 8);
                } else {
                    assert.equal(model.answer, undefined);
                    assert.equal(rating, null);
                }
                for (const [i, step] of model.steps.entries()) {
                    assert.ok(step.links.every((j) => j >= 1 && j <= i));
                    assert.ok(step.changes.every((c) => c.after > 0 && c.after < c.before));
                }
            }
        }
    }
    assert.equal(checks, 3634);
    t.diagnostic(sheets + ' sheets, ' + checks + ' clue subsets, ' + unique + ' unique answers reached');
});

test('window reasoning uses both marks, reports predictions and stalls independently of uniqueness', () => {
    const p = first('window'), r = analyzeReasoning(p);
    assert.deepEqual(r.model.steps.flatMap((s) => s.changes.map((c) => [c.before, c.after])), [[8,2],[2,1]]);
    assert.equal(r.model.steps[0].examples.filter((e) => !e.ok).length, 6);
    assert.deepEqual(r.model.steps[1].links, [1]);
    assert.match(r.model.steps.at(-1).reason, /6番 → ぜ/);
    assert.match(renderReport(r), /8 → 2/);
    const blocked = analyzeReasoning(p, { unavailable: ['shape'] });
    assert.deepEqual(r.proof, blocked.proof);
    assert.equal(blocked.model.obstacle, 'shape');
    assert.equal(blocked.rating, null);
    assert.equal(blocked.model.answer, undefined);
    const small = analyzeReasoning(p, { width: 2, assume: false });
    assert.match(small.model.message, /8組/);
    assert.equal(small.model.status, 'stalled');
    assert.equal(small.rating, null);
    const hidden = analyzeReasoning(publish(p, []));
    assert.equal(hidden.model.steps.length, 0);
    assert.equal(hidden.proof.status, 'multiple');
});

test('ambiguous rules keep all hypotheses and different outputs visible, including without examples', () => {
    const p = first('rules'), r = analyzeReasoning(p);
    assert.equal(r.proof.answers, 3);
    assert.equal(r.model.observations[0].kept, 5);
    assert.equal(new Set(r.model.alternatives.examples.map((e) => e.prediction)).size, 3);
    assert.match(renderReport(r), /別の答え/);
    const hidden = analyzeReasoning(publish(p, []));
    assert.equal(hidden.model.observations.length, 0);
    assert.ok(!JSON.stringify(hidden).includes('まご'));
    const one = analyzeReasoning({ ...p, query: 'たまご' });
    assert.equal(one.proof.paths, 5);
    assert.deepEqual(one.model.answer, ['まご']);
    assert.ok(!one.model.steps.some((s) => s.type === 'read'));
});

test('only a contradiction licenses a provisional elimination, a search cutoff cannot', () => {
    // A=B and not(A=B=1). Each fact leaves both values on each card.
    const p = graph([source('0\n1'), source('0\n1'),
        { op: 'compare', a: '0.out', b: '1.out', value: '一致' },
        { op: 'zip', a: '0.out', b: '1.out', value: '' },
        { op: 'map', a: '3.out', value: '00=○\n01=○\n10=○\n11=×' },
    ], '0.out', [fact('2.out','○'),fact('4.out','○')]);
    const direct = analyzeReasoning(p, { assume: false });
    assert.equal(direct.proof.status, 'unique');
    assert.equal(direct.model.status, 'stalled');
    assert.equal(direct.rating, null);
    const r = analyzeReasoning(p);
    assert.deepEqual(r.model.answer, ['0']);
    assert.equal(r.model.steps[0].type, 'assume');
    assert.match(r.model.steps[0].reason, /素材2は「1」/);
    assert.equal(r.rating.axes[3].value, 2);
    assert.equal(r.model.trialNotes[0].conflict, undefined);
    assert.ok(r.model.trialNotes[1].conflict);
    const stopped = analyzeReasoning(p, { work: 1 });
    assert.equal(stopped.model.status, 'limited');
    assert.equal(stopped.rating, null);
    const cutoff = analyzeReasoning(p, { limits: { cap: 0 } });
    assert.equal(cutoff.proof.status, 'limited');
    assert.equal(cutoff.rating, null);
    assert.equal(cutoff.model, undefined);
    const none = analyzeReasoning({ ...p, clues: [fact('2.out','△')] });
    assert.equal(none.proof.status, 'none');
    assert.equal(none.rating, null);
});

test('mixed designs and expanded formats use the public material without consulting author fields', () => {
    const fixed = (value) => ({ op: 'source', value, mode: 'fixed' });
    const others = [
        graph([fixed('あい\nうえ'), { op: 'grid', a: '0.out', value: '' },
            { op: 'shift', a: '1.out', value: 'あいうえ' }, { op: 'reverse', a: '2.out', value: '' },
            { op: 'rotate', a: '3.out', value: '1' }, { op: 'measure', a: '4.out', value: '' }], '5.out'),
        graph([fixed('A\nB'), fixed('赤\n青'), { op: 'keep', a: '0.out', b: '1.out', value: '青' },
            { op: 'include', a: '0.out', b: '2.out', value: '' }], '3.out'),
    ];
    assert.deepEqual(analyzeReasoning(others[0]).model.answer, ['2', '2']);
    assert.deepEqual(analyzeReasoning(others[1]).model.answer, ['B']);
    const coverage = new Set();
    for (const p of [...others, ...Object.values(mixed).map((m) => m.puzzle()),
        ...Object.keys(catalog).map((k) => expandPuzzle(first(k)))]) {
        const r = analyzeReasoning(p);
        p.nodes.forEach((n) => coverage.add(n.op));
        const annotated = { ...p, goal: '目標は秘密', observations: [fact('0.out','非公開')], answers: [['誤誘導']] };
        assert.deepEqual(analyzeReasoning(annotated), r);
        assert.doesNotMatch(renderReport(r), /undefined|\[object Object\]/);
    }
    assert.deepEqual([...coverage].sort(), Object.keys(operations).sort());
    assert.match(renderReport(analyzeReasoning(mixed.lantern.puzzle())), /あたかり/);
    assert.match(renderReport(analyzeReasoning(mixed.tide.puzzle())), /7番 → な/);
    const duplicate = graph([source('なみ\nなみ')], '0.out');
    const r = analyzeReasoning(duplicate);
    assert.equal(r.proof.paths, 2);
    assert.equal(r.model.steps[0].tried, 1);
    assert.deepEqual(r.model.answer, ['なみ']);
    assert.equal(r.rating.score, analyzeReasoning(graph([source('なみ')], '0.out')).rating.score);
    assert.doesNotMatch(renderReport(analyzeReasoning(graph([source('<img src=x>')], '0.out'))), /<img/);
});

const game = { svg: '<svg></svg>', hints: ['見本を見る'], answers: [['さかな']], puzzle: {kind:'graph'} };
const key = sameStudy(game);
const event = (type, ms, text = '') => ({ type, ms, text });
const row = (id, events, difficulty = null, clarity = null) => ({
    id, format: 'wordserial-trial/1', sheet: key, events, difficulty, clarity, feedback: '<script>悪意</script>',
});
test('trial summaries separate a correct answer, an explanation and a checked rule', () => {
    const p = fresh();
    assert.match(renderSummary(p.trials), /未実測/);
    assert.equal(summarize([]).time, null);
    const a = row('a', [event('miss', 100), event('correct', 800)], 2);
    const b = row('b', [event('guess', 0, '仮説'), event('reject', 100), event('hint', 110, '1'),
        event('rule', 150, '違う説明'), event('rule', 700, '正しい説明'), event('correct', 1200)], 5, 4);
    const c = row('c', [event('quit', 6000)], null, 2);
    for (const raw of [a,b,c]) addTrial(p, { ...raw, interpretation: '偽', confirmedRule: 4 }, key);
    assert.equal(p.trials[1].interpretation, '');
    assert.equal(trialSummary(p.trials[1]).explanation, 150);
    assert.equal(summarize(p.trials).confirmed, 0);
    p.trials[1].confirmedRule = 4;
    p.trials[1].interpretation = '作問者のメモ';
    assert.deepEqual(summarize(p.trials), { total: 3, solved: 2, quit: 1, unaided: 1, time: 1000,
        confirmed: 1, ruleTime: 700, hints: 1, wrong: 1, difficulty: {count:2, median:3.5}, clarity: {count:2, median:3} });
    assert.doesNotMatch(renderSummary(p.trials), /<script>/);
    assert.deepEqual(restore(JSON.parse(JSON.stringify(p))).trials, p.trials);
    assert.deepEqual(restore({ ...p, trials: undefined }).trials, []);
    assert.throws(() => addTrial(p, a, key), /すでに/);
    assert.throws(() => addTrial(p, c, sameStudy({ ...game, hints: [] })), /ヒント/);
    assert.throws(() => readTrial({ ...b, confirmedRule: 1 }), /規則/);
});

test('reject invalid trials and keep handout script boundaries intact', () => {
    for (const events of [[], [event('miss', 0)], [event('correct', -1)], [event('correct', 1), event('quit', 2)],
        [event('constructor',0), event('quit',1)], [event('rule',2), event('correct',1)],
        [event('guess', 0, 'あ'.repeat(401)), event('quit',1)]]) {
        assert.throws(() => readTrial(row('x',events)));
    }
    assert.throws(() => readTrial(row('x',[event('quit',0)], 6)));
    const html = trialHTML({ ...game, hints: ['</script><script>alert(1)</script>'] });
    assert.equal(html.match(/<\/script>/g).length, 1);
    assert.doesNotMatch(html, /fetch\(|localStorage|indexedDB|<script>alert/);
});
