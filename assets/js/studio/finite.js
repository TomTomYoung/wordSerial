// Finite domains store occurrence numbers. Two equal cards can be different choices.
// Constraints only discard unsupported values. A fixed point is NOT a solution proof.
export class Limit extends Error {}

export class Network {
    constructor({ tables = 150000, work = 4000000 } = {}) {
        this.tables = tables;
        this.work = work;
        this.values = [];
        this.links = [];
        this.rules = [];
        this.built = 0;
        this.projections = new Map();
    }
    variable(values) {
        this.links.push([]);
        return this.values.push(values) - 1;
    }
    constraint(ids, revise) {
        const k = this.rules.push(revise) - 1;
        for (const id of new Set(ids)) this.links[id].push(k);
    }
    // If two deterministic branches descend from the same variable, join
    // their images by that occurrence instead of multiplying unrelated rows.
    // The original constraints still witness each path, including duplicates.
    correlated(a, b) {
        const lineage = (id) => {
            const chain = [];
            while (this.projections.has(id)) {
                const link = this.projections.get(id);
                chain.push(link.image);
                id = link.parent;
            }
            chain.reverse();
            return { id, project: (k) => chain.reduce((v, map) => map[v], k) };
        };
        const left = lineage(a), right = lineage(b);
        if (left.id !== right.id) return null;
        const pairs = new Map();
        for (let k = 0; k < this.values[left.id].length; k++) {
            const i = left.project(k), j = right.project(k);
            if (i !== undefined && j !== undefined) pairs.set(i + ',' + j, [i, j]);
        }
        return pairs.values();
    }
    // Compile a local relation once. null = impossible tuple. Reverse evaluation
    // projects surviving tuples back to ALL inputs, including shared ancestors.
    derive(inputs, evaluate, key = JSON.stringify, candidates = null) {
        const ids = [...new Set(inputs)];
        const slots = inputs.map((i) => ids.indexOf(i));
        const tuples = [],
            outputs = [],
            keys = new Map(),
            row = [];
        const build = (depth) => {
            if (depth < ids.length) {
                for (let i = 0; i < this.values[ids[depth]].length; i++) {
                    row[depth] = i;
                    build(depth + 1);
                }
                return;
            }
            if (++this.built > this.tables) throw new Limit('局所関係の上限です。候補を絞ってください。');
            const result = evaluate(...slots.map((k) => this.values[ids[k]][row[k]]));
            if (result === null) return;
            const label = key(result);
            if (!keys.has(label)) keys.set(label, outputs.push(result) - 1);
            tuples.push([...row, keys.get(label)]);
        };
        if (!candidates && ids.length === 2) candidates = this.correlated(...ids);
        if (candidates) {
            // The iterator supplies only tuples compatible with an indexed requirement.
            for (const indices of candidates) {
                indices.forEach((v, i) => (row[i] = v));
                build(ids.length);
            }
        } else if (ids.every((i) => this.values[i].length)) {
            if (ids.reduce((n, i) => n * this.values[i].length, 1) > this.tables - this.built)
                throw new Limit('局所関係の上限です。候補を絞ってください。');
            build(0);
        }
        const out = this.variable(outputs);
        const varying = ids.filter((id) => this.values[id].length > 1);
        if (varying.length === 1) {
            const parent = varying[0], slot = ids.indexOf(parent), image = [];
            for (const t of tuples) image[t[slot]] = t.at(-1);
            this.projections.set(out, { parent, image });
        }
        ids.push(out);
        const indexes = ids.map((_, j) => {
            const map = new Map();
            for (const t of tuples) {
                if (!map.has(t[j])) map.set(t[j], []);
                map.get(t[j]).push(t);
            }
            return map;
        });
        this.constraint(ids, (domains, keep, spend) => {
            const sets = ids.map((id) => domains[id]);
            const support = sets.map(() => new Set());
            let best = 0;
            for (let j = 1; j < ids.length; j++)
                if (
                    sets[j].size / this.values[ids[j]].length <
                    sets[best].size / this.values[ids[best]].length
                )
                    best = j;
            for (const v of sets[best]) {
                const rows = indexes[best].get(v) || [];
                spend(rows.length + 1);
                for (const t of rows) {
                    if (t.every((x, j) => sets[j].has(x))) t.forEach((x, j) => support[j].add(x));
                }
            }
            ids.forEach((id, j) => keep(id, support[j]));
        });
        return out;
    }
    // Equijoin on projected keys, without materialising pairs of dictionary entries.
    equal(a, left, b, right) {
        const ids = [a, b],
            cols = [this.values[a].map(left), this.values[b].map(right)];
        this.constraint(ids, (d, keep, spend) => {
            spend(d[a].size + d[b].size);
            const keys = ids.map((id, j) => new Set(Array.from(d[id], (i) => cols[j][i])));
            ids.forEach((id, j) => keep(id, new Set([...d[id]].filter((i) => keys[1 - j].has(cols[j][i])))));
        });
    }
    different(ids, key = (v) => v) {
        const cols = ids.map((id) => this.values[id].map(key));
        this.constraint(ids, (d, keep, spend) => {
            const fixed = new Map();
            ids.forEach((id, j) => {
                if (d[id].size !== 1) return;
                const k = cols[j][d[id].values().next().value];
                if (fixed.has(k)) keep(id, new Set());
                fixed.set(k, j);
            });
            if (!fixed.size) return;
            ids.forEach((id, j) => {
                if (d[id].size <= 1) return;
                spend(d[id].size);
                keep(id, new Set([...d[id]].filter((i) => !fixed.has(cols[j][i]))));
            });
        });
    }
    solve(emit, { tests = [], cap = 10000, branches = 100000, onDomains } = {}) {
        const matches = [],
            stats = { built: this.built, branches: 0, work: 0, pruned: 0 };
        let reason = '';
        const initial = this.values.map((v) => new Set(v.keys()));
        for (const [id, accepts] of tests)
            initial[id] = new Set([...initial[id]].filter((i) => accepts(this.values[id][i])));
        const spend = (n) => {
            stats.work += n;
            if (stats.work > this.work) throw new Limit('伝播の上限');
        };
        function record(domains) {
            stats.remaining = domains.map((d) => d.size);
            onDomains?.(domains);
        }
        const visit = (domains, pending, root = false) => {
            let empty = domains.some((s) => !s.size);
            const keep = (id, next) => {
                if (next.size === domains[id].size) return;
                stats.pruned += domains[id].size - next.size;
                domains[id] = next;
                if (!next.size) empty = true;
                for (const k of this.links[id]) pending.add(k);
            };
            for (const k of pending) {
                if (empty) break;
                pending.delete(k);
                this.rules[k](domains, keep, spend);
            }
            if (root) record(domains);
            if (empty) return;
            let id = -1;
            domains.forEach((s, i) => {
                if (s.size > 1 && (id < 0 || s.size < domains[id].size)) id = i;
            });
            if (id < 0) {
                if (matches.length >= cap) throw new Limit('列挙の上限');
                const indices = domains.map((s) => s.values().next().value);
                matches.push(
                    emit(
                        indices.map((n, i) => this.values[i][n]),
                        indices,
                    ),
                );
                return;
            }
            for (const i of domains[id]) {
                if (++stats.branches > branches) throw new Limit('分岐の上限');
                const child = domains.slice();
                child[id] = new Set([i]);
                visit(child, new Set(this.links[id]));
            }
        };
        try {
            visit(initial, new Set(this.rules.keys()), true);
        } catch (e) {
            if (!(e instanceof Limit)) throw e;
            reason = e.message;
        }
        return { matches, stopped: !!reason, reason, stats };
    }
}

// The currently selected clues must retain a witness. Each other-answer path
// provides one set of clues, at least one of which must be kept (hitting set).
export function smallest(ids, conflicts, budget = 50000) {
    const sets = [...new Map(conflicts.map((row) => [row.join(','), row])).values()].sort(
        (a, b) => a.length - b.length,
    );
    if (sets.some((s) => !s.length)) throw Error('手がかりを追加して別解を除いてください。');
    let best = ids.slice(),
        steps = 0,
        work = 0,
        exact = true;
    function visit(rows, chosen) {
        if (++steps > budget || (work += rows.length) > 1000000) {
            exact = false;
            return;
        }
        if (!rows.length) {
            if (chosen.length < best.length) best = chosen;
            return;
        }
        if (chosen.length + 1 >= best.length) return;
        for (const id of rows[0]) {
            visit(
                rows.filter((s) => !s.includes(id)),
                [...chosen, id],
            );
            if (!exact) return;
        }
    }
    visit(sets, []);
    return { ids: ids.filter((i) => best.includes(i)), exact, steps };
}
