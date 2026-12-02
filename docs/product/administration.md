[← Product specification](./README.md)

# Administration

The basic administration of news-bot is a separate **admin bot** in Telegram. It answers only its **administrators** (Q6).

## What an administrator can do

- **Ask for statistics:** what the search runs found and took, what was published, to which channels, and what was deleted (Q7).
- **Take a post down:** given a **post id**, the admin bot deletes the post from every network it was published to. The post stays in
  news-bot's store, marked as deleted, as after the [retention period](./publishing.md#deletion-after-the-retention-period).
