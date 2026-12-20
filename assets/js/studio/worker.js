import { generate, rebuildSequence } from './engine.js';
self.onmessage = ({ data }) => {
    try {
        self.postMessage({ batch: data.sequence ? rebuildSequence(data.sequence) : generate(data) });
    } catch (error) {
        self.postMessage({ error: error.message });
    }
};
