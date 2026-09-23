import openpyxl, json, re
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
src = next((ROOT / '原始资料').glob('*.xlsx'))
wb=openpyxl.load_workbook(src,data_only=True)
ws=wb['Sheet1']
now='2026-09-22T00:00:00.000Z'
courses=[]
for row in ws.iter_rows(min_row=3, values_only=True):
    name, teacher, legacy, term, questions, _ = (list(row)+[None]*6)[:6]
    if not name or not str(name).strip(): continue
    def split_reviews(text, source):
        if not text or not str(text).strip(): return []
        text=str(text).strip()
        parts=re.split(r'(?m)(?=^\s*\d+\s*[：:.、])',text)
        return [{'id': f'import-{source}-{i+1}', 'content':part.strip(), 'source':source, 'createdAt':now, 'helpful':0} for i,part in enumerate(parts) if part.strip()]
    courses.append({
      'id': f'course-{len(courses)+1}', 'name':str(name).strip(), 'teacher':str(teacher).strip() if teacher else '暂未收录',
      'reviews': split_reviews(legacy,'往期评价')+split_reviews(term,'本学期评价'),
      'questions': [{'id':f'import-q-{len(courses)+1}', 'content':str(questions).strip(), 'answers':[], 'createdAt':now}] if questions and str(questions).strip() else [],
      'createdAt':now, 'imported':True
    })
(ROOT / 'data' / 'courses.json').write_text(json.dumps({'courses':courses}, ensure_ascii=False,indent=2),encoding='utf-8')
print(f'Imported {len(courses)} courses, {sum(len(c["reviews"]) for c in courses)} review entries.')
