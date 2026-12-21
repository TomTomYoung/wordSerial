import { analyzeReasoning } from './reasoning.js';
import { generate, rebuildSequence } from './engine.js';
import { designGraph } from './inverse.js';
self.onmessage = ({ data }) => {
    try {
        if (data.reasoning) {
            self.postMessage({ report: analyzeReasoning(data.reasoning, data.options) });
            return;
        }
        if (data.graph) {
            self.postMessage({ design: designGraph(data.graph, data.minimize) });
            return;
        }
        self.postMessage({ batch: data.sequence ? rebuildSequence(data.sequence) : generate(data) });
    } catch (error) {
        self.postMessage({ error: error.message });
    }
};
