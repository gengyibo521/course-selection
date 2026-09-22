const baseUrl = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

function configured() {
  return Boolean(baseUrl && serviceKey);
}

async function request(path, options = {}) {
  if (!configured()) throw new Error('服务尚未配置数据库');
  const body = options.body === undefined ? undefined : JSON.stringify(options.body);
  const response = await fetch(`${baseUrl}/rest/v1/${path}`, {
    method: options.method || 'GET',
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      Accept: 'application/json',
      ...(body ? { 'Content-Type': 'application/json', Prefer: options.prefer || 'return=representation' } : {}),
      ...(options.headers || {})
    },
    body
  });
  const raw = await response.text();
  let data;
  try { data = raw ? JSON.parse(raw) : null; } catch { data = raw; }
  if (!response.ok) throw new Error(data?.message || data?.hint || `数据库请求失败（${response.status}）`);
  return data;
}

const list = (table, query = '') => request(`${table}?${query}`);
async function listAll(table, query = '') {
  const rows = [];
  const pageSize = 1000;
  for (let start = 0; ; start += pageSize) {
    const page = await request(`${table}?${query}`, { headers: { Range: `${start}-${start + pageSize - 1}` } });
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
}
const insert = (table, value) => request(table, { method: 'POST', body: value });
const update = (table, query, value) => request(`${table}?${query}`, { method: 'PATCH', body: value });
const remove = (table, query) => request(`${table}?${query}`, { method: 'DELETE', headers: { Prefer: 'return=representation' } });

module.exports = { configured, request, list, listAll, insert, update, remove };
