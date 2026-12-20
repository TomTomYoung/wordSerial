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

// Keep the original word-list workspace live while switching views.
let workshop;
async function showWorkshop(bag) {
    workshop ??= import('./studio/app.js');
    const {openWorkshop} = await workshop;
    if(location.hash === '#studio') openWorkshop(bag);
}
function navigate() {
    const active = location.hash === '#studio';
    document.querySelector('.app').hidden = active;
    document.querySelector('#studio').hidden = !active;
    if(active) showWorkshop();
}
document.addEventListener('send-to-workshop', e => {
    history.pushState(null,'','#studio');
    document.querySelector('.app').hidden=true;
    document.querySelector('#studio').hidden=false;
    showWorkshop(e.detail);
});
addEventListener('hashchange',navigate);
navigate();
