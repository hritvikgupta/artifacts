import { Highlight } from '@tiptap/extension-highlight'
import { Image } from '@tiptap/extension-image'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import { Subscript } from '@tiptap/extension-subscript'
import { Superscript } from '@tiptap/extension-superscript'
import { TableKit } from '@tiptap/extension-table'
import { TextAlign } from '@tiptap/extension-text-align'
import { StarterKit } from '@tiptap/starter-kit'
import { CommentMark } from '../../../shared/comment-mark.ts'

/** The same node and mark set the browser editor registers, minus its UI-only pieces. */
export const docExtensions = [
  StarterKit.configure({ undoRedo: false, link: { openOnClick: false } }),
  TextAlign.configure({ types: ['heading', 'paragraph'] }),
  TaskList,
  TaskItem.configure({ nested: true }),
  Highlight.configure({ multicolor: true }),
  Image,
  Superscript,
  Subscript,
  TableKit,
  CommentMark,
]
