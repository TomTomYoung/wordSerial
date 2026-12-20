/**
 * @fileoverview Registry for managing Bag instances.
 * @summary Singleton registry to store, retrieve, and manage Bags.
 * @description
 * Acts as the in-memory database for the application. Handles CRUD operations
 * for Bags, including serialization and snapshot restoration.
 *
 * @module domain/models/registry
 * @requires domain/models/bag
 * @exports BagRegistry, REG
 */

import { Bag, setNextId, getNextId } from './bag.js';

export class BagRegistry {
    constructor() {
        this._bags = [];
        this._listeners = new Set();
    }

    on(event, cb) {
        if (event === 'change') this._listeners.add(cb);
    }

    off(event, cb) {
        if (event === 'change') this._listeners.delete(cb);
    }

    notify() {
        for (const cb of this._listeners) cb();
    }

    add(b) {
        this._bags.push(b);
        this.notify();
        return b.id;
    }

    get(id) { return this._bags.find(x => x.id === Number(id)); }
    all() { return this._bags.slice(); }
    indexOf(id) { return this._bags.findIndex(x => x.id === Number(id)); }

    remove(id) {
        const idx = this.indexOf(id);
        if (idx < 0) return false;
        this._bags.splice(idx, 1);
        this.notify();
        return true;
    }

    clone(id, nameSuffix = ' copy') {
        const src = this.get(id);
        if (!src) return null;
        const clonedMeta = Object.assign({}, src.meta, {
            cloned_from: src.id,
            cloned_op: src.meta?.op || null,
            op: 'clone',
            src: src.id
        });
        delete clonedMeta.recipe;
        delete clonedMeta.reapply_status;
        delete clonedMeta.reapply_error;
        const clone = new Bag(`${src.name}${nameSuffix}`, Array.from(src.items), clonedMeta);
        this.add(clone); // add calls notify
        return clone;
    }

    moveRelative(sourceId, targetId, placeBefore = false) {
        const fromIdx = this.indexOf(sourceId);
        const targetIdx = this.indexOf(targetId);
        if (fromIdx < 0 || targetIdx < 0 || sourceId === targetId) return false;
        const [bag] = this._bags.splice(fromIdx, 1);
        let insertIdx = this.indexOf(targetId);
        if (insertIdx < 0) return false;
        if (!placeBefore) insertIdx += 1;
        this._bags.splice(insertIdx, 0, bag);
        this.notify();
        return true;
    }

    choices() {
        return this._bags
            .filter(b => b.status !== 'processing')
            .map(b => ({
                label: b.label(),
                value: String(b.id)
            }));
    }

    // A ready set is replaced on edit and replay. Reuse its array across undo frames.
    serialize(cache = null) {
        function itemsFor(items) {
            if (!cache) return Array.from(items);
            if (!cache.has(items)) cache.set(items, Array.from(items));
            return cache.get(items);
        }
        return {
            nextId: getNextId(),
            bags: this._bags.filter(b => b.status === 'ready').map(b => ({
                id: b.id,
                name: b.name,
                items: itemsFor(b.items),
                meta: Object.assign({}, b.meta)
            }))
        };
    }

    restore(snapshot) {
        if (!snapshot || Array.isArray(snapshot)) {
            // Handle empty init or raw array (though raw array shouldn't happen with correct logic, but safe to handle)
            this._bags = [];
            setNextId(1);
            this.notify();
            return;
        }

        if (!snapshot.bags) {
            this._bags = [];
            setNextId(1);
            this.notify();
            return;
        }

        this._bags = snapshot.bags.map(data => {
            const bag = new Bag(data.name, data.items, data.meta, data.id);
            // Ensure internal size reflects items size if meta mismatch
            bag.meta.size = bag.items.size;
            return bag;
        });
        setNextId(snapshot.nextId || (Math.max(0, ...snapshot.bags.map(b => b.id)) + 1));
        this.notify();
    }
}

export const REG = new BagRegistry();
