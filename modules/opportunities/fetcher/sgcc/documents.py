"""Read document text without opening Office, following links or writing input files."""
import re
import subprocess
import tempfile
import time


def document_text(data: bytes, pdf: bool, deadline: float) -> tuple[str, bool]:

    def run(command, source):
        # Bound each decoder's time, memory, and output. No inherited worker secrets.
        with tempfile.TemporaryFile() as out:
            try:
                seconds = deadline - time.monotonic()
                if seconds <= 0:
                    raise ValueError('文档解码超时')
                proc = subprocess.run(['prlimit', '--as=536870912', '--cpu=12', '--fsize=12582912', '--', *command],
                                      input=source, stdout=out, stderr=subprocess.DEVNULL, timeout=seconds,
                                      env={'PATH': '/usr/bin:/bin', 'LANG': 'C.UTF-8', 'OMP_THREAD_LIMIT': '1'})
            except (OSError, subprocess.TimeoutExpired) as exc:
                raise ValueError('文档解码不可用或超时') from exc
            if proc.returncode:
                raise ValueError('文档无法安全解码')
            out.seek(0)
            return out.read()

    if not pdf:
        text = run(['antiword', '-m', 'UTF-8.txt', '-'], data).decode().strip()
        if not text:
            raise ValueError('Word 文档没有可读取的正文')
        return text, False
    content = run(['pdftotext', '-enc', 'UTF-8', '-', '-'], data).decode().removesuffix('\f')
    pages = content.split('\f')
    scans = [i for i, text in enumerate(pages) if not re.search(r'[\u3400-\u9fffA-Za-z]{2}', text)]
    if len(scans) > 40:
        raise ValueError('扫描页超过单份文件识别上限')
    for i in scans:
        page = str(i + 1)
        image = run(['pdftoppm', '-f', page, '-l', page, '-singlefile', '-scale-to', '1400' if len(scans) > 8 else '2100', '-gray', '-'], data)
        if image.startswith(b'P5') and image.count(b'\xff') > len(image) * .99998:
            continue  # blank reverse of a scanned page
        text = run(['tesseract', 'stdin', 'stdout', '-l', 'chi_sim'], image).decode()
        if not re.search(r'[\u3400-\u9fffA-Za-z]', text):
            raise ValueError('扫描页未能识别文字')
        pages[i] = text
    result = '\n'.join(pages).strip()
    if not result:
        raise ValueError('PDF 没有可读取的文字')
    return result, bool(scans)
