import { units, clean, erase, pick } from './text.js';
import { integer, must } from './search.js';

// Port values carry ordered occurrences. They must not pass through a Set.
export const operations = {
    source: ['素材', 0, '一行に一語（同じ語も保持）'],
    erase: ['文字を消す', 1, '消す文字'],
    read: ['位置を読む', 2, '左 または 右（第2入力は位置列）'],
    take: ['順番を指定', 1, '例　3,1,2'],
    reverse: ['逆順', 1],
    rotate: ['循環移動', 1, '左へ動かす単位数'],
    split: ['一単位ずつ分ける', 1],
    join: ['行をつなぐ', 1, '区切り（空欄可）'],
    zip: ['左右をつなぐ', 2, '区切り（空欄可）'],
    map: ['対応表を引く', 1, '元=先　を一行ずつ。複数の対応も可'],
    include: ['共通する行を選ぶ', 2],
    keep: ['印を選ぶ', 2, '第2入力で一致させる印'],
    measure: ['長さを数える', 1],
    shift: ['順序表で一つ進める', 1, '例　あいうえお'],
    grid: ['盤面を右へ90°回転', 1],
};
export const ports = {
    out: '結果',
    removed: '消えた文字',
    gone: '消えた位置',
    kept: '残った位置',
    count: '削除数',
    original: '元の語',
};
export const starter = () => [
    { op: 'source', value: 'たまご\nはたけ\nあした' },
    { op: 'erase', a: '0.out', value: 'た' },
    { op: 'source', value: 'ほうこ\nふたば\nつくる' },
    { op: 'read', a: '2.out', b: '1.gone', value: '左' },
    { op: 'join', a: '3.out', value: '' },
    { op: 'erase', a: '4.out', value: 'た' },
];
export const portNames = (op) => (op === 'erase' ? Object.keys(ports) : ['out']);
export function runGraph(nodes, unit = '字') {
    const results = [];
    let size = 0;
    function resolve(id) {
        const [i, port] = String(id).split('.');
        const value = results[Number(i)]?.[port];
        must(Array.isArray(value), '接続元を選び直してください。');
        return value;
    }
    const parts = (s) => units(s, unit);
    const max = 50000;
    for (const node of nodes) {
        try {
            const { op } = node,
                param = node.value || '';
            const [, arity] = operations[op];
            const a = arity ? resolve(node.a) : [],
                b = arity === 2 ? resolve(node.b) : [];
            if (['read', 'zip', 'keep'].includes(op))
                must(a.length === b.length, '左右の行数をそろえてください。');
            if (['join', 'zip'].includes(op)) must(param.length <= 100, '区切りは100文字以内です。');
            if (op === 'take') must(a.length * param.length <= 3000000, '位置指定と行数を絞ってください。');
            let out = [],
                result = {};
            switch (op) {
                case 'source':
                    out = param.split(/\r?\n/).map(clean).filter(Boolean);
                    break;
                case 'erase': {
                    const rows = a.map((s, i) => erase(s, param, unit, i + 1));
                    result = {
                        original: a,
                        kept: rows.map((t) => t.kept.join(',')),
                        gone: rows.map((t) => t.gone.join(',')),
                        removed: rows.map((t) => t.removed),
                        count: rows.map((t) => String(t.gone.length)),
                    };
                    out = rows.map((t) => t.output);
                    break;
                }
                case 'take':
                case 'read': {
                    if (op === 'read')
                        must(['', '左', '右'].includes(param), '左 または 右 を指定してください。');
                    for (const [i, s] of a.entries()) {
                        const raw = op === 'take' ? param : b[i];
                        const pos = raw.trim()
                            ? raw
                                  .trim()
                                  .split(/[,、\s]+/)
                                  .map(Number)
                            : [];
                        must(pos.length <= 1000, '一行の位置指定は1,000個以内です。');
                        out.push(pick(s, pos, param === '右', unit));
                    }
                    break;
                }
                case 'reverse':
                    out = a.map((s) => parts(s).reverse().join(''));
                    break;
                case 'rotate': {
                    const n = integer(param || '1', -100000, 100000, '移動数');
                    out = a.map((s) => {
                        const v = parts(s);
                        return [...v.slice(n % v.length), ...v.slice(0, n % v.length)].join('');
                    });
                    break;
                }
                case 'split':
                    out = a.flatMap(parts);
                    break;
                case 'join':
                    out = [a.join(param)];
                    break;
                case 'zip':
                    out = a.map((w, i) => w + param + b[i]);
                    break;
                case 'keep':
                    out = a.filter((w, i) => b[i] === param);
                    break;
                case 'include': {
                    const set = new Set(b);
                    out = a.filter((v) => set.has(v));
                    break;
                }
                case 'measure':
                    out = a.map((s) => String(parts(s).length));
                    break;
                case 'map': {
                    const map = new Map();
                    for (const line of param.split(/\r?\n/).filter(Boolean)) {
                        const [k, v] = line.split('=');
                        must(k && v !== undefined, '対応表は 元=先 です。');
                        if (!map.has(k)) map.set(k, []);
                        map.get(k).push(v);
                    }
                    for (const word of a) {
                        const matches = map.get(word) ?? [];
                        must(out.length + matches.length <= max, '対応する組が多すぎます。');
                        out.push(...matches);
                    }
                    break;
                }
                case 'shift': {
                    const table = parts(param);
                    const lookup = new Map(table.map((c, i) => [c, table[(i + 1) % table.length]]));
                    must(
                        lookup.size && lookup.size === table.length,
                        '順序表の文字を重複なく指定してください。',
                    );
                    out = a.map((w) =>
                        parts(w)
                            .map((c) => lookup.get(c) ?? c)
                            .join(''),
                    );
                    break;
                }
                case 'grid': {
                    const m = a.map(parts).reverse();
                    must(
                        m.length && m.every((r) => r.length === m[0].length),
                        '盤の横幅が一定になるようにしてください。',
                    );
                    out = m[0].map((_, i) => m.map((r) => r[i]).join(''));
                    break;
                }
            }
            size += out.reduce((n, v) => n + v.length, 0);
            must(
                out.length <= max && size <= 1500000,
                '素材を絞ってください。設計は各工程5万行、全体150万文字までです。',
            );
            results.push({ ...result, out });
        } catch (error) {
            results.push({ error: error.message });
        }
    }
    return results;
}
export function removeNode(nodes, i) {
    return nodes
        .filter((_, j) => j !== i)
        .map((n) => {
            const copy = { ...n };
            for (const key of ['a', 'b']) {
                if (!copy[key]) continue;
                const [id, port] = copy[key].split('.');
                if (+id === i) copy[key] = '';
                if (+id > i) copy[key] = +id - 1 + '.' + port;
            }
            return copy;
        });
}
