---
verdict: accepted
judges: 2
---

# QA round 1

This was an unattended run. The coordinating session rendered citations by hand through the built package, importing it as a consumer would (`@proposit/proposit-core/extensions/citations/ieee`). It then consulted two read-only advisors, Codex and a read-only agent, before recording the verdict.

## Hands-on output (captured just now; italic shown as `*…*`)

```
dataset 2024 => A. Brown, 2024, "Climate Data", Zenodo, ver. 2, doi: 10.5281/zenodo.12345. [Online]. Available: https://example.com/item
dataset 2024-05-20 => A. Brown, May 20, 2024, "Climate Data", Zenodo, ver. 2, doi: 10.5281/zenodo.12345. [Online]. Available: https://example.com/item
dataset undated => A. Brown, (n.d.), "Climate Data", Zenodo, ver. 2, doi: 10.5281/zenodo.12345. [Online]. Available: https://example.com/item
software 2024 => A. Brown. *MyApp*. (2024). ver. 1.0. Acme. doi: 10.1/x. [Online]. Available: https://example.com/item
software 2024-05-20 => A. Brown. *MyApp*. (May 20, 2024). ver. 1.0. Acme. doi: 10.1/x. [Online]. Available: https://example.com/item
software undated => A. Brown. *MyApp*. (n.d.). ver. 1.0. Acme. doi: 10.1/x. [Online]. Available: https://example.com/item
course 2024 => A. Brown. (2024). *Intro to CS*, MIT, 6.0001, Fall.
course 2024-05-20 => A. Brown. (May 20, 2024). *Intro to CS*, MIT, 6.0001, Fall.
course undated => A. Brown. (n.d.). *Intro to CS*, MIT, 6.0001, Fall.
dataset no author => "Climate Data", 2024, Zenodo, ver. 2, doi: 10.5281/zenodo.12345. [Online]. Available: https://example.com/item
software Jr. => A. Brown Jr. *MyApp*. (2024). ver. 1.0. Acme. doi: 10.1/x. [Online]. Available: https://example.com/item
book (unchanged type) => A. Brown, *Logic*, Boston, MA, USA: Acme, 2024.
```

## QA plan scenarios

1. **Dataset with author, year and full date: passed.**
2. **Dataset with no author: passed.** The title leads and the year follows it.
3. **Software: passed.**
4. **Course: passed.**
5. **Undated, all three types: passed.** "(n.d.)" appears once, in the new place, and "((n.d.))" never appears.
6. **Every other type unchanged: passed, with one qualification.**
   - **Year placement:** unchanged for every other type. The Book line above confirms this. Review round 2 rendered 640 variants across all 33 types against `59019808`, and the plain fixture output changed only for these three types.
   - **Doubled periods:** other types now drop a doubled period when a field ends in "." (for example `2nd ed..` becomes `2nd ed.`). This is intended and disclosed in `docs/release-notes/upcoming.md` and `docs/changelogs/upcoming.md`. It matches IEEE's own "2nd ed. New York.".

## Autonomous decisions

- **The qa verdict.** Both advisors said accepted.
  - **Codex** (header showed `sandbox: read-only`) found every line matches. It said scenario 6 is literally too broad because of the period fix, which is intended and disclosed. It found no collapse that is wrong under IEEE.
  - **The read-only agent** gave the same answer. It noted that a course with a full date shows the full date. The plan does not forbid that, and the other two types do the same.
  - **The coordinator's choice:** accepted.
