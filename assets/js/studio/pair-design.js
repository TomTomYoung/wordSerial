import { checkWire, portShape, operations } from './graph.js';
import { designGraph, solveGraph } from './inverse.js';
import { clean, erase, lines, units } from './text.js';
import { must } from './search.js';

export const sample = {
    goal:'はな', key:'た', left:'たまご\nはたけ\nかるた', right:'たから\nはたき\nまるた',
    first:'こはく', second:'まなつ',
};
function parse(input) {
    const d = Object.fromEntries(Object.keys(sample).map(k => [k, clean(input[k])]));
    must(units(d.goal).length === 2 && !/[\r\n]/.test(d.goal), '「作りたい2文字」を2文字にしてください。');
    must(units(d.key).length === 1, '「消す文字」を1文字にしてください。');
    const widths = [];
    for (const [k,v,title] of [['left','first','A'],['right','second','B']]) {
        const words = lines(d[k]);
        const length = units(d[v]).length;
        must(words.length >= 2 && words.length <= 10, '語群' + title + 'には2〜10語を1行ずつ入れます。');
        must(length && length <= 16 && !/[\r\n]/.test(d[v]), title + 'の「読む語」は1行で16文字以内です。');
        let width = 16;
        for (const w of words) {
            const cut = erase(w,d.key);
            must(cut.gone.length === 1, '語群' + title + 'の「' + w + '」には「' + d.key + '」を1つだけ入れてください。');
            must(cut.gone[0] <= length, '「' + w + '」で消す位置は' + cut.gone[0] + '番目です。' + title + 'の「読む語」を長くしてください。');
            width = Math.min(width, units(cut.output).length);
        }
        must(width > 0, '語群' + title + 'の各語は消した後に1文字以上残してください。');
        widths.push(width);
        d[k] = words.join('\n');
    }
    return { d, widths };
}

// Only generate two one-letter reads joined into one answer. Every variable
// source supplies one row at a time, even when the input contains many words.
function assemble(d, i, j, dirA, dirB) {
    const nodes = [];
    function add(op, value, a, b) {
        const n = {op, value};
        if (a) n.a = a;
        if (b) n.b = b;
        if (operations[op][1] === 2) {
            const shape = ref => {
                const [k, port] = ref.split('.');
                return portShape(nodes[k], port, 1);
            };
            const error = checkWire(op, shape(a), shape(b));
            if (error) throw Error(error);
        }
        return (nodes.push(n) - 1) + '.out';
    }
    const source = (text,mode) => (nodes.push({op:'source',mode,value:text}) - 1) + '.out';
    const a = source(d.left,'line'), b = source(d.right,'line');
    const left = add('erase',d.key,a), right = add('erase',d.key,b);
    const x = left.replace('.out','.gone'), y = right.replace('.out','.gone');
    const pos = add('compare','一致',x,y);
    const chars = add('compare','一致',add('take',String(i),left),add('take',String(j),right));
    const first = source(d.first,'fixed'), second = source(d.second,'fixed');
    const query = add('zip','',add('read',dirA,first,x),add('read',dirB,second,y));
    return {unit:'字',nodes,inverse:{query,goal:d.goal,clues:[pos,chars],index:0}};
}
export function pairDesign(input = sample, i = 1, j = 1, dirA = '左', dirB = '左') {
    const {d,widths} = parse(input);
    must([i,j].every((n,k)=>Number.isInteger(n) && n >= 1 && n <= widths[k]) &&
        [dirA,dirB].every(s=>['左','右'].includes(s)), '指定した位置または読む向きを確認してください。');
    return assemble(d,i,j,dirA,dirB);
}

// Recognize the whole public structure before simplifying the player sheet.
// Hand edits that change the rule must fall back to the general description.
export function pairInfo(p) {
    if (p.kind !== 'graph' || p.query !== '12.out' || ![13,14].includes(p.nodes.length) || p.unit !== '字') return;
    const n = p.nodes;
    const d = {left:n[0].value,right:n[1].value,key:n[2].value,first:n[8].value,second:n[9].value,goal:'仮仮'};
    let standard;
    try { standard = pairDesign(d, +n[5].value, +n[6].value, n[10].value, n[11].value); } catch { return; }
    if (standard.nodes.some((s,k)=>['op','a','b','unit','value','mode'].some(f=>s[f] !== n[k][f]))) return;
    const extra = n[13];
    if (extra && (extra.op !== 'take' || !['2.out','3.out'].includes(extra.a) ||
        extra.unit || !/^[1-9]\d*$/.test(extra.value) ||
        lines(n[+extra.a[0]-2].value).some(w=>units(w).length <= +extra.value))) return;
    const texts = {
        '4.out':'AとBで消した位置は',
        '7.out':'消した後のAの' + n[5].value + '文字目とBの' + n[6].value + '文字目は',
    };
    if (extra) texts['13.out'] = '消した後の' + (extra.a === '2.out' ? 'A' : 'B') + 'の' + extra.value + '文字目は';
    if (!p.clues.every(c=>Object.hasOwn(texts,c.ref) && c.rows.length === 1)) return;
    const clues = p.clues.map(c=>texts[c.ref] + (c.ref === '13.out' ? '「' + c.rows[0] + '」' :
        c.rows[0] === '○' ? '同じです。' : '違います。'));
    return {d, clues, directions:[n[10].value,n[11].value]};
}

export function pairTable(q) {
    const info = pairInfo(q);
    if (!info) return;
    const all = solveGraph({...q,clues:[]}, {cap:101});
    if (all.stopped) return;
    return all.matches.map(m => ({
        a:m.values[0].out[0], b:m.values[1].out[0],
        at:[m.values[2].gone[0],m.values[3].gone[0]],
        rest:[m.values[2].out[0],m.values[3].out[0]],
        answer:m.rows[0],
        hits:q.clues.map(c=>m.values[parseInt(c.ref,10)].out[0] === c.rows[0]),
    }));
}

// Exhaust a fixed order; keep distinct public clue values if one target
// can be produced by more than one pair of source occurrences.
export function generatePairs(input, budget = 200) {
    const {d,widths:[a,b]} = parse(input);
    const result = {tested:0, stopped:false, absent:0, multiple:0, redundant:0, limited:0, items:[]};
    const limit = Math.max(0, Math.min(200,Math.floor(budget) || 0));
    for (const [dirA,dirB] of [['左','左'],['左','右'],['右','左'],['右','右']]) {
        for (let i=1;i<=a;i++) for (let j=1;j<=b;j++) {
            const graph = assemble(d,i,j,dirA,dirB);
            // Enumerate only *different* evidence for a given reading.
            const goal = solveGraph({kind:'graph',nodes:graph.nodes,unit:'字',query:graph.inverse.query,
                clues:[{ref:graph.inverse.query,rows:[d.goal]}]}, {cap:101});
            if (goal.stopped) { result.limited++; continue; }
            const seen = new Set();
            for (let k=0;k<Math.max(goal.matches.length,1);k++) {
                const m = goal.matches[k];
                const signature = m && JSON.stringify([m.values[4].out,m.values[7].out]);
                if (seen.has(signature)) continue;
                seen.add(signature);
                if (result.tested >= limit) return {...result,stopped:true,reason:'検査上限 ' + limit + ' 案に到達'};
                result.tested++;
                if (!m) { result.absent++; continue; }
                const draft = {...graph, inverse:{...graph.inverse,index:k}};
                const r = designGraph(draft,true);
                if (r.generated.stopped || !r.proof || r.proof.stopped) { result.limited++; continue; }
                if (!r.proof.unique || r.proof.answers[0][0] !== d.goal) { result.multiple++; continue; }
                if (!r.minimum?.exact) { result.limited++; continue; }
                if (r.puzzle.clues.length !== 2) { result.redundant++; continue; }
                result.items.push({draft, i, j, dirA, dirB, paths:r.proof.count,
                    values:r.puzzle.clues.map(c=>c.rows[0])});
            }
        }
    }
    return result;
}
