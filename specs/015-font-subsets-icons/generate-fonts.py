"""Regenerate the four checked-in Conduit Sans faces, never during an app build."""
from itertools import groupby
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

fonts = Path(__file__).resolve().parents[2] / 'apps/realworld/public/fonts'
german = set(map(ord, 'ÄÖÜäöüß'))
license_text = (fonts / 'OFL.txt').read_text(encoding='utf-8')


def unicode_range(points):
    ranges = []
    for _, group in groupby(enumerate(sorted(points)), lambda item: item[1] - item[0]):
        run = [point for _, point in group]
        ranges.append(f'U+{run[0]:04X}' + (f'-{run[-1]:04X}' if len(run) > 1 else ''))
    return ','.join(ranges)


for weight, style in [(400, 'Regular'), (700, 'Bold')]:
    original = fonts / f'source-sans-pro-{weight}.woff2'
    coverage = set(TTFont(original).getBestCmap())
    assert len(coverage) == 231 and german <= coverage
    for group, points in [('Basic', coverage - german), ('DE', german)]:
        font = TTFont(original, recalcTimestamp=False)
        options = subset.Options()
        options.name_IDs = ['*']
        subsetter = subset.Subsetter(options)
        subsetter.populate(unicodes=points)
        subsetter.subset(font)
        # Adobe reserves “Source”. Keep the original copyright (ID 0) and license URL.
        ps_name = f'ConduitSans-{style}{group}'
        names = {
            1: 'Conduit Sans', 2: style, 3: f'2.045;{ps_name}',
            4: f'Conduit Sans {style} {group}', 5: 'Version 2.045; Conduit subset 1',
            6: ps_name, 13: license_text,
        }
        for key, value in names.items():
            font['name'].removeNames(nameID=key)
            font['name'].setName(value, key, 3, 1, 0x409)
        target = fonts / f'conduit-sans-{weight}-{group.lower()}.woff2'
        font.save(target)
        result = TTFont(target)
        assert set(result.getBestCmap()) == points
        assert result['name'].getDebugName(13) == license_text
        assert all('Source' not in n.toUnicode() for n in result['name'].names if n.nameID not in (0, 13))
        print(target.name, len(points), unicode_range(points))
