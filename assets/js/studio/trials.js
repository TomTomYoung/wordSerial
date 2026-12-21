// Only import bounded observations. Never re-render an imported worksheet,
// evaluate a replay as code, or treat a self-report as a verified deduction.
import { must } from './search.js';

export const eventNames = {
    seen: '見たもの', know: '使った知識', guess: '仮説', reject: '棄却した仮説', next: '次に試す操作',
    stuck: '迷った所', rule: '規則の説明', hint: 'ヒント', miss: '誤答', turn: '右へ90度',
    flip: '左右反転', correct: '正解', quit: '途中終了',
};
export const sameStudy = (game) => JSON.stringify([game.svg, game.hints]);
const validText = (v, n) => typeof v === 'string' && v.length <= n;
export function readTrial(row, sheet, imported = false) {
    must(row?.format === 'wordserial-trial/1' && validText(row.id, 80) && row.id &&
        validText(row.sheet, 160000) && row.sheet.length && Array.isArray(row.events) &&
        row.events.length > 0 && row.events.length <= 201, '試遊記録の形式を確認してください。');
    must(sheet === undefined || row.sheet === sheet, '問題用紙またはヒントが違う試遊記録です。');
    let last = 0;
    const events = row.events.map((e, i) => {
        must(typeof e?.type === 'string' && Object.hasOwn(eventNames, e.type) &&
            Number.isSafeInteger(e.ms) && e.ms >= last && e.ms <= 86400000 &&
            validText(e.text, 400) && (['correct', 'quit'].includes(e.type) === (i === row.events.length - 1)),
            '時刻、操作、試遊の終了を確認してください。');
        last = e.ms;
        return { type: e.type, ms: e.ms, text: e.text };
    });
    const rating = (v) => v === null || (Number.isInteger(v) && v >= 1 && v <= 5);
    must(rating(row.difficulty) && rating(row.clarity) && validText(row.feedback, 400) &&
        validText(row.interpretation ?? '', 400), '試遊の評価と感想を確認してください。');
    const confirmedRule = imported ? null : row.confirmedRule ?? null;
    must(confirmedRule === null || (Number.isInteger(confirmedRule) && events[confirmedRule]?.type === 'rule' &&
        events[confirmedRule].text.trim()), '確認した規則の説明を選び直してください。');
    return {
        ...predictionFrom(imported ? null : row.prediction),
        confirmedRule, format: row.format, id: row.id, sheet: row.sheet, events, difficulty: row.difficulty,
        clarity: row.clarity, feedback: row.feedback, interpretation: imported ? '' : row.interpretation ?? '',
    };
}

export function addTrial(project, raw, sheet, prediction) {
    const row = readTrial(raw, sheet, true);
    must(!project.trials.some((r) => r.id === row.id), '同じ試遊記録をすでに登録しています。');
    must(project.trials.length < 100, '試遊はプロジェクトごとに100件までです。');
    project.trials.push({...row,...predictionFrom(prediction)});
}
export function trialSummary(row) {
    const count = (type) => row.events.filter((e) => e.type === type).length;
    const last = row.events.at(-1);
    const rule = row.events.find((e) => e.type === 'rule');
    return { solved: last.type === 'correct', time: last.ms, hints: count('hint'), wrong: count('miss'),
        explanation: rule?.ms ?? null, confirmed: row.events[row.confirmedRule]?.ms ?? null, guesses: count('guess'), rejections: count('reject') };
}
function median(values) {
    const a = values.filter((x) => x != null).sort((a,b) => a-b);
    if (!a.length) return null;
    return (a[Math.floor(a.length / 2)] + a[Math.floor((a.length - 1) / 2)]) / 2;
}
export function summarize(rows) {
    const records = rows.map(trialSummary);
    const solved = records.filter((s) => s.solved);
    const rated = (key) => ({
        count: rows.filter((r) => r[key] !== null).length,
        median: median(rows.map((r) => r[key])),
    });
    return { total: rows.length, solved: solved.length, quit: rows.length - solved.length,
        unaided: solved.filter((s) => !s.hints).length,
        time: median(solved.map((s) => s.time)),
        confirmed: records.filter((s) => s.confirmed != null).length,
        ruleTime: median(records.map((s) => s.confirmed)), hints: records.reduce((s, r) => s + r.hints, 0),
        wrong: records.reduce((s, r) => s + r.wrong, 0), difficulty: rated('difficulty'), clarity: rated('clarity') };
}

// Always use the same profile for empirical comparison, independently of
// whatever settings the author is currently experimenting with.
export const profileId = 'single/1-width32-assume';
function predictionFrom(value) {
    if (!value) return {};
    must(value.version === profileId && validText(value.family, 6000) && value.family &&
        Number.isInteger(value.score) && value.score>=0 && value.score<=8, '推論版と推定点を確認してください。');
    return {prediction:{version:profileId,family:value.family,score:value.score}};
}
export function studyPrediction(g, score) {
    if (score == null) return;
    // Pool designs by their local wiring, ignoring words and node numbering.
    const shapes = [];
    for (const n of g.nodes) {
        const prev = ref => ref ? g.nodes[parseInt(ref,10)].op+'.'+ref.split('.')[1] : '';
        // Store bounded references instead of recursively duplicating subgraphs.
        const key = [n.op,n.mode ?? '',n.unit ?? g.unit,prev(n.a),prev(n.b)].join('/');
        shapes.push(key);
    }
    const family = JSON.stringify([g.query.split('.')[1],shapes.map(x=>x.slice(0,80)).sort()]);
    return {version:profileId,family,score};
}
const bandOf = n => n<2 ? 0 : n<4 ? 1 : n<6 ? 2 : 3;
export function calibrate(rows) {
    const known = rows.filter(r=>r.prediction?.version === profileId);
    const count = records => ({
        n:records.length, quit:records.filter(r=>!trialSummary(r).solved).length,
        correct:records.filter(r=>trialSummary(r).solved && !trialSummary(r).hints).length,
    });
    const bands = group=>[0,1,2,3].map(i=>count(group.filter(r=>bandOf(r.prediction.score)===i)));
    const families = [...new Set(known.map(r=>r.prediction.family))].sort();
    const summary = {total:rows.length, missing:rows.length-known.length, bands:bands(known),
        families:families.length, improved:false};
    // Leave one whole family out per fold. Never train on that worksheet.
    if (families.length < 2) return summary;
    let loss=0, baseline=0, evaluated=0;
    for (const family of families) {
        const test = known.filter(r=>r.prediction.family===family);
        const held = new Set(test.map(r=>r.sheet));
        const train = known.filter(r=>r.prediction.family!==family && !held.has(r.sheet));
        if (!train.length) continue;
        const perBand = bands(train), avg = count(train).correct/train.length;
        for (const r of test) {
            const b = perBand[bandOf(r.prediction.score)];
            const estimate = (b.correct + 2*avg)/(b.n + 2);
            const actual = count([r]).correct;
            loss += (estimate-actual)**2;
            baseline += (avg-actual)**2;
            evaluated++;
        }
    }
    if (!evaluated) return summary;
    return {...summary,evaluated,loss:loss/evaluated,baseline:baseline/evaluated,
        improved:evaluated===known.length && loss < baseline};
}
