// Verify the actual embedded worker, without loading a browser or a network.
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { catalog, defaults } from '../assets/js/studio/catalog.js';
import { generate, verify } from '../assets/js/studio/engine.js';
import { mixed, asDesign, expandPuzzle } from '../assets/js/studio/composition.js';
import { solveGraph } from '../assets/js/studio/inverse.js';
import { fresh, restore } from '../assets/js/studio/project.js';

const target = process.argv.includes('--reasoning') ? 'Reasoning' : 'Nodes';
const html = await readFile('dist/WordSerial-' + target + '.html', 'utf8');
assert.ok(html.includes('<html data-example="' + target.toLowerCase() + '"'));
const bundle = html.split('<script type="module">')[1].split('</script>')[0];
const syntax = spawnSync(process.execPath, ['--input-type=module', '--check'], { input: bundle });
assert.equal(syntax.status, 0, syntax.stderr.toString());
const literal = bundle.match(/embeddedWorker = URL\.createObjectURL\(new Blob\(\[(.+?)\], \{ type: "text\/javascript" \}\)\);/);
assert.ok(literal, 'embedded worker missing');
const source = runInNewContext(literal[1]);
let reply;
const self = { postMessage: (value) => { reply = structuredClone(value); } };
runInNewContext(source, { self });
function checkModel(puzzle, expected) {
    reply = null;
    self.onmessage({ data: { reasoning: puzzle, options: {} } });
    assert.ok(reply?.report, reply?.error);
    const { proof, rating, model } = reply.report;
    assert.equal(proof.status, expected.unique ? 'unique' : 'multiple');
    if (rating) {
        assert.equal(model.status, 'reached');
        assert.equal(expected.unique, true);
        assert.deepEqual(model.answer, expected.answers[0]);
    }
    if (puzzle.kind !== 'graph' && expected.unique) assert.ok(rating);
}
function check(puzzle, goal) {
    const graph = restore(JSON.parse(JSON.stringify({ ...fresh(), ...asDesign(puzzle, goal) })));
    reply = null;
    self.onmessage({ data: { graph, minimize: true } });
    assert.ok(reply && !reply.error, reply?.error);
    const { proof, puzzle: published } = reply.design;
    const reference = solveGraph(puzzle);
    assert.equal(proof.unique, reference.unique);
    assert.deepEqual(proof.answers.sort(), reference.answers.sort());
    assert.equal(solveGraph(published).unique, reference.unique);
    checkModel(published, proof);
    assert.ok(!('goal' in published) && !('observations' in published));
}
for (const kind of Object.keys(catalog)) {
    const p = generate(defaults(kind)).items[0];
    checkModel(p, solveGraph(expandPuzzle(p)));
    check(expandPuzzle(p), verify(p).answers[0]);
}
for (const item of Object.values(mixed)) check(item.puzzle(), item.goal);
console.log('Standalone module syntax and embedded worker passed for 9 formats and both mixed puzzles.');

// Exercise the portable worker's extra entry points and compare both inference profiles.
self.onmessage({data:{pairs:{goal:'はな',key:'た',left:'たまご\nはたけ\nかるた',
    right:'たから\nはたき\nまるた',first:'こはく',second:'まなつ'}}});
assert.ok(reply.pairs?.items.length,reply.error);
const draft=reply.pairs.items[0].draft;
self.onmessage({data:{graph:draft,advice:true}});
assert.equal(reply.design?.proof.unique,true);
self.onmessage({data:{reasoning:reply.design.puzzle,options:{width:32,pairs:true,assume:true,unavailable:[]},compare:true}});
assert.equal(reply.report?.rating.score,3);
assert.equal(reply.alternative?.rating.score,6);
draft.inverse.goal='こま';
self.onmessage({data:{graph:draft,advice:true}});
assert.equal(reply.design?.advice.alternate,'くつ');
assert.equal(reply.design.advice.added[0].correct,'ご');
console.log('Portable pair generator, inference profiles and evidence correction passed.');
