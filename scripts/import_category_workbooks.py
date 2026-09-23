"""Merge category workbooks into the live course database without replacing it.

The legacy import_excel.py intentionally replaces all data; use this script for
subsequent category imports so existing courses, reviews, and discussions remain.
"""
import json
import re
import shutil
import uuid
from datetime import datetime, timezone
from pathlib import Path

import openpyxl


ROOT = Path(__file__).resolve().parents[1]
DATA_FILE = ROOT / 'data' / 'courses.json'
WORKBOOKS = {
    '计算机.xlsx': '计算机公共课',
    '体育课.xlsx': '体育课',
    '英语公共课.xlsx': '英语公共课',
}
SOURCES_DIR = ROOT / '原始资料'


def text(value, default=''):
    value = str(value).strip() if value is not None else ''
    return value or default


def reviews_from(value, source, now):
    if not text(value):
        return []
    parts = re.split(r'(?m)(?=^\s*\d+\s*[：:.、])', text(value))
    return [
        {
            'id': str(uuid.uuid4()), 'content': part.strip(), 'source': source,
            'createdAt': now, 'helpful': 0, 'status': 'approved',
        }
        for part in parts if part.strip()
    ]


def main():
    db = json.loads(DATA_FILE.read_text(encoding='utf-8'))
    backup = DATA_FILE.with_name(f'courses.before-category-import-{datetime.now():%Y%m%d-%H%M%S}.json')
    shutil.copy2(DATA_FILE, backup)
    now = datetime.now(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z')
    existing = {
        (text(c.get('name')), text(c.get('teacher'), '暂未收录'), text(c.get('category'), '通识选修课')): c
        for c in db['courses']
    }
    report = {}

    for filename, category in WORKBOOKS.items():
        source = SOURCES_DIR / filename
        if not source.exists():
            raise FileNotFoundError(f'找不到导入文件：{source}')
        book = openpyxl.load_workbook(source, data_only=True, read_only=True)
        if 'Sheet1' not in book.sheetnames:
            raise ValueError(f'{filename} 中没有 Sheet1')
        added = merged = review_count = question_count = 0
        for row in book['Sheet1'].iter_rows(min_row=3, values_only=True):
            name, teacher, legacy, term, question, *_ = list(row) + [None] * 5
            name, teacher = text(name), text(teacher, '暂未收录')
            if not name:
                continue
            key = (name, teacher, category)
            reviews = reviews_from(legacy, '往期评价', now) + reviews_from(term, '本学期评价', now)
            questions = []
            if text(question):
                questions.append({
                    'id': str(uuid.uuid4()), 'content': text(question), 'answers': [],
                    'createdAt': now,
                })
            if key in existing:
                course = existing[key]
                course.setdefault('reviews', []).extend(reviews)
                course.setdefault('questions', []).extend(questions)
                merged += 1
                review_count += len(reviews)
                question_count += len(questions)
                continue
            course = {
                'id': str(uuid.uuid4()), 'name': name, 'teacher': teacher, 'category': category,
                'reviews': reviews, 'questions': questions, 'status': 'approved',
                'createdAt': now, 'imported': True,
            }
            db['courses'].append(course)
            existing[key] = course
            added += 1
            review_count += len(reviews)
            question_count += len(questions)
        book.close()
        report[category] = {'coursesAdded': added, 'duplicateRowsMerged': merged, 'reviewsAdded': review_count, 'questionsAdded': question_count}

    DATA_FILE.write_text(json.dumps(db, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(json.dumps({'backup': str(backup), 'imported': report, 'totalCourses': len(db['courses'])}, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
