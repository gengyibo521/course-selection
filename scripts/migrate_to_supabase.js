/* Usage (PowerShell):
   $env:SUPABASE_URL='https://YOUR_PROJECT.supabase.co'
   $env:SUPABASE_SERVICE_ROLE_KEY='YOUR_SERVICE_ROLE_KEY'
   node scripts/migrate_to_supabase.js
*/
const fs = require('fs');
const path = require('path');
const db = require('../lib/supabase');

const source = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'courses.json'), 'utf8'));
const chunk = (items, size = 100) => Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, i * size + size));
const status = item => ['pending', 'approved', 'hidden'].includes(item?.status) ? item.status : 'approved';

async function insertMany(table, rows) {
  for (const group of chunk(rows)) await db.request(table, { method: 'POST', body: group, prefer: 'resolution=merge-duplicates,return=minimal' });
}

async function main() {
  if (!db.configured()) throw new Error('请先设置 SUPABASE_URL 和 SUPABASE_SERVICE_ROLE_KEY 环境变量');
  const courses = [], reviews = [], questions = [], answers = [];
  for (const course of source.courses || []) {
    courses.push({ id: course.id, name: course.name, teacher: course.teacher || '暂未收录', category: course.category || '通识选修课', status: status(course), created_at: course.createdAt || new Date().toISOString(), moderated_at: course.moderatedAt || null, imported: Boolean(course.imported), ...(course.initialScore == null ? {} : { initial_score: course.initialScore }) });
    for (const review of course.reviews || []) reviews.push({ course_id: course.id, id: review.id, content: review.content, source: review.source || '同学评价', status: status(review), created_at: review.createdAt || new Date().toISOString(), moderated_at: review.moderatedAt || null, helpful: review.helpful || 0, overall_rating: review.overallRating || null, teaching_rating: review.teachingRating || null, value_rating: review.valueRating || null, recommendation: review.recommendation || null });
    for (const question of course.questions || []) {
      questions.push({ course_id: course.id, id: question.id, content: question.content, created_at: question.createdAt || new Date().toISOString() });
      for (const answer of question.answers || []) answers.push({ course_id: course.id, question_id: question.id, id: answer.id, content: answer.content, created_at: answer.createdAt || new Date().toISOString() });
    }
  }
  await insertMany('courses', courses); await insertMany('reviews', reviews); await insertMany('questions', questions); await insertMany('answers', answers);
  if (typeof source.settings?.reviewRequired === 'boolean') await db.update('settings', 'id=eq.singleton', { review_required: source.settings.reviewRequired });
  console.log(`迁移完成：${courses.length} 门课程、${reviews.length} 条评价、${questions.length} 个问题、${answers.length} 条回答。`);
}
main().catch(error => { console.error(`迁移失败：${error.message}`); process.exitCode = 1; });
