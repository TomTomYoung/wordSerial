// Generate both sides without forming the Cartesian product of the dictionary.
// Build with the command in docs/workshop.md. The committed ES module runs on Pages.
import { clean, units } from '../assets/js/studio/text.js';

type Row = [string, string, string];
type Pair = [string, string];
type Bucket = { left: Pair[]; right: string[] };
type Tokenize = (s: string) => string[];

function positions(words: Set<string>, key: string, split: Tokenize) {
    const leftBySlot = new Map<number, Pair[]>();
    for (const word of words) {
        const a = split(word),
            i = a.indexOf(key);
        if (i < 0 || i !== a.lastIndexOf(key)) continue;
        a.splice(i, 1);
        const rest = a.join('');
        if (!words.has(rest)) continue;
        if (!leftBySlot.has(i)) leftBySlot.set(i, []);
        leftBySlot.get(i)!.push([word, rest]);
    }
    return leftBySlot;
}

export function findPairs(
    pool: string[],
    key: string,
    goal: string[],
    other: string[],
    unit: string,
    cap = 250,
) {
    const split: Tokenize = (w) => units(w, unit);
    const words = new Set(pool.map(clean).filter(Boolean));
    const cuts = positions(words, key, split);
    if (!cuts.size) throw Error('在庫に、指定の一文字を消すと別の候補語になるペアがありません。');
    const rows: Bucket[][] = goal.map(() => []);
    const targetSlots = new Map<string, number[]>();
    goal.forEach((c, i) => {
        if (!targetSlots.has(c)) targetSlots.set(c, []);
        targetSlots.get(c)!.push(i);
    });
    const index = goal.map(() => new Map<number, Bucket>());
    let postings = 0;
    for (const word of words) {
        const a = split(word);
        for (let pos = 0; pos < a.length; pos++) {
            const left = cuts.get(pos);
            if (!left) continue;
            for (const i of targetSlots.get(a[pos]) || []) {
                if (other.length && other[i] !== a[a.length - pos - 1]) continue;
                if (++postings > 3000000)
                    throw Error('照合数が多すぎます。単語の長さか逆側の語を指定して絞ってください。');
                if (!index[i].has(pos)) {
                    const bucket: Bucket = { left, right: [] };
                    index[i].set(pos, bucket);
                    rows[i].push(bucket);
                }
                index[i].get(pos)!.right.push(word);
            }
        }
    }
    const empty = rows.findIndex((row) => !row.length);
    if (empty >= 0) throw Error(empty + 1 + ' 行目の「消す前の語」と「読む語」がそろいません。「読む語の候補」に消す前と後の語も入れてください。');
    const counts = rows.map((row) => row.reduce((n, b) => n + b.left.length * b.right.length, 0));
    const order = rows.map((_, i) => i).sort((a, b) => counts[a] - counts[b]);
    const used = new Set<string>(),
        chosen: Row[] = [],
        output: Row[][] = [];
    let visited = 0,
        stopped = false;
    function step(depth: number) {
        if (depth === order.length) {
            if (output.length >= cap) stopped = true;
            else output.push(chosen.slice());
            return;
        }
        const row = order[depth];
        for (const { left, right } of rows[row]) {
            for (const [before, after] of left) {
                if (++visited > 180000) {
                    stopped = true;
                    return;
                }
                if (used.has(before)) continue;
                used.add(before);
                for (const word of right) {
                    if (++visited > 180000) {
                        stopped = true;
                        return;
                    }
                    if (used.has(word)) continue;
                    used.add(word);
                    chosen[row] = [before, after, word];
                    step(depth + 1);
                    used.delete(word);
                    if (stopped) return;
                }
                used.delete(before);
            }
        }
    }
    step(0);
    if (!output.length)
        throw Error(
            stopped ? '探索上限です。候補を絞ってください。' : '消す前の語と読む語が重複します。「読む語の候補」に別の語を追加してください。',
        );
    return { output, stopped, counts, visits: visited };
}
