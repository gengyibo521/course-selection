const { addRatings } = require('../../lib/rating');
const { categories: COURSE_CATEGORIES } = require('./config');
const { clean, statusOf } = require('./http-utils');
function reviewRequired(db) { return db.settings?.reviewRequired !== false; }
function publicCourses(db, params = {}) {
  const page = Math.max(1, Number.parseInt(params.page, 10) || 1), pageSize = Math.min(500, Math.max(6, Number.parseInt(params.pageSize, 10) || 12));
  const category = COURSE_CATEGORIES.includes(params.category) ? params.category : 'all', query = clean(params.search, 100).toLowerCase(), sort = ['rating', 'reviews', 'name', 'new'].includes(params.sort) ? params.sort : 'rating';
  const approved = addRatings(db.courses.filter(c => statusOf(c) === 'approved').map(c => ({ ...c, reviews: (c.reviews || []).filter(r => statusOf(r) === 'approved') })));
  const categoryCounts = Object.fromEntries(COURSE_CATEGORIES.map(name => [name, approved.filter(c => (c.category || '通识选修课') === name).length]));
  let filtered = approved.filter(c => category === 'all' || (c.category || '通识选修课') === category);
  if (query) filtered = filtered.filter(c => `${c.name} ${c.teacher} ${c.category || '通识选修课'} ${c.reviews.map(r => r.content).join(' ')}`.toLowerCase().includes(query));
  if (sort === 'rating') filtered.sort((a, b) => (b.rating.score ?? -1) - (a.rating.score ?? -1) || b.rating.count - a.rating.count);
  if (sort === 'reviews') filtered.sort((a, b) => b.reviews.length - a.reviews.length);
  if (sort === 'name') filtered.sort((a, b) => a.name.localeCompare(b.name, 'zh'));
  if (sort === 'new') filtered.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const total = filtered.length, totalPages = Math.max(1, Math.ceil(total / pageSize)), safePage = Math.min(page, totalPages);
  return { courses: filtered.slice((safePage - 1) * pageSize, safePage * pageSize), pagination: { page: safePage, pageSize, total, totalPages }, stats: { totalCourses: approved.length, totalReviews: approved.reduce((n, c) => n + c.reviews.length, 0), categoryCounts } };
}
function dashboard(db) { return { courses: db.courses, settings: { reviewRequired: reviewRequired(db) }, summary: { pendingCourses: db.courses.filter(c => statusOf(c) === 'pending').length, pendingReviews: db.courses.reduce((n, c) => n + (c.reviews || []).filter(r => statusOf(r) === 'pending').length, 0) } }; }
function approvedCourse(db, id) { return addRatings(db.courses.filter(c => statusOf(c) === 'approved').map(c => ({ ...c, reviews: (c.reviews || []).filter(r => statusOf(r) === 'approved') }))).find(c => c.id === id); }
module.exports = { reviewRequired, publicCourses, dashboard, approvedCourse };
