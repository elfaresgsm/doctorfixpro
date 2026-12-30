# Posts

`index.json` is the list the site reads: newest first, one entry per post
(`slug`, `title`, `summary`, `date`, `tags`, `link`). Each post's full text is
`<slug>.json` in this folder with the same fields plus `body`.

Both are written by the bot's panel (تبويب «الموقع»), never by hand: the panel
commits the post file and rewrites the index in the same publish. `posts.html`
renders them.
