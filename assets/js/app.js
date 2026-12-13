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
