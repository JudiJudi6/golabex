globalThis.fetch = () => Promise.reject(new TypeError('Outbound requests are blocked in e2e tests'));
