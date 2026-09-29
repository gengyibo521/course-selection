import { $, api } from './dom-api.js';
import { state } from './state.js';
import { createCatalog } from './catalog.js';
import { createDetail } from './detail.js';
import { createAdmin } from './admin.js';

function toast(message) { const n = document.createElement('div'); n.className = 'notice'; n.textContent = message; document.body.append(n); setTimeout(() => n.remove(), 2600); }
const catalog = createCatalog({ state, toast, openDetail: id => detail.openDetail(id) });
const detail = createDetail({ state, catalog, toast });
const admin = createAdmin({ state, catalog, toast });

$('#search').oninput = () => { clearTimeout(state.searchTimer); state.searchTimer = setTimeout(() => { state.catalogPage = 1; catalog.loadCatalog(); }, 220); };
$('#sort').onchange = () => { state.catalogPage = 1; catalog.loadCatalog(); };
document.querySelectorAll('.category-filter').forEach(button => button.onclick = () => { state.activeCategory = button.dataset.category; state.catalogPage = 1; document.querySelectorAll('.category-filter').forEach(x => x.classList.toggle('active', x === button)); catalog.loadCatalog(); });
document.addEventListener('keydown', e => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); $('#search').focus(); } });
document.querySelectorAll('[data-open="course"]').forEach(x => x.onclick = () => $('#courseDialog').showModal());
$('#detailDialog').addEventListener('click', e => { if (e.target === e.currentTarget || e.target.matches('[data-close]')) e.currentTarget.close(); });
$('#detailDialog').addEventListener('close', () => document.body.classList.remove('dialog-open'));
$('#saveCourse').onclick = async e => { e.preventDefault(); try { const item = await api('/api/courses', { method: 'POST', body: JSON.stringify({ name: $('#newName').value, teacher: $('#newTeacher').value, category: $('#newCategory').value }) }); $('#courseDialog').close(); $('#newName').value = $('#newTeacher').value = ''; $('#newCategory').value = '通识选修课'; toast(item.status === 'approved' ? '课程已发布，欢迎补充课程评价！' : '课程已提交，审核通过后将公开。'); state.catalogPage = 1; catalog.loadCatalog(); } catch (err) { toast(err.message); } };
$('#adminSearch').oninput = () => { clearTimeout(state.adminSearchTimer); state.adminSearchTimer = setTimeout(() => { state.adminPage = 1; admin.render(); }, 180); };
['#adminCategory', '#adminStatus'].forEach(selector => $(selector).onchange = () => { clearTimeout(state.adminSearchTimer); state.adminPage = 1; admin.render(); });
$('#adminClearFilters').onclick = () => { clearTimeout(state.adminSearchTimer); $('#adminSearch').value = ''; $('#adminCategory').value = 'all'; $('#adminStatus').value = 'all'; state.adminPage = 1; admin.render(); };
$('#adminEntry').onclick = () => state.adminToken ? ($('#adminDialog').showModal(), admin.load()) : $('#adminLogin').showModal();
$('#adminLoginButton').onclick = async e => { e.preventDefault(); try { const d = await api('/api/admin/login', { method: 'POST', body: JSON.stringify({ account: $('#adminAccount').value, password: $('#adminPassword').value }) }); state.adminToken = d.token; sessionStorage.setItem('adminToken', state.adminToken); $('#adminPassword').value = ''; $('#adminLogin').close(); $('#adminDialog').showModal(); admin.load(); } catch (err) { toast(err.message); } };
$('#adminLogout').onclick = async () => { try { await api('/api/admin/logout', { method: 'POST', headers: admin.adminHeaders() }); } catch {} state.adminToken = ''; sessionStorage.removeItem('adminToken'); $('#adminDialog').close(); toast('已退出管理员登录。'); };
$('[data-admin-close]').onclick = () => $('#adminDialog').close();
$('#confirmDelete').onclick = admin.executeDelete;
function closeDeleteConfirm() { $('#deleteConfirm').close(); state.pendingDelete = null; }
$('#cancelDelete').onclick = closeDeleteConfirm; $('#cancelDeleteIcon').onclick = closeDeleteConfirm; $('#deleteConfirm').addEventListener('click', e => { if (e.target === e.currentTarget) closeDeleteConfirm(); });
$('#sort').insertAdjacentHTML('afterbegin', '<option value="rating">推荐评分</option>'); $('#sort').value = 'rating';
catalog.loadCatalog();
