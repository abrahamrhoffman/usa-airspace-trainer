"""Build index.html: the page, its styles, fonts and code in one file. The map data stays in data/ and is fetched as it is needed.
Standard library only. Run it after changing anything in src/, fonts/ or data/."""
import base64, json, pathlib

HERE = pathlib.Path(__file__).resolve().parent
FACES = [('B612', 400, 'b612-latin-400-normal'), ('B612', 700, 'b612-latin-700-normal'),
         ('B612 Mono', 400, 'b612-mono-latin-400-normal'), ('B612 Mono', 700, 'b612-mono-latin-700-normal')]


def b64(path):
    return base64.b64encode(path.read_bytes()).decode()


def script(name, text):
    return '<script>\n/* ---- %s ---- */\n%s</script>' % (name, text)


def main():
    page = (HERE / 'src/index.html').read_text(encoding='utf-8')
    fonts = ["@font-face{font-family:'%s';font-weight:%d;font-style:normal;font-display:swap;src:url(data:font/woff2;base64,%s) format('woff2')}"
             % (family, weight, b64(HERE / 'fonts' / (name + '.woff2'))) for family, weight, name in FACES]
    sizes = {str(f.relative_to(HERE / 'data')).replace('\\', '/'): f.stat().st_size for f in sorted((HERE / 'data').glob('*/*'))}
    index = (HERE / 'data/start.json').read_text(encoding='utf-8').replace('</', '<\\/')
    fbo = {key: json.loads((HERE / 'data' / name / 'fbo.json').read_text(encoding='utf-8')) for key, name in (('mi', 'michigan'), ('az', 'arizona'))}
    files = 'SIM.files = %s;   // every data file and its size in bytes\nSIM.index = %s;   // data/start.json\nSIM.fbo = %s;   // data/<state>/fbo.json\n' % (json.dumps(sizes, separators=(',', ':')), index, json.dumps(fbo, separators=(',', ':'), ensure_ascii=False).replace('</', '<\\/'))
    js = sorted((HERE / 'src/js').glob('*.js'))
    parts = [script(js[0].name, js[0].read_text(encoding='utf-8'))]                                    # shared helpers first, then the states, then the engine
    parts += [script('states/' + f.name, f.read_text(encoding='utf-8')) for f in sorted((HERE / 'src/states').glob('*.js'), reverse=True)]
    parts += [script('data index', files)] + [script(f.name, f.read_text(encoding='utf-8')) for f in js[1:]]
    for mark, text in (('/*__FONTS__*/', '\n'.join(fonts)), ('<!--__SCRIPTS__-->', '\n'.join(parts))):
        assert page.count(mark) == 1, mark
        page = page.replace(mark, text)
    (HERE / 'index.html').write_text(page, encoding='utf-8')
    print('index.html %.0f KB, data %.1f MB' % (len(page.encode()) / 1e3, sum(sizes.values()) / 1e6))


if __name__ == '__main__':
    main()
