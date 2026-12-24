// Node'da MemoryStore ve assert.deepEqual, Edge'de openStore ve JSON karşılaştırması ile çalışır.
export async function storeContract(s, eq) {
  const a = await s.append('card', { w: 'a', ok: true }, 1);
  const b = await s.append('card', { w: 'b', ok: true }, 2);
  eq([a.n, b.n, b.id], [1, 2, `${b.dev}-2`]);
  eq((await s.own(1)).map((e) => e.id), [b.id]);

  const far = { ...a, id: 'x-1', dev: 'x' };
  eq([await s.addRemote([a, far]), await s.addRemote([far])], [1, 0]);
  eq((await s.all()).map((e) => e.id).sort(), [a.id, b.id, 'x-1'].sort());
  eq((await s.own(0)).map((e) => e.id), [a.id, b.id]);

  eq(await s.meta('yok'), undefined);
  await s.setMeta('cursor', { since: 4 });
  eq(await s.meta('cursor'), { since: 4 });

  await s.putBlob('r1', new Blob(['12345']));
  eq((await s.getBlob('r1')).size, 5);
  eq(await s.getBlob('yok'), undefined);
}
