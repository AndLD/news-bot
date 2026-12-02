# Fixtures of the external services

The answers the stub servers of `test/support/stubs/` replay ([stack §4](../../../../docs/engineering/stack.md#4-test-tooling)), one folder per
service. They hold no key, no token and no personal data.

| File                                               | Answer of                                                                                                     |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `tavily/search.json`                               | Tavily, `POST /search`                                                                                        |
| `tavily/search-news.json`                          | Tavily, `POST /search`, results inside and outside a window, undated and with a bad date                      |
| `tavily/search-malformed.json`                     | Tavily, `POST /search`, an answer of an unexpected shape                                                      |
| `gemini/generate-content.json`                     | Gemini, `POST /v1beta/models/<model>:generateContent`                                                         |
| `gemini/generate-content-selection.json`           | Gemini, the selection of the labelled candidates of `selection/labelled-candidates.json`, as their labels say |
| `gemini/generate-content-selection-malformed.json` | Gemini, a selection that judges one candidate twice and another not at all                                    |
| `selection/labelled-candidates.json`               | no service: candidates written by hand with the verdict a reader expects (task 3.4)                           |

The two files were written in the shape of the public API references, with example values, when the end-to-end harness was built (task 1.8),
before any adapter called the services. The task that builds an adapter replaces its fixture with an answer it recorded from the service, keys
removed, and adds the fixtures of the other cases it tests next to it.

The Tavily fixtures of task 3.2 and the Gemini fixtures of task 3.3 were written by hand in the shape of the API reference (no key was available to record an answer); replace them with a recorded answer when the first real run has one.
