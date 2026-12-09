[← Product specification](./README.md)

# Glossary

One row per concept of news-bot. A name (a term or an alias) belongs to one concept only. Use – where a column has nothing to say.

| Term | Code name | Aliases | Definition |
| ---- | --------- | ------- | ---------- |
| **administrator** | `Admin` | admin | a member of the admin chat, whom the admin bot answers |
| **admin bot** | `AdminBot` | – | the separate Telegram bot through which an administrator reads statistics and takes posts down |
| **admin chat** | `adminChatId` | – | the private Telegram chat whose members are the administrators |
| **candidate** | `NewsCandidate` | – | one piece of news a search run found, before the run judged it: it becomes a news item or is dropped |
| **excluding group** | `ExcludedGroup` | – | a named group of words of the search criteria; the selection drops a candidate about them even when it matches a topic, and so does the subject of a filled fixed item |
| **breakdown** | `TopicBreakdown` | – | the counts of what became of a run's candidates, by the topic whose search found them: repeated links, out of scope, excluded, kept by the selection (of them repeated events and taken) |
| **channel** | `Channel` | group | a group or a channel on a social network that news-bot publishes to |
| **news** | – | – | news about Ukraine, international news that concerns Ukraine included |
| **fixed item** | `FixedItemSettings`, `FilledFixedItem` | – | a line of a topic filled only by its own kind of data (a third-party API), never by a news item; set by hand in the topics file |
| **look-back limit** | `lookBackLimit` | – | the longest time window a search run may have; 24 hours by default |
| **news limit** | `newsLimit` | – | the most news items one post lists; 30 by default |
| **news item** | `NewsItem` | – | one piece of news that a search run found and took |
| **post** | `Post` | digest, publication | the one message a search run publishes to every channel: its news items grouped by topic, written by the template |
| **post id** | `postId` | – | the id of a post in news-bot's own store, which an administrator uses to name it |
| **retention period** | `retentionPeriod` | – | the age after which a published post is deleted from every network; 3 days by default |
| **schedule** | `schedule` | – | when the search runs start; 07:00 and 16:00 Kyiv time by default |
| **search criteria** | `SearchCriteria` | criteria | the topics to include, the words that exclude an item, and the geographic scope, read from a file the owner edits |
| **search run** | `SearchRun` | run | one search for news inside one time window |
| **template** | `PostTemplate` | – | the owner-edited description of a post's header, topics, news item lines, formatting and media |
| **generated line** | `GeneratedLine`, `generatedText` | – | the one line of the template's footer whose text the language model writes anew for every post by the owner's prompt, with a fixed fallback |
| **topic** | `Topic` | – | one group of the owner-edited topic list; each news item belongs to one, and the post lists the items by topic |
| **time window** | `timeWindow` | window | the span of publication times that a search run looks at |
