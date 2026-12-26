importScripts('engine.js', 'bots.js');
onmessage = e => { const { id, c, opt } = e.data; postMessage({ id, o: CBots.simulate(CB.clean(c), opt) }); };
