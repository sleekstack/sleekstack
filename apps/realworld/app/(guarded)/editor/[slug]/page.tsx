import { article, editable, savedDraft } from '../../../../modules/shared/loaders'

export { EditArticlePage as default } from '../_editor'

export const loaders = [article, editable, savedDraft]
