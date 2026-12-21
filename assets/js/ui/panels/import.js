import { el, setSelectOptions } from '../dom.js';
import { listJsonFiles, fetchJson, parseBagData } from '../../infra/file-loader.js';
import { Bag } from '../../domain/models/bag.js';
import { REG } from '../../domain/models/registry.js';
import { commit, transact, status } from '../components/bag-list.js';
import { normNFKC } from '../../core/text.js';

function add(name, words, from, data = {}) {
    const items = new Set();
    for (const word of words) {
        const value = data.saved ? word : normNFKC(word);
        if (value.trim()) items.add(value);
    }
    if (!items.size && !data.saved) throw new Error('単語がありません。1行に1語ずつ入力してください。');
    const bag = new Bag(name || 'リスト ' + (REG.all().length + 1), items, {
        from, entries: data.entries, traces: data.traces,
        occurrences: data.occurrences ?? (words.length === items.size ? undefined :
            words.map(w => data.saved ? w : normNFKC(w)).filter(Boolean))
    });
    REG.add(bag);
    commit(bag, '追加', words.length - items.size);
    return bag;
}

function dictionaryLabel(file) {
    const name = file.replace(/\.json$/i,'');
    const parts = name.split('_');
    const count = Number(parts.at(-1));
    if (!Number.isInteger(count)) return name;
    const size = '（' + count.toLocaleString('ja-JP') + '件）';
    if (parts[0] === 'kuromoji') return '日本語の' + parts[1] + '　Kuromoji' + size;
    if (parts[0] === 'wordnet') {
        const kind = {n:'名詞',a:'形容詞',r:'副詞',v:'動詞'}[parts[2]];
        if (kind) return '語義付きの' + kind + '　WordNet' + size;
    }
    return name;
}
export function initImportPanel() {
    el('#tryLists').onclick = () => transact(() => {
        const a = add('空の名前', ['青空','夕空','星空'], '例');
        const b = add('夕で始まる語', ['夕焼け','夕空','夕立'], '例');
        el('[data-tab="operations"]').click();
        el('#operation').value = 'selSrcUnionA';
        el('#operation').onchange();
        el('#selSrcUnionA').value = a.id;
        el('#selSrcUnionB').value = b.id;
        el('#ckPreNormUnion').checked = false;
        status('AとBを選びました。「積集合 A ∩ B」を押し、「結果を見る」で「夕空」1語を確認してください。');
        const btn = el('#btnIntersect');
        btn.classList.add('located');
        btn.scrollIntoView({block:'center'});
        setTimeout(() => btn.classList.remove('located'), 4000);
    });
    const preset = el('#selFile');
    listJsonFiles().then(files => {
        if (!files.length) throw new Error();
        setSelectOptions(preset, files.map(value => ({ value, label: dictionaryLabel(value) })));
        for (const option of preset.options)
            if (option.value.endsWith('_0.json')) option.disabled = true;
        preset.selectedIndex = files.findIndex(f=>!f.endsWith('_0.json'));
        el('#dictionaryNote').textContent = '用意済みのリストは' + files.filter(f=>!f.endsWith('_0.json')).length + '件。1つ選んで「読み込む」を押すと単語リストに追加されます。';
        el('#btnLoad').disabled = false;
    }).catch(() => {
        el('#dictionaryNote').textContent = '一覧が取得できません。「例の2リストで始める」や手入力、ファイルは使えます。';
        preset.replaceChildren(new Option('辞書一覧を取得できません', ''));
    });
    el('#btnLoad').onclick = () => transact(async () => {
        const file = preset.value;
        let data;
        try { data = await fetchJson(file); }
        catch { throw Error('辞書を読み込めませんでした。別の辞書を選ぶか、「JSON・TXT ファイルを開く」で手元の語を追加してください。'); }
        add(file.replace(/\.json$/i, ''), data.words, '辞書', data);
    }, '辞書を読み込んでいます…');

    const picker = el('#filePick');
    el('#btnFileSelect').onclick = () => picker.click();
    picker.onchange = () => {
        const file = picker.files[0];
        if (!file) return;
        picker.value = '';
        transact(async () => {
            const text = await file.text();
            const data = /\.txt$/i.test(file.name) ? { words: text.split(/\r?\n/) } : parseBagData(text);
            add(data.name || file.name.replace(/\.(json|txt)$/i, ''), data.words, 'ファイル', data);
        }, 'ファイルを読み込んでいます…');
    };

    const area = el('#pasteArea');
    const name = el('#bagNameInput');
    el('#btnExample').onclick = () => {
        if (area.value || name.value) {
            status('入力欄を空にするとサンプルを入れられます。');
            return;
        }
        name.value = '空の色';
        area.value = '青空\n夕空\n青空\n星空\n夕焼け\n夜空';
        area.focus();
    };
    el('#btnMakeBagFromText').onclick = () => transact(() => {
        add(normNFKC(name.value), area.value.split(/\r?\n/), 'テキスト');
        name.value = area.value = '';
    });
}
