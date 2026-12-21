// Every port is an ordered list of strings. No operation knows a puzzle kind,
// a target, or the public clues. Inverse support is compiled by inverse.js.
import { InvalidInput, lines, units, pick } from './text.js';
import { must, integer, folded } from './search.js';
import { ruleBook } from './models.js';
import { Limit } from './finite.js';

// A rejected combination is an ordinary non-solution, even if all pairs fail.
export class Rejected extends InvalidInput {}
function accept(ok, why) {
    if (!ok) throw new Rejected(why);
}
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const flag = (ok) => [ok ? '○' : '×'];
function index(value, length) {
    const n = Number(value);
    accept(Number.isInteger(n) && n > 0 && n <= length, '番号 ' + value + ' は範囲外です。');
    return n - 1;
}
function one(rows) {
    accept(rows.length === 1, '1行だけ指定してください。');
    return rows[0];
}
function select(a, positions) {
    let size = 0;
    return positions.map((s) => {
        const word = a[index(s, a.length)];
        if ((size += word.length) > 1500000) throw new Limit('取り出す行を減らしてください。');
        return word;
    });
}
function dimensions(param) {
    const shape = param.split(/[,、×x]/);
    must(shape.length === 2, '盤の行数,列数を指定してください。');
    return shape.map((s) => integer(s, 1, 1000, '辺の長さ'));
}
function assignments(param) {
    const table = new Map();
    for (const row of lines(param)) {
        const [key, value, ...rest] = row.split('=').map((v) => v.trim());
        must(key && value && !rest.length && !table.has(key), '左辺が重複しない対応を「元=先」で指定してください。');
        table.set(key, value);
    }
    return table;
}

// Supply the label, input captions, parameter help, additional ports, and
// forward/backward contracts together so the palette and solver stay in sync.
function spec(label, inputs, help, outputs, contract, run, initial = '') {
    return { label, inputs, help, outputs, contract, run, initial };
}
export const primitives = {
    append: spec('行を縦につなぐ', ['上の行', '下の行'], '空欄で連結。「重複禁止」で同じ行を含む組を除外', {},
        ['上の行の後ろに下の行を並べる。重複禁止なら重なる組は不可', '境界を変えても同じ列になる両入力を残す', '上下の境界', '上の行数が分かれば可'],
        (a, b, param) => {
            must(!param || param === '重複禁止', '空欄か「重複禁止」を指定してください。');
            const out = a.concat(b);
            if (param) accept(new Set(out).size === out.length, '同じ行が複数あります。');
            return { out };
        }),
    observe: spec('行を観測する', ['観測したい行の一覧'], '行番号を指定順に　例 3,1', {},
        ['指定した行だけを順に観測する', '観測した行と反復箇所が一致する入力を残す', '未観測行', '全行の位置と総行数が既知なら可'],
        (a, b, param) => ({ out: select(a, param.trim().split(/[,、\s]+/)) }), '1'),
    select: spec('番号で行を選ぶ', ['候補の一覧', '番号を1行ずつ'], '', {},
        ['番号の行を順に取り出す。重複可', '該当行と番号列が同時に成立する組を残す', '未選択行と同値の番号', '番号と全行の対応があれば可'],
        (a, b) => ({ out: select(a, b) })),
    field: spec('表の列を取り出す', ['各行を | で区切った表'], '左からの列番号', {},
        ['各行を | で区切り、指定列を取り出す', '指定列の値と順序が一致する表を残す', '他の列', '行順を保った全列があれば可'],
        (a, b, param) => {
            const n = integer(param, 1, 1000, '列番号');
            return { out: a.map((s) => {
                const col = s.split(/[|｜\t]/)[n - 1];
                accept(col !== undefined, '指定した列がありません。');
                return col;
            }) };
        }, '1'),
    compare: spec('条件を照合する', ['検査する行', '比較先の行'], '一致 ／ 含む ／ 接頭　（全行が対象）', {},
        ['順序も一致、全行が比較先に含まれる、各行が比較先のいずれかの先頭にある、のいずれかを判定。真は○、偽は×', '真偽を満たす両側の組を残す', '照合前の値', '一般に不可'],
        (a, b, param) => {
            must(['一致', '含む', '接頭'].includes(param), '一致・含む・接頭のいずれかを指定してください。');
            if (param === '一致') return { out: flag(same(a, b)) };
            const set = new Set(b);
            if (param === '含む') return { out: flag(a.every((s) => set.has(s))) };
            if (a.length * b.length > 500000) throw new Limit('接頭照合の行数を絞ってください。');
            return { out: flag(a.every((s) => b.some((t) => t.startsWith(s)))) };
        }, '一致'),
    gate: spec('条件を満たす組だけ通す', ['通す値', '条件の出力'], '第2入力の期待値を行ごとに指定。空行は ∅', {},
        ['第2入力が指定列と完全に一致する場合だけ第1入力を通す', '結果と一致する第1入力と指定通りの第2入力に限定', '不成立の組', '成立した第1入力は保持'],
        (a, b, param) => {
            const expected = param.split(/\r?\n/).map((v) => v === '∅' ? '' : v);
            accept(same(b, expected), '第2入力が条件と一致しません。');
            return { out: a };
        }, '○'),
    transpose: spec('行と列を入れ替える', ['文字の長方形'], '', {},
        ['各列を上から読んで左から並べる', '元の行と列の全交点を照合', '再分割で変わる境界', '単位境界が保たれれば再転置で可'],
        (a, b, param, unit) => {
            const m = a.map((s) => units(s, unit));
            accept(m.length && m[0].length && m.every((r) => r.length === m[0].length), '正の幅の長方形が必要です。');
            return { out: m[0].map((_, j) => m.map((row) => row[j]).join('')) };
        }),
    locate: spec('各行の位置を座標にする', ['行ごとの位置列　例 1,3'], '', {},
        ['位置列に行番号を付け、行,列 の座標を順に並べる', '行ごとの個数・順序・位置が一致する入力を残す', '末尾の空行', '総行数が分かれば位置列を復元可'],
        (a) => {
            const out = [];
            for (const [r, s] of a.entries()) {
                if (!s) continue;
                for (const col of s.split(/[,、]/)) {
                    if (out.length >= 50000) throw new Limit('位置は5万個までです。');
                    out.push([r + 1, index(col, 1000) + 1].join(','));
                }
            }
            return { out };
        }),
    coords: spec('通し番号を座標にする', ['マス番号を1行ずつ'], '行数,列数　例 3,4', {},
        ['左上から横に数えた番号を 行,列 に変換。すべて1始まり', '座標と盤の寸法から番号を限定', 'なし', '列数が既知なら可'],
        (a, b, param) => {
            const [h, w] = dimensions(param);
            return { out: a.map((s) => {
                const i = index(s, h * w);
                return [Math.floor(i / w) + 1, i % w + 1].join(',');
            }) };
        }, '4,4'),
    transform: spec('座標を回転・反転する', ['行,列 を1行ずつ', '姿勢　例 表90・裏0'], '変換前の行数,列数',
        { positions: '位置番号', shape: '変換後の寸法' },
        ['裏なら左右反転してから時計回りに指定角度を回す。入力の順を保つ', '姿勢ごとに逆回転し、必要なら反転した元座標と照合', '姿勢を隠すと対称な点が重なる', '姿勢と寸法が分かれば可'],
        (a, b, param) => {
            const [height, width] = dimensions(param);
            const pose = /^(表|裏)?(0|90|180|270)°?$/.exec(one(b));
            accept(pose, '姿勢は表か裏と、0・90・180・270のいずれかで指定してください。');
            const turns = Number(pose[2]) / 90;
            const shape = turns % 2 ? [width, height] : [height, width];
            const positions = [];
            const out = a.map((s) => {
                const pair = s.split(/[,、]/);
                accept(pair.length === 2, '座標は 行,列 です。');
                let r = index(pair[0], height), c = index(pair[1], width), h = height, w = width;
                if (pose[1] === '裏') c = w - 1 - c;
                for (let t = 0; t < turns; t++) [r, c, h, w] = [c, h - 1 - r, w, h];
                positions.push(String(r * w + c + 1));
                return [r + 1, c + 1].join(',');
            });
            return { out, positions, shape: [shape.join(',')] };
        }, '4,4'),
    overlay: spec('窓を重ねる', ['盤の中身を1マス1行で', '穴の番号を1行ずつ'], '',
        { rest: '隠れた行', mask: '見える印', positions: '位置番号' },
        ['穴のあるマスを番号順に拾う。見える印は○、ほかは×', '見える行、隠れた行、印、番号を同一の盤と窓で照合', '穴の指定順と重複', '印と表裏の全行から盤を復元可'],
        (a, b) => {
            const holes = new Set(b.map((s) => index(s, a.length)));
            const out = [], rest = [], positions = [];
            const mask = a.map((s, i) => {
                if (holes.has(i)) {
                    out.push(s);
                    positions.push(String(i + 1));
                    return '○';
                }
                rest.push(s);
                return '×';
            });
            return { out, rest, positions, mask };
        }),
    fold: spec('帯を折り重ねる', ['帯を1マス1行で', '左からの束番号'], '右半分を左に折る回数',
        { stack: '上からの元番号', faces: '上からの面' },
        ['右半分を左へ折り、指定束の元番号を昇順に出す。層順と面も記録', '上からの順・表裏・元番号に合う長さと束を残す', '帯の文字と他の束', '長さ・折り回数・束番号から層を再現可'],
        (a, b, param) => {
            const n = integer(param, 0, 15, '折り回数');
            accept(a.length && a.length % (2 ** n) === 0, '毎回二等分できる帯が必要です。');
            const stacks = folded(a.length, n);
            const signed = stacks[index(one(b), stacks.length)];
            const stack = signed.map((v) => String(Math.abs(v)));
            return { out: [...stack].sort((x, y) => x - y), stack, faces: signed.map((v) => v > 0 ? '表' : '裏') };
        }, '1'),
    delta: spec('部品の出入りを調べる', ['移動前の部品', '移動後の部品'], '',
        { lost: '消えた部品', added: '増えた部品' },
        ['同じ行を同数分だけ相殺。結果は消えた個数、増えた個数の2行', '増減数と両方の差を満たす前後の組を残す', '共通部分', '片側と両方の差から個数を復元可'],
        (a, b) => {
            function diff(x, y) {
                const counts = new Map();
                for (const s of y) counts.set(s, (counts.get(s) || 0) + 1);
                return x.filter((s) => {
                    if (!counts.get(s)) return true;
                    counts.set(s, counts.get(s) - 1);
                    return false;
                });
            }
            const removed = diff(a, b), added = diff(b, a);
            return { out: [String(removed.length), String(added.length)], lost: removed, added };
        }),
    step: spec('道を一歩進む', ['ここまでの経路', '次の地点を1行'], '接続を1行ずつ　例 港=灯,森',
        { last: '到着地点' },
        ['末尾から移動できる地点を1行追加する', '直前の経路と最後の1歩を接続表で照合', 'なし', '末尾の1行を切り離せば可'],
        (a, b, param) => {
            const to = one(b);
            const next = assignments(param).get(a.at(-1));
            accept(a.length && to && next?.split(/[,、]/).includes(to), 'この行き先には進めません。');
            return { out: [...a, to], last: b };
        }, '港=灯,森\n灯=港\n森=港'),
    visits: spec('登場回数を記録する', ['経路や単語の列'], '', {},
        ['各行の値がそこまでに何回現れたかを返す。初回は1', '同じ値の再登場位置と回数が整合する入力を残す', '地点名や単語', '一般に不可'],
        (a) => {
            const counts = new Map();
            return { out: a.map((s) => {
                const n = (counts.get(s) || 0) + 1;
                counts.set(s, n);
                return String(n);
            }) };
        }),
    cycle: spec('繰り返して読む', ['各行の読む語', '各行の回数'], '', { positions: '位置番号' },
        ['各行の回数に対応する位置を読む。末尾の次は先頭', '位置の余りと読みが成立する語と回数を残す', '何周したかと未参照部分', '1周以内で位置が既知なら回数を復元可'],
        (a, b, param, unit) => {
            accept(a.length === b.length, '読む語と回数の行数をそろえてください。');
            const positions = [];
            const out = a.map((s, i) => {
                const chars = units(s, unit);
                accept(chars.length, '空の読む語は使えません。');
                const pos = index(b[i], Number.MAX_SAFE_INTEGER) % chars.length;
                positions.push(String(pos + 1));
                return chars[pos];
            });
            return { out, positions };
        }),
    state: spec('有限状態を遷移させる', ['出来事を1行ずつ'], '1行目は初期状態。以下 現在,出来事=次',
        { before: '遷移前', final: '最終状態' },
        ['初期状態から1行ごとに表を引き、遷移後の状態を並べる。未定義の遷移は不可', '遷移前後と最終状態を同時に満たす出来事の列を残す', '同じ状態に移る出来事の区別', '各状態の遷移先が重複せず全履歴があれば可'],
        (a, b, param) => {
            const [start, ...rows] = lines(param);
            must(start && !start.includes(','), '1行目に初期状態を指定してください。');
            const table = assignments(rows.join('\n'));
            must(rows.every((s) => /^[^,=]+,[^,=]+=[^,=]+$/.test(s)), '遷移は 現在,出来事=次 です。');
            let current = start, size = 0;
            const before = [];
            const out = a.map((s) => {
                before.push(current);
                current = table.get(current + ',' + s);
                accept(current, '定義のない遷移です。');
                if ((size += current.length) > 750000) throw new Limit('状態列が長すぎます。');
                return current;
            });
            return { out, before, final: [current] };
        }, '閉\n閉,押す=開\n開,押す=閉'),
    rule: spec('規則を適用する', ['見本または本番の入力', '規則名を1行'], '', {},
        ['同じ規則を各行に適用する。「取る」は取り除く意味', '見本と本番で同じ規則名を共有し、観測に合う仮説だけ残す', '規則が捨てた文字や位置', '規則と入力候補による'],
        (a, b) => {
            const name = one(b);
            accept(Object.hasOwn(ruleBook, name), '登録された規則名を選んでください。');
            accept(a.every(Boolean), '規則には空でない入力を使ってください。');
            return { out: a.map(ruleBook[name]) };
        }),
    nth: spec('字・拍を選んで拾う', ['読む語', '数え方と番号　例 拍3'], '',
        { ordinal: '番号', unit: '数え方' },
        ['字または拍で全行の同じ番号を読む', '見本と本番が同じ単位・番号で成立する組を残す', '読まない位置', '一般に不可'],
        (a, b) => {
            const mode = /^(字|拍)([1-9]\d*)$/.exec(one(b));
            accept(mode, '字3 または 拍3 のように指定してください。');
            return { out: a.map((s) => pick(s, [+mode[2]], false, mode[1])), ordinal: [mode[2]], unit: [mode[1]] };
        }),
};
export const extraOperations = Object.fromEntries(Object.entries(primitives).map(
    ([op, d]) => [op, [d.label, d.inputs.length, d.help]],
));
export const extraPorts = Object.assign({}, ...Object.values(primitives).map((d) => d.outputs));
export const extraContracts = Object.fromEntries(Object.entries(primitives).map(([op, d]) => [op, d.contract]));
