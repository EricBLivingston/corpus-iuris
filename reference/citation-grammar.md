# Citation grammar

Formal notation for the forms by which the corpus cites a precept. Canon defines those forms: `ius.md § Token grammar` a provision's token, `tituli.md` a titulus's, ※0 a key and the citation line. Where this file and canon disagree, this file is the defect; a change to a cited form amends this file in the same change (⊨2).

## Keys

```text
key        = token | handle
token      = provision | titulus
provision  = instrument [ ambit ] [ lingua ] number
titulus    = "∋" [ ambit ] number { "." number }
instrument = "§" | "※" | "⊢" | "⊨"
ambit      = "A" | "P" | "I"
lingua     = lower { lower }
number     = digit { digit }
handle     = "`" { any character except "`" } "`"
```

A token contains no whitespace, so it ends at the first space or comma. A handle containing `§` between spaces is a heading-form target: the file name before it, the literal section heading after it. Any other handle is an adventitia fragment.

## The ※0 line

```text
line   = "Quo praecepto:" SP entry { ";" SP entry } EOL
entry  = cited { "," SP cited } SP impact
cited  = [ "!" ] key
impact = { any character except ";" and EOL }
```

The line starts at a line start. `!` marks a key the act departs from. Within an entry, a comma continues the key list only where a `cited` follows it; the impact begins at the first text that is no `cited`, and its own commas are content.
