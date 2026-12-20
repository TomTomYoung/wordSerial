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
}

export function initImportPanel() {
    const preset = el('#selFile');
    listJsonFiles().then(files => {
        if (!files.length) throw new Error();
        setSelectOptions(preset, files.map(value => ({ value, label: value.replace(/\.json$/, '') })));
        preset.selectedIndex = 0;
        el('#btnLoad').disabled = false;
    }).catch(() => {
        preset.replaceChildren(new Option('辞書一覧を取得できません', ''));
    });
    el('#btnLoad').onclick = () => transact(async () => {
        const file = preset.value;
        const data = await fetchJson(file);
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
