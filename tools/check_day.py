#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""每日题目的质量闸门。

用法：
    python tools/check_day.py                # 校验最新一天
    python tools/check_day.py 2026-12-13     # 校验指定一天
    python tools/check_day.py --all          # 校验全部

任一硬性指标不达标即以退出码 1 结束，每日任务必须看到 "PASS" 才允许推送。
"""
import json
import os
import re
import sys
from collections import Counter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DAYS_DIR = os.path.join(ROOT, 'data', 'days')
INDEX = os.path.join(ROOT, 'data', 'index.json')

MODULES = ['常识判断', '言语理解', '数量关系', '判断推理', '资料分析', '申论']
DIFFS = {'偏难', '难'}
NEED = {'id', 'module', 'type', 'topic', 'difficulty', 'exam', 'stem'}

try:  # Windows 控制台默认 GBK，统一成 UTF-8 避免中文与符号报错
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    sys.stderr.reconfigure(encoding='utf-8', errors='replace')
except Exception:  # noqa: BLE001
    pass

errors = []
warnings = []


def err(msg):
    errors.append(msg)


def warn(msg):
    warnings.append(msg)


def load(path):
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def day_files():
    if not os.path.isdir(DAYS_DIR):
        return []
    return sorted(f for f in os.listdir(DAYS_DIR) if f.endswith('.json'))


def norm_topic(t):
    return ''.join(ch for ch in (t or '') if ch.isalnum())


def check_day(date):
    path = os.path.join(DAYS_DIR, date + '.json')
    if not os.path.exists(path):
        err('%s: 文件不存在' % path)
        return None
    try:
        day = load(path)
    except Exception as exc:  # noqa: BLE001
        err('%s: JSON 解析失败 %s' % (path, exc))
        return None

    if day.get('date') != date:
        err('%s: date 字段为 %r，与文件名不一致' % (date, day.get('date')))
    if int(day.get('search_count') or 0) < 10:
        err('%s: search_count=%r，少于 10 次联网检索' % (date, day.get('search_count')))

    qs = day.get('questions') or []
    if len(qs) != 20:
        err('%s: 题量 %d，应为 20' % (date, len(qs)))

    ids, topics = set(), []
    for i, q in enumerate(qs, 1):
        tag = '%s 第%d题(%s)' % (date, i, q.get('id', '无id'))
        missing = NEED - set(q)
        if missing:
            err('%s: 缺字段 %s' % (tag, ','.join(sorted(missing))))
            continue
        if q['id'] in ids:
            err('%s: id 重复' % tag)
        ids.add(q['id'])
        if q['module'] not in MODULES:
            err('%s: module=%r 不在 %s' % (tag, q['module'], MODULES))
        if q['difficulty'] not in DIFFS:
            err('%s: difficulty=%r，只能是 偏难/难' % (tag, q['difficulty']))
        if not q.get('refs'):
            err('%s: 缺 refs 信源链接' % tag)
        elif not all(r.get('url', '').startswith('http') for r in q['refs']):
            err('%s: refs 中有非法链接' % tag)
        if not (q.get('trap') or '').strip():
            err('%s: 缺 trap（本题陷阱说明）' % tag)
        topics.append(norm_topic(q.get('topic')))

        if q['module'] == '申论':
            if not (q.get('points') or []):
                err('%s: 申论缺 points（参考要点）' % tag)
            if q.get('options'):
                err('%s: 申论不应有 options' % tag)
            if not q.get('requirement'):
                err('%s: 申论缺 requirement（作答要求）' % tag)
            continue

        opts = q.get('options') or []
        keys = [o.get('key') for o in opts]
        if keys != ['A', 'B', 'C', 'D']:
            err('%s: 选项应为 A/B/C/D，实为 %s' % (tag, keys))
        if q.get('answer') not in keys:
            err('%s: answer=%r 不在选项中' % (tag, q.get('answer')))
        if len(q.get('explain') or '') < 40:
            warn('%s: 解析偏短（<40字）' % tag)
        if len(q.get('analysis') or []) < 3:
            warn('%s: 逐项解析少于 3 条' % tag)
        texts = [o.get('text', '') for o in opts]
        if len(set(texts)) != 4:
            err('%s: 选项文本重复' % tag)
        circled = re.compile(r'^[①②③④⑤⑥⑦⑧⑨⑩]+$')
        if any(len(t) < 2 and not circled.match(t) for t in texts):
            err('%s: 选项文本过短' % tag)

    # 模块配比：19 行测 + 1 申论
    cnt = Counter(q['module'] for q in qs if q.get('module'))
    expect = {'常识判断': 5, '言语理解': 4, '数量关系': 3, '判断推理': 4, '资料分析': 3, '申论': 1}
    for m, n in expect.items():
        if cnt.get(m, 0) != n:
            err('%s: 模块“%s”应为 %d 题，实为 %d 题' % (date, m, n, cnt.get(m, 0)))

    # 答案分布不能一边倒
    letters = Counter(q['answer'] for q in qs if q.get('answer'))
    if letters:
        top = max(letters.values())
        if top > 9:
            warn('%s: 答案分布偏集中 %s' % (date, dict(letters)))

    # 难度必须两种都有
    if len(set(q['difficulty'] for q in qs if q.get('difficulty'))) < 2:
        err('%s: 难度只有一种，应同时包含 偏难 与 难' % date)

    # 与近 7 天考点去重
    for other in day_files():
        od = other[:-5]
        if od == date or not _within(od, date, 7):
            continue
        try:
            prev = load(os.path.join(DAYS_DIR, other))
        except Exception:  # noqa: BLE001
            continue
        prev_topics = {norm_topic(q.get('topic')) for q in (prev.get('questions') or [])}
        dup = prev_topics & set(topics)
        if dup:
            err('%s: 与 %s 考点重复 %s' % (date, od, '、'.join(sorted(dup))))

    return day


def _within(a, b, days):
    import datetime as dt
    try:
        da = dt.date.fromisoformat(a)
        db = dt.date.fromisoformat(b)
    except ValueError:
        return False
    return abs((db - da).days) <= days


def report(date, day):
    qs = day.get('questions') or []
    print('=' * 60)
    print('%s  %s' % (date, day.get('title', '')))
    print('题量 %d · 检索 %s 次 · 抓取 %s 篇' % (len(qs), day.get('search_count'), day.get('fetch_count', '-')))
    print('模块：' + ' / '.join('%s %d' % (m, sum(1 for q in qs if q.get('module') == m)) for m in MODULES))
    print('难度：' + ' / '.join('%s %d' % (d, sum(1 for q in qs if q.get('difficulty') == d)) for d in ['偏难', '难']))
    ans = Counter(q.get('answer') for q in qs if q.get('answer'))
    print('答案：' + ' '.join('%s%d' % (k, ans[k]) for k in 'ABCD' if ans.get(k)))
    print('=' * 60)


def main(argv):
    args = [a for a in argv[1:] if not a.startswith('-')]
    all_flag = '--all' in argv

    if all_flag:
        dates = [f[:-5] for f in day_files()]
    elif args:
        dates = [args[0]]
    else:
        files = day_files()
        if not files:
            print('FAIL 没有找到任何题目文件')
            return 1
        dates = [files[-1][:-5]]

    for d in dates:
        day = check_day(d)
        if day:
            report(d, day)

    if warnings:
        print('\n提醒：')
        for w in warnings:
            print('  · ' + w)
    if errors:
        print('\nFAIL（%d 项）' % len(errors))
        for e in errors:
            print('  [x] ' + e)
        return 1
    print('\nPASS 全部硬性指标通过')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))
