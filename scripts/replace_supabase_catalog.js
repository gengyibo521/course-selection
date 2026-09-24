// Explicit full replacement: run only when data/courses.json is the source of truth.
// Requires a logged-in Supabase CLI; no service-role key is stored in this project.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { randomUUID } = require('crypto');

const projectRef = 'hfimjntwnfvlhrvxctmd';
const source = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'courses.json'), 'utf8'));
const status = item => ['pending', 'approved', 'hidden'].includes(item.status) ? item.status : 'approved';
const courses = [], reviews = [], questions = [], answers = [];

for (const course of source.courses) {
  courses.push({
    id: course.id, name: course.name, teacher: course.teacher || '暂未收录',
    category: course.category || '通识选修课', status: status(course),
    created_at: course.createdAt, moderated_at: course.moderatedAt || null,
    imported: Boolean(course.imported), initial_score: course.initialScore ?? null
  });
  for (const review of course.reviews || []) reviews.push({
    course_id: course.id, id: review.id, content: review.content,
    source: review.source || '同学评价', status: status(review),
    created_at: review.createdAt, moderated_at: review.moderatedAt || null,
    helpful: review.helpful || 0, overall_rating: review.overallRating ?? null,
    teaching_rating: review.teachingRating ?? null, value_rating: review.valueRating ?? null,
    recommendation: review.recommendation ?? null
  });
  for (const question of course.questions || []) {
    questions.push({ course_id: course.id, id: question.id, content: question.content, created_at: question.createdAt });
    for (const answer of question.answers || []) answers.push({
      course_id: course.id, question_id: question.id, id: answer.id,
      content: answer.content, created_at: answer.createdAt
    });
  }
}

const sourceSql = rows => `convert_from(decode('${Buffer.from(JSON.stringify(rows)).toString('base64')}', 'base64'), 'UTF8')::jsonb`;
const sql = `begin;
-- TRUNCATE and inserts are in one transaction: a failed import rolls back the whole catalogue.
truncate table answers, questions, reviews, courses;
insert into courses (id,name,teacher,category,status,created_at,moderated_at,imported,initial_score)
select * from jsonb_to_recordset(${sourceSql(courses)}) as x
(id text,name text,teacher text,category text,status text,created_at timestamptz,moderated_at timestamptz,imported boolean,initial_score smallint);
insert into reviews (course_id,id,content,source,status,created_at,moderated_at,helpful,overall_rating,teaching_rating,value_rating,recommendation)
select * from jsonb_to_recordset(${sourceSql(reviews)}) as x
(course_id text,id text,content text,source text,status text,created_at timestamptz,moderated_at timestamptz,helpful integer,overall_rating smallint,teaching_rating smallint,value_rating smallint,recommendation smallint);
insert into questions (course_id,id,content,created_at)
select * from jsonb_to_recordset(${sourceSql(questions)}) as x
(course_id text,id text,content text,created_at timestamptz);
${answers.length ? `insert into answers (course_id,question_id,id,content,created_at)
select * from jsonb_to_recordset(${sourceSql(answers)}) as x
(course_id text,question_id text,id text,content text,created_at timestamptz);` : ''}
insert into settings (id,review_required) values ('singleton', ${source.settings?.reviewRequired !== false})
on conflict (id) do update set review_required = excluded.review_required;
do $$ begin
  if (select count(*) from courses) <> ${courses.length}
    or (select count(*) from reviews) <> ${reviews.length}
    or (select count(*) from questions) <> ${questions.length}
    or (select count(*) from answers) <> ${answers.length}
  then raise exception 'Catalogue row count mismatch; rolling back'; end if;
end $$;
commit;
select (select count(*) from courses) as courses,
  (select count(*) from reviews) as reviews,
  (select count(*) from questions) as questions,
  (select count(*) from answers) as answers,
  (select count(*) from courses where initial_score is not null) as initial_scores,
  (select review_required from settings where id='singleton') as review_required;
`;

console.log(`准备全量替换：${courses.length} 门课程、${reviews.length} 条评价、${questions.length} 个问题、${answers.length} 条回答；${courses.filter(c => c.initial_score != null).length} 门初始评分。`);
if (process.argv[2] !== '--execute') {
  console.log('仅检查数据。执行同步请添加 --execute。');
} else {
  const file = path.join(os.tmpdir(), `course-catalog-${randomUUID()}.sql`);
  try {
    fs.writeFileSync(file, sql, { mode: 0o600 });
    const result = spawnSync('npx', ['supabase', 'db', 'query', '--linked', '--project-ref', projectRef, '--file', file], {
      stdio: 'inherit', shell: process.platform === 'win32'
    });
    if (result.error) throw result.error;
    if (result.status !== 0) process.exitCode = result.status || 1;
  } finally {
    fs.unlinkSync(file);
  }
}
