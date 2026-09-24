-- 在 Supabase 控制台的 SQL Editor 中完整执行一次。
create table if not exists courses (
  id text primary key, name text not null, teacher text not null default '暂未收录',
  category text not null default '通识选修课' check (category in ('通识选修课', '体育课', '计算机公共课', '英语公共课')),
  status text not null default 'pending' check (status in ('pending', 'approved', 'hidden')),
  created_at timestamptz not null default now(), moderated_at timestamptz, imported boolean not null default false
);
create table if not exists reviews (
  course_id text not null references courses(id) on delete cascade, id text not null, content text not null,
  source text not null default '同学新评价', status text not null default 'pending' check (status in ('pending', 'approved', 'hidden')),
  created_at timestamptz not null default now(), moderated_at timestamptz, helpful integer not null default 0,
  primary key (course_id, id)
);
alter table courses add column if not exists initial_score smallint check (initial_score between 0 and 100);
alter table reviews add column if not exists overall_rating smallint check (overall_rating between 1 and 5);
alter table reviews add column if not exists teaching_rating smallint check (teaching_rating between 1 and 5);
alter table reviews add column if not exists value_rating smallint check (value_rating between 1 and 5);
alter table reviews add column if not exists recommendation smallint check (recommendation between 1 and 5);
create table if not exists questions (
  course_id text not null references courses(id) on delete cascade, id text not null, content text not null,
  created_at timestamptz not null default now(), primary key (course_id, id)
);
create table if not exists answers (
  course_id text not null, question_id text not null, id text not null, content text not null,
  created_at timestamptz not null default now(), primary key (course_id, question_id, id),
  foreign key (course_id, question_id) references questions(course_id, id) on delete cascade
);
create table if not exists settings (id text primary key, review_required boolean not null default true);
insert into settings (id, review_required) values ('singleton', true) on conflict (id) do nothing;

-- 数据库访问由服务端（Supabase Edge Function / Vercel API）的 Service Role Key 完成，客户端不直接访问这些表。
alter table courses enable row level security;
alter table reviews enable row level security;
alter table questions enable row level security;
alter table answers enable row level security;
alter table settings enable row level security;
