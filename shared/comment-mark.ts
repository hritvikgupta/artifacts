import { Mark, mergeAttributes } from '@tiptap/core'

/**
 * Highlights the text a comment thread is about. Lives inside the shared Yjs document,
 * so the highlight follows the text as people edit around it.
 */
export const CommentMark = Mark.create({
  name: 'comment',
  inclusive: false,
  addAttributes() {
    return {
      threadId: {
        default: null,
        parseHTML: (el) => el.getAttribute('data-thread-id'),
        renderHTML: (attrs) => ({ 'data-thread-id': attrs.threadId }),
      },
    }
  },
  parseHTML() {
    return [{ tag: 'span[data-thread-id]' }]
  },
  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes, { class: 'doc-comment' }), 0]
  },
})
