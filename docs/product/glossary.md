[← Product specification](./README.md)

# Glossary

One row per concept of news-bot. A name (a term or an alias) belongs to one concept only. Use – where a column has nothing to say.

| Term | Code name | Aliases | Definition |
| ---- | --------- | ------- | ---------- |
| **administrator** | `Admin` | admin | a member of the admin chat, whom the admin bot answers |
| **admin bot** | `AdminBot` | – | the separate Telegram bot through which an administrator reads statistics and takes posts down |
| **admin chat** | `adminChatId` | – | the private Telegram chat whose members are the administrators |
| **channel** | `Channel` | group | a group or a channel on a social network that news-bot publishes to |
| **news** | – | – | news about Ukraine, international news that concerns Ukraine included |
| **look-back limit** | `lookBackLimit` | – | the longest time window a search run may have; 24 hours by default |
| **news item** | `NewsItem` | – | one piece of news that a search run found and took |
| **post** | `Post` | publication | the text and media written for one news item by the template, kept in news-bot's store and published to the channels |
| **post id** | `postId` | – | the id of a post in news-bot's own store, which an administrator uses to name it |
| **post limit** | `postLimit` | – | the most posts one search run may publish; 10 by default |
| **retention period** | `retentionPeriod` | – | the age after which a published post is deleted from every network; 3 days by default |
| **schedule** | `schedule` | – | when the search runs start; 07:00 and 16:00 Kyiv time by default |
| **search criteria** | `SearchCriteria` | criteria | the topics to include, the words that exclude an item, and the geographic scope, read from a file the owner edits |
| **search run** | `SearchRun` | run | one search for news inside one time window |
| **template** | `PostTemplate` | – | the owner-edited description of a post's text, formatting and media |
| **time window** | `timeWindow` | window | the span of publication times that a search run looks at |
