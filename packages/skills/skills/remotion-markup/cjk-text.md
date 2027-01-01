---
name: cjk-text
description: Chinese, Japanese and Korean text - loading a CJK font and controlling line breaks.
metadata:
  tags: cjk, chinese, japanese, korean, typography, fonts, line-break
---

# Chinese, Japanese and Korean text

## Fonts

Load a CJK font explicitly. A Latin-only font falls back to whatever CJK font the render machine has.

```tsx
import { loadFont } from "@remotion/google-fonts/NotoSansSC";

const { fontFamily } = loadFont("normal", {
  weights: ["400", "700"],
  subsets: ["chinese-simplified"],
  ignoreTooManyRequestsWarning: true,
});
```

| Language            | Import       | Subset                  |
| ------------------- | ------------ | ----------------------- |
| Simplified Chinese  | `NotoSansSC` | `"chinese-simplified"`  |
| Traditional Chinese | `NotoSansTC` | `"chinese-traditional"` |
| Japanese            | `NotoSansJP` | `"japanese"`            |
| Korean              | `NotoSansKR` | `"korean"`              |

These subsets also contain basic Latin letters and digits.

Each weight is split into roughly 100 to 120 files, and all of them are loaded before rendering. Load only the weights in use. `ignoreTooManyRequestsWarning` silences the warning about the number of requests.

See [google-fonts.md](google-fonts.md) for installation and [local-fonts.md](local-fonts.md) for font files in the project.

## Line breaks

Chinese and Japanese have no spaces between words, so by default a line can break in the middle of a word.

Do not set `wordBreak: "keep-all"` on Chinese or Japanese text. Lines then only break at punctuation and spaces, and a longer phrase overflows its box. Use `keep-all` for Korean, which has spaces between words: lines then break between words instead of inside them.

For Japanese, set `lang="ja"` and `wordBreak: "auto-phrase"`. Chrome then breaks lines between phrases. This has no effect on Chinese.

To choose the breaks in a Chinese or Japanese title, split the text into phrases and render each one as an `inline-block`. Lines break between phrases, and a phrase only wraps if it is wider than the box:

```tsx
const phrases = ["每一帧画面", "都由程序", "计算出来。"];

export const Title: React.FC = () => {
  return (
    <div style={{ fontFamily, fontSize: 80, width: 800 }}>
      {phrases.map((phrase, i) => (
        <span key={i} style={{ display: "inline-block" }}>
          {phrase}
        </span>
      ))}
    </div>
  );
};
```

Keep punctuation at the end of its phrase, so that no line starts with it.

For captions, see [Displaying captions](../remotion-captions/display-captions.md).
