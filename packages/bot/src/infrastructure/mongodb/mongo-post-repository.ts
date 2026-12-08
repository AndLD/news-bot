import { MongoServerError, type Collection, type Db } from 'mongodb'

import type { PostRepository } from '../../application/ports/post-repository'
import type { ComposedPost, Post, PostFields, PublishedPost } from '../../domain/post'
import { composePost } from '../../domain/post'
import type { RandomSource } from '../../domain/post-id'
import { newPostId } from '../../domain/post-id'
import { PostState } from '../../domain/post-state'
import { secretCleaner, type CleanSecrets } from '../../domain/secrets'
import { CollectionName } from './collection-name'
import { DOMAIN_PROJECTION, storeCall, WRITE_OPTIONS } from './store-call'

const DUPLICATE_KEY = 11000
/** How many fresh post ids `add` tries before it gives up; with 31^6 ids, a second try is already rare. */
const ID_ATTEMPTS = 5

/** The posts in MongoDB: one document per post, the post's own fields (its listed and skipped items, its state, its messages per channel). */
export class MongoPostRepository implements PostRepository {
  private readonly posts: Collection<Post>

  constructor(
    db: Db,
    private readonly random: RandomSource,
    private readonly clean: CleanSecrets = secretCleaner()
  ) {
    this.posts = db.collection<Post>(CollectionName.Posts)
  }

  /** Creates the indexes the queries and the uniqueness of a post id need; safe to call at every start. */
  async ensureIndexes(): Promise<void> {
    await storeCall('create the indexes of the posts', () =>
      this.posts.createIndexes([
        { key: { id: 1 }, name: 'unique_id', unique: true },
        { key: { state: 1, publishedAt: 1 }, name: 'state_published_at' },
        { key: { composedAt: -1 }, name: 'composed_at' }
      ])
    )
  }

  async add(fields: Omit<PostFields, 'id'>): Promise<ComposedPost> {
    return storeCall('store a new post', async () => {
      for (let attempt = 1; ; attempt += 1) {
        const post = composePost({ ...fields, id: newPostId(this.random) })
        try {
          await this.posts.insertOne({ ...post }, WRITE_OPTIONS)
          return post
        } catch (error) {
          if (!(error instanceof MongoServerError && error.code === DUPLICATE_KEY) || attempt === ID_ATTEMPTS) {
            throw error
          }
        }
      }
    })
  }

  /** The reason of a rejection is stored cleaned of secrets (I-25). */
  async save(post: Post): Promise<void> {
    const stored =
      post.state === PostState.Rejected ? { ...post, rejectionReason: this.clean(post.rejectionReason) } : post
    await storeCall(`save the post ${post.id}`, async () => {
      const result = await this.posts.replaceOne({ id: post.id }, stored, WRITE_OPTIONS)
      if (result.matchedCount === 0) {
        throw new Error(`no post ${post.id} is stored`)
      }
    })
  }

  async findById(id: string): Promise<Post | undefined> {
    const post = await storeCall(`read the post ${id}`, () =>
      this.posts.findOne({ id }, { projection: DOMAIN_PROJECTION })
    )
    return post ?? undefined
  }

  async lastGeneratedTexts(limit: number): Promise<readonly string[]> {
    const posts = await storeCall('read the generated texts of the last posts', () =>
      this.posts
        .find<{ generatedText: string }>(
          { generatedText: { $exists: true } },
          { sort: { composedAt: -1, _id: -1 }, limit, projection: { _id: 0, generatedText: 1 } }
        )
        .toArray()
    )
    return posts.map((post) => post.generatedText)
  }

  async publishedBefore(cutoff: Date): Promise<readonly PublishedPost[]> {
    return storeCall('read the posts due for deletion', () =>
      this.posts
        .find<PublishedPost>(
          { state: PostState.Published, publishedAt: { $lt: cutoff } },
          { sort: { publishedAt: 1, _id: 1 }, projection: DOMAIN_PROJECTION }
        )
        .toArray()
    )
  }
}
