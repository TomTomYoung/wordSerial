import { must } from './search.js';
import { lines } from './text.js';
import { solveGraph } from './inverse.js';

// A row is a complete possible history. Public evidence selects rows; each
// question projects a different column of the same surviving histories.
export function cans(four = true) {
    const rows = [], ids = ['1','2','3'];
    const policies = ['独立','共謀実行','裏切り','先読み'].slice(0,four ? 4 : 3);
    for (const open of ids) for (const real of ids.filter(x=>x !== open)) {
        const left = ids.filter(x=>x !== open);
        const other = number => left.find(x=>x !== number);
        for (const policy of policies) {
            const photos = policy === '独立' ? [left[0],left[0]] :
                policy === '共謀実行' ? [other(real),real] : [real,other(real)];
            for (const sent of [0,1]) for (const mirror of [0,1]) for (const flip of [0,1]) {
                const received = sent ^ mirror;
                const photo = photos[received];
                const choice = (sent ^ flip) ? other(photo) : photo;
                rows.push([real,policy,open,photo,sent ? '←':'→',mirror ? '反転':'正像',flip ? '変更':'維持',
                    choice,choice === real ? '当たり':'外れ',received ? '←':'→',photos[1-received]]);
            }
        }
    }
    return rows;
}
export function seriesExample(kind = 'words') {
    if (kind === 'words') return {
        version:'色と動物 1', index:0, times:[1,2], carry:true,
        text:'色|動物|色の印|動物の印\n赤|ねこ|丸|星\n赤|いぬ|丸|月\n青|うさぎ|三角|星\n青|りす|三角|月',
    };
    const rows = cans();
    return {version:'三つの缶 1', index:rows.findIndex(r=>r[1] === '裏切り'), carry:true,
        times:[1,1,1,1,1,1,1,1,2],
        text:'本物の缶|千帆の方針|開けた缶|写真の缶|律の送信|中継|少年の読み方|選んだ缶|結果|受信|未使用の写真\n' +
            rows.map(r=>r.join('|')).join('\n')};
}
export function parseSeries(s) {
    must(typeof s?.version === 'string' && s.version.trim() && s.version.length <= 64 &&
        typeof s.text === 'string' && s.text.length <= 24000, '資料名と版、候補表の長さを確認してください。');
    const [labels,...rows] = lines(s.text).map(line=>line.split('|').map(c=>c.trim()));
    must(rows.length >= 2 && rows.length <= 250 && labels.length >= 3 && labels.length <= 14 &&
        [labels,...rows].every(row=>row.length === labels.length && row.every(v=>v && v.length<=64)),
        '先頭行に見出し、その下に2〜250行。各行は半角 | で区切り、同じ列数（3〜14列）にしてください。');
    return {labels,rows};
}
export function readSeries(s) {
    const {labels,rows} = parseSeries(s);
    must(Number.isInteger(s.index) && rows[s.index] && typeof s.carry === 'boolean' &&
        Array.isArray(s.times) && s.times.length === labels.length-2 && s.times.every(t=>[0,1,2].includes(t)),
        '正解の行と公開する時点を確認してください。');
    return {version:s.version, text:s.text, index:s.index, carry:s.carry, times:[...s.times]};
}
export function inspectSeries(input) {
    const s = readSeries(input);
    const {labels,rows} = parseSeries(s);
    const nodes = [{op:'source',mode:'line',value:rows.map(r=>r.join('|')).join('\n')},
        ...labels.map((_,i)=>({op:'field',a:'0.out',value:String(i+1)}))];
    const evidence = s.times.flatMap((t,i)=>!t ? [] : [{t,ref:(i+3)+'.out',rows:[rows[s.index][i+2]]}]);
    const stages = [];
    for (const stage of [1,2]) {
        const clues = evidence.filter(c=>c.t <= stage).map(({ref,rows})=>({ref,rows}));
        const carried = stage === 2 && s.carry && stages[0].answers[0].length === 1;
        if (carried) clues.push({ref:'1.out',rows:stages[0].answers[0]});
        const r = solveGraph({kind:'graph',query:stage+'.out',nodes,clues});
        must(!r.stopped && r.matches.length,'資料を最後まで検査できませんでした。');
        const answers = [1,2].map(i=>[...new Set(r.matches.map(m=>m.values[i].out[0]))]);
        const alternatives = answers[1].slice(0,2).map(x=>r.matches.find(m=>m.values[2].out[0]===x).sources[0].index);
        stages.push({stage,answers,carried,alternatives,paths:r.matches.length,
            draft:{unit:'字',nodes,inverse:{query:stage+'.out',goal:rows[s.index][stage-1],index:0,
                clues:clues.map(c=>c.ref),observations:clues}}});
    }
    return {stages, first: stages.find(r=>r.answers[1].length===1)?.stage ?? null};
}

export function auditCans(four = true, count = 9) {
    const rows = cans(four);
    const unique = [0,0];
    for (const row of rows) {
        const matches = rows.filter(r=>r.slice(2,2+count).every((v,i)=>v===row[i+2]));
        for (const k of [0,1]) if (matches.every(r=>r[k]===row[k])) unique[k]++;
    }
    return {total:rows.length,unique};
}
