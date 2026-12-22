# 화면에 쓰는 글자만 남긴 Pretendard (SIL OFL 1.1).  build-font.sh <PretendardVariable.woff2> <글자 목록.txt> <출력 폴더>
set -e; t=$(mktemp -d); pyftsubset "$1" --text-file="$2" --flavor=woff2 --layout-features='*' --output-file="$t/f.woff2"
printf '(self.ASSETS=self.ASSETS||{}).font="%s";\n' "$(base64 -w0 "$t/f.woff2")" > "$3/font.js"; ls -la "$3/font.js"
