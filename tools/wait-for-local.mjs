const urls = ['http://127.0.0.1:3001/health', 'http://127.0.0.1:3000/account', 'http://127.0.0.1:3003/__mock/health'];
const deadline = Date.now() + 90_000;
const pending = new Set(urls);
while (pending.size && Date.now() < deadline) {
  await Promise.all([...pending].map(async url => {
    try { const response = await fetch(url, { signal: AbortSignal.timeout(3000) }); if (response.ok) pending.delete(url); } catch { /* Services may still be booting. */ }
  }));
  if (pending.size) await new Promise(resolve => setTimeout(resolve, 500));
}
if (pending.size) throw new Error(`Local services did not become ready: ${[...pending].join(', ')}`);
console.log('Local API, storefront and mock payment gateway are ready for integration tests.');
