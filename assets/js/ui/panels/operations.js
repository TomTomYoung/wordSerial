import { examples } from './examples.js';
import { el, getBatchSize, waitFrame } from '../dom.js';
import { execute } from '../../domain/ops/runner.js';
import { commit, transact, progress } from '../components/bag-list.js';
import { normNFKC } from '../../core/text.js';

const field = id => el('#' + id);
const checked = id => field(id).checked;
function required(id) {
    const value = field(id).value;
    if (!value.trim()) {
        field(id).focus();
        throw new Error('条件を入力または選択してください。');
    }
    return value;
}
function number(id) {
    const input = field(id);
    if (!required(id) || !input.checkValidity()) throw new Error(input.validationMessage);
    return input.valueAsNumber;
}

const commands = {
    btnNorm: ['normalize_hiragana'],
    btnKatakana: ['normalize_katakana'],
    btnRomaji: ['normalize_romaji'],
    btnUpper: ['to_upper'], btnLower: ['to_lower'], btnReverse: ['reverse'],
    btnDedupe: ['dedupe_chars'],
    btnReplace: ['replace', () => [required('replaceFrom'), field('replaceTo').value]],
    btnSortAsc: ['sort', () => ['asc']], btnSortDesc: ['sort', () => ['desc']],
    btnDel: ['delete_chars', () => [normNFKC(required('delChars')), checked('ckNormDel')]],
    btnUnion: ['union'], btnDiff: ['difference'], btnIntersect: ['intersection'],
    btnSymDiff: ['symmetric_difference'], btnFlt: ['filter_in'],
    btnLengthFilter: ['filter_length', () => {
        const min = number('lenMin'), max = number('lenMax');
        if (min > max) throw new Error('最大文字数は最小文字数以上にしてください。');
        return [min, max];
    }],
    btnPrefix: ['filter_prefix', () => [required('prefixValue')]],
    btnSuffix: ['filter_suffix', () => [required('suffixValue')]],
    btnContains: ['filter_contains', () => [required('containsValue')]],
    btnRegex: ['filter_regex', () => [required('regexPattern'), checked('regexInvert')]],
    btnSimilarity: ['filter_similarity', () => [required('similarityTarget'), number('similarityDist')]],
    btnPreset: ['filter_pattern_preset', () => [required('selPreset'), checked('presetInvert')]],
    btnScript: ['filter_script', () => [required('scriptName').trim(), false]],
    btnUniProp: ['filter_unicode_property', () => [required('uniProp').trim(), false]],
    btnNormEq: ['filter_normalized_equals', () => [required('normTarget')]],
    btnNormCont: ['filter_normalized_contains', () => [required('normTarget')]],
    btnSubseq: ['filter_subsequence', () => [required('subseqNeedle')]],
    btnCharAt: ['filter_char_at', () => [number('charAtIdx'), required('charAtChar')]],
    btnNgramJac: ['filter_ngram_jaccard', () => [required('fuzzyTarget'), 2, 0.5]],
    btnHamming: ['filter_hamming', () => [required('fuzzyTarget'), 1, false]],
    btnNgram: ['ngrams', () => [number('ngramN')]],
    btnSample: ['sample', () => [number('sampleCount'), field('sampleSeed').value]],
    btnCartesian: ['cartesian', () => [field('cartesianJoiner').value, number('cartesianLimit')]],
    btnAppend: ['append', () => [field('appendPrefix').value, field('appendSuffix').value]],
    btnAnagram: ['anagram']
};

export function initOperationsPanel() {
    const picker = field('operation');
    const groups = [...document.querySelectorAll('.op-group')];
    for (const group of groups) {
        const source = group.querySelector('select');
        picker.add(new Option(group.querySelector('h4').textContent, source.id));
        for (const input of group.querySelectorAll('input,select')) {
            if (!input.labels?.length) input.setAttribute('aria-label', input.title || input.placeholder);
        }
    }
    for (const group of groups) {
        const inputs = group.querySelectorAll('select[id^=selSrc],#selLkpFlt');
        inputs.forEach((select, i) => {
            const label = document.createElement('label');
            label.className = 'source-name';
            label.textContent = inputs.length === 1 ? '加工するリスト' : i ? 'リスト B' : 'リスト A';
            select.before(label);
            label.append(select);
        });
    }
    picker.onchange = () => {
        groups.forEach((group, i) => group.hidden = i !== picker.selectedIndex);
        field('opGuide').textContent = examples[picker.value] + ' 結果は新しいリストに入ります。';
    };
    picker.value = 'selSrcUnionA';
    picker.onchange();
    field('selSimilarityMetric').onchange = event => {
        const fractional = ['dice', 'jaro-winkler'].includes(event.target.value);
        const input = field('similarityDist');
        input.max = fractional ? '1' : '';
        input.step = fractional ? '0.01' : '1';
        input.value = fractional ? '0.2' : '2';
    };
    for (const [id, [op, params]] of Object.entries(commands)) {
        const button = field(id);
        const group = button.closest('.op-group');
        button.onclick = () => transact(async () => {
            const sources = [...group.querySelectorAll('select[id^="selSrc"],#selLkpFlt')].map(s => Number(s.value));
            const flags = [...group.querySelectorAll('[id^="ckPreNorm"]')];
            const normalize = sources.map((_, i) => (flags[i] || flags[0])?.checked ?? false);
            const options = id === 'btnSimilarity' ? { metric: field('selSimilarityMetric').value } : {};
            const recipe = { op, sources, args: params?.() ?? [], normalize, options };
            const bag = await execute(recipe, { batchSize: getBatchSize(), yielder: waitFrame, onProgress: progress });
            commit(bag, button.textContent.trim());
        });
    }
}
