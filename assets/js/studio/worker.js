import { generatePairs } from './pair-design.js';
import { suggestEvidence } from './suggest.js';
import { analyzeReasoning } from './reasoning.js';
import { generate, rebuildSequence } from './engine.js';
import { designGraph } from './inverse.js';
self.onmessage = ({ data }) => {
    try {
        if (data.pairs) {
            self.postMessage({pairs:generatePairs(data.pairs)});
            return;
        }
        if (data.reasoning) {
            const report = analyzeReasoning(data.reasoning, data.options);
            if (!data.compare) { self.postMessage({report}); return; }
            const alternative = analyzeReasoning(data.reasoning, {...data.options, pairs:!data.options.pairs});
            const standard = data.options.width === 32 && data.options.assume && !data.options.unavailable.length;
            const reference = standard ? (data.options.pairs ? alternative : report) :
                analyzeReasoning(data.reasoning, {width:32,assume:true});
            self.postMessage({report,alternative,score:reference.rating?.score});
            return;
        }
        if (data.graph) {
            const design = designGraph(data.graph, data.minimize);
            if (data.advice) design.advice = suggestEvidence(design);
            self.postMessage({ design });
            return;
        }
        self.postMessage({ batch: data.sequence ? rebuildSequence(data.sequence) : generate(data) });
    } catch (error) {
        self.postMessage({ error: error.message });
    }
};
