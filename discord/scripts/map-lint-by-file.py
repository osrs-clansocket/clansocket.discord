import re, sys

f = None
key = sys.argv[1] if len(sys.argv) > 1 else "nested-template"
for line in open(".lint-reports/last-run.log", encoding="utf-8"):
    s = line.strip()
    m = re.match(r"^[A-Z]:.*\.ts$", s)
    if m:
        f = s.split("\\")[-1]
        continue
    if key in line:
        cols = s[:90]
        print(f"  {f:35} {cols}")
