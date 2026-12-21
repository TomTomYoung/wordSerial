import { readSeries } from './series.js';
import { readTrial } from './trials.js';
import { catalog, defaults } from './catalog.js';
import { operations, starter, usesUnit } from './graph.js';
import { validPort } from './inverse.js';
import { must } from './search.js';
import { isEntry } from './text.js';

export function fresh() {
    return {
        format: 'wordserial/1',
        draft: defaults('trace'),
        nodes: starter(),
        unit: '字',
        inverse: { query: '4.out', goal: 'ほたる', clues: [], index: 0 },
        chosen: 0,
        active: null,
        title: '',
        intro: '',
        hints: '',
        next: '',
        entries: [],
        origin: '',
        wordlist: '',
        traces: [],
        sequence: [],
        trials: [],
    };
}

// Import only authoring data. Never trust imported solution lists, markup or executable node bodies.
export function restore(raw, stage = false) {
    const p = fresh();
    const str = (x) => typeof x === 'string';
    must(
        raw?.format === p.format && Object.hasOwn(catalog, raw.draft?.kind),
        'Word Serial のプロジェクト JSON を開いてください。',
    );
    const d = defaults(raw.draft.kind);
    for (const [k, , , values] of catalog[d.kind][3]) {
        const v = raw.draft[k];
        must(
            str(v) &&
                v.length <= (['pool', 'squareWords'].includes(k) ? 12000000 : 24000) &&
                (!Array.isArray(values) || values.includes(v)),
            '条件に不正な値があります。',
        );
        d[k] = v;
    }
    if (raw.draft.byNodes === true) {
        d.byNodes = true;
        if (raw.draft.nodeGoal != null) {
            must(
                ['sound', 'rules', 'ledger'].includes(d.kind) &&
                    str(raw.draft.nodeGoal) &&
                    raw.draft.nodeGoal.length <= 140,
                '逆算目標が不正です。',
            );
            d.nodeGoal = raw.draft.nodeGoal;
        }
    }
    p.draft = d;
    must(
        ['拍', '字'].includes(raw.unit) && Array.isArray(raw.nodes) && raw.nodes.length <= 48,
        'ノード構成を確認してください。',
    );
    p.unit = raw.unit;
    p.nodes = raw.nodes.map((n, i) => {
        must(
            Object.hasOwn(operations, n.op) &&
                str(n.value) &&
                n.value.length <= (n.op === 'source' ? 500000 : 24000),
            'ノードの形式が正しくありません。',
        );
        const out = { op: n.op, value: n.value };
        if (n.unit != null) {
            must(usesUnit(n.op) && ['字', '拍'].includes(n.unit), '工程の数え方を確認してください。');
            out.unit = n.unit;
        }
        if (n.mode != null) {
            must(
                n.op === 'source' && ['line', 'group', 'fixed'].includes(n.mode),
                '素材の選び方を確認してください。',
            );
            out.mode = n.mode;
        }
        for (const k of ['a', 'b'])
            if (n[k]) {
                must(str(n[k]), '不正な接続です。');
                must(validPort(raw.nodes, n[k], i), '上流の出力にだけ接続できます。');
                out[k] = n[k];
            }
        return out;
    });
    if (raw.inverse != null) {
        const { query, goal, clues, index } = raw.inverse;
        must(
            (query === '' || validPort(p.nodes, query)) &&
                str(goal) &&
                goal.length <= 24000 &&
                Array.isArray(clues) &&
                clues.length <= 288 &&
                clues.every((r) => validPort(p.nodes, r) && r !== query) &&
                Number.isInteger(index) &&
                index >= 0 &&
                index < 250,
            '逆算の条件を確認してください。',
        );
        p.inverse = { query, goal, clues: [...new Set(clues)], index };
        if (raw.inverse.observations != null) {
            const observed = raw.inverse.observations;
            must(Array.isArray(observed) && observed.length <= 288 &&
                observed.every((c) => validPort(p.nodes, c?.ref) && Array.isArray(c.rows) &&
                    c.rows.length <= 50000 && c.rows.every((v) => str(v) && v.length <= 24000)) &&
                new Set(observed.map((c) => c.ref)).size === observed.length,
                '観測値を確認してください。');
            p.inverse.observations = observed.map(({ ref, rows }) => ({ ref, rows }));
        }
    } else if (!validPort(p.nodes, p.inverse.query)) {
        p.inverse = { query: '', goal: '', clues: [], index: 0 };
    }
    for (const k of ['title', 'intro', 'hints', 'next', 'origin', 'wordlist']) {
        must(
            str(raw[k]) && raw[k].length <= (k === 'wordlist' ? 12000000 : 24000),
            'プロジェクトの欄が不正です。',
        );
        p[k] = raw[k];
    }
    must(Array.isArray(raw.entries) && raw.entries.every(isEntry), '辞書形式を確認してください。');
    p.entries = raw.entries;
    must(
        Array.isArray(raw.traces) &&
            raw.traces.every(
                (t) =>
                    typeof t?.input === 'string' &&
                    typeof t.output === 'string' &&
                    typeof t.removed === 'string' &&
                    [t.gone, t.kept].every((a) => Array.isArray(a) && a.every(Number.isInteger)),
            ),
        '履歴の形式が不正です。',
    );
    p.traces = raw.traces;
    must(
        raw.active === null ||
            (Array.isArray(raw.active) && raw.active.length <= 1000 && raw.active.every(Number.isInteger)),
        '手がかりの形式を確認してください。',
    );
    p.active = raw.active && [...new Set(raw.active)];
    p.chosen = Number.isSafeInteger(raw.chosen) && raw.chosen >= 0 ? raw.chosen : 0;
    if (!stage && raw.trials != null) {
        must(Array.isArray(raw.trials) && raw.trials.length <= 100 &&
            new Set(raw.trials.map((r) => r?.id)).size === raw.trials.length, '試遊記録の件数と重複を確認してください。');
        p.trials = raw.trials.map((r) => readTrial(r));
    }
    if (!stage && raw.series != null) p.series = readSeries(raw.series);
    if (!stage && raw.sequence != null) {
        must(Array.isArray(raw.sequence) && raw.sequence.length <= 12, '小問は12件までです。');
        p.sequence = raw.sequence.map((s) => {
            const { draft, chosen, active, title, intro, hints } = restore({ ...fresh(), ...s }, true);
            must(
                active && Number.isInteger(s.index) && s.index >= 1 && s.index <= 512,
                '小問の指定を確認してください。',
            );
            return { draft, chosen, active, title, intro, hints, index: s.index };
        });
    }
    return p;
}
export async function localProject(value) {
    const db = await new Promise((ok, fail) => {
        const r = indexedDB.open('wordserial-workshop', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('work');
        r.onsuccess = () => ok(r.result);
        r.onerror = () => fail(r.error);
    });
    try {
        return await new Promise((ok, fail) => {
            const tx = db.transaction('work', value ? 'readwrite' : 'readonly');
            const store = tx.objectStore('work');
            const req = value ? store.put(value, 'current') : store.get('current');
            tx.oncomplete = () => ok(req.result);
            tx.onabort = () => fail(tx.error);
        });
    } finally {
        db.close();
    }
}
