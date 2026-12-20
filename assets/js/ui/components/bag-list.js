import { REG } from '../../domain/models/registry.js';
import { Bag } from '../../domain/models/bag.js';
import { reapplySeries } from '../../domain/ops/runner.js';
import { el, appendOpLog, setSelectOptions, getBatchSize, waitFrame } from '../dom.js';
import { nowISO } from '../../core/utils.js';
import { captureState } from '../../store/history.js';
import { normNFKC } from '../../core/text.js';

let busy = false;
let editor = null;
let dragId = null;

export function status(message, error = false) {
    const box = el('#notice');
    box.textContent = message;
    box.classList.toggle('error', error);
}

function lock() {
    el('.sidebar').inert = el('.history-actions').inert = busy || !!editor;
    for (const card of document.querySelectorAll('.bag-card')) {
        card.draggable = !busy && !editor;
        card.inert = editor ? card !== editor : busy && !card.classList.contains('processing');
    }
    el('#btnApplyAll').disabled = busy || !!editor || !REG.all().some(b => b.meta.recipe);
}

export async function transact(action, label = '処理中…') {
    if (busy || editor) return;
    busy = true;
    lock();
    status(label);
    try {
        await action();
    } catch (error) {
        status(error.message, true);
        appendOpLog('失敗　' + error.message);
    } finally {
        busy = false;
        lock();
    }
}

export function commit(bag, action, skipped = 0) {
    captureState();
    renderBags(bag?.id);
    applyChoices(bag?.id);
    const message = bag ? action + '　[' + bag.id + '] ' + bag.items.size.toLocaleString() + ' 語' : action;
    status(message + (skipped ? '（重複・空行 ' + skipped + ' 件を除外）' : ''));
    if (bag) {
        const jump = document.createElement('a');
        jump.href = '#list-' + bag.id;
        jump.textContent = '結果を見る';
        jump.onclick = () => { el(jump.hash).open = true; };
        el('#notice').append('　', jump);
    }
    appendOpLog(message);
}

export function applyChoices(preferred) {
    const choices = REG.choices();
    for (const select of document.querySelectorAll('select[id^="selSrc"],#selLkpFlt,#selExport')) {
        const previous = select.value;
        setSelectOptions(select, choices);
        if (preferred == null || !choices.length) continue;
        const pair = select.closest('.op-group')?.querySelectorAll('select[id^="selSrc"],#selLkpFlt');
        if (pair?.length === 2) {
            if (select === pair[1] && choices.length === 2 && previous === pair[0].value) {
                select.value = choices.find(o => o.value !== previous).value;
            }
        } else select.value = String(preferred);
    }
    el('#empty').hidden = choices.length > 0;
    el('#bagCount').textContent = choices.length;
    for (const panel of document.querySelectorAll('.requires-input')) panel.hidden = choices.length > 0;
    for (const button of document.querySelectorAll('.op-group button,.export-actions button')) {
        button.disabled = !choices.length;
    }
}

export function progress(bag) {
    const card = el('.processing');
    if (!card) return;
    card.querySelector('.size').textContent = bag.items.size.toLocaleString() + ' 語…';
    const sample = [];
    for (const word of bag.items) {
        sample.push(word);
        if (sample.length === 50) break;
    }
    card.querySelector('textarea').value = sample.join('\n');
}

export function replay(id = null) {
    return transact(async () => {
        const count = await reapplySeries(id, { batchSize: getBatchSize(), yielder: waitFrame });
        commit(null, count + ' 件を再計算しました');
    }, '入力リストから再計算しています…');
}

function mount(bag) {
    const card = el('#bagTemplate').content.firstElementChild.cloneNode(true);
    const find = selector => card.querySelector(selector);
    const control = key => find('[data-k="' + key + '"]');
    card.dataset.id = bag.id;
    card.id = 'list-' + bag.id;
    find('.bag-title').textContent = '[' + bag.id + '] ' + bag.name;
    find('.size').textContent = bag.items.size.toLocaleString() + ' 語';
    const area = find('textarea');
    area.setAttribute('aria-label', bag.name + ' の単語');
    if (bag.status === 'processing') {
        card.classList.add('processing');
        card.open = true;
        find('.preview-bar').hidden = true;
        find('.bag-actions').hidden = true;
        control('snapshot').hidden = false;
        control('snapshot').onclick = () => {
            const snapshot = new Bag(bag.name + ' の途中結果', bag.items, { from: '途中結果' });
            REG.add(snapshot);
            captureState();
            appendOpLog('途中結果を保存　[' + snapshot.id + ']');
        };
        return card;
    }

    const off = control('off'), limit = control('lim'), all = control('all');
    const count = control('count');
    let words;
    function preview() {
        if (editor === card || !card.open) return;
        words ??= Array.from(bag.items);
        const start = all.checked ? 0 : Math.max(0, Math.min(words.length, Math.floor(off.valueAsNumber || 0)));
        const length = all.checked ? words.length : Math.max(1, Math.floor(limit.valueAsNumber || 200));
        area.value = words.slice(start, start + length).join('\n');
        count.textContent = start < words.length
            ? (start + 1) + '–' + Math.min(start + length, words.length) + ' 語目' : '該当なし';
        off.disabled = limit.disabled = all.checked;
    }
    card.ontoggle = preview;
    off.oninput = limit.oninput = all.onchange = preview;
    control('copy').onclick = async () => {
        try {
            await navigator.clipboard.writeText(area.value);
            status('表示範囲をコピーしました');
        } catch {
            area.focus();
            area.select();
            status('ブラウザーのコピー操作で選択範囲をコピーしてください。');
        }
    };
    control('edit').onclick = () => {
        const editing = editor !== card;
        editor = editing ? card : null;
        lock();
        area.readOnly = !editing;
        find('.range').hidden = find('.bag-actions').hidden = editing;
        control('apply').hidden = !editing;
        control('edit').textContent = editing ? '取り消す' : '全件編集';
        if (editing) {
            area.value = Array.from(bag.items).join('\n');
            area.focus();
            status('全件を編集中です。適用するとこのリストは再計算の対象から外れます。');
        } else {
            preview();
            status('編集を取り消しました');
        }
    };
    control('apply').onclick = () => {
        const items = new Set(area.value.split(/\r?\n/).map(normNFKC).filter(Boolean));
        if (!items.size && bag.items.size && !confirm('リストを空にしますか？')) return;
        bag.items = items;
        bag.meta = { op: 'manual_edit', updated_at: nowISO(), size: items.size };
        editor = null;
        commit(bag, '編集');
    };
    control('reapply').hidden = !bag.meta.recipe;
    control('reapply').onclick = () => replay(bag.id);
    control('studio').onclick = () => document.dispatchEvent(new CustomEvent('send-to-workshop', {detail:bag}));
    control('duplicate').onclick = () => commit(REG.clone(bag.id, ' のコピー'), '複製');
    control('remove').onclick = () => {
        if (!confirm(bag.name + ' を削除しますか？')) return;
        REG.remove(bag.id);
        commit(null, '[' + bag.id + '] を削除しました');
    };
    card.ondragstart = event => {
        if (event.target !== card || busy || editor) return;
        dragId = bag.id;
        event.dataTransfer.setData('text/plain', String(dragId));
    };
    card.ondragend = () => { dragId = null; };
    card.ondragover = event => { if (dragId != null) event.preventDefault(); };
    card.ondrop = event => {
        if (dragId == null || busy || editor) return;
        event.preventDefault();
        const id = dragId;
        dragId = null;
        if (REG.moveRelative(id, bag.id, true)) commit(null, '順番を変更しました');
    };
    return card;
}

export function renderBags(openId) {
    const host = el('#bagsArea');
    const expanded = new Set([...host.querySelectorAll('details[open]')].map(card => Number(card.dataset.id)));
    const cards = REG.all().map(bag => {
        const card = mount(bag);
        if (openId === bag.id || expanded.has(bag.id)) card.open = true;
        return card;
    });
    host.replaceChildren(...cards);
    lock();
}
