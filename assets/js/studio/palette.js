import { nodeExample } from './node-help.js';
import { catalog, defaults } from './catalog.js';
import { generate, verify } from './engine.js';
import { ruleBook } from './models.js';
import { operations } from './graph.js';
import { asDesign, combine, expandPuzzle, mixed, exampleOf } from './composition.js';
import { play, sheet } from './sheet.js';
import { solveGraph } from './inverse.js';
import { must } from './search.js';

const groups = [
    ['素材・文字', 'source erase eraseby read take reverse rotate split join zip measure shift nth'],
    ['表・条件・観測', 'map include keep append observe select field compare gate'],
    ['盤面・図形', 'grid transpose locate coords transform overlay fold delta'],
    ['経路・状態・規則', 'step visits cycle state rule'],
];
export const operationMenu = groups.map(([title, ops]) =>
    '<optgroup label="' + title + '">' + ops.split(' ').map((op) =>
        '<option value="' + op + '">' + operations[op][0] + '</option>',
    ).join('') + '</optgroup>',
).join('');

const templates = [
    ['組み合わせ作例', Object.entries(mixed).map(([k, d]) => [k, d.title])],
    ['9形式の基本形', Object.entries(catalog).map(([k, d]) => [k, d[0]])],
];
export const palette = '<section id="palette" class="box"><div><span class="eyebrow">RECIPES</span>' +
    '<h2>作例を分解して使う</h2><small>「設計を開く」は今の設計と入れ替えます。「末尾に追加」は今の工程の後につなげます。</small></div><div class="template-select"><select aria-label="展開する作例" id="template">' +
    templates.map(([title, entries]) => '<optgroup label="' + title + '">' +
        entries.map(([key, name]) => '<option value="' + key + '">' + name + '</option>').join('') +
        '</optgroup>').join('') +
    '</select><small id="recipeNote"></small></div><div class="hstack">' +
    '<button id="playTemplate">試しに解く</button><button id="loadTemplate" class="major">設計を開く</button>' +
    '<button id="appendTemplate">末尾に追加</button></div>' +
    '<dialog id="tryTemplate"><form method="dialog"><button>閉じる</button></form><div id="try"></div></dialog></section>';
let lastTemplate = 'tide';
export function wirePalette({ p, $, go, safe, flash }) {
    const chosen = () => $('#template').value;
    const explain = () => {
        const item = mixed[chosen()];
        $('#recipeNote').textContent = item?.subtitle || catalog[chosen()][2];
        $('#playTemplate').hidden = !item;
    };
    const activeExample = exampleOf({ kind: 'graph', nodes: p.nodes, unit: p.unit, query: p.inverse.query,
        clues: (p.inverse.observations ?? []).filter((c) => p.inverse.clues.includes(c.ref)) });
    $('#template').value = activeExample ?? lastTemplate;
    $('#template').onchange = () => {
        lastTemplate = chosen();
        explain();
    };
    explain();
    function open(append) {
        const item = mixed[chosen()];
        let design;
        if (item) design = asDesign(item.puzzle(), item.goal);
        else {
            const first = generate(defaults(chosen())).items[0];
            design = asDesign(expandPuzzle(first), verify(first).answers[0]);
        }
        const offset = p.nodes.length;
        if (append) design = combine(p, design);
        else if (offset && !confirm('現在の設計を「' + $('#template').selectedOptions[0].text + '」で置き換えますか？')) return;
        Object.assign(p, design);
        go('graph');
        if (append) {
            flash('工程' + (offset + 1) + 'から追加しました。答えは追加分の出力です。入力欄で前半の出力を選ぶと接続できます。');
            $('[data-idx="' + offset + '"]').scrollIntoView({ block: 'start' });
        } else $('#invert').click();
    }
    $('#loadTemplate').onclick = safe(() => open(false));
    $('#appendTemplate').onclick = safe(() => open(true));
    $('#playTemplate').onclick = safe(() => {
        const item = mixed[chosen()];
        const puzzle = item.puzzle(), check = solveGraph(puzzle);
        must(check.unique, '答えを一つに絞れませんでした。');
        play($('#try'), { puzzle, svg: sheet(puzzle), answers: check.answers, hints: item.hints });
        $('#tryTemplate').showModal();
        $('#tryTemplate').scrollTop = 0;
    });
    $('#newOp').onchange = () => {
        const op = $('#newOp').value;
        $('#opNote').textContent = '例　' + nodeExample(op) + '。「＋ 追加」で末尾に工程を作り、入力元を選びます。';
        $('#addRules').hidden = op !== 'rule';
    };
    $('#newOp').onchange();
    $('#addRules').onclick = safe(() => {
        must(p.nodes.length < 48, 'ノードは48個までです。');
        p.nodes.push({ op: 'source', value: Object.keys(ruleBook).join('\n'), mode: 'line' });
        go('graph', false);
        $('.graph-node:last-child').scrollIntoView({ block: 'center' });
    });
}
