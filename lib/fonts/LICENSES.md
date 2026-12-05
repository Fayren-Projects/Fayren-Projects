# Font licences

The cards embed three typefaces as ASCII-only WOFF subsets (`tools/fonts/make-fonts.py` rebuilds them) so that
every SVG renders the same offline, without Google Fonts or any other network request.

| File(s) | Typeface | Licence |
| --- | --- | --- |
| `archivo-black-400.woff` | Archivo Black (Omnibus-Type) | SIL Open Font License 1.1 |
| `anonymous-pro-400.woff`, `anonymous-pro-700.woff` | Anonymous Pro (Mark Simonson) | SIL Open Font License 1.1 |
| `roboto-condensed-500.woff`, `roboto-condensed-700.woff` | Roboto, condensed-width instance (Google) | Roboto has been published under the Apache License 2.0 and, in newer Google Fonts releases, the SIL OFL 1.1. The subset was cut from the copy in the Google Fonts `ofl` folder, so OFL 1.1 is expected; both licences allow this use. Verify against the upstream release before redistributing the font files on their own |

Both licences permit embedding, subsetting and redistribution with the product, provided the licence text and
copyright notices of the original fonts are retained and the fonts are not sold on their own. Full licence texts:

- SIL OFL 1.1: <https://openfontlicense.org/open-font-license-official-text/>
- Apache 2.0: <https://www.apache.org/licenses/LICENSE-2.0>

Subsetting removes the font name tables, so the copyright strings are listed here instead:
Archivo Black, copyright the Archivo Project Authors; Anonymous Pro, copyright Mark Simonson;
Roboto, copyright the Roboto Project Authors (Google).
