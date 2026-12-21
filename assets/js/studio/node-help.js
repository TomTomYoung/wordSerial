import { evaluateNode, operations, ports } from './graph.js';
import { primitives } from './primitives.js';
import { rowText } from './inverse.js';

// Demonstrations use the same implementation as real nodes. A slash on
// screen separates rows, never individual letters within a word.
const cases = {
    source: [[],[],'春\n夏'],
    erase: [['たまご'],[],'た'],
    eraseby: [['たまご'],['た']],
    read: [['ほうこ'],['1'],'左'],
    take: [['あいう'],[],'3,1'],
    reverse: [['いるか']],
    rotate: [['あいう'],[],'1'],
    split: [['さくら']],
    join: [['ほ','た','る']],
    zip: [['夕','青'],['空','空']],
    map: [['犬'],[],'犬=いぬ'],
    include: [['青空','夕空'],['夕空','夕日']],
    keep: [['青','赤'],['○','×'],'○'],
    measure: [['はな','ほたる']],
    shift: [['あい'],[],'あいうえお'],
    grid: [['あい','うえ']],
    append: [['春'],['夏']],
    observe: [['赤','青','白'],[],'3,1'],
    select: [['赤','青'],['2']],
    field: [['雨|あめ|東'],[],'2'],
    compare: [['犬'],['猫'],'一致'],
    gate: [['はな'],['○'],'○'],
    transpose: [['あい','うえ']],
    locate: [['2','1']],
    coords: [['3'],[],'2,2'],
    transform: [['1,1'],['表90'],'2,2'],
    overlay: [['春','夏','秋','冬'],['2','4']],
    fold: [['春','夏','秋','冬'],['1'],'1'],
    delta: [['A','B'],['A','C']],
    step: [['港'],['灯'],'港=灯,森'],
    visits: [['港','灯','港']],
    cycle: [['あい'],['3']],
    state: [['押す','押す'],[],'閉\n閉,押す=開\n開,押す=閉'],
    rule: [['たまご'],['先頭を一つ取る']],
    nth: [['しゃしん'],['拍3']],
};
const labels = {
    erase:['消す前の語'], eraseby:['消す前の語','消す文字'],
    read:['読む語','拾う位置（先頭が1番）'],zip:['前に置く語','後ろに置く語'],
    include:['調べる語','照合する一覧'],keep:['選びたい語','各語に付けた印'],
    grid:['1行ずつ並べた盤'],join:['つなぐ行'],map:['表で調べる語'],
};
export const inputLabel = (op,index) => (primitives[op]?.inputs ?? labels[op])?.[index] || '元の語';
export function nodeExample(op) {
    const [a,b=[],value=''] = cases[op];
    const output = evaluateNode({op,value},a,b);
    const parts = [a,b].slice(0,operations[op][1]).map((v,i)=>inputLabel(op,i)+'「'+rowText(v)+'」');
    if (value) parts.push((op==='source'?'入力':'指定')+'「'+value.replaceAll('\n',' ／ ')+'」');
    return parts.join('、')+' → '+ ['out', ...Object.keys(output).filter(k=>k!=='out')].map(k=>ports[k]+'「'+rowText(output[k])+'」').join('、');
}
