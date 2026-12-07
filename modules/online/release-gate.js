/** C01: separa la compatibilità online dalla release della cache e dai dati di gioco. */
(function () {
  'use strict';
  // Aumentare per ogni cambio incompatibile; non riusare i numeri, nemmeno in rollback.
  const protocol = 1;
  const policyPath = 'online_control/release';
  const witnessCollection = 'online_write_protocol';
  const context = new WeakMap();
  const rawRefs = new WeakMap();
  const raw = ref => rawRefs.get(ref) || ref;
  const writes = new Set(['set', 'update', 'delete']);
  const unavailable = () => Object.assign(new Error('Impossibile verificare la versione online. Riprova con una connessione attiva.'), {code:'online-release-unavailable'});
  function state(snapshot) {
    const data = snapshot?.data();
    if (!data || !Number.isSafeInteger(data.protocol) || data.protocol < 1 || typeof data.open !== 'boolean') return 'maintenance';
    if (data.protocol !== protocol) return 'update';
    return data.open ? 'ready' : 'maintenance';
  }
  function denied(status) {
    return Object.assign(new Error(status === 'update' ? 'Aggiornamento obbligatorio per giocare online.' :
      'Modalità online in manutenzione. I salvataggi offline restano disponibili.'), {code:'online-release-' + status});
  }
  function getContext(db) {
    if (context.has(db)) return context.get(db);
    let status = null, stop = null, generation = 0, checking = null;
    const observers = new Set();
    function publish(next) {
      if (next === status) return;
      status = next;
      for (const fn of observers) fn(status);
    }
    function check() {
      if (checking) return checking;
      const at = generation;
      checking = Promise.resolve().then(() => db.doc(policyPath).get({source:'server'})).then(snap => {
        if (snap.metadata?.fromCache || snap.metadata?.hasPendingWrites) throw unavailable();
        const value = state(snap);
        if (generation === at) publish(value);
        return value;
      }).finally(() => { checking = null; });
      return checking;
    }
    function observe(fn) {
      observers.add(fn);
      if (!stop) {
        const at = ++generation;
        stop = db.doc(policyPath).onSnapshot({includeMetadataChanges:true}, snap => {
          if (at === generation && !snap.metadata.fromCache && !snap.metadata.hasPendingWrites) publish(state(snap));
        }, () => {
          if (at === generation) publish('unavailable');
        });
      }
      fn(status);
      return () => {
        observers.delete(fn);
        if (!observers.size && stop) { ++generation; stop(); stop = null; status = null; }
      };
    }
    const identity = () => window.fbAuth?.currentUser?.uid;
    function prove(target, uid) {
      if (!uid || identity() !== uid) throw unavailable();
      if (status === 'update' || status === 'maintenance') throw denied(status);
      target.set(db.collection(witnessCollection).doc(uid), {
        protocol, at: firebase.firestore.FieldValue.serverTimestamp()
      });
    }
    function monitor(work) {
      const observed = work.catch(error => {
        if (error?.code === 'permission-denied' || error?.code === 'firestore/permission-denied') {
          // Un diniego può essere dovuto ad altre Rules: non confonderlo con C01.
          check().catch(() => {});
        }
        throw error;
      });
      return window.UniversumUpdater?.track(observed) || observed;
    }
    function mutation(target, method, args) {
      return monitor((async () => {
        const uid = identity();
        const batch = db.batch();
        prove(batch, uid);
        const ref = method === 'add' ? target.doc() : target;
        batch[method === 'add' ? 'set' : method](ref, ...args);
        await batch.commit();
        if (method === 'add') return wrapRef(ref);
      })());
    }
    function wrapRef(target) {
      const proxy = new Proxy(target, {get(ref, key) {
        if (key === 'collection' || key === 'doc' || key === 'withConverter') return (...args) => wrapRef(ref[key](...args));
        if (typeof ref[key] !== 'function') return ref[key];
        if (writes.has(key) || key === 'add') return (...args) => mutation(ref, key, args);
        if (key === 'isEqual') return other => ref.isEqual(raw(other));
        return ref[key].bind(ref);
      }});
      rawRefs.set(proxy, target);
      return proxy;
    }
    function wrapAtomic(target, onWrite, beforeCommit = () => {}) {
      const proxy = new Proxy(target, {get(item, key) {
        if (writes.has(key)) return (ref, ...args) => {
          onWrite(); item[key](raw(ref), ...args); return proxy;
        };
        if (key === 'get') return ref => item.get(raw(ref));
        if (key === 'commit') return () => monitor(Promise.resolve().then(() => { beforeCommit(); return item.commit(); }));
        return typeof item[key] === 'function' ? item[key].bind(item) : item[key];
      }});
      return proxy;
    }
    const facade = new Proxy(db, {get(target, key) {
      if (key === 'collection' || key === 'doc') return (...args) => wrapRef(target[key](...args));
      if (key === 'batch') return () => {
        const batch = target.batch(), uid = identity();
        let proved = false, writeCount = 0;
        return wrapAtomic(batch, () => {
          if (++writeCount > 499) throw Object.assign(new Error('Batch online troppo grande. Nessuna modifica applicata.'), {code:'online-release-batch-limit'});
          if (!proved) { prove(batch, uid); proved = true; }
        }, () => {
          if (proved && identity() !== uid) throw unavailable();
          if (writeCount > 499) throw new Error('Batch online troppo grande.');
        });
      };
      if (key === 'runTransaction') return (callback, ...options) => {
        const uid = identity();
        return monitor(target.runTransaction(tx => {
          let proved = false;
          return callback(wrapAtomic(tx, () => {
            // Conserva tutte le letture prima della prima scrittura; ripeti la prova per ogni retry SDK.
            if (!proved) { prove(tx, uid); proved = true; }
          }));
        }, ...options));
      };
      return typeof target[key] === 'function' ? target[key].bind(target) : target[key];
    }});
    const result = {facade, observe, check};
    context.set(db, result);
    return result;
  }
  window.UniversumOnlineRelease = Object.freeze({
    protocol,
    wrap: db => getContext(db).facade,
    observe: fn => getContext(window.fbDB).observe(fn),
    async requireCurrent() {
      const status = await getContext(window.fbDB).check().catch(() => { throw unavailable(); });
      if (status !== 'ready') throw denied(status);
    }
  });
})();
