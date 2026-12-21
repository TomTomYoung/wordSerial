import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import { sample, pairDesign, pairInfo, pairTable, generatePairs } from '../assets/js/studio/pair-design.js';
import { designGraph, solveGraph } from '../assets/js/studio/inverse.js';
import { sheet } from '../assets/js/studio/sheet.js';
import { checkWire, portShape, evaluateNode } from '../assets/js/studio/graph.js';
import { fresh, restore } from '../assets/js/studio/project.js';
import { analyzeReasoning } from '../assets/js/studio/reasoning.js';
import { suggestEvidence } from '../assets/js/studio/suggest.js';
import { parseSeries, inspectSeries, seriesExample, auditCans } from '../assets/js/studio/series.js';
import { calibrate, studyPrediction, addTrial } from '../assets/js/studio/trials.js';
import { examples } from '../assets/js/studio/guide.js';
import { examples as wordHelp } from '../assets/js/ui/panels/examples.js';
import { catalog, defaults } from '../assets/js/studio/catalog.js';
import { generate } from '../assets/js/studio/engine.js';
import { renderPairs } from '../assets/js/studio/pair-panel.js';

const roundTrip = d=>restore(JSON.parse(JSON.stringify({...fresh(),...d})));
const sort = xs=>[...new Set(xs)].sort();
const example = goal=>pairDesign({...sample,goal});
const flags = [true,false];
function forward(d, i=1, j=1, l='左', r='左') {
    return d.left.split('\n').flatMap(a=>d.right.split('\n').map(b=>{
        const x = a.indexOf(d.key), y = b.indexOf(d.key);
        const first = d.first.at(l === '左' ? x : -1-x);
        const second = d.second.at(r === '左' ? y : -1-y);
        return {answer:first+second, at:x === y, same:a.replace(d.key,'')[i-1]===b.replace(d.key,'')[j-1]};
    }));
}

test('9 targets × 4 disclosures agree with independent forward enumeration, including multiplicity',()=>{
    const rows = forward(sample);
    assert.equal(sort(rows.map(r=>r.answer)).length,9);
    for (const target of rows) for (const at of flags) for (const same of flags) {
        const d = roundTrip(example(target.answer));
        d.inverse.clues = d.inverse.clues.filter((_,i)=>[at,same][i]);
        const {puzzle:q,proof} = designGraph(d);
        const want = rows.filter(r=>(!at || target.at===r.at) && (!same || r.same===target.same));
        assert.equal(proof.countAnswers,sort(want.map(r=>r.answer)).length);
        assert.ok(proof.answers.flat().every(v=>want.some(r=>r.answer===v)));
        assert.deepEqual(solveGraph(q).answers.flat().sort(),sort(want.map(r=>r.answer)));
        assert.equal(proof.count,want.length);
        assert.equal(pairTable(q).filter(r=>r.hits.every(Boolean)).length,want.length);
    }
});

test('repair こま versus くつ using a new second-letter observation, minimize, save and independently recheck',()=>{
    const d = example('こま'), base = designGraph(d);
    const s = suggestEvidence(base);
    assert.equal(s.alternate,'くつ');
    assert.deepEqual(s.extra,[{op:'take',a:'2.out',value:'2'}]);
    assert.deepEqual(s.observations,[{ref:'4.out',rows:['○']},{ref:'13.out',rows:['ご']}]);
    assert.equal(s.added[0].alternate,'る');
    const applied=roundTrip({...d,nodes:d.nodes.concat(s.extra),inverse:{...d.inverse,
        clues:s.observations.map(c=>c.ref),observations:s.observations}});
    const r = designGraph(applied,true);
    assert.equal(r.minimum.exact,true);
    assert.deepEqual(r.proof.answers,[['こま']]);
    assert.equal(r.puzzle.clues.length,2);
    assert.match(sheet(r.puzzle),/消した後のAの2文字目/);
    assert.doesNotMatch(sheet(r.puzzle),/工程14|こま/);
    assert.equal(suggestEvidence(base,{cap:1}).observations,undefined);
    assert.equal(suggestEvidence(designGraph(d,false,{cap:1})),undefined);
    const swap = pairDesign({...sample,goal:'こま',right:'たまねぎ\nあたま\nまるた'});
    assert.equal(designGraph(swap,true).proof.unique,true);
});

test('T15 reject row offsets as board holes until converted, and reject incompatible row counts and units',()=>{
    const src=portShape({op:'source'},'out',9);
    const gone=portShape({op:'erase'},'gone',3);
    assert.match(checkWire('overlay',src,gone),/通し番号/);
    const coords=evaluateNode({op:'locate'},['1','2','3']).out;
    const n={op:'transform',value:'3,3'};
    const t=evaluateNode(n,coords,['表0']);
    assert.equal(checkWire('overlay',src,portShape(n,'positions',3)),'');
    assert.deepEqual(evaluateNode({op:'overlay'},[...'abcdefghi'],t.positions).out,['a','e','i']);
    assert.match(checkWire('read',src,gone),/行数/);
    assert.match(checkWire('read',{...src,rows:3,unit:'拍'},gone),/数え方/);
});

test('T16 generator exhausts legal directions, character offsets and witness alternatives on small inputs',()=>{
    for (const d of [sample,{...sample,goal:'こま'},{...sample,first:'ははは'},{...sample,left:'たまご\nはたけ'}]) {
        const expected = [];
        for(const l of ['左','右']) for(const r of ['左','右']) for(const i of [1,2]) for(const j of [1,2]) {
            const rows = forward(d,i,j,l,r);
            for (const at of flags) for(const same of flags) {
                const both = rows.filter(v=>at===v.at && same===v.same);
                const unique = a=>a.length && a.every(v=>v.answer===d.goal);
                if (!unique(both) || unique(rows.filter(v=>at===v.at)) || unique(rows.filter(v=>same===v.same))) continue;
                expected.push([l,r,i,j,at,same,both.length].join());
            }
        }
        const result = generatePairs(d);
        assert.equal(result.stopped,false);
        assert.deepEqual(result.items.map(({dirA,dirB,i,j,values,paths})=>
            [dirA,dirB,i,j,...values.map(v=>v==='○'),paths].join()).sort(), expected.sort());
    }
    assert.equal(generatePairs(sample,1).stopped,true);
    assert.equal(generatePairs(sample,0).items.length,0);
    assert.throws(()=>generatePairs({...sample,left:'たまご\nたたみ'}),/1つ/);
    assert.throws(()=>generatePairs({...sample,first:'は'}),/長く/);
});

test('T17 public puzzle and its inference never consume author goals, hidden details or edited sheet rules',()=>{
    const d = example('はな'), r = designGraph(d);
    const publicCopy = structuredClone(r.puzzle);
    d.inverse.goal = 'こま';
    assert.equal(designGraph(d).proof.unique,false);
    assert.deepEqual(analyzeReasoning(publicCopy),analyzeReasoning(r.puzzle));
    assert.equal('goal' in publicCopy,false);
    assert.equal('index' in publicCopy,false);
    const changed = structuredClone(publicCopy);
    changed.nodes[5].a='0.out';
    assert.equal(pairInfo(changed),undefined);
    assert.match(sheet(changed),/工程13/);
    assert.doesNotMatch(renderPairs(designGraph(pairDesign({...sample,left:'た<x\nはたけ\nかるた'})).puzzle),/<x/);
});

test('T18 pairs solve without assuming. Both methods respect skill, work and comparison budgets',()=>{
    const q = designGraph(example('はな')).puzzle;
    const old = analyzeReasoning(q);
    assert.equal(old.rating.score,6);
    assert.equal(analyzeReasoning(q,{assume:false}).model.status,'stalled');
    const opts = {pairs:true,assume:false,width:32};
    const r = analyzeReasoning(q,opts);
    assert.deepEqual(r.model.answer,['はな']);
    assert.deepEqual(r.model.steps[0].counts,[3,3]);
    assert.equal(r.model.steps[0].kept,1);
    assert.equal(r.model.trialNotes.length,0);
    assert.equal(r.rating.score,3);
    for(const limits of [{width:8},{work:1},{unavailable:['table']}])
        assert.equal(analyzeReasoning(q,{...opts,...limits}).rating,null);
    assert.equal(analyzeReasoning(designGraph(example('こま')).puzzle,opts).proof.status,'multiple');
});

test('T19 reveal timing, confirmed carry, saved table version, author changes and second answer leaks',()=>{
    const s=seriesExample();
    const normal=inspectSeries(s);
    assert.deepEqual(normal.stages[0].answers,[['赤'],['ねこ','いぬ']]);
    assert.equal(normal.stages[1].carried,true);
    assert.equal(normal.first,2);
    assert.deepEqual(inspectSeries(roundTrip({series:s}).series),normal);
    assert.equal(inspectSeries({...s,times:[1,1]}).first,1);
    assert.equal(inspectSeries({...s,times:[1,0]}).first,null);
    assert.equal(inspectSeries({...s,times:[0,2]}).stages[1].carried,false);
    assert.equal(inspectSeries({...s,index:2}).stages[1].answers[1][0],'うさぎ');
    assert.throws(()=>roundTrip({series:{...s,times:[-1,3]}}));
    assert.throws(()=>parseSeries({...s,text:'a|b|c\na|b|c\nd|e'}));
});

test('T20 three cans, 192 histories, two answers that remain different under all nine observations',()=>{
    assert.deepEqual(auditCans(false),{total:144,unique:[144,144]});
    assert.deepEqual(auditCans(true,8),{total:192,unique:[192,24]});
    assert.deepEqual(auditCans(),{total:192,unique:[192,96]});
    const s=inspectSeries(seriesExample('cans')).stages[1];
    assert.deepEqual(s.answers,[['2'],['裏切り','先読み']]);
    assert.deepEqual(designGraph(roundTrip(s.draft)).proof.answers.flat().sort(),s.answers[1].sort());
});

test('calibration counts missing scores, keeps quits and withholds whole families; imported labels are untrusted',()=>{
    const project=fresh(), graph=example('はな');
    const make=(id,type='quit')=>({format:'wordserial-trial/1',id,sheet:id,
        events:[{type,ms:500,text:''}],difficulty:null,clarity:null,feedback:'',prediction:{score:1000}});
    addTrial(project,make('unrated'),'unrated');
    addTrial(project,make('a'),'a',studyPrediction(designGraph(graph).puzzle,8));
    addTrial(project,make('b'),'b',studyPrediction(designGraph(example('こま')).puzzle,6));
    let c = calibrate(project.trials);
    assert.equal(c.families,1);
    assert.equal(c.evaluated,undefined);
    assert.equal(c.missing,1);
    assert.equal(c.bands[3].quit,2);
    addTrial(project,make('c','correct'),'c',studyPrediction(designGraph(inspectSeries(seriesExample()).stages[0].draft).puzzle,1));
    c=calibrate(roundTrip(project).trials);
    assert.equal(c.evaluated,3);
    assert.equal(c.improved,false);
    project.trials[1].prediction.score=42;
    assert.throws(()=>roundTrip(project),/推論版/);
});

test('help follows all input and puzzle forms; error messages explain how to repair the actual row',async()=>{
    const html=await readFile(new URL('../index.html',import.meta.url),'utf8');
    const ids=html.split('<div class="op-group">').slice(1).map(g=>g.match(/select id="([^"]+)"/)[1]);
    assert.equal(ids.length,17);
    assert.deepEqual(ids.sort(),Object.keys(wordHelp).sort());
    assert.deepEqual(Object.keys(examples).sort(),Object.keys(catalog).sort());
    const bad={...defaults('trace'),pool:'ほうこ'};
    assert.throws(()=>generate(bad),/はたけ.*2番目.*読む語の候補/);
    for (const kind of Object.keys(catalog)) {
        assert.doesNotMatch(JSON.stringify(catalog[kind])+sheet(generate(defaults(kind)).items[0]),/札/);
    }
});

test('all 35 node examples execute on the real forward implementation and name their inputs',async()=>{
    const {operations} = await import('../assets/js/studio/graph.js');
    const {nodeExample,inputLabel} = await import('../assets/js/studio/node-help.js');
    assert.equal(Object.keys(operations).length,35);
    for (const [op,[,count]] of Object.entries(operations)) {
        const text = nodeExample(op);
        assert.match(text,/ → 結果「/);
        assert.doesNotMatch(text,/undefined|札/);
        for (let i=0;i<count;i++) assert.ok(text.includes(inputLabel(op,i)));
    }
});

test('public observations for はな rule out a changed author goal without changing the public solution',()=>{
    const d=example('はな');
    const {puzzle:q} = designGraph(d);
    const fixed = {...d,inverse:{...d.inverse,goal:'こま',observations:q.clues}};
    assert.equal(designGraph(roundTrip(fixed)).generated.count,0);
    assert.deepEqual(solveGraph(q).answers,[['はな']]);
    assert.deepEqual(analyzeReasoning(q,{pairs:true,assume:false}).model.answer,['はな']);
});
