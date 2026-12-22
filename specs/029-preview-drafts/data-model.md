# Read model

`SavedDraft.author` comes only from the Session. `SavedDraft.target` is the empty string or an owned article slug. `SavedDraft.revision` identifies the successful save and is unchanged by preview. `SavedDraft.draft` is null or the saved title, description, Markdown body and tag list. Partial text is valid. Cover selection remains in the editor.

Preview has no stored state. A pending write leaves the previous save visible. Publish consumes the matching revision. Logout removes access. Neither missing text nor failed authorization falls back to a public article.
