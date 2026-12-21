import { portNames, operations } from './graph.js';
import { portLabel, rowText, solveGraph } from './inverse.js';
import { smallest } from './finite.js';
import { units } from './text.js';

const equal = (a,b) => a.length === b.length && a.every((s,i)=>s === b[i]);
const get = (m,ref) => {
    const [i,port] = ref.split('.');
    return m.values[i][port];
};
const bounds = {cap:256, tables:12000, work:300000, branches:12000};

// All rival paths must be covered, including repeated occurrences of an answer.
// Propose only evidence that is defined on every path, so an extra operation
// never rules a path out just by existing. Recheck the resulting public sheet.
export function suggestEvidence(design, limits = bounds) {
    const {puzzle:q, proof, sources} = design;
    if (!q || proof.stopped) return;
    const skip = message => ({message});
    if (JSON.stringify(q).length > 32000) return skip('手がかりの提案には、素材をもう少し絞ってください。');
    const all = solveGraph({...q,clues:[]}, limits);
    if (all.stopped) return skip('手がかりの提案を保留しました。' + all.reason);
    const witness = all.matches.find(m=>m.sources.every((s,k)=>s.index === sources[k].index));
    if (!witness) return skip('元の選び方を確認できませんでした。');
    const rivals = all.matches.filter(m=>!equal(m.rows,witness.rows));
    const keep = m => q.clues.every(c=>equal(get(m,c.ref),c.rows));
    const other = rivals.find(keep);
    const pool = q.clues.map(c=>({...c, read:m=>get(m,c.ref)}));
    const old = pool.length;
    function add(ref, read, label, node) {
        const rows = read(witness);
        if (equal(rows,witness.rows) || rowText(rows).length > 64 ||
            !rivals.some(m=>keep(m) && !equal(read(m),rows))) return;
        pool.push({ref,rows,label,read,node});
    }
    if (other) {
        // Prefer a single letter of an intermediate word over publishing whole inputs.
        if (q.nodes.length < 48) q.nodes.forEach((n,i)=>{
            if (!['erase','eraseby'].includes(n.op)) return;
            const unit = n.unit ?? q.unit;
            const values = new Map(all.matches.map(m=>[m,m.values[i].out.map(s=>units(s,unit))]));
            if ([...values.values()].some(v=>v.length !== 1)) return;
            const size = Math.min(8,...[...values.values()].map(v=>v[0].length));
            for (let pos=0;pos<size;pos++) {
                if (q.nodes.some(t=>t.op === 'take' && t.a === i+'.out' && t.value === String(pos+1)
                    && (t.unit ?? q.unit) === unit)) continue;
                add('extra'+i+'.'+pos,m=>[values.get(m)[0][pos]],
                    '工程'+(i+1)+'で消した後の'+(pos+1)+unit+'目',
                    {op:'take',a:i+'.out',value:String(pos+1),...(n.unit ? {unit} : {})});
            }
        });
        q.nodes.forEach((n,i)=>{
            if (n.op === 'source') return;
            for (const port of portNames(n.op)) {
                const ref = i+'.'+port;
                if (ref === q.query || port === 'original' || q.clues.some(c=>c.ref === ref)) continue;
                add(ref,m=>get(m,ref), portLabel(ref)+'（'+operations[n.op][0]+'）');
            }
        });
    }
    const ids = pool.map((_,i)=>i);
    const conflicts = rivals.map(m=>ids.filter(i=>!equal(pool[i].read(m),pool[i].rows)));
    if (conflicts.some(r=>!r.length)) return skip('この範囲の手がかりでは区別できない別解があります。候補の語か比べる位置を変えてください。');
    const best = smallest(ids,conflicts,8000);
    if (!best.exact) return skip('最少数の計算が上限に達しました。');
    const nodes = [...q.nodes], added = [];
    const observations = best.ids.slice().sort((a,b)=>a-b).map(i=>{
        const c = pool[i];
        if (i >= old) added.push({label:c.label, correct:rowText(c.rows),
            alternate:rowText(c.read(other)),excluded:rivals.filter(m=>keep(m) && !equal(c.read(m),c.rows)).length});
        return {ref:c.node ? (nodes.push(c.node)-1)+'.out' : c.ref,rows:c.rows};
    });
    const removed = q.clues.filter((_,i)=>!best.ids.includes(i)).map(c=>portLabel(c.ref));
    if (!removed.length && !added.length) return skip('選択中の手がかりはすべて必要です。');
    if (nodes.length > 48) return skip('必要な工程を追加すると48工程を超えます。');
    const verified = solveGraph({...q,nodes,clues:observations},limits);
    if (!verified.unique || !equal(verified.answers[0],witness.rows)) return skip('公開条件での再検査が完了しませんでした。');
    return {added,removed,answer:rowText(witness.rows),alternate:other && rowText(other.rows),
        extra:nodes.slice(q.nodes.length), observations, paths:verified.matches.length};
}
