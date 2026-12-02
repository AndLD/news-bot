import type { ComposedPost, Post, PostFields, PublishedPost } from '../../domain/post'

/** The store of the posts; a failure of the store is a `StoreFailed`. */
export interface PostRepository {
  /** Stores a new composed post under a fresh, unique post id, and returns it. */
  add(fields: Omit<PostFields, 'id'>): Promise<ComposedPost>
  /** Replaces the stored post of the post's id (once it is published, rejected or deleted). */
  save(post: Post): Promise<void>
  findById(id: string): Promise<Post | undefined>
  /** The published posts published before `cutoff`, oldest first: those the retention period has expired, not deleted yet. */
  publishedBefore(cutoff: Date): Promise<readonly PublishedPost[]>
}
