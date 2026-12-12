# 国考 · 江西省考 每日二十题

公网页面：**https://142857110823.github.io/gongkao-daily/**

每天 20:00 自动生成一套新题并推送更新：行测 19 题（常识 5、言语 4、数量 3、判断 4、资料 3）＋申论小题 1 题，难度只取“偏难”和“难”，全部为当日联网检索后的原创命制。

## 目录

```
index.html                 页面骨架（静态，GitHub Pages 直接托管）
assets/style.css|app.js    样式与交互（答题、计分、错题本、计时器）
data/index.json            首页索引：日期、标题、题量、难数
data/days/YYYY-MM-DD.json  一天的完整题目（唯一内容来源）
data/mistakes.json         错题账本（跨天保留）
tools/check_day.py         质量闸门：20 题、模块配比、难度、信源、7 天去重
```

## 每日生成流程（自动化任务照此执行）

1. **读历史**：读 `data/index.json` 与最近 7 天的 `data/days/*.json`，列出已用过的考点（`topic`），新题不得与其重复。
2. **读错题**：读 `data/mistakes.json`，挑 2–3 个错题考点，用变式题回炉（换材料、换问法，不换考点）。
3. **联网检索 ≥ 10 次**：时政（会议、政策文件）、江西省情、数据（统计局/发改委/央行）、法律新规、科技成就、国考与江西省考真题风格，逐条记下来源链接。
4. **命题**：19 道行测 + 1 道申论。每题必须写 `trap`（本题陷阱）、`analysis`（逐项为什么对/错）、`refs`（可核查链接）。
5. **自检**：`python tools/check_day.py YYYY-MM-DD`，必须输出 `PASS`。
6. **更新索引**：把新的一天插到 `data/index.json` 的 `days` 首位，更新 `updated`、`total`。
7. **推送**：`git add -A && git commit -m "daily: YYYY-MM-DD" && git push`。
8. **验证**：等 30–60 秒后请求页面地址，确认 HTTP 200 且能看到当天日期。

## 题目 JSON 字段

```jsonc
{
  "id": "YYYYMMDD-01",          // 唯一
  "module": "常识判断",          // 六选一
  "type": "判断正误",
  "topic": "中央经济工作会议·宏观政策",  // 7 天内不得重复
  "difficulty": "偏难",          // 偏难 | 难
  "exam": "国考",               // 国考 | 江西省考 | 国考·江西省考
  "material": { "title": "", "body": [""], "table": { "head": [], "rows": [[]], "note": "" } },
  "stem": "题干",
  "options": [{ "key": "A", "text": "" }],   // 申论无此项
  "answer": "B",                              // 申论无此项
  "explain": "核心解析（≥40 字）",
  "analysis": ["A 错在…", "B 正确…"],
  "trap": "这题坑在哪",
  "refs": [{ "label": "来源名", "url": "https://…" }],
  "requirement": "不超过 250 字",              // 仅申论
  "points": ["参考要点"]                        // 仅申论
}
```

## 错题账本

```jsonc
{ "date": "2026-12-12", "id": "20261212-14", "module": "判断推理",
  "topic": "智能排产与能耗", "trap": "…", "times": 1, "last": "2026-12-12" }
```

页面上的“记入错题本”只存在浏览器本地；需要长期保留时，导出清单贴回对话，由任务追加进 `data/mistakes.json` 并推送。

## 本地预览

```bash
python -m http.server 8080
# 打开 http://localhost:8080
```

页面用 `fetch` 读 `data/`，必须经 HTTP 打开，直接双击 `index.html` 会被浏览器拦截。

## 说明

题目为个人备考练习材料，原创命制，不代表任何官方命题；引用数据与政策表述均标注来源，以原发布单位为准。
