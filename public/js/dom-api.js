export const $ = selector => document.querySelector(selector);
export const esc = value => String(value || '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
export async function api(url, opts = {}) { const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) }; const response = await fetch(url, { ...opts, headers }); const data = await response.json(); if (!response.ok) throw Error(data.error || '操作未成功'); return data; }
