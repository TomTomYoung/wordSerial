import { Bag } from '../models/bag.js';
import { REG } from '../models/registry.js';

// Publishing a preview and completing a command are separate events.
// Only the completed result may be captured by history or reused as input.
export async function runProgressiveOp(name, meta, logic, hooks = {}) {
    const bag = new Bag(name, [], { ...meta, status: 'processing' }, hooks.replayId);
    const publish = hooks.replayId == null;
    if (publish) REG.add(bag);
    try {
        await logic({
            ...hooks,
            onChunk(chunk) {
                for (const word of chunk) if (word) bag.items.add(word);
                bag.updateProgress(bag.items.size, 0);
                hooks.onProgress?.(bag);
            }
        });
        bag.finish();
        if (publish) REG.notify();
        return bag;
    } catch (error) {
        if (publish) REG.remove(bag.id);
        throw error;
    }
}

export async function op_clone(srcBag) {
    return new Bag(srcBag.name + ' のコピー', srcBag.items, { op: 'clone', src: srcBag.id });
}
