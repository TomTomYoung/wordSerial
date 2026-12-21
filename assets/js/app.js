import { initImportPanel } from './ui/panels/import.js';
import { initOperationsPanel } from './ui/panels/operations.js';
import { initExportPanel } from './ui/panels/export.js';
import { initTabs } from './ui/layout.js';
import { renderBags, applyChoices, replay, status } from './ui/components/bag-list.js';
import { initHistory, undo, redo, setHistoryUpdateCallback } from './store/history.js';
import { REG } from './domain/models/registry.js';
import { el } from './ui/dom.js';

REG.restore([]);
initImportPanel();
initOperationsPanel();
initExportPanel();
initTabs();
setHistoryUpdateCallback(({ canUndo, canRedo }) => {
    el('#btnUndo').disabled = !canUndo;
    el('#btnRedo').disabled = !canRedo;
});
initHistory();
el('#btnUndo').onclick = () => { undo(); status('元に戻しました'); };
el('#btnRedo').onclick = () => { redo(); status('やり直しました'); };
el('#btnApplyAll').onclick = () => replay();
function refresh() {
    renderBags();
    applyChoices();
}
REG.on('change', refresh);
refresh();

// The workshop owns the home URL. Keep word-list editing and result links live.
const inWorkshop = () => location.hash !== '#controls' && !location.hash.startsWith('#list-');
let workshop;
async function showWorkshop(bag) {
    workshop ??= import('./studio/app.js');
    const { openWorkshop } = await workshop;
    if (inWorkshop()) openWorkshop(bag);
}
function navigate(bag) {
    const active = inWorkshop();
    el('.app').hidden = active;
    el('#studio').hidden = !active;
    document.title = active ? 'Word Serial｜謎解き工房' : 'Word Serial｜単語加工';
    if (active) showWorkshop(bag);
}
document.addEventListener('send-to-workshop', e => {
    history.pushState(null, '', '#studio');
    navigate(e.detail);
});
addEventListener('hashchange', () => navigate());
navigate();
